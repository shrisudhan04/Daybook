import { useEffect, useRef } from 'react';
import { deliversInBackground, onAlertOpened, scheduleAlerts } from '../platform/alerts';
import { upcomingAlerts } from '../utils/alerts';
import { isOpen, isReminderActive } from '../utils/taskLogic';
import { isReminder } from '../utils/reminders';
import { setTaskDone, snoozeReminder } from '../services/taskService';

const SNOOZE_MS = 10 * 60 * 1000;

const TOP_UP_MS = 60 * 60 * 1000;

/** The reminders to deliver, and what may stay on screen. All empty with notifications switched off. */
function schedule(tasks, settings) {
  const on = settings.browserNotifications;
  return scheduleAlerts(on ? upcomingAlerts(tasks, settings) : [], {
    // A reminder of its own only belongs on screen while it is going off.
    open: on ? tasks.filter((t) => isOpen(t) && !t.deletedAt && (!isReminder(t) || isReminderActive(t))).map((t) => t.id) : [],
    theme: settings.theme,
  });
}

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
      schedule(list, s).catch((err) => toast?.error(`Couldn't schedule reminders: ${err.message}`));
    };
    const soon = setTimeout(push, 500);
    return () => clearTimeout(soon);
  }, [tasks, settings, toast]);

  // The schedule only reaches two weeks ahead; top it up while the app is open.
  useEffect(() => {
    if (!deliversInBackground) return undefined;
    const id = setInterval(() => {
      const { tasks: list, settings: s } = latest.current;
      if (list && s.loaded) schedule(list, s).catch(() => {});
    }, TOP_UP_MS);
    return () => clearInterval(id);
  }, []);

  // A tap opens the task; the Done and Snooze buttons act on it directly.
  useEffect(
    () =>
      onAlertOpened((taskId, action = 'open') => {
        if (action === 'done') {
          setTaskDone(taskId, true)
            .then(() => toast?.success('Marked as done.'))
            .catch((err) => toast?.error(err.message));
        } else if (action === 'snooze') {
          snoozeReminder(taskId, new Date(Date.now() + SNOOZE_MS))
            .then(() => toast?.success('Snoozed for 10 minutes.'))
            .catch((err) => toast?.error(err.message));
        } else {
          onOpenTask(taskId);
        }
      }),
    [onOpenTask, toast],
  );
}
