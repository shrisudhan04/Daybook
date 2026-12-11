/**
 * Where Daybook runs decides who delivers its notifications:
 *   web       the page itself, with the browser's Notification API, only while open
 *   android / ios  the phone's OS, scheduled ahead with @capacitor/local-notifications,
 *             so they arrive with the app closed
 *   electron  the Windows app's background process, which keeps running in the tray
 * Everything here has the same shape on every platform; callers never branch.
 */
import { Capacitor } from '@capacitor/core';
import { notificationPermission, requestNotificationPermission, showNotification } from '../services/notificationService';

const electron = typeof window !== 'undefined' ? window.daybookDesktop : undefined;

export const platform = electron ? 'electron' : Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web';
const native = platform === 'android' || platform === 'ios';

/** True when the OS (or the desktop app) delivers reminders, so the page must not show them as well. */
export const deliversInBackground = native || platform === 'electron';

const CHANNEL = 'reminders';
let notifications = null;
let ready = null;
/**
 * Loads the plugin once. Returns it wrapped: a Capacitor plugin is a proxy that
 * answers every property, including "then", so returning it bare from an async
 * function makes JavaScript treat it as a promise.
 */
async function plugin() {
  ready ??= (async () => {
    const ln = (await import('@capacitor/local-notifications')).LocalNotifications;
    if (platform === 'android') {
      await ln.createChannel({
        id: CHANNEL,
        name: 'Reminders and deadlines',
        description: 'Task reminders and due-soon warnings',
        importance: 5,
        visibility: 1,
        vibration: true,
      });
    }
    notifications = ln;
  })();
  await ready;
  return { ln: notifications };
}

const fromCapacitor = (state) => (state === 'granted' ? 'granted' : state === 'denied' ? 'denied' : 'default');

/** 'granted' | 'denied' | 'default' | 'unsupported' */
export async function alertPermission() {
  if (platform === 'electron') return 'granted';
  if (native) return fromCapacitor((await (await plugin()).ln.checkPermissions()).display);
  return notificationPermission();
}

export async function requestAlertPermission() {
  if (platform === 'electron') return 'granted';
  if (native) return fromCapacitor((await (await plugin()).ln.requestPermissions()).display);
  return requestNotificationPermission();
}

/** Android 12+: may reminders fire on the exact minute? Elsewhere always yes. */
export async function exactAlarmsAllowed() {
  if (platform !== 'android') return true;
  return (await (await plugin()).ln.checkExactNotificationSetting()).exact_alarm === 'granted';
}

/** Opens Android's "Alarms & reminders" setting for Daybook. */
export async function openExactAlarmSettings() {
  if (platform === 'android') await (await plugin()).ln.changeExactNotificationSetting();
}

/** Shows a notification now (the Settings test button). Returns whether it could. */
export async function notifyNow(title, body) {
  if (platform === 'electron') {
    electron.notify({ title, body });
    return true;
  }
  if (native) {
    await (await plugin()).ln.schedule({
      notifications: [{ id: 1, title, body, channelId: CHANNEL, smallIcon: 'ic_stat_daybook', schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true } }],
    });
    return true;
  }
  return showNotification(title, { body, tag: 'daybook-test' });
}

let lastSignature = '';
/**
 * Replaces the OS's schedule with this list (from upcomingAlerts). An empty list
 * clears it. Unchanged lists are skipped, so calling this often is cheap.
 */
export async function scheduleAlerts(alerts) {
  const signature = JSON.stringify(alerts.map((a) => [a.id, a.at, a.title, a.body]));
  if (signature === lastSignature) return;

  if (platform === 'electron') {
    electron.scheduleAlerts(alerts);
  } else if (native) {
    const { ln } = await plugin();
    const pending = (await ln.getPending()).notifications;
    if (pending.length) await ln.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
    if (alerts.length) {
      // Asking for exact alarms without the permission would open the settings screen on every
      // reschedule, so exact timing is only requested once it has been granted.
      const exact = await exactAlarmsAllowed();
      await ln.schedule({
        notifications: alerts.map((a) => ({
          id: a.id,
          title: a.title,
          body: a.body,
          channelId: CHANNEL,
          smallIcon: 'ic_stat_daybook',
          autoCancel: true,
          extra: { taskId: a.taskId, kind: a.kind },
          schedule: { at: new Date(a.at), allowWhileIdle: true },
          isExactNotification: exact,
        })),
      });
    }
  }
  lastSignature = signature;
}

/** Calls back with a task id when the user taps one of Daybook's notifications. */
export function onAlertOpened(callback) {
  if (platform === 'electron') return electron.onOpenTask(callback);
  if (!native) return () => {};
  let handle = null;
  let gone = false;
  plugin()
    .then(({ ln }) => ln.addListener('localNotificationActionPerformed', (e) => e.notification?.extra?.taskId && callback(e.notification.extra.taskId)))
    .then((h) => {
      handle = h;
      if (gone) h.remove();
    });
  return () => {
    gone = true;
    handle?.remove();
  };
}
