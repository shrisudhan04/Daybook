import { db } from '../db/database';
import { newId } from '../utils/cx';
import { toDayKey } from '../utils/date';
import { ValidationError, validateNote } from '../utils/validation';
import { logActivity } from './activityService';
import { recordTombstone } from '../sync/tracking';

const nowIso = () => new Date().toISOString();

function cleanTags(tags = []) {
  const seen = new Set();
  return tags
    .map((t) => t.trim().replace(/^#/, ''))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}

export async function createNote(input = {}) {
  const now = nowIso();
  const note = {
    id: newId(),
    title: (input.title || '').trim(),
    content: input.content || '',
    contentText: input.contentText || '',
    tags: cleanTags(input.tags),
    category: input.category || null,
    pinned: !!input.pinned,
    linkedTaskIds: input.linkedTaskIds || [],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  const errors = validateNote(note);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  await db.transaction('rw', db.notes, db.activity, async () => {
    await db.notes.add(note);
    await logActivity('note_created', note);
  });
  return note;
}

/** Saves a change. The history log records at most one "edited" entry per note per day. */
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
    await db.notes.put(next);
    const today = toDayKey();
    const loggedToday = await db.activity
      .where('entityId')
      .equals(id)
      .filter((a) => a.day === today && (a.type === 'note_updated' || a.type === 'note_created'))
      .count();
    if (!loggedToday) await logActivity('note_updated', next);
    return next;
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
    await logActivity('note_deleted', note);
  });
}

export async function restoreNote(id) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (!note) throw new Error('This note was deleted permanently.');
    await db.notes.update(id, { deletedAt: null });
    await logActivity('note_restored', note);
  });
}

export const purgeNote = (id) =>
  db.transaction('rw', db.notes, db.tombstones, async () => {
    await db.notes.delete(id);
    await recordTombstone(db, 'notes', id);
  });
