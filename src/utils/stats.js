import {
  addDays, addMonths, addWeeks, format, startOfDay, startOfMonth, startOfWeek, subDays, subMonths, subWeeks,
} from 'date-fns';
import { addDaysKey, toDayKey } from './date';
import { completedDay, isOpen, planDay } from './taskLogic';

export const RANGES = {
  day: { count: 14, label: 'Last 14 days' },
  week: { count: 12, label: 'Last 12 weeks' },
  month: { count: 12, label: 'Last 12 months' },
};

export function buildBuckets(range, now, weekStartsOn = 1) {
  const buckets = [];
  for (let i = RANGES[range].count - 1; i >= 0; i -= 1) {
    let start;
    let end;
    let label;
    let long;
    if (range === 'day') {
      start = subDays(startOfDay(now), i);
      end = addDays(start, 1);
      label = format(start, 'd');
      long = format(start, 'EEEE, MMM d');
    } else if (range === 'week') {
      start = subWeeks(startOfWeek(now, { weekStartsOn }), i);
      end = addWeeks(start, 1);
      label = format(start, 'MMM d');
      long = `Week of ${format(start, 'MMM d')}`;
    } else {
      start = subMonths(startOfMonth(now), i);
      end = addMonths(start, 1);
      label = format(start, 'MMM');
      long = format(start, 'MMMM yyyy');
    }
    buckets.push({ startKey: toDayKey(start), endKey: toDayKey(end), label, long, completed: 0, pending: 0, finished: 0 });
  }
  return buckets;
}

/**
 * Per period: tasks planned for it that are done vs still open, and how many
 * tasks were actually finished during it (whenever they were planned).
 */
export function productivity(tasks, range, now, weekStartsOn = 1) {
  const buckets = buildBuckets(range, now, weekStartsOn);
  const find = (key) => buckets.find((b) => key >= b.startKey && key < b.endKey);
  for (const task of tasks) {
    const planned = find(planDay(task));
    if (planned) {
      if (isOpen(task)) planned.pending += 1;
      else planned.completed += 1;
    }
    const done = completedDay(task);
    const finished = done && find(done);
    if (finished) finished.finished += 1;
  }
  return buckets;
}

/** Consecutive days, ending today (or yesterday if nothing is done yet today), with a completion. */
export function streak(tasks, todayKey) {
  const days = new Set(tasks.map(completedDay).filter(Boolean));
  let day = days.has(todayKey) ? todayKey : addDaysKey(todayKey, -1);
  let count = 0;
  while (days.has(day)) {
    count += 1;
    day = addDaysKey(day, -1);
  }
  return count;
}

export function completedByCategory(tasks, startKey, endKey) {
  const counts = new Map();
  for (const task of tasks) {
    const day = completedDay(task);
    if (!day || day < startKey || day >= endKey) continue;
    const key = task.category || 'No category';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}
