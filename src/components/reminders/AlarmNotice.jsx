import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import {
  alarmStatus, alertPermission, deliversInBackground, openAlarmScreenSettings, openExactAlarmSettings, platform, requestAlertPermission,
} from '../../platform/alerts';
import { updateSettings } from '../../services/settingsService';
import { Button } from '../ui/Button';

/** Says what still has to be allowed on this device before reminders can ring, with the button for it. */
export function AlarmNotice() {
  const { settings } = usePlanner();
  const toast = useToast();
  const [permission, setPermission] = useState('granted');
  const [status, setStatus] = useState({ exact: true, fullScreen: true });

  useEffect(() => {
    const check = () => {
      alertPermission().then(setPermission).catch(() => {});
      alarmStatus().then(setStatus).catch(() => {});
    };
    check();
    // Coming back from the phone's settings screen.
    const visible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, []);

  const turnOn = async () => {
    try {
      const result = await requestAlertPermission();
      setPermission(result);
      if (result !== 'granted') return;
      await updateSettings({ browserNotifications: true });
      toast.success('Notifications are on.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const open = (fn) => () => fn().catch((err) => toast.error(err.message));
  const notice = (text, label, onClick) => (
    <div className="notice">
      <p>{text}</p>
      {label && (
        <Button size="sm" variant="primary" icon={BellRing} onClick={onClick}>
          {label}
        </Button>
      )}
    </div>
  );

  if (permission === 'unsupported') return notice('This browser has no notifications. Reminders only show inside Onedesk.');
  if (permission === 'denied')
    return notice(
      platform === 'web'
        ? "Notifications are blocked for this site, so reminders only show inside Onedesk. Allow them in your browser's site settings."
        : "Notifications are turned off for Onedesk, so nothing will ring. Turn them on in your phone's settings.",
    );
  if (permission !== 'granted' || !settings.browserNotifications)
    return notice(
      deliversInBackground ? 'Notifications are off, so nothing will ring.' : 'Notifications are off, so reminders only show inside Onedesk.',
      'Turn on notifications',
      turnOn,
    );
  if (!status.exact) return notice('Alarms may ring a few minutes late until Android allows exact timing.', 'Allow exact timing', open(openExactAlarmSettings));
  if (!status.fullScreen) return notice("Alarms ring, but Android won't show them over the lock screen yet.", 'Allow alarm screen', open(openAlarmScreenSettings));
  if (platform === 'web') return notice('In a browser, reminders show only while Onedesk is open and don’t ring. For alarms, use the Android or Windows app.');
  return null;
}
