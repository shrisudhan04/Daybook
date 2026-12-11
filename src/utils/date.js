import { addDays, differenceInCalendarDays, format, isValid } from 'date-fns';

/** Days are stored as local "yyyy-MM-dd" keys so they never shift with time zones. */
export const toDayKey = (date = new Date()) => format(date, 'yyyy-MM-dd');

export function fromDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const isDayKey = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(fromDayKey(value));

export const isTimeString = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function atTime(dayKey, time) {
  const date = fromDayKey(dayKey);
  if (time) {
    const [h, m] = time.split(':').map(Number);
    date.setHours(h, m, 0, 0);
  }
  return date;
}

export function endOfDayKey(dayKey) {
  const date = fromDayKey(dayKey);
  date.setHours(23, 59, 59, 999);
  return date;
}

export const addDaysKey = (key, amount) => toDayKey(addDays(fromDayKey(key), amount));

export const formatTime = (time) => (time ? format(atTime('2000-01-01', time), 'h:mm a') : '');

export function relativeDay(key, todayKey) {
  const diff = differenceInCalendarDays(fromDayKey(key), fromDayKey(todayKey));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const date = fromDayKey(key);
  if (diff > 1 && diff < 7) return format(date, 'EEEE');
  const sameYear = date.getFullYear() === fromDayKey(todayKey).getFullYear();
  return format(date, sameYear ? 'EEE, MMM d' : 'MMM d, yyyy');
}

export function formatDue(task, todayKey) {
  if (!task.dueDate) return '';
  const day = relativeDay(task.dueDate, todayKey);
  return task.dueTime ? `${day}, ${formatTime(task.dueTime)}` : day;
}

export function formatMoment(date, todayKey) {
  const day = relativeDay(toDayKey(date), todayKey);
  return `${day}, ${format(date, 'h:mm a')}`;
}

export function greetingFor(date) {
  const h = date.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Value for <input type="datetime-local">. */
export const toLocalInput = (date) => format(date, "yyyy-MM-dd'T'HH:mm");

export const fullDate = (key) => format(fromDayKey(key), 'EEEE, MMMM d, yyyy');

/** relativeDay for use mid-sentence: "today", "tomorrow", but "Monday" and "Dec 14" keep their capitals. */
export function relativeDayInline(key, todayKey) {
  const label = relativeDay(key, todayKey);
  return ['Today', 'Tomorrow', 'Yesterday'].includes(label) ? label.toLowerCase() : label;
}
