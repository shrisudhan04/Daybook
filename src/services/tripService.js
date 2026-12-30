import { db } from '../db/database';
import { newId } from '../utils/cx';
import { isDayKey, isTimeString } from '../utils/date';
import { emptyHotel } from '../utils/trips';
import { ValidationError } from '../utils/validation';
import { addFiles, createFolder } from './documentService';
import { createNote, updateNote } from './noteService';

/*
 * Trips are notes of kind 'trip' with their details in `trip` (utils/trips.js), so they sync like tickets do. Tickets
 * and files stay where they are; the trip only points at them.
 */
const LIMIT = { packing: 300, item: 200, notes: 20000 };
const line = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function clean(draft) {
  const t = { name: line(draft.name, 100), from: draft.from, to: draft.to || draft.from };
  const errors = {};
  if (!t.name) errors.name = 'Give the trip a name.';
  if (!isDayKey(t.from)) errors.from = 'Pick the first day.';
  if (t.to && !isDayKey(t.to)) errors.to = 'Pick the last day.';
  else if (isDayKey(t.from) && t.to < t.from) errors.to = 'The last day is before the first.';
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return t;
}

/** Changes a trip as it is now, so two quick changes don't undo each other. */
export function changeTrip(id, fn) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (note?.kind !== 'trip' || note.deletedAt) throw new Error('This trip no longer exists.');
    const trip = { ...note.trip, ...fn(note.trip) };
    return updateNote(id, { title: trip.name, trip });
  });
}

/** Adds a trip (no id) or changes its name and dates. */
export async function saveTrip(id, draft) {
  const t = clean(draft);
  if (id) return changeTrip(id, () => t);
  return createNote({ title: t.name, kind: 'trip', extra: { trip: { ...t, hotel: null, packing: [], notes: '', tickets: {}, documents: [] } } });
}

/** Saves where you stay; left empty, the hotel goes. */
export async function saveHotel(id, draft) {
  const h = Object.fromEntries(Object.keys(emptyHotel()).map((k) => [k, line(draft?.[k], k === 'address' ? 300 : 200)]));
  const errors = {};
  for (const k of ['inDate', 'outDate']) if (h[k] && !isDayKey(h[k])) errors[k] = 'Pick a date.';
  for (const k of ['inTime', 'outTime']) if (h[k] && !isTimeString(h[k])) errors[k] = 'Pick a time.';
  if (!errors.outDate && h.inDate && h.outDate && h.outDate < h.inDate) errors.outDate = 'This is before the check-in.';
  const empty = !Object.values(h).some(Boolean);
  if (!empty && !h.name) errors.name = 'Write the name of the hotel.';
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return changeTrip(id, () => ({ hotel: empty ? null : h }));
}

/** Adds things to pack; ones already on the list are left out. */
export function addPacking(id, texts) {
  return changeTrip(id, ({ packing = [] }) => {
    const have = new Set(packing.map((i) => i.text.toLowerCase()));
    const items = texts.map((t) => line(t, LIMIT.item)).filter((t) => t && !have.has(t.toLowerCase()) && have.add(t.toLowerCase()));
    if (packing.length + items.length > LIMIT.packing) throw new Error(`A packing list can have up to ${LIMIT.packing} things.`);
    return { packing: [...packing, ...items.map((text) => ({ id: newId(), text, done: false }))] };
  });
}
export const setPacked = (id, itemId, done) => changeTrip(id, (t) => ({ packing: t.packing.map((i) => (i.id === itemId ? { ...i, done } : i)) }));
export const removePacking = (id, itemId) => changeTrip(id, (t) => ({ packing: t.packing.filter((i) => i.id !== itemId) }));
/** Puts a removed thing back where it was. */
export const returnPacking = (id, item, index) => changeTrip(id, (t) => (t.packing.some((i) => i.id === item.id) ? {} : { packing: [...t.packing.slice(0, index), item, ...t.packing.slice(index)] }));

export const saveTripNotes = (id, notes) => changeTrip(id, () => ({ notes: String(notes).slice(0, LIMIT.notes) }));
export const setTripTickets = (id, tickets) => changeTrip(id, () => ({ tickets }));
export const setTripDocuments = (id, documents) => changeTrip(id, () => ({ documents }));

/** Adds files from the device: they go into a Documents folder with the trip's name, and on its page. */
export async function addTripFiles(id, files) {
  const note = await db.notes.get(id);
  if (note?.kind !== 'trip' || note.deletedAt) throw new Error('This trip no longer exists.');
  let folder = note.trip.folderId && (await db.notes.get(note.trip.folderId));
  if (!folder || folder.deletedAt) {
    folder = await createFolder(note.trip.name);
    await changeTrip(id, () => ({ folderId: folder.id }));
  }
  const added = await addFiles(folder.id, files);
  await changeTrip(id, (t) => ({ documents: [...(t.documents || []), ...added.map((d) => d.id)] }));
  return added;
}
