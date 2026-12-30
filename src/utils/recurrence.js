import { addDays, addMonths, addWeeks, addYears } from 'date-fns';
import { fromDayKey, toDayKey } from './date';

export const RECURRENCE_OPTIONS = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
];

const STEP = { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears };

/**
 * The next due date of a repeating task after it is completed: one interval after
 * the current due date, skipping forward past any days already gone.
 * Steps are always counted from the original date so monthly tasks on the 31st
 * do not drift to the 28th.
 */
export function nextOccurrence(dueDate, recurrence, todayKey) {
  const step = STEP[recurrence];
  if (!step || !dueDate) return null;
  const base = fromDayKey(dueDate);
  for (let n = 1; n < 10000; n += 1) {
    const key = toDayKey(step(base, n));
    if (key >= todayKey) return key;
  }
  return null;
}

export const recurrenceLabel = (value) => RECURRENCE_OPTIONS.find((o) => o.value === value)?.label ?? '';
