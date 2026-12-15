import { dueAt, isOpen, nextReminderAt } from './taskLogic';
import { atTime, formatTime } from './date';
import { isReminder, laterRings, repeats, ringLine } from './reminders';

/** How far ahead alerts are handed to the OS. iPhone holds at most 64, so the list is also capped. */
export const ALERT_HORIZON_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_ALERTS = 60;

/** A stable positive 31-bit number for an alert key; Android and iOS want numeric ids. */
export function alertNumber(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 1) || 1;
}

function beforeLabel(minutes) {
  if (minutes % 60 === 0) {
    const h = minutes / 60;
    return `in ${h} hour${h === 1 ? '' : 's'}`;
  }
  return `in ${minutes} minutes`;
}

/**
 * The times one of the Reminders page's reminders goes off. A repeating one is handed over for every day
 * ahead, so it keeps ringing while Onedesk stays closed; each of its days has its own key.
 */
function reminderAlerts(row, now, until) {
  const times = [];
  const next = nextReminderAt(row);
  if (next && next > now && next.getTime() <= until && row.reminder.firedFor !== next.toISOString()) times.push([row.dueDate, next]);
  if (repeats(row)) for (const day of laterRings(row, now, until)) times.push([day, atTime(day, row.dueTime)]);
  return times.map(([day, at]) => {
    const key = repeats(row) ? `r:${row.id}@${day}` : `r:${row.id}`;
    return {
      key,
      id: alertNumber(key),
      kind: 'reminder',
      alarm: !!row.reminder.alarm,
      label: row.reminder.alarm ? 'Alarm' : 'Reminder',
      taskId: row.id,
      taskTitle: row.title,
      repeats: repeats(row),
      at: at.toISOString(),
      title: `Reminder: ${row.title}`,
      body: ringLine(row),
    };
  });
}

/**
 * Every reminder and deadline warning still to come, for the OS to deliver even
 * when Onedesk is closed. The same wording as the in-app notifications.
 * Each task has at most one of each kind, so an alert's key never changes for a
 * task and rescheduling simply replaces it.
 */
export function upcomingAlerts(tasks, settings, now = new Date(), horizonMs = ALERT_HORIZON_MS) {
  const until = now.getTime() + horizonMs;
  const alerts = [];
  for (const task of tasks || []) {
    if (!isOpen(task) || task.deletedAt) continue;
    if (isReminder(task)) {
      alerts.push(...reminderAlerts(task, now, until));
      continue;
    }

    const at = nextReminderAt(task);
    if (at && at.getTime() > now.getTime() && at.getTime() <= until && task.reminder.firedFor !== at.toISOString()) {
      const key = `r:${task.id}`;
      alerts.push({
        key,
        id: alertNumber(key),
        kind: 'reminder',
        alarm: !!task.reminder.alarm,
        label: task.reminder.alarm ? 'Alarm' : 'Reminder',
        priority: task.priority,
        taskId: task.id,
        taskTitle: task.title,
        at: at.toISOString(),
        title: `Reminder: ${task.title}`,
        body: task.dueTime ? `Due ${formatTime(task.dueTime)}` : task.description?.slice(0, 120) || 'Open Onedesk to act on it.',
      });
    }

    const warnMin = Number(settings?.deadlineWarningMin) || 0;
    if (warnMin > 0 && task.dueTime) {
      const due = dueAt(task);
      const warnAt = due.getTime() - warnMin * 60000;
      if (warnAt > now.getTime() && warnAt <= until && task.deadlineNotifiedFor !== due.toISOString()) {
        const key = `d:${task.id}`;
        alerts.push({
          key,
          id: alertNumber(key),
          kind: 'deadline',
          label: `Due ${beforeLabel(warnMin)}`,
          priority: task.priority,
          taskId: task.id,
          taskTitle: task.title,
          at: new Date(warnAt).toISOString(),
          title: `Due ${beforeLabel(warnMin)}: ${task.title}`,
          body: `Deadline at ${formatTime(task.dueTime)}`,
        });
      }
    }
  }
  return alerts.sort((a, b) => a.at.localeCompare(b.at)).slice(0, MAX_ALERTS);
}
