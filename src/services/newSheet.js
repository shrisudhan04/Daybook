/**
 * A new sheet for a table linked to an Excel file: made in Onedesk as a new tab beside the file's other sheets, and
 * in the file itself by whoever keeps the file up to date (the Excel panel, Onedesk on the PC, or the device that
 * reaches it online). Until then the tab is marked `excel.newSheet`; the sheet is added with the table's column
 * names in its first row, then rows go both ways as on any other sheet.
 */
import { db } from '../db/database';
import { updateNote } from './noteService';
import { addTables } from './moduleService';
import { buildTable, starterColumns } from '../utils/tables';
import { sheetNameProblem } from '../utils/xlsxPatch';
import { newId } from '../utils/cx';

/** The first row a new sheet gets, and which sheet column each table column is in. */
export function newSheetShape(table) {
  return {
    headers: table.columns.map((c) => c.name),
    cols: Object.fromEntries(table.columns.map((c, i) => [c.id, i])),
  };
}

/** The tables of the same file as `entry`, in tab order (just `entry` when it is the file's only one). */
export async function sheetsOfFile(entry) {
  const group = entry.excel?.group;
  if (!group) return [entry];
  const all = await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt && n.excel?.group === group).toArray();
  return all.sort((a, b) => (a.excel.order ?? 0) - (b.excel.order ?? 0));
}

/** Why `name` can't be a new sheet of `entry`'s file, or ''. */
export async function newSheetProblem(entry, name) {
  const tabs = await sheetsOfFile(entry);
  const taken = [...new Set([...tabs.map((t) => t.excel.sheet), ...(entry.excel.known || [])])];
  return sheetNameProblem(name, taken);
}

/**
 * Adds a sheet called `name` to the file `entry` is linked to, as a new tab after its others. `sameColumns` copies
 * entry's columns (names, kinds and statuses, without rows); otherwise it starts with Item, Status and Remarks.
 * Returns the new table.
 */
export async function addSheetTab(entryId, name, { sameColumns = true } = {}) {
  let entry = await db.notes.get(entryId);
  if (!entry?.excel || entry.deletedAt) throw new Error('This table is no longer linked to an Excel file.');
  const sheet = (name || '').trim();
  const problem = await newSheetProblem(entry, sheet);
  if (problem) throw new Error(problem);

  // A file linked with one sheet gets a group now, so its sheets show as tabs of one file.
  if (!entry.excel.group) {
    entry = await updateNote(entry.id, { excel: { ...entry.excel, group: newId(), order: 0, label: entry.excel.label || entry.title } });
  }
  const tabs = await sheetsOfFile(entry);
  const top = Math.max(-1, ...tabs.map((t) => t.excel.order ?? 0));

  let table;
  if (sameColumns) {
    const ids = new Map(entry.table.columns.map((c) => [c.id, `col-${newId()}`]));
    const columns = entry.table.columns.map((c) => ({ ...c, id: ids.get(c.id) }));
    table = buildTable(columns, [], ids.get(entry.table.main) ?? undefined);
  } else {
    table = buildTable(starterColumns(), []);
  }
  const { cols } = newSheetShape(table);
  const known = [...new Set([...(entry.excel.known || tabs.map((t) => t.excel.sheet)), sheet])];
  const isPc = !entry.excel.online && !entry.excel.addin;
  const [made] = await addTables(entry.moduleId, [
    {
      title: sheet,
      subtitle: '',
      table,
      excel: {
        ...entry.excel,
        sheet,
        headerRow: 0,
        order: top + 1,
        known,
        // A file on the PC keeps what it and the table agree on on that PC (excelLinkService), not in the table.
        ...(isPc ? {} : { link: { cols, rows: {} } }),
        newSheet: true,
        problem: null,
        syncedAt: null,
      },
    },
  ]);
  // The other tabs know the sheet too, so it isn't taken for one added in Excel.
  for (const t of tabs) {
    const fresh = await db.notes.get(t.id);
    if (fresh?.excel && !(fresh.excel.known || []).includes(sheet)) await updateNote(t.id, { excel: { ...fresh.excel, known: [...(fresh.excel.known || []), sheet] } });
  }
  return made;
}
