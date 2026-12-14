import { addDays, addMonths, addWeeks, getDay } from 'date-fns';
import { addDaysKey, atTime, formatTime, fromDayKey, toDayKey } from './date';
import { plural } from './cx';

/**
 * Reminders of their own (the Reminders page) are kept in the tasks table with kind 'reminder', so they
 * sync, ring and snooze the way a task's reminder does. They never show up among the tasks. A repeating
 * one stays a single row: dueDate and dueTime are the time it rings next (or is ringing for now), and
 * repeatFrom is the day it was set for, so one on the 31st doesn't drift to the 28th. With recurrence
 * 'days', repeatDays lists the days of the week it rings on (0 is Sunday).
 */
export const isReminder = (row) => row?.kind === 'reminder';

export const REPEAT_OPTIONS = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Every day' },
  { value: 'days', label: 'Select days' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
];
export const WEEKDAYS = [1, 2, 3, 4, 5];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Every day", "Monday to Friday", "Mon, Wed, Fri" */
export function repeatLabel({ recurrence, repeatDays = [] }) {
  if (recurrence !== 'days') return REPEAT_OPTIONS.find((o) => o.value === recurrence)?.label ?? '';
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => repeatDays.includes(d));
  if (days.length === 7) return 'Every day';
  if (days.join() === WEEKDAYS.join()) return 'Monday to Friday';
  return days.map((d) => DAY_NAMES[d]).join(', ');
}
export const repeats = (row) => !!row.recurrence && row.recurrence !== 'none';

const STEP = { daily: addDays, days: addDays, weekly: addWeeks, monthly: addMonths };
const MAX_STEPS = 20000;

export const ringsAt = (row) => atTime(row.dueDate, row.dueTime);

/** The first day a repeating reminder rings later than `after`; null for one that doesn't repeat. */
export function nextRing(row, after) {
  const step = STEP[row.recurrence];
  if (!step || (row.recurrence === 'days' && !row.repeatDays?.length)) return null;
  const base = fromDayKey(row.repeatFrom || row.dueDate);
  for (let n = 0; n < MAX_STEPS; n += 1) {
    const day = step(base, n);
    if (row.recurrence === 'days' && !row.repeatDays.includes(getDay(day))) continue;
    const key = toDayKey(day);
    if (atTime(key, row.dueTime) > after) return key;
  }
  return null;
}

/** The days a repeating reminder rings after the one it is set to now, up to `until`. */
export function laterRings(row, now, until, max = 14) {
  const days = [];
  let after = new Date(Math.max(ringsAt(row).getTime(), now.getTime()));
  while (days.length < max) {
    const key = nextRing(row, after);
    if (!key || atTime(key, row.dueTime).getTime() > until) break;
    days.push(key);
    after = atTime(key, row.dueTime);
  }
  return days;
}

/** The day a new or changed reminder first rings. A repeating one whose time has gone starts with its next time. */
export function firstRing(draft, now = new Date()) {
  if (STEP[draft.recurrence]) return nextRing(draft, now);
  return ringsAt(draft) > now ? draft.dueDate : null;
}

/** The day a time of day comes round next: today, or tomorrow once it has passed. */
export function dayFor(dueTime, now = new Date()) {
  const today = toDayKey(now);
  return atTime(today, dueTime) > now ? today : addDaysKey(today, 1);
}

/** The latest day a repeating reminder should have rung on since the one it is set to, or null. */
export function missedUntil(row, now) {
  if (!isReminder(row) || !repeats(row) || row.status === 'done' || row.deletedAt) return null;
  let latest = null;
  let day = nextRing(row, ringsAt(row));
  while (day && atTime(day, row.dueTime) <= now) {
    latest = day;
    day = nextRing(row, atTime(day, row.dueTime));
  }
  return latest;
}

/** "9:00 AM · Every day", shown with the alarm. */
export const ringLine = (row) => [formatTime(row.dueTime), repeats(row) && repeatLabel(row)].filter(Boolean).join(' · ');

/** "2 hours 5 minutes" until a moment; its two largest units. */
export function timeUntil(at, now) {
  const total = Math.max(1, Math.ceil((at - now) / 60000));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  return [days && plural(days, 'day'), hours && plural(hours, 'hour'), !days && minutes && plural(minutes, 'minute')].filter(Boolean).join(' ');
}
