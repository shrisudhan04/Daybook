import { db } from '../db/database';
import { newId } from '../utils/cx';
import { toDayKey } from '../utils/date';
import { isEmptyNote } from '../utils/notes';
import { withStatusLog } from '../utils/rowTools';
import { ValidationError, validateNote } from '../utils/validation';
import { logActivity } from './activityService';
import { recordTombstone } from '../sync/tracking';

const nowIso = () => new Date().toISOString();

// Meetings, modules and their tables are notes too (see `kind`); their history entries say which.
const kindOf = (note) => note.kind || 'note';

function cleanTags(tags = []) {
  const seen = new Set();
  return tags
    .map((t) => t.trim().replace(/^#/, ''))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}

export async function createNote(input = {}) {
  const now = nowIso();
  const note = {
    id: input.id || newId(),
    title: (input.title || '').trim(),
    content: input.content || '',
    contentText: input.contentText || '',
    tags: cleanTags(input.tags),
    category: input.category || null,
    pinned: !!input.pinned,
    linkedTaskIds: input.linkedTaskIds || [],
    ...(input.kind ? { kind: input.kind, ...(input.meeting ? { meeting: input.meeting } : {}), ...input.extra } : {}),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  const errors = validateNote(note);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  await db.transaction('rw', db.notes, db.activity, async () => {
    await db.notes.add(note);
    await logActivity(`${kindOf(note)}_created`, note);
  });
  return note;
}

/** Saves a change. The history log records at most one "edited" entry per note per day. */
export const getNote = (id) => db.notes.get(id);

export async function updateNote(id, patch) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const existing = await db.notes.get(id);
    if (!existing) throw new Error('This note no longer exists.');
    const next = { ...existing, ...patch };
    if (patch.tags) next.tags = cleanTags(patch.tags);
    if (patch.title !== undefined) next.title = patch.title.trimStart();
    const errors = validateNote(next);
    if (Object.keys(errors).length) throw new ValidationError(errors);
    next.updatedAt = nowIso();
    // Every change to a table passes here (typing, pasting, undo, Excel), so this is where its rows' history is kept.
    if (patch.table && existing.kind === 'table') next.table = withStatusLog(existing.table, patch.table, next.updatedAt);
    await db.notes.put(next);
    const today = toDayKey();
    const loggedToday = await db.activity
      .where('entityId')
      .equals(id)
      .filter((a) => a.day === today && (a.type.endsWith('_updated') || a.type.endsWith('_created')))
      .count();
    if (!loggedToday) await logActivity(`${kindOf(next)}_updated`, next);
    return next;
  });
}

/** Removes a note that was started and left empty, with its history, as if it had never been made. */
export async function discardIfEmpty(id) {
  return db.transaction('rw', db.notes, db.activity, db.tombstones, async () => {
    const note = await db.notes.get(id);
    if (!note || note.deletedAt || !isEmptyNote(note)) return;
    const log = await db.activity.where('entityId').equals(id).primaryKeys();
    for (const key of log) {
      await db.activity.delete(key);
      await recordTombstone(db, 'activity', key);
    }
    await db.notes.delete(id);
    await recordTombstone(db, 'notes', id);
  });
}

export async function togglePin(id) {
  const note = await db.notes.get(id);
  if (note) await db.notes.update(id, { pinned: !note.pinned });
}

export async function linkNoteToTask(noteId, taskId) {
  const note = await db.notes.get(noteId);
  if (!note) throw new Error('This note no longer exists.');
  if (!note.linkedTaskIds.includes(taskId)) {
    await db.notes.update(noteId, { linkedTaskIds: [...note.linkedTaskIds, taskId] });
  }
}

export async function unlinkNoteFromTask(noteId, taskId) {
  const note = await db.notes.get(noteId);
  if (note) await db.notes.update(noteId, { linkedTaskIds: note.linkedTaskIds.filter((id) => id !== taskId) });
}

export async function softDeleteNote(id) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (!note) return;
    await db.notes.update(id, { deletedAt: nowIso() });
    await logActivity(`${kindOf(note)}_deleted`, note);
  });
}

export async function restoreNote(id) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (!note) throw new Error('This note was deleted permanently.');
    await db.notes.update(id, { deletedAt: null });
    await logActivity(`${kindOf(note)}_restored`, note);
  });
}

export const purgeNote = (id) =>
  db.transaction('rw', db.notes, db.tombstones, async () => {
    await db.notes.delete(id);
    await recordTombstone(db, 'notes', id);
  });
