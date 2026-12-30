import { db } from '../db/database';
import { isDayKey, isTimeString } from '../utils/date';
import { REMIND_TIME, RENEWAL_KINDS, isRemindDays, reminderText, remindersToCome, renewalTitle } from '../utils/renewals';
import { ValidationError } from '../utils/validation';
import { createNote, restoreNote, softDeleteNote, updateNote } from './noteService';
import { saveReminder } from './reminderService';
import { purgeTask } from './taskService';

/*
 * Renewals (passports, visas, insurance, subscriptions) are notes of kind 'renewal' with their details in `renewal`,
 * so they sync like tickets do. Each reminder before the date is a reminder of its own in the tasks table, with
 * `renewal` (the note's id) and `before` (how many days before the date it rings).
 */

function clean(draft) {
  const r = {
    kind: RENEWAL_KINDS.some((k) => k.value === draft.kind) ? draft.kind : 'other',
    name: String(draft.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100),
    date: draft.date,
    remind: [...new Set(draft.remind || [])].filter(isRemindDays).sort((a, b) => b - a).slice(0, 10),
    time: draft.time ?? REMIND_TIME,
  };
  const errors = {};
  if (!isDayKey(r.date)) errors.date = 'Pick the date.';
  if (!isTimeString(r.time)) errors.time = 'Pick a time.';
  if (r.kind === 'other' && !r.name) errors.name = 'Say what it is.';
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return r;
}

/** Makes the reminders match the renewal. One already answered for the same date is left alone; the rest go for good. */
async function syncReminders(note) {
  const r = note.renewal;
  const title = reminderText(r);
  const left = new Map(remindersToCome(r).map((x) => [x.before, x.date]));
  for (const row of await db.tasks.filter((t) => t.renewal === note.id).toArray()) {
    const date = left.get(row.before);
    const same = !row.deletedAt && row.dueDate === date && row.dueTime === r.time && row.title === title;
    if (!date || row.deletedAt) await purgeTask(row.id);
    else if (same) left.delete(row.before);
    else {
      await saveReminder(row.id, { title, dueDate: date, dueTime: r.time, recurrence: 'none', alarm: false });
      left.delete(row.before);
    }
  }
  for (const [before, dueDate] of left) {
    await saveReminder(null, { title, dueDate, dueTime: r.time, recurrence: 'none', alarm: false }, { renewal: note.id, before });
  }
  return note;
}

/** Adds a renewal (no id) or changes one. draft is { kind, name, date, remind, time }. */
export async function saveRenewal(id, draft) {
  const renewal = clean(draft);
  const title = renewalTitle(renewal);
  if (!id) return syncReminders(await createNote({ title, kind: 'renewal', extra: { renewal } }));
  const existing = await db.notes.get(id);
  if (existing?.kind !== 'renewal' || existing.deletedAt) throw new Error('This renewal no longer exists.');
  return syncReminders(await updateNote(id, { title, renewal }));
}

/** Moves a renewal to the trash. Its reminders go, and are made again when it is restored. */
export async function deleteRenewal(id) {
  await softDeleteNote(id);
  for (const row of await db.tasks.filter((t) => t.renewal === id).toArray()) await purgeTask(row.id);
}

export async function restoreRenewal(id) {
  await restoreNote(id);
  await syncReminders(await db.notes.get(id));
}
