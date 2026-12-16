import { db } from '../db/database';
import { updateNote } from './noteService';

// The first round (1.26.0) didn't mark the columns as changed, so an older copy's columns won a sync merge and
// brought the Status back: this key runs it again.
const DONE_KEY = 'dropped-added-status-2';

/**
 * Onedesk used to add a Status column to every table made from an Excel sheet. In linked tables it is the status
 * column that isn't in the sheet; it goes where it was never used (every row still at the first status, or none).
 * One that was used stays, so nothing typed is lost. Runs once per device.
 */
export async function dropAddedStatus() {
  if ((await db.meta.get(DONE_KEY))?.value) return 0;
  const notes = await db.notes.filter((n) => !!n.excel?.link?.cols && !!n.table && !n.deletedAt).toArray();
  let dropped = 0;
  for (const note of notes) {
    try {
      const inSheet = new Set(Object.keys(note.excel.link.cols));
      const added = note.table.columns.filter((c) => c.type === 'status' && !inSheet.has(c.id) && /^(status|progress)$/i.test(c.name.trim()));
      const unused = added.filter((c) => note.table.rows.every((r) => !r.cells || r.cells[c.id] == null || r.cells[c.id] === '' || r.cells[c.id] === c.options[0]?.id));
      if (!unused.length) continue;
      const gone = new Set(unused.map((c) => c.id));
      const strip = (cells) => Object.fromEntries(Object.entries(cells).filter(([id]) => !gone.has(id)));
      const table = {
        ...note.table,
        columns: note.table.columns.filter((c) => !gone.has(c.id)),
        rows: note.table.rows.map((r) => (r.cells ? { ...r, cells: strip(r.cells) } : r)),
        main: gone.has(note.table.main) ? null : note.table.main,
        // Newer columns win when two copies of the table meet in sync (utils/tables.js mergeTable).
        columnsAt: new Date().toISOString(),
      };
      await updateNote(note.id, { table });
      dropped += 1;
    } catch (err) {
      console.warn("Couldn't drop the added Status column", note.id, err); // eslint-disable-line no-console
    }
  }
  await db.meta.put({ key: DONE_KEY, value: new Date().toISOString() });
  return dropped;
}
