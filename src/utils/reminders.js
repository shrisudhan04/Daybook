import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, differenceInCalendarMonths, getDay } from 'date-fns';
import { addDaysKey, atTime, formatTime, fromDayKey, toDayKey } from './date';
import { plural } from './cx';

/**
 * Reminders of their own (the Reminders page) are kept in the tasks table with kind 'reminder', so they
 * sync, ring and snooze the way a task's reminder does. They never show up among the tasks. A repeating
 * one stays a single row: dueDate and dueTime are the time it rings next (or is ringing for now), and
 * repeatFrom is the day it was set for, so one on the 31st (or on 29 February) doesn't drift to the 28th. With recurrence
 * 'days', repeatDays lists the days of the week it rings on (0 is Sunday).
 */
export const isReminder = (row) => row?.kind === 'reminder';

export const REPEAT_OPTIONS = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Every day' },
  { value: 'days', label: 'Select days' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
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

const STEP = { daily: addDays, days: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears };
const MAX_STEPS = 20000;

/** How many minutes before its time it rings: a draft's own choice, or what was saved with the reminder. */
export const leadMinutes = (row) => Number(row.offsetMin ?? row.reminder?.offsetMin) || 0;
/** The moment it rings for the time it has on `day`. */
export const ringOn = (row, day) => new Date(atTime(day, row.dueTime).getTime() - leadMinutes(row) * 60000);
export const ringsAt = (row) => ringOn(row, row.dueDate);

export const BEFORE_CHOICES = [
  { value: '0', label: 'At the time' },
  { value: '5', label: '5 minutes before' },
  { value: '10', label: '10 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '1440', label: '1 day before' },
  { value: '10080', label: '1 week before' },
  { value: 'own', label: 'Choose how long' },
];
export const BEFORE_UNITS = [
  { value: '1', label: 'minutes', one: 'minute' },
  { value: '60', label: 'hours', one: 'hour' },
  { value: '1440', label: 'days', one: 'day' },
  { value: '10080', label: 'weeks', one: 'week' },
];
/** The most minutes before: a year. */
export const MAX_LEAD = 366 * 1440;

/** Minutes as a number and the largest unit they fit in: 120 is 2 hours. */
export function splitLead(minutes) {
  const unit = [...BEFORE_UNITS].reverse().find((u) => minutes && minutes % Number(u.value) === 0) || BEFORE_UNITS[0];
  return { count: minutes / Number(unit.value), unit: unit.value };
}
/** "30 minutes", "1 day" */
export function leadLabel(minutes) {
  const { count, unit } = splitLead(minutes);
  return plural(count, BEFORE_UNITS.find((u) => u.value === unit).one);
}

/** The first day whose ring comes later than `after`; null for one that doesn't repeat. */
export function nextRing(row, after) {
  const step = STEP[row.recurrence];
  if (!step || (row.recurrence === 'days' && !row.repeatDays?.length)) return null;
  const base = fromDayKey(row.repeatFrom || row.dueDate);
  for (let n = 0; n < MAX_STEPS; n += 1) {
    const day = step(base, n);
    if (row.recurrence === 'days' && !row.repeatDays.includes(getDay(day))) continue;
    const key = toDayKey(day);
    if (ringOn(row, key) > after) return key;
  }
  return null;
}

/** The days a repeating reminder rings after the one it is set to now, up to `until`. */
export function laterRings(row, now, until, max = 14) {
  const days = [];
  let after = new Date(Math.max(ringsAt(row).getTime(), now.getTime()));
  while (days.length < max) {
    const key = nextRing(row, after);
    if (!key || ringOn(row, key).getTime() > until) break;
    days.push(key);
    after = ringOn(row, key);
  }
  return days;
}

// How many steps lie between two days, never too many, so a far month doesn't count its way there.
const STEPS_TO = {
  daily: differenceInCalendarDays,
  days: differenceInCalendarDays,
  weekly: (to, from) => Math.floor(differenceInCalendarDays(to, from) / 7),
  monthly: (to, from) => differenceInCalendarMonths(to, from) - 1,
  yearly: (to, from) => to.getFullYear() - from.getFullYear() - 1,
};

/** The days a repeating reminder rings after the one it is set to now, from `from` to `to` (both included), for the Calendar. */
export function repeatDaysIn(row, from, to) {
  const step = STEP[row.recurrence];
  if (!step) return [];
  const base = fromDayKey(row.repeatFrom || row.dueDate);
  const days = [];
  for (let n = Math.max(0, STEPS_TO[row.recurrence](fromDayKey(from), base)); ; n += 1) {
    const day = step(base, n);
    const key = toDayKey(day);
    if (key > to) return days;
    if (key < from || key <= row.dueDate) continue;
    if (row.recurrence === 'days' && !row.repeatDays?.includes(getDay(day))) continue;
    days.push(key);
  }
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
  while (day && ringOn(row, day) <= now) {
    latest = day;
    day = nextRing(row, ringOn(row, day));
  }
  return latest;
}

/** "9:00 AM · Every day", shown with the alarm; "9:00 AM, in 30 minutes" when it rings before its time. */
export const ringLine = (row) => [`${formatTime(row.dueTime)}${leadMinutes(row) ? `, in ${leadLabel(leadMinutes(row))}` : ''}`, repeats(row) && repeatLabel(row)].filter(Boolean).join(' · ');

/** "2 hours 5 minutes" until a moment; its two largest units. */
export function timeUntil(at, now) {
  const total = Math.max(1, Math.ceil((at - now) / 60000));
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  return [days && plural(days, 'day'), hours && plural(hours, 'hour'), !days && minutes && plural(minutes, 'minute')].filter(Boolean).join(' ');
}
