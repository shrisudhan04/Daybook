import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { markDeadlineNotified, markReminderFired } from '../services/taskService';
import { showNotification } from '../services/notificationService';
import { deliversInBackground } from '../platform/alerts';
import { dueAt, isOpen, isReminderActive, nextReminderAt } from '../utils/taskLogic';
import { formatTime } from '../utils/date';
import { isReminder, missedUntil, ringLine } from '../utils/reminders';
import { catchUp } from '../services/reminderService';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Watches tasks every 10 seconds. When a reminder comes due it is marked as fired
 * (so it never repeats after a refresh), shown in the in-app tray and, if allowed,
 * sent as a browser notification. Tasks with a time also get one "due soon" alert
 * inside the warning window set in Settings.
 */
export function useReminderEngine(tasks, settings, { onOpenTask, toast }) {
  const [tick, setTick] = useState(() => Date.now());
  const handled = useRef(new Set());

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 10000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!tasks || !settings.loaded) return;
    const now = new Date(tick);
    // In the phone and Windows apps the OS already delivered these (useAlertScheduler); here they only reach the tray.
    const browser = settings.browserNotifications && !deliversInBackground;

    for (const task of tasks) {
      if (!isOpen(task)) continue;
      if (missedUntil(task, now)) {
        catchUp(task.id, now).catch(() => {}); // goes off for its newer time once that is saved
        continue;
      }

      const at = nextReminderAt(task);
      if (at && at <= now) {
        const key = at.toISOString();
        const token = `r:${task.id}:${key}`;
        if (task.reminder.firedFor !== key && !handled.current.has(token)) {
          handled.current.add(token);
          markReminderFired(task.id, key).catch(() => handled.current.delete(token));
          // Reminders missed by more than a day still land in the tray, without a burst of notifications.
          if (browser && now - at < DAY_MS) {
            showNotification(`Reminder: ${task.title}`, {
              body: isReminder(task) ? ringLine(task) : task.dueTime ? `Due ${formatTime(task.dueTime)}` : task.description?.slice(0, 120) || 'Open Onedesk to act on it.',
              tag: `reminder-${task.id}`,
              onClick: () => onOpenTask(task.id),
            });
          }
        }
      }

      if (settings.deadlineWarningMin > 0 && task.dueTime && !isReminder(task)) {
        const due = dueAt(task);
        const left = due - now;
        if (left > 0 && left <= settings.deadlineWarningMin * 60000) {
          const key = due.toISOString();
          const token = `d:${task.id}:${key}`;
          if (task.deadlineNotifiedFor !== key && !handled.current.has(token)) {
            handled.current.add(token);
            markDeadlineNotified(task.id, key).catch(() => handled.current.delete(token));
            const when = formatDistanceToNowStrict(due, { addSuffix: true });
            toast.push({
              message: `"${task.title}" is due ${when}.`,
              tone: 'warning',
              duration: 8000,
              action: { label: 'Open', onClick: () => onOpenTask(task.id) },
            });
            if (browser) {
              showNotification(`Due ${when}: ${task.title}`, {
                body: `Deadline at ${formatTime(task.dueTime)}`,
                tag: `deadline-${task.id}`,
                onClick: () => onOpenTask(task.id),
              });
            }
          }
        }
      }
    }
  }, [tasks, tick, settings.loaded, settings.browserNotifications, settings.deadlineWarningMin, onOpenTask, toast]);

  return useMemo(() => {
    const now = new Date(tick);
    return (tasks || [])
      .filter((t) => isReminderActive(t, now))
      .sort((a, b) => nextReminderAt(a) - nextReminderAt(b));
  }, [tasks, tick]);
}
