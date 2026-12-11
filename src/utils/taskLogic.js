import { addDaysKey, atTime, endOfDayKey, relativeDay, toDayKey } from './date';

export const PRIORITIES = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];
export const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export const REMINDER_PRESETS = [
  { value: 'none', label: 'No reminder' },
  { value: '0', label: 'At due time' },
  { value: '10', label: '10 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '1440', label: '1 day before' },
  { value: 'custom', label: 'Custom date and time' },
];

/** Reminders for tasks without a time are measured from 9:00 on the due day. */
export const DEFAULT_REMINDER_TIME = '09:00';

export const isOpen = (task) => task.status !== 'done';

/** The moment a task is due: its time, or the end of its day when it has none. */
export function dueAt(task) {
  if (!task.dueDate) return null;
  return task.dueTime ? atTime(task.dueDate, task.dueTime) : endOfDayKey(task.dueDate);
}

export function isOverdue(task, now = new Date()) {
  if (!isOpen(task)) return false;
  const due = dueAt(task);
  return !!due && due.getTime() < now.getTime();
}

/** When the reminder is configured to go off, ignoring snooze and dismissal. */
export function reminderTarget(task) {
  const r = task.reminder;
  if (!r || r.mode === 'none') return null;
  if (r.mode === 'custom') {
    const at = r.customAt ? new Date(r.customAt) : null;
    return at && !Number.isNaN(at.getTime()) ? at : null;
  }
  if (!task.dueDate) return null;
  const base = atTime(task.dueDate, task.dueTime || DEFAULT_REMINDER_TIME);
  return new Date(base.getTime() - (Number(r.offsetMin) || 0) * 60000);
}

/** When the reminder will next go off, taking snooze and dismissal into account. */
export function nextReminderAt(task) {
  if (!isOpen(task) || task.deletedAt) return null;
  const r = task.reminder;
  const target = reminderTarget(task);
  if (!target || r.dismissedAt) return null;
  if (r.snoozedUntil) return new Date(r.snoozedUntil);
  return target;
}

export function isReminderActive(task, now = new Date()) {
  const at = nextReminderAt(task);
  return !!at && at.getTime() <= now.getTime();
}

export function reminderSelectValue(reminder) {
  if (!reminder || reminder.mode === 'none') return 'none';
  if (reminder.mode === 'custom') return 'custom';
  return String(reminder.offsetMin ?? 0);
}

export function defaultReminderFor(settings, dueDate) {
  if (!dueDate || !settings?.defaultReminder || settings.defaultReminder === 'none') return { mode: 'none' };
  return { mode: 'offset', offsetMin: Number(settings.defaultReminder) };
}

/** The day a task belongs to for history: its due date, or the day it was created. */
export const planDay = (task) => task.dueDate || toDayKey(new Date(task.createdAt));
export const completedDay = (task) => (task.completedAt ? toDayKey(new Date(task.completedAt)) : null);

/**
 * Today's plan: everything due today, every unfinished task from earlier days
 * (they carry forward until done), and earlier tasks that were finished today.
 */
export function todaysPlan(tasks, todayKey) {
  return tasks.filter((t) => {
    if (!t.dueDate) return false;
    if (t.dueDate === todayKey) return true;
    if (t.dueDate < todayKey) return isOpen(t) || completedDay(t) === todayKey;
    return false;
  });
}

export function summarize(plan, now) {
  const total = plan.length;
  const completed = plan.filter((t) => !isOpen(t)).length;
  const overdue = plan.filter((t) => isOverdue(t, now)).length;
  return {
    total,
    completed,
    pending: total - completed,
    overdue,
    percent: total ? Math.round((completed / total) * 100) : 0,
  };
}

export function compareTasks(a, b, sortBy = 'due') {
  const da = dueAt(a)?.getTime() ?? Number.POSITIVE_INFINITY;
  const db = dueAt(b)?.getTime() ?? Number.POSITIVE_INFINITY;
  const pa = PRIORITY_RANK[a.priority] ?? 1;
  const pb = PRIORITY_RANK[b.priority] ?? 1;
  const byDue = da === db ? 0 : da < db ? -1 : 1;
  switch (sortBy) {
    case 'priority':
      return pa - pb || byDue || a.title.localeCompare(b.title);
    case 'created':
      return b.createdAt.localeCompare(a.createdAt);
    case 'title':
      return a.title.localeCompare(b.title);
    default:
      return byDue || pa - pb || a.title.localeCompare(b.title);
  }
}

export const TASK_VIEWS = [
  { value: 'today', label: 'Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'pending', label: 'Pending' },
  { value: 'someday', label: 'No date' },
  { value: 'completed', label: 'Completed' },
  { value: 'all', label: 'All' },
];

export function inView(task, view, todayKey) {
  switch (view) {
    case 'today':
      return todaysPlan([task], todayKey).length === 1;
    case 'upcoming':
      return isOpen(task) && !!task.dueDate && task.dueDate > todayKey;
    case 'pending':
      return isOpen(task) && !!task.dueDate && task.dueDate < todayKey;
    case 'someday':
      return isOpen(task) && !task.dueDate;
    case 'completed':
      return !isOpen(task);
    default:
      return true;
  }
}

export const DEFAULT_FILTERS = {
  search: '',
  status: 'all',
  priority: 'all',
  category: 'all',
  date: 'any',
  from: '',
  to: '',
};

export function matchesFilters(task, f, todayKey, now) {
  if (f.search) {
    const q = f.search.trim().toLowerCase();
    const haystack = [task.title, task.description, task.category, ...task.subtasks.map((s) => s.title)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (q && !haystack.includes(q)) return false;
  }
  if (f.status === 'open' && !isOpen(task)) return false;
  if (f.status === 'done' && isOpen(task)) return false;
  if (f.status === 'overdue' && !isOverdue(task, now)) return false;
  if (f.priority !== 'all' && task.priority !== f.priority) return false;
  if (f.category === 'none' && task.category) return false;
  if (f.category !== 'all' && f.category !== 'none' && task.category !== f.category) return false;

  const d = task.dueDate;
  switch (f.date) {
    case 'today':
      return d === todayKey;
    case 'tomorrow':
      return d === addDaysKey(todayKey, 1);
    case 'next7':
      return !!d && d >= todayKey && d <= addDaysKey(todayKey, 6);
    case 'past':
      return !!d && d < todayKey;
    case 'nodate':
      return !d;
    case 'range':
      if (!d) return false;
      if (f.from && d < f.from) return false;
      if (f.to && d > f.to) return false;
      return true;
    default:
      return true;
  }
}

export function activeFilterCount(f) {
  let n = 0;
  if (f.search.trim()) n += 1;
  for (const key of ['status', 'priority', 'category']) if (f[key] !== 'all') n += 1;
  if (f.date !== 'any') n += 1;
  return n;
}

/** Splits a list into labelled day groups for display. */
export function groupTasks(list, view, todayKey, sortBy) {
  const groups = new Map();
  const put = (key, label, task) => {
    if (!groups.has(key)) groups.set(key, { key, label, tasks: [] });
    groups.get(key).tasks.push(task);
  };
  for (const task of list) {
    if (view === 'completed') {
      const day = completedDay(task) || planDay(task);
      put(day, relativeDay(day, todayKey), task);
    } else if (view === 'today') {
      if (task.dueDate < todayKey) put('0-carried', 'Carried over from earlier days', task);
      else put('1-today', 'Today', task);
    } else if (!task.dueDate) {
      put('9999-99-99', 'No date', task);
    } else {
      put(task.dueDate, relativeDay(task.dueDate, todayKey), task);
    }
  }
  const sorted = [...groups.values()].sort((a, b) =>
    view === 'completed' ? b.key.localeCompare(a.key) : a.key.localeCompare(b.key),
  );
  for (const g of sorted) {
    g.tasks.sort((a, b) =>
      view === 'completed' ? (b.completedAt || '').localeCompare(a.completedAt || '') : compareTasks(a, b, sortBy),
    );
  }
  return sorted;
}
