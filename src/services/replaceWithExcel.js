import { db } from '../db/database';
import { addTables, deleteEntry, restoreEntry } from './moduleService';
import { createLinkedTables } from './excelLinkService';
import { updateNote } from './noteService';

/** Where a table sits in its module (its place, category and pin), so a table that replaces it sits there too. */
const PLACE = ['order', 'groupId', 'groupRank', 'pinned'];
/** A table read from a file also stays a sheet beside the others; one linked to a file has that file's sheets. */
const placeKeys = (from) => (from.file ? PLACE : [...PLACE, 'sheets']);

/**
 * Replaces tables with what an Excel file holds, completely: columns, rows and formulas. The old tables go to the
 * Trash, so { added, undo } can bring them back. `from` is either
 *   { file, sheets }   a file chosen on this PC (excelLinkService.chooseExcelFile) and the sheet names to use:
 *                      the new tables are linked to that file, the old file is left as it is;
 *   { tables }         tables read from a file in the browser or on the phone (ExcelPicker's tablesFrom).
 * With one old table and one new one, the new one takes the old one's title, subtitle and place.
 */
export async function replaceWithExcel(moduleId, oldIds, from) {
  const olds = (await db.notes.bulkGet(oldIds)).filter((n) => n && !n.deletedAt);
  const one = olds.length === 1 && (from.file ? from.sheets.length === 1 : from.tables.length === 1) ? olds[0] : null;
  const keep = one ? { title: one.title, subtitle: one.subtitle || '' } : undefined;

  const added = from.file
    ? await createLinkedTables(moduleId, from.file, from.sheets, keep || {})
    : await addTables(moduleId, keep ? [{ ...from.tables[0], ...keep }] : from.tables);
  if (!added.length) throw new Error('There is nothing in this file to make a table from.');

  if (one) {
    const place = Object.fromEntries(placeKeys(from).filter((k) => one[k] !== undefined).map((k) => [k, one[k]]));
    if (Object.keys(place).length) await updateNote(added[0].id, place);
  }
  for (const old of olds) await deleteEntry(old.id);

  const undo = async () => {
    for (const t of added) await deleteEntry(t.id);
    for (const old of olds) await restoreEntry(old.id);
  };
  return { added, replaced: olds, undo };
}
