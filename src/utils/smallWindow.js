import { addDaysKey, formatTime } from './date';
import { compareTasks, isOpen, isOverdue, nextReminderAt, todaysPlan } from './taskLogic';

const MOST = 100;

/** The next reminder to come, of a task or of its own: { id, title, at } or null. */
export function nextReminder(rows, now) {
  const next = rows
    .map((row) => ({ row, at: nextReminderAt(row) }))
    .filter(({ row, at }) => isOpen(row) && at && at > now)
    .sort((a, b) => a.at - b.at)[0];
  return next ? { id: next.row.id, title: next.row.title, at: next.at.toISOString() } : null;
}

/** What the small window shows: today's tasks, the open ones first by time, and the next reminder. */
export function smallWindowData(tasks, reminders, todayKey, now) {
  const word = (t) => {
    if (t.dueDate < todayKey) return t.dueDate === addDaysKey(todayKey, -1) ? 'Yesterday' : 'Overdue';
    return t.dueTime ? formatTime(t.dueTime) : '';
  };
  const plan = todaysPlan(tasks, todayKey).sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || compareTasks(a, b, 'due'));
  return {
    tasks: plan.slice(0, MOST).map((t) => ({ id: t.id, title: t.title, when: word(t), priority: t.priority, late: isOverdue(t, now), done: !isOpen(t) })),
    next: nextReminder([...tasks, ...reminders], now),
  };
}
