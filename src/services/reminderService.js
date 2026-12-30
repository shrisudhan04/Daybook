import { db } from '../db/database';
import { newId } from '../utils/cx';
import { addDaysKey, atTime, isDayKey, isTimeString } from '../utils/date';
import { dayFor, firstRing, isReminder, leadMinutes, MAX_LEAD, missedUntil, nextRing, repeats, ringOn, ringsAt } from '../utils/reminders';
import { LIMITS, ValidationError } from '../utils/validation';

const nowIso = () => new Date().toISOString();

// Snoozing and "already shown" belong to one time it rang, so every new time starts clean.
const ring = (alarm, offsetMin = 0) => ({ mode: 'offset', offsetMin, ...(alarm ? { alarm: true } : {}) });

export function validateReminder(draft, now = new Date()) {
  const errors = {};
  const title = (draft.title || '').trim();
  if (!title) errors.title = 'Say what to remind you of.';
  else if (title.length > LIMITS.taskTitle) errors.title = `Keep it under ${LIMITS.taskTitle} characters.`;
  if (!isTimeString(draft.dueTime)) errors.dueTime = 'Pick a time.';
  if (!isDayKey(draft.dueDate)) errors.dueDate = 'Pick a date.';
  if (draft.recurrence === 'days' && !draft.repeatDays?.length) errors.repeatDays = 'Pick at least one day.';
  const lead = Number(draft.offsetMin ?? 0);
  if (!Number.isInteger(lead) || lead < 0 || lead > MAX_LEAD) errors.offsetMin = 'Pick a whole number, up to a year.';
  else if (!Object.keys(errors).some((k) => k !== 'title') && !firstRing(draft, now)) {
    if (atTime(draft.dueDate, draft.dueTime) > now) errors.offsetMin = 'That long before has already passed.';
    else errors.dueTime = 'This time has already passed.';
  }
  return errors;
}

/** Adds a reminder (no id) or changes one. draft is { title, dueDate, dueTime, recurrence, repeatDays, alarm, offsetMin }: offsetMin is how many minutes before its time it rings. Saving also switches it on. `extra` is kept with a new one: what it is about, as { tableRow: { table, row } }. */
export async function saveReminder(id, draft, extra = {}) {
  const errors = validateReminder(draft);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  const now = nowIso();
  const fields = {
    title: draft.title.trim(),
    dueTime: draft.dueTime,
    recurrence: draft.recurrence || 'none',
    repeatDays: draft.recurrence === 'days' ? draft.repeatDays : [],
    repeatFrom: draft.dueDate,
    dueDate: firstRing({ ...draft, repeatFrom: draft.dueDate }),
    reminder: ring(draft.alarm, leadMinutes(draft)),
    status: 'open',
    completedAt: null,
    updatedAt: now,
  };
  return db.transaction('rw', db.tasks, async () => {
    if (!id) {
      const row = {
        id: newId(),
        kind: 'reminder',
        description: '',
        priority: 'medium',
        category: null,
        subtasks: [],
        createdAt: now,
        deletedAt: null,
        seriesId: null,
        spawnedNextId: null,
        carriedOver: false,
        deadlineNotifiedFor: null,
        ...extra,
        ...fields,
      };
      await db.tasks.add(row);
      return row;
    }
    const existing = await db.tasks.get(id);
    if (!isReminder(existing)) throw new Error('This reminder no longer exists.');
    await db.tasks.update(id, fields);
    return { ...existing, ...fields };
  });
}

const goTo = (row, dueDate) =>
  db.tasks.update(row.id, { dueDate, reminder: ring(row.reminder?.alarm, leadMinutes(row)), status: 'open', completedAt: null, updatedAt: nowIso() });

const switchOff = (id) => {
  const now = nowIso();
  return db.tasks.update(id, { status: 'done', completedAt: now, updatedAt: now });
};

/**
 * Done, pressed at `at`: a repeating reminder moves on to its next time; one that rings once is switched
 * off. Done can arrive late (Android keeps it until Onedesk runs), and then leaves a newer time alone.
 */
export async function finishReminder(row, at = new Date()) {
  if (ringsAt(row) > at) return;
  if (repeats(row)) await goTo(row, nextRing(row, at));
  else await switchOff(row.id);
}

/** The switch on the Reminders page. Switched on again, it rings the next time its time comes round (or on `day`). */
export async function setReminderOn(id, on, day = null) {
  return db.transaction('rw', db.tasks, async () => {
    const row = await db.tasks.get(id);
    if (!isReminder(row)) throw new Error('This reminder no longer exists.');
    if (!on) {
      await switchOff(id);
      return row;
    }
    const now = new Date();
    let dueDate = day || firstRing(row, now) || dayFor(row.dueTime, now);
    while (!day && ringOn(row, dueDate) <= now) dueDate = addDaysKey(dueDate, 1);
    await goTo(row, dueDate);
    return { ...row, dueDate, status: 'open' };
  });
}

/**
 * The reminders of table rows go to the trash with their row or table, and come back with it. `goneWith` remembers what
 * took them there, so one you deleted yourself stays deleted.
 */
export async function followRemoved(goneWith, isIts) {
  await db.tasks.filter((t) => !!t.tableRow && !t.deletedAt && isIts(t.tableRow)).modify({ deletedAt: nowIso(), goneWith });
}
export async function followRestored(goneWith) {
  await db.tasks.filter((t) => !!t.deletedAt && t.goneWith === goneWith).modify({ deletedAt: null, goneWith: null });
}

/** A repeating reminder nobody answered moves on when its next time comes, so it keeps ringing. */
export async function catchUp(id, now = new Date()) {
  return db.transaction('rw', db.tasks, async () => {
    const row = await db.tasks.get(id);
    const day = row && missedUntil(row, now);
    if (day) await goTo(row, day);
  });
}
