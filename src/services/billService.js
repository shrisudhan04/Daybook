import { db } from '../db/database';
import { newId } from '../utils/cx';
import { atTime, isDayKey, isTimeString } from '../utils/date';
import { BILL_CURRENCIES, BILL_REMINDERS, BILL_REPEATS, MAX_AMOUNT, billRemindDay, billReminder, paidUp } from '../utils/bills';
import { ValidationError } from '../utils/validation';
import { createNote, restoreNote, softDeleteNote, updateNote } from './noteService';
import { saveReminder } from './reminderService';
import { purgeTask } from './taskService';

/*
 * Bills are notes of kind 'bill' with their details in `bill` (utils/bills.js), so they sync like tickets and renewals
 * do. The reminder of the one due now is a reminder of its own in the tasks table, with `bill` (the note's id).
 */
const KEPT_PAYMENTS = 200;

/** A typed amount as a number, null when left empty, undefined when it isn't one. */
export function readAmount(value) {
  const text = String(value ?? '').replace(/[,\s]/g, '');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : undefined;
}

const oneOf = (list, value, other) => (list.some((o) => (o.value ?? o) === value) ? value : other);

function clean(draft) {
  const b = {
    name: String(draft.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100),
    amount: readAmount(draft.amount),
    currency: oneOf(BILL_CURRENCIES, draft.currency, 'USD'),
    date: draft.date,
    repeat: oneOf(BILL_REPEATS, draft.repeat, 'none'),
    remind: oneOf(BILL_REMINDERS, draft.remind, 'none'),
    time: draft.time || '09:00',
  };
  const errors = {};
  if (!b.name) errors.name = 'Say what the bill is for.';
  if (b.amount === undefined) errors.amount = 'Write a number.';
  if (!isDayKey(b.date)) errors.date = 'Pick the date.';
  if (!isTimeString(b.time)) errors.time = 'Pick a time.';
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return b;
}

/** Makes the reminder match the bill. One that already rang for this date stays as it was answered. */
async function syncReminder(note) {
  const b = note.bill;
  const day = billRemindDay(b);
  const draft = { title: billReminder(b), dueDate: day, dueTime: b.time, recurrence: 'none', alarm: false };
  let ahead = !!day && atTime(day, b.time) > new Date();
  for (const row of await db.tasks.filter((t) => t.bill === note.id).toArray()) {
    if (day && !row.deletedAt && row.dueDate === day && row.dueTime === b.time && row.title === draft.title) ahead = false;
    else if (!ahead || row.deletedAt) await purgeTask(row.id);
    else {
      await saveReminder(row.id, draft);
      ahead = false;
    }
  }
  if (ahead) await saveReminder(null, draft, { bill: note.id });
  return note;
}

/** Changes a bill as it is now, so two quick changes don't undo each other. */
async function change(id, fn) {
  const note = await db.transaction('rw', db.notes, db.activity, async () => {
    const existing = await db.notes.get(id);
    if (existing?.kind !== 'bill' || existing.deletedAt) throw new Error('This bill no longer exists.');
    const bill = fn(existing.bill);
    return updateNote(id, { title: bill.name, bill });
  });
  return syncReminder(note);
}

/** Adds a bill (no id) or changes one. draft is { name, amount, currency, date, repeat, remind, time }. */
export async function saveBill(id, draft) {
  const b = clean(draft);
  if (!id) return syncReminder(await createNote({ title: b.name, kind: 'bill', extra: { bill: { ...b, from: b.date, paid: [] } } }));
  return change(id, (old) => {
    // Another date starts the repeats from there; it also opens a bill that was closed.
    const moved = b.date !== old.date;
    const reopened = moved || b.repeat !== old.repeat;
    const next = { ...old, ...b, from: moved ? b.date : old.from, closed: reopened ? false : !!old.closed };
    // Set to repeat after it was paid: the date it had is paid, so the next one is due.
    return !moved && old.closed && !next.closed ? paidUp(next) : next;
  });
}

/** Marks what is due now as paid, with what it cost, and goes on to the next date. Gives { note, payment }. */
export async function payBill(id, amount, due) {
  let payment;
  const note = await change(id, (b) => {
    // Pressed twice, or already marked on another device: the next one isn't paid with it.
    if (b.closed || (due && b.date !== due)) throw new Error('This one is already marked as paid.');
    payment = { id: newId(), date: b.date, amount: amount === undefined ? b.amount : amount, currency: b.currency, at: new Date().toISOString() };
    return { ...paidUp(b), paid: [...(b.paid || []), payment].slice(-KEPT_PAYMENTS) };
  });
  return { note, payment };
}

/** Takes the bill's last payment back: its date is due again. */
export function unpayBill(id, paymentId) {
  return change(id, (b) => {
    const last = b.paid?.at(-1);
    if (!last || last.id !== paymentId) throw new Error('Only the last payment can be taken back.');
    return { ...b, date: last.date, closed: false, paid: b.paid.slice(0, -1) };
  });
}

/** Moves a bill to the trash. Its reminder goes, and is made again when it is restored. */
export async function deleteBill(id) {
  await softDeleteNote(id);
  for (const row of await db.tasks.filter((t) => t.bill === id).toArray()) await purgeTask(row.id);
}

export async function restoreBill(id) {
  await restoreNote(id);
  await syncReminder(await db.notes.get(id));
}
