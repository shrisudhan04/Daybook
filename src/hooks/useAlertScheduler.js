import { useEffect, useRef } from 'react';
import { deliversInBackground, onAlertOpened, scheduleAlerts } from '../platform/alerts';
import { upcomingAlerts } from '../utils/alerts';

const TOP_UP_MS = 60 * 60 * 1000;

/**
 * On the phone and Windows apps, hands the next two weeks of reminders and
 * deadline warnings to the OS whenever tasks or settings change, so they arrive
 * with Daybook closed. Does nothing in a browser tab, where the reminder engine
 * shows them while the page is open.
 */
export function useAlertScheduler(tasks, settings, { onOpenTask, toast }) {
  const latest = useRef({ tasks, settings });
  latest.current = { tasks, settings };

  useEffect(() => {
    if (!deliversInBackground || !tasks || !settings.loaded) return undefined;
    const push = () => {
      const { tasks: list, settings: s } = latest.current;
      const alerts = s.browserNotifications ? upcomingAlerts(list, s) : [];
      scheduleAlerts(alerts).catch((err) => toast?.error(`Couldn't schedule reminders: ${err.message}`));
    };
    const soon = setTimeout(push, 500);
    return () => clearTimeout(soon);
  }, [tasks, settings, toast]);

  // The schedule only reaches two weeks ahead; top it up while the app is open.
  useEffect(() => {
    if (!deliversInBackground) return undefined;
    const id = setInterval(() => {
      const { tasks: list, settings: s } = latest.current;
      if (list && s.loaded) scheduleAlerts(s.browserNotifications ? upcomingAlerts(list, s) : []).catch(() => {});
    }, TOP_UP_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => onAlertOpened((taskId) => onOpenTask(taskId)), [onOpenTask]);
}
