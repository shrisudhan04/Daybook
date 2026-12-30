import { addMonths, addWeeks, addYears, differenceInCalendarDays, format } from 'date-fns';
import { addDaysKey, fromDayKey, toDayKey } from './date';
import { plural } from './cx';

/**
 * Bills: { name, amount, currency, date, from, repeat, remind, time, closed, paid }. `date` is the one to pay now;
 * `from` is the date the repeats are counted from, so a bill of the 31st stays on the last day of shorter months only.
 * `amount` is null when it differs each time. `paid` lists the payments: [{ id, date, amount, currency, at }].
 */
export const BILL_REPEATS = [
  { value: 'none', label: 'Only once' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'quarterly', label: 'Every 3 months' },
  { value: 'halfyearly', label: 'Every 6 months' },
  { value: 'yearly', label: 'Every year' },
];
export const BILL_REMINDERS = [
  { value: 'none', label: 'No reminder' },
  { value: '0', label: 'On the day' },
  { value: '1', label: '1 day before' },
  { value: '2', label: '2 days before' },
  { value: '3', label: '3 days before' },
  { value: '7', label: '1 week before' },
];
export const BILL_CURRENCIES = ['AED', 'INR', 'USD', 'EUR', 'GBP'];
export const MAX_AMOUNT = 1e9;

const STEP = {
  weekly: addWeeks,
  monthly: addMonths,
  quarterly: (d, n) => addMonths(d, 3 * n),
  halfyearly: (d, n) => addMonths(d, 6 * n),
  yearly: addYears,
};

/** The due date after this one, counted from the bill's first date; null for a bill that is paid once. One you missed is still owed, so none is skipped. */
export function dateAfter(bill, date = bill.date) {
  const step = STEP[bill.repeat];
  if (!step) return null;
  const from = fromDayKey(bill.from || bill.date);
  for (let n = 1; n < 10000; n += 1) {
    const key = toDayKey(step(from, n));
    if (key > date) return key;
  }
  return null;
}

/** The bill once what is due now has been paid: on to its next date, or closed. */
export function paidUp(bill) {
  const date = dateAfter(bill);
  return date ? { ...bill, date } : { ...bill, closed: true };
}

export const repeatText = (bill) => (bill.repeat === 'none' ? '' : (BILL_REPEATS.find((r) => r.value === bill.repeat)?.label || '').toLowerCase());

/** "₹1,200" or "AED 99.50" */
export const money = (amount, currency) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(amount).replace(/\u00a0/g, ' ');

/** The currency a first bill starts with, from where the device's clock is set. */
export function localCurrency(zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '') {
  if (/Dubai/.test(zone)) return 'AED';
  if (/Kolkata|Calcutta/.test(zone)) return 'INR';
  if (/London/.test(zone)) return 'GBP';
  return /^Europe/.test(zone) ? 'EUR' : 'USD';
}

export const billDay = (key) => format(fromDayKey(key), 'MMM d');

/** What its reminder says. The date, not the days left, so it is still true when read late. */
export const billReminder = (b) => `${b.name}${b.amount === null ? '' : `, ${money(b.amount, b.currency)}`}, is due on ${billDay(b.date)}`;

/** The day its reminder rings, or null for none. */
export const billRemindDay = (b) => (b.closed || b.remind === 'none' ? null : addDaysKey(b.date, -Number(b.remind)));

export const dueIn = (b, todayKey) => differenceInCalendarDays(fromDayKey(b.date), fromDayKey(todayKey));
export function dueLabel(days) {
  if (days < 0) return `${plural(-days, 'day')} late`;
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}
export const dueTone = (days) => (days < 0 ? 'red' : days <= 3 ? 'amber' : 'blue');

const add = (totals, currency, amount) => totals.set(currency, (totals.get(currency) || 0) + amount);

/**
 * This month: what is still to pay up to its last day (with what is late from before), and what was paid in it, each
 * as a Map of currency → amount. `unknown` counts bills to pay whose amount isn't known yet.
 */
export function monthTotals(bills, todayKey) {
  const month = todayKey.slice(0, 7);
  const left = new Map();
  const paid = new Map();
  let unknown = 0;
  for (const b of bills) {
    for (let date = b.closed ? null : b.date; date && date.slice(0, 7) <= month; date = dateAfter(b, date)) {
      if (b.amount === null) unknown += 1;
      else add(left, b.currency, b.amount);
    }
    for (const p of b.paid || []) if (p.amount !== null && toDayKey(new Date(p.at)).startsWith(month)) add(paid, p.currency, p.amount);
  }
  return { left, paid, unknown };
}
export const sumText = (totals) => [...totals].map(([currency, amount]) => money(amount, currency)).join(' + ');

/** Every payment, the latest first: [{ note, payment }]. */
export const payments = (notes) =>
  notes.flatMap((note) => (note.bill.paid || []).map((payment) => ({ note, payment }))).sort((a, b) => b.payment.at.localeCompare(a.payment.at));

/** The same bill changed on two devices: the later change wins, but a payment marked on either one counts. */
export function mergeBill(winner, loser) {
  const paid = [...(winner.bill?.paid || [])];
  for (const p of loser.bill?.paid || []) if (!paid.some((x) => x.id === p.id || x.date === p.date)) paid.push(p);
  let bill = { ...winner.bill, paid: paid.sort((a, b) => a.at.localeCompare(b.at)) };
  while (!bill.closed && paid.some((p) => p.date === bill.date)) bill = paidUp(bill);
  return { ...winner, bill };
}
