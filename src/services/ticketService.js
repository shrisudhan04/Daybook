import { db } from '../db/database';
import { newId } from '../utils/cx';
import { TICKET_MODES, emptyTicket, readTicket, remindAt, ticketTitle, tripOver } from '../utils/tickets';
import { FILE_LIMIT, thisDevice } from './documentService';
import { createNote, restoreNote, softDeleteNote, updateNote } from './noteService';
import { saveReminder } from './reminderService';
import { purgeTask, restoreTask, softDeleteTask } from './taskService';

/*
 * Tickets are notes of kind 'ticket': the details in `ticket`, and the ticket's own file kept like a Documents
 * file (on the device it was added on, and in the cloud's file store while signed in), so they sync the same way.
 * Each ticket also has a reminder (Reminders page, kind 'reminder') the chosen time before its departure, so it shows in the Calendar
 * as a reminder and rings; `reminderId` links the two.
 */

/** What the reminder of a ticket says: "Bus: Chennai → Bengaluru". */
export const reminderTitle = (t) => `${TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket'}: ${ticketTitle(t)}`.slice(0, 200);

/**
 * Adds or moves the ticket's reminder, the chosen time before departure. With 'No reminder' its reminder goes. A
 * reminder time already gone gets none; its old reminder stays as it was.
 */
async function syncReminder(note) {
  const t = note.ticket;
  const at = remindAt(t);
  const existing = note.reminderId && (await db.tasks.get(note.reminderId));
  if (!at) {
    if (existing && !existing.deletedAt) await softDeleteTask(existing.id).catch(() => {});
    return note;
  }
  const draft = { title: reminderTitle(t), dueDate: at.date, dueTime: at.time, recurrence: 'none', alarm: false };
  const same = existing && !existing.deletedAt && existing.title === draft.title && existing.dueDate === draft.dueDate && existing.dueTime === draft.dueTime;
  if (same) return note;
  try {
    const live = existing && !existing.deletedAt;
    const saved = await saveReminder(live ? existing.id : null, draft);
    if (saved.id === note.reminderId) return note;
    return updateNote(note.id, { reminderId: saved.id });
  } catch {
    return note; // In the past: nothing to remind of.
  }
}

const KEYS = Object.keys(emptyTicket());
const cleanNames = (list) => [...new Set((Array.isArray(list) ? list : []).map((n) => String(n).replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean))].slice(0, 20);
const clean = (t) => Object.fromEntries(KEYS.map((k) => [k, k === 'travellers' ? cleanNames(t?.travellers) : String(t?.[k] ?? '').trim().slice(0, 200)]));

function check(ticket) {
  const t = clean(ticket);
  if (!t.from && !t.to) throw new Error('Add where the trip starts or ends.');
  if (!t.date) throw new Error('Add the date of travel.');
  if (t.endDate && `${t.endDate}T${t.endTime}` < `${t.date}T${t.time}`) throw new Error('The arrival is before the departure.');
  return t;
}

/** The words in a ticket file: a PDF's text, or a text file's. '' for a picture or when nothing can be read. */
export async function ticketText(file) {
  const type = file.type || '';
  const name = (file.name || '').toLowerCase();
  try {
    if (type === 'application/pdf' || name.endsWith('.pdf')) {
      const pdfjs = await import('pdfjs-dist');
      const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker;
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      const pdf = await task.promise;
      let text = '';
      for (let p = 1; p <= Math.min(pdf.numPages, 3); p += 1) {
        const { items } = await (await pdf.getPage(p)).getTextContent();
        text += `${items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('')}\n`;
      }
      task.destroy();
      return text;
    }
    if (type.startsWith('text/') || /\.(txt|html?|eml)$/.test(name)) {
      const raw = await file.text();
      return /<[a-z][\s\S]*>/i.test(raw) ? new DOMParser().parseFromString(raw, 'text/html').body.innerText : raw;
    }
  } catch (err) {
    // An unreadable file is still kept; the details are typed in.
    console.warn('Could not read the ticket file', err);
  }
  return '';
}

/** Reads the details from a ticket file: { ticket, found } where found says whether anything was read. */
export async function readTicketFile(file) {
  if (!file) throw new Error('Choose the ticket file first.');
  if (file.size > FILE_LIMIT) throw new Error(`"${file.name}" is larger than 25 MB.`);
  const ticket = readTicket(await ticketText(file));
  return { ticket, found: !!(ticket.from || ticket.to || ticket.date || ticket.pnr) };
}

/** Saves a new ticket with its file. */
export async function addTicket(file, details) {
  if (!file) throw new Error('Choose the ticket file first.');
  if (file.size > FILE_LIMIT) throw new Error(`"${file.name}" is larger than 25 MB.`);
  const ticket = check(details);
  const device = await thisDevice();
  const data = await file.arrayBuffer();
  return db.transaction('rw', db.notes, db.activity, db.files, async () => {
    const note = await createNote({
      title: ticketTitle(ticket),
      kind: 'ticket',
      extra: { ticket, fileName: (file.name || 'Ticket').slice(0, 200), fileType: file.type || '', size: file.size, device, fileVersion: newId() },
    });
    await db.files.put({ id: note.id, data, type: file.type || '', version: note.fileVersion, uploaded: false });
    return note;
  }).then(syncReminder);
}

/** Changes a ticket's details and, given `file`, puts that file in place of its old one. */
export async function saveTicket(id, details, file = null) {
  const ticket = check(details);
  if (file && file.size > FILE_LIMIT) throw new Error(`"${file.name}" is larger than 25 MB.`);
  const data = file && (await file.arrayBuffer());
  const device = file && (await thisDevice());
  return db.transaction('rw', db.notes, db.activity, db.files, async () => {
    const note = await db.notes.get(id);
    if (note?.kind !== 'ticket' || note.deletedAt) throw new Error('This ticket no longer exists.');
    const patch = { ticket, title: ticketTitle(ticket) };
    if (file) Object.assign(patch, { fileName: (file.name || 'Ticket').slice(0, 200), fileType: file.type || '', size: file.size, device, fileVersion: newId() });
    const saved = await updateNote(id, patch);
    if (file) await db.files.put({ id, data, type: file.type || '', version: saved.fileVersion, uploaded: false });
    return saved;
  }).then(syncReminder);
}

/**
 * Once a trip is over its reminder has done its job: it is removed for good (not to the trash, which it would only
 * clutter), on every device. The ticket stays. Returns how many went.
 */
export async function clearPastTripReminders(now = new Date()) {
  const done = await db.notes.filter((n) => n.kind === 'ticket' && !!n.reminderId && tripOver(n.ticket, now)).toArray();
  let removed = 0;
  for (const note of done) {
    if (await db.tasks.get(note.reminderId)) {
      await purgeTask(note.reminderId);
      removed += 1;
    }
    // Not an edit of the ticket: no activity entry, only the link cleared (and synced).
    await db.notes.update(note.id, { reminderId: null, updatedAt: new Date().toISOString() });
  }
  return removed;
}

/**
 * Removes a ticket's reminder (to the trash) and keeps the ticket, set to No reminder so saving it again doesn't
 * bring the reminder back. Returns what undoReminderDelete needs.
 */
export async function deleteTicketReminder(note) {
  const before = note.ticket?.remindBefore ?? '';
  if (note.reminderId && (await db.tasks.get(note.reminderId))) await softDeleteTask(note.reminderId);
  await db.notes.update(note.id, { ticket: { ...note.ticket, remindBefore: 'none' }, updatedAt: new Date().toISOString() });
  return { id: note.id, reminderId: note.reminderId, before };
}

/** Puts back a ticket reminder removed with deleteTicketReminder. */
export async function undoTicketReminderDelete({ id, reminderId, before }) {
  const note = await db.notes.get(id);
  if (!note) return;
  await db.notes.update(id, { ticket: { ...note.ticket, remindBefore: before }, updatedAt: new Date().toISOString() });
  if (reminderId && (await db.tasks.get(reminderId))?.deletedAt) await restoreTask(reminderId);
}

/** Moves the ticket, and its reminder, to the trash. */
export async function deleteTicket(note) {
  await softDeleteNote(note.id);
  if (note.reminderId && (await db.tasks.get(note.reminderId))) await softDeleteTask(note.reminderId).catch(() => {});
}

/** Brings both back (the Undo after Delete). */
export async function restoreTicketWithReminder(note) {
  await restoreNote(note.id);
  if (note.reminderId && (await db.tasks.get(note.reminderId))?.deletedAt) await restoreTask(note.reminderId).catch(() => {});
}
