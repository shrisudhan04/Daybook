/**
 * A new sheet for a table. For a table made in Onedesk it is one more tab under it (utils/sheetGroups).
 *
 * For a table linked to an Excel file: made in Onedesk as a new tab beside the file's other sheets, and
 * in the file itself by whoever keeps the file up to date (the Excel panel, Onedesk on the PC, or the device that
 * reaches it online). Until then the tab is marked `excel.newSheet`; the sheet is added with the table's column
 * names in its first row, then rows go both ways as on any other sheet.
 */
import { db } from '../db/database';
import { updateNote } from './noteService';
import { addTables } from './moduleService';
import { buildTable, starterColumns } from '../utils/tables';
import { sheetNameProblem } from '../utils/xlsxPatch';
import { sheetGroup, sheetName, sheetsWith, withPlace, withSheetName } from '../utils/sheetGroups';
import { newId } from '../utils/cx';

/** The first row a new sheet gets, and which sheet column each table column is in. */
export function newSheetShape(table) {
  return {
    headers: table.columns.map((c) => c.name),
    cols: Object.fromEntries(table.columns.map((c, i) => [c.id, i])),
  };
}

/** The sheets `entry` is one of, in tab order (just `entry` when it is the only one). */
export async function sheetsOfFile(entry) {
  if (!sheetGroup(entry)) return [entry];
  return sheetsWith(entry, await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt).toArray());
}

/** Why `name` can't be a new sheet beside `entry`, or ''. `except` is the sheet being renamed, if any. */
export async function newSheetProblem(entry, name, except) {
  const tabs = await sheetsOfFile(entry);
  if (!entry.excel) {
    const same = tabs.some((t) => t.id !== except && sheetName(t).trim().toLowerCase() === (name || '').trim().toLowerCase());
    return sheetNameProblem(name) || (same ? `There is already a sheet called "${name.trim()}" here.` : '');
  }
  const taken = [...new Set([...tabs.map((t) => t.excel.sheet), ...(entry.excel.known || [])])];
  return sheetNameProblem(name, taken);
}

/** An empty table for a new sheet: entry's columns (names, kinds and statuses), or Item, Status and Remarks. */
function emptyTable(entry, sameColumns) {
  if (!sameColumns) return buildTable(starterColumns(), []);
  const ids = new Map(entry.table.columns.map((c) => [c.id, `col-${newId()}`]));
  const columns = entry.table.columns.map((c) => ({ ...c, id: ids.get(c.id) }));
  return buildTable(columns, [], ids.get(entry.table.main) ?? undefined);
}

/** Renames the tab of a table made in Onedesk; the first sheet's table keeps its own title. */
export async function renameSheet(id, name) {
  const entry = await db.notes.get(id);
  if (entry?.kind !== 'table' || entry.excel || entry.deletedAt) throw new Error('This sheet no longer exists.');
  const problem = await newSheetProblem(entry, name, id);
  if (problem) throw new Error(problem);
  return updateNote(id, withSheetName(entry, name.trim()));
}

/** Where the card of a table sits in its module; the first sheet stands for all of them there. */
const cardPlace = (t) => ({ order: t.order, groupId: t.groupId ?? null, groupRank: t.groupRank ?? null, pinned: !!t.pinned });

/**
 * Moves a sheet to place `to` among its sheets (0 is first). Only the tabs in Onedesk: a linked Excel file keeps its
 * own order. The card keeps its place, category and pin when another sheet becomes the first.
 */
export function moveSheet(id, to) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const entry = await db.notes.get(id);
    if (entry?.kind !== 'table' || entry.deletedAt) throw new Error('This sheet no longer exists.');
    const was = await sheetsOfFile(entry);
    const now = was.filter((t) => t.id !== id);
    now.splice(Math.max(0, Math.min(to, now.length)), 0, was.find((t) => t.id === id));
    if (now.every((t, i) => t === was[i])) return;
    for (const [i, t] of now.entries()) {
      const change = withPlace(t, i);
      if (now[0] !== was[0]) {
        if (t === now[0]) Object.assign(change, cardPlace(was[0]));
        else if (t === was[0]) Object.assign(change, cardPlace(now[0]));
      }
      await updateNote(t.id, change);
    }
  });
}

/** Adds a sheet beside a table made in Onedesk, which becomes the first sheet when it stood alone. */
function addOwnSheet(entryId, sheet, sameColumns) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    let entry = await db.notes.get(entryId);
    const problem = await newSheetProblem(entry, sheet);
    if (problem) throw new Error(problem);
    if (!sheetGroup(entry)) entry = await updateNote(entry.id, { sheets: { ...entry.sheets, group: newId(), order: entry.sheets?.order ?? 0 } });
    const top = Math.max(...(await sheetsOfFile(entry)).map((t) => t.sheets.order ?? 0));
    const [made] = await addTables(entry.moduleId, [
      { title: sheet, table: emptyTable(entry, sameColumns), sheets: { group: entry.sheets.group, order: top + 1 } },
    ]);
    return made;
  });
}

/**
 * Adds a sheet called `name` beside `entry`, as a new tab after its others; for a linked table, in its file too.
 * `sameColumns` copies entry's columns (names, kinds and statuses, without rows); otherwise it starts with Item,
 * Status and Remarks. Returns the new table.
 */
export async function addSheetTab(entryId, name, { sameColumns = true } = {}) {
  let entry = await db.notes.get(entryId);
  if (entry?.kind !== 'table' || entry.link || entry.deletedAt) throw new Error('This table no longer exists.');
  const sheet = (name || '').trim();
  if (!entry.excel) return addOwnSheet(entryId, sheet, sameColumns);
  const problem = await newSheetProblem(entry, sheet);
  if (problem) throw new Error(problem);

  // A file linked with one sheet gets a group now, so its sheets show as tabs of one file.
  if (!entry.excel.group) {
    entry = await updateNote(entry.id, { excel: { ...entry.excel, group: newId(), order: 0, label: entry.excel.label || entry.title } });
  }
  const tabs = await sheetsOfFile(entry);
  const top = Math.max(-1, ...tabs.map((t) => t.excel.order ?? 0));

  const table = emptyTable(entry, sameColumns);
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
