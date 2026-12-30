import { differenceInCalendarDays, format } from 'date-fns';
import { addDaysKey, atTime, fromDayKey } from './date';
import { plural } from './cx';

/** Things that expire or renew: { kind, name, date, remind, time }. `remind` lists how many days before `date` to be reminded, at `time`. */
export const RENEWAL_KINDS = [
  { value: 'passport', label: 'Passport', tone: 'blue' },
  { value: 'visa', label: 'Visa', tone: 'purple' },
  { value: 'insurance', label: 'Insurance', tone: 'green' },
  { value: 'subscription', label: 'Subscription', tone: 'orange' },
  { value: 'other', label: 'Something else', tone: 'teal' },
];
export const REMIND_DAYS = [60, 30, 7];
export const REMIND_TIME = '09:00';
export const MAX_REMIND_DAYS = 366;
export const isRemindDays = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_REMIND_DAYS;

export const renewalKind = (kind) => RENEWAL_KINDS.find((k) => k.value === kind) || RENEWAL_KINDS[RENEWAL_KINDS.length - 1];
export const renewalTitle = (r) => r.name || renewalKind(r.kind).label;
export const shortDate = (key) => format(fromDayKey(key), 'MMM d, yyyy');

/** What its reminders say. The date, not the days left, so it is still true when read late. */
export function reminderText(r) {
  const verb = r.kind === 'subscription' ? 'renews' : 'expires';
  const what = r.kind === 'other' ? r.name : [renewalKind(r.kind).label, r.name && `(${r.name})`].filter(Boolean).join(' ');
  return `${what} ${verb} on ${shortDate(r.date)}`;
}

/** The reminders still to come: [{ before, date }], the soonest first. */
export const remindersToCome = (r, now = new Date()) =>
  [...(r.remind || [])]
    .sort((a, b) => b - a)
    .map((before) => ({ before, date: addDaysKey(r.date, -before) }))
    .filter(({ date }) => atTime(date, r.time || REMIND_TIME) > now);

export const daysLeft = (r, todayKey) => differenceInCalendarDays(fromDayKey(r.date), fromDayKey(todayKey));

export function leftLabel(days) {
  if (days === 0) return 'Today';
  return days < 0 ? 'Expired' : `${plural(days, 'day')} left`;
}

/** Red in the last week and once expired, amber in the last 30 days, blue in the last 60, then green. */
export function leftTone(days) {
  if (days <= 7) return 'red';
  if (days <= 30) return 'amber';
  return days <= 60 ? 'blue' : 'green';
}
