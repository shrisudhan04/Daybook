/**
 * Where Onedesk runs decides who delivers its notifications:
 *   web       the page itself, with the browser's Notification API, only while open
 *   android / ios  the phone's OS, scheduled ahead with @capacitor/local-notifications,
 *             so they arrive with the app closed. Android's go through Onedesk's own plugin,
 *             which gives them the app's look (android/.../alarm)
 *   electron  the Windows app's background process, which keeps running in the tray and shows
 *             Onedesk's own cards (electron/cards.cjs)
 * Everything here has the same shape on every platform; callers never branch.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { notificationPermission, requestNotificationPermission, showNotification } from '../services/notificationService';

const electron = typeof window !== 'undefined' ? window.daybookDesktop : undefined;

export const platform = electron ? 'electron' : Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web';
const native = platform === 'android' || platform === 'ios';

/** True when the OS (or the desktop app) delivers reminders, so the page must not show them as well. */
export const deliversInBackground = native || platform === 'electron';

// Buttons on the iPhone's notifications. Done and Snooze open Onedesk, which applies them.
const ACTION_TYPES = [
  { id: 'reminder', actions: [{ id: 'done', title: 'Done' }, { id: 'snooze', title: 'Snooze 10 min' }] },
  { id: 'deadline', actions: [{ id: 'done', title: 'Done' }] },
];

/** Onedesk's own Android plugin (android/.../alarm): its reminder cards, and alarms that ring like an alarm clock. */
const alarmPlugin = platform === 'android' ? registerPlugin('DaybookAlarm') : null;
export const alarmsRing = platform === 'android' || platform === 'electron';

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
    await ln.registerActionTypes({ types: ACTION_TYPES }).catch(() => {});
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

/** Opens Android's "Alarms & reminders" setting for Onedesk. */
export async function openExactAlarmSettings() {
  if (platform === 'android') await (await plugin()).ln.changeExactNotificationSetting();
}

/** Shows a notification now (the Settings test button). Returns whether it could. */
export async function notifyNow(title, body) {
  if (platform === 'electron') {
    electron.notify({ title, body });
    return true;
  }
  if (alarmPlugin) {
    await alarmPlugin.showNow({ title, body });
    return true;
  }
  if (native) {
    await (await plugin()).ln.schedule({ notifications: [{ id: 1, title, body, schedule: { at: new Date(Date.now() + 1000) } }] });
    return true;
  }
  return showNotification(title, { body, tag: 'daybook-test' });
}

let lastSignature = '';
/**
 * Replaces the OS's schedule with this list (from upcomingAlerts). An empty list
 * clears it. Unchanged lists are skipped, so calling this often is cheap.
 * shown is { open, theme }: the ids of the open tasks (what is on screen about any other task is
 * taken away) and the theme setting, for Onedesk's own cards and alarm screen.
 */
export async function scheduleAlerts(alerts, shown = { open: [], theme: 'system' }) {
  const signature = JSON.stringify([shown, alerts.map((a) => [a.id, a.at, a.title, a.body, a.alarm, a.priority])]);
  if (signature === lastSignature) return;

  if (platform === 'electron') {
    electron.scheduleAlerts(alerts, shown);
  } else if (native) {
    const { ln } = await plugin();
    if (alarmPlugin) {
      await alarmPlugin.schedule({
        ...shown,
        alarms: alerts.map((a) => ({
          id: a.id,
          at: Date.parse(a.at),
          title: a.taskTitle || a.title,
          body: a.body,
          taskId: a.taskId,
          ring: !!a.alarm,
          kind: a.kind,
          label: a.label,
          priority: a.priority || '',
          repeats: !!a.repeats,
        })),
      });
    }
    // On Android this only clears what versions before 1.8.3 scheduled.
    const pending = (await ln.getPending()).notifications;
    if (pending.length) await ln.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
    if (!alarmPlugin && alerts.length) {
      await ln.schedule({
        notifications: alerts.map((a) => ({
          id: a.id,
          title: a.taskTitle || a.title,
          body: a.body,
          actionTypeId: a.kind === 'deadline' ? 'deadline' : 'reminder',
          extra: { taskId: a.taskId, kind: a.kind },
          schedule: { at: new Date(a.at), allowWhileIdle: true },
        })),
      });
    }
  }
  lastSignature = signature;
}

/**
 * Calls back with (taskId, action) when the user taps one of Onedesk's notifications:
 * action is 'open', or 'done' / 'snooze' for the buttons on Windows' cards and the iPhone's
 * notifications. (Android applies those two itself, without opening Onedesk.)
 */
export function onAlertOpened(callback) {
  if (platform === 'electron') return electron.onOpenTask(callback);
  if (!native) return () => {};
  const handles = [];
  let gone = false;
  const keep = (h) => (gone ? h.remove() : handles.push(h));
  plugin()
    .then(({ ln }) =>
      ln.addListener('localNotificationActionPerformed', (e) => {
        const taskId = e.notification?.extra?.taskId;
        if (taskId) callback(taskId, e.actionId === 'done' || e.actionId === 'snooze' ? e.actionId : 'open');
      }),
    )
    .then(keep);
  alarmPlugin?.addListener('alarmOpened', (e) => e.taskId && callback(e.taskId, 'open')).then(keep);
  return () => {
    gone = true;
    handles.forEach((h) => h.remove());
  };
}

/** Android: can alarms ring on the exact minute and take over the lock screen? */
export async function alarmStatus() {
  if (!alarmPlugin) return { exact: true, fullScreen: true };
  return alarmPlugin.status();
}

/* ---- The sound alarms ring with. Every device has its own sounds, so the choice stays on the device. ---- */

/** { sounds: [{ id, title }], current }. On a phone, '' is the phone's own alarm sound. */
export const alarmSounds = () => (alarmPlugin ? alarmPlugin.alarmSounds() : electron.alarmSounds());

export const setAlarmSound = (id) => (alarmPlugin ? alarmPlugin.setAlarmSound({ id }) : electron.setAlarmSound(id));

let sample = null;
export async function stopAlarmSample() {
  sample?.pause();
  sample = null;
  if (alarmPlugin) await alarmPlugin.stopSample();
}

/** Plays a sound until stopAlarmSample, to hear what it is. */
export async function playAlarmSample(id) {
  await stopAlarmSample();
  if (alarmPlugin) return alarmPlugin.playSample({ id });
  sample = new Audio(`app://daybook/alarm-sound/${encodeURIComponent(id)}`);
  sample.loop = true; // some are only a few seconds long, and alarms repeat them too
  return sample.play();
}

/** Android 14+: opens the setting that lets Onedesk's alarm screen show over the lock screen. */
export async function openAlarmScreenSettings() {
  await alarmPlugin?.openFullScreenSettings();
}
