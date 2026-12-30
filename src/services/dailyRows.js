/** The daily run of logs: adds the rows that repeat today, and sets one reminder for rows that wait too long. */
import { db } from '../db/database';
import { newId, plural } from '../utils/cx';
import { atTime, toDayKey } from '../utils/date';
import { repeatName, waitingSince, waitingTooLong, withRepeats } from '../utils/logRules';
import { subjectColumn } from '../utils/rowTools';
import { cellText, liveRows, tidy } from '../utils/tables';
import { LIMITS } from '../utils/validation';
import { editTable } from './moduleService';
import { updateNote } from './noteService';
import { saveReminder } from './reminderService';

const two = (n) => String(n).padStart(2, '0');

/** When the reminder rings: nine in the morning, or in a few minutes once that has passed. */
function ringAt(now) {
  const day = toDayKey(now);
  if (atTime(day, '09:00') > now) return { dueDate: day, dueTime: '09:00' };
  const soon = new Date(now.getTime() + 2 * 60000);
  return { dueDate: toDayKey(soon), dueTime: `${two(soon.getHours())}:${two(soon.getMinutes())}` };
}

/** One table's day. Gives how many rows were added, and how many waits a reminder was set for. */
export async function runTableDay(id, now = new Date()) {
  const day = toDayKey(now);
  let note = await db.notes.get(id);
  if (note?.kind !== 'table' || note.deletedAt || !note.table) return { added: 0, told: 0 };
  let added = 0;
  if (note.repeats?.length && withRepeats(note.table, note.repeats, day, now.toISOString()) !== note.table) {
    await editTable(id, (t) => {
      const next = withRepeats(t, note.repeats, day, now.toISOString());
      added = next.rows.length - t.rows.length;
      return next;
    });
    note = await db.notes.get(id);
  }
  const late = waitingTooLong(note.table, note.waitDays, day);
  const rows = liveRows(note.table).filter((r) => late.has(r.id));
  const told = note.waitTold || {};
  const fresh = rows.filter((r) => told[r.id] !== waitingSince(note.table, r));
  if (!fresh.length) return { added, told: 0 };
  const subject = subjectColumn(note.table);
  const names = fresh.map((r) => tidy(subject ? cellText(subject, r.cells[subject.id]) : '')).filter(Boolean);
  const title = `${plural(fresh.length, 'row')} waiting too long in ${note.title}${names.length ? `: ${names.join(', ')}` : ''}`;
  // One a day for a table, whichever device gets there first.
  const reminderId = `waiting-${id}-${day}`;
  if (!(await db.tasks.get(reminderId))) {
    await saveReminder(null, { title: title.length > LIMITS.taskTitle ? `${title.slice(0, LIMITS.taskTitle - 1)}…` : title, ...ringAt(now) }, { id: reminderId });
  }
  await updateNote(id, { waitTold: Object.fromEntries(rows.map((r) => [r.id, waitingSince(note.table, r)])) });
  return { added, told: fresh.length };
}

/** Every table that has something to do each day. */
export async function runDay(now = new Date()) {
  const tables = await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt && (n.repeats?.length > 0 || n.waitDays > 0)).toArray();
  const done = [];
  for (const t of tables) {
    const module = await db.notes.get(t.moduleId);
    if (!module || module.deletedAt) continue;
    const result = await runTableDay(t.id, now);
    if (result.added || result.told) done.push({ title: t.title, ...result });
  }
  return done;
}

/** Adds a repeating row, or changes the one with its id, and adds today's row when it repeats today. */
export async function saveRepeat(tableId, { id = newId(), cells, days }) {
  const note = await db.notes.get(tableId);
  if (!days.length) throw new Error('Pick at least one day.');
  if (repeatName(note.table, { cells }) === 'Row') throw new Error('Write what the row should say.');
  const repeat = { id, cells, days: [...days].sort() };
  const list = note.repeats || [];
  await updateNote(tableId, { repeats: list.some((r) => r.id === id) ? list.map((r) => (r.id === id ? repeat : r)) : [...list, repeat] });
  return runTableDay(tableId);
}

export async function removeRepeat(tableId, id) {
  const note = await db.notes.get(tableId);
  return updateNote(tableId, { repeats: (note.repeats || []).filter((r) => r.id !== id) });
}

/** How many days a row may wait before it is marked; 0 turns it off. */
export async function setWaitDays(tableId, days) {
  await updateNote(tableId, { waitDays: days, ...(days ? {} : { waitTold: {} }) });
  return runTableDay(tableId);
}
