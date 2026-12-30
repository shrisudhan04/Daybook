import { db } from '../db/database';
import { reanchorFormulas } from '../utils/formulas';
import { newId } from '../utils/cx';
import {
  applyColumns, buildTable, cellText, clampWidth, cleanValue, isSection, liveRows, mainColumn, placeRow, sameText, starterColumns, TABLE_LIMITS, tidy,
} from '../utils/tables';
import { importRows } from '../utils/importRows';
import { replaceText } from '../utils/tableView';
import { createNote, purgeNote, restoreNote, softDeleteNote, updateNote } from './noteService';
import { cleanLink, linkFileType } from './documentService';
import { followRemoved, followRestored } from './reminderService';
import { filledCells, fillsRows, firstLog } from '../utils/rowTools';
import { toDayKey } from '../utils/date';

/*
 * Modules and their tables are stored as notes (kinds 'module' and 'table'), so they sync, back up and go to
 * the trash like everything else. Each table is its own row, pointing at its module with moduleId.
 */

const cleanTitle = (title) => {
  const value = tidy(title).slice(0, TABLE_LIMITS.title);
  if (!value) throw new Error('Write a title first.');
  return value;
};
const cleanSubtitle = (subtitle) => tidy(subtitle).slice(0, TABLE_LIMITS.subtitle);

/** Creates a module, with tables when there are any: each is { title, subtitle, table }. */
export function createModule({ title, subtitle = '', tables = [] }) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const module = await createNote({ title: cleanTitle(title), kind: 'module', extra: { subtitle: cleanSubtitle(subtitle) } });
    const added = await addTables(module.id, tables);
    return { module, tables: added };
  });
}

/** Adds tables to a module, after the ones it has. */
export function addTables(moduleId, tables) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const module = await db.notes.get(moduleId);
    if (module?.kind !== 'module') throw new Error('This module no longer exists.');
    const others = await db.notes.filter((n) => n.kind === 'table' && n.moduleId === moduleId).toArray();
    let order = Math.max(0, ...others.map((t) => t.order || 0));
    const added = [];
    // Links are checked before anything is written, so a bad one adds nothing.
    const links = tables.map((t) => (t.link ? cleanLink(t.link) : null));
    for (const [i, { title, subtitle = '', table, excel, sheets }] of tables.entries()) {
      order += 1;
      // An online table (OneDrive, SharePoint, Google Sheets...) keeps only its link and opens where it lives, so it
      // always shows the latest changes. Its own empty table keeps everything that reads tables working.
      const online = links[i] ? { link: links[i], fileType: linkFileType(links[i]) } : {};
      added.push(
        await createNote({
          title: cleanTitle(title),
          kind: 'table',
          extra: { moduleId, order, subtitle: cleanSubtitle(subtitle), table: table || buildTable(starterColumns(), []), ...online, ...(excel ? { excel } : {}), ...(sheets ? { sheets } : {}) },
        }),
      );
    }
    return added;
  });
}

/** Changes the title and subtitle of a module or table, and the link of an online table. */
export async function renameEntry(id, { title, subtitle, link }) {
  const changes = { title: cleanTitle(title), subtitle: cleanSubtitle(subtitle) };
  if (link !== undefined) {
    const clean = cleanLink(link);
    Object.assign(changes, { link: clean, fileType: linkFileType(clean) });
  }
  return updateNote(id, changes);
}

/** Reads the table fresh and writes back a changed copy, so quick edits to different cells never undo each other. */
async function changeTable(id, change) {
  let before;
  const saved = await db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (note?.kind !== 'table') throw new Error('This table no longer exists.');
    before = note.table;
    const changed = change(note.table, note);
    // Rows or columns added, deleted or moved: formulas keep naming the same cells, as in Excel.
    const table = changed === note.table ? changed : reanchorFormulas(note.table, changed, new Date().toISOString());
    return table === note.table ? note : updateNote(id, { table });
  });
  if (saved.table !== before) await moveRowReminders(id, before, saved.table);
  return saved;
}

/** Rows deleted or brought back take their reminders along. */
async function moveRowReminders(id, before, after) {
  const was = new Map(before.rows.map((r) => [r.id, r]));
  const now = new Map(after.rows.map((r) => [r.id, r]));
  for (const row of after.rows) {
    const old = was.get(row.id);
    if (old && !old.deletedAt && row.deletedAt) await followRemoved(row.id, (r) => r.table === id && r.row === row.id);
    else if (old?.deletedAt && !row.deletedAt) await followRestored(row.id);
  }
  for (const row of before.rows) if (!now.has(row.id)) await followRemoved(row.id, (r) => r.table === id && r.row === row.id);
}

const changeRow = (id, rowId, change) =>
  changeTable(id, (t) => {
    const row = t.rows.find((r) => r.id === rowId);
    if (!row) throw new Error('This row no longer exists.');
    const next = change(row, t);
    return next === row ? t : { ...t, rows: t.rows.map((r) => (r === row ? { ...next, updatedAt: new Date().toISOString() } : r)) };
  });

/** Changes a table in one step with `change(table)` (Excel-style actions: utils/tableEdits.js). */
export const editTable = (id, change) => changeTable(id, change);

/**
 * Saves a table edited as a spreadsheet: the table it now holds and the sheet's own snapshot (formatting, formulas…).
 */
export function saveSheet(id, table, sheet) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (note?.kind !== 'table') throw new Error('This table no longer exists.');
    return updateNote(id, { table, sheet });
  });
}

export const setCell = (id, rowId, columnId, value) =>
  changeRow(id, rowId, (row, t) => {
    const column = t.columns.find((c) => c.id === columnId);
    if (!column) throw new Error('This column no longer exists.');
    const next = cleanValue(column, value);
    if (next === row.cells[columnId]) return row;
    const cells = { ...row.cells, [columnId]: next };
    if (next === undefined) delete cells[columnId];
    return { ...row, cells };
  });

/**
 * Changes many cells at once: each is { rowId, columnId, from, to }, where columnId null is the text of a heading.
 * A cell that no longer holds `from` is left alone, so an undo never overwrites something newer.
 */
export const changeCells = (id, changes) =>
  changeTable(id, (t) => {
    const byRow = Map.groupBy ? Map.groupBy(changes, (c) => c.rowId) : changes.reduce((m, c) => m.set(c.rowId, [...(m.get(c.rowId) || []), c]), new Map());
    const now = new Date().toISOString();
    return {
      ...t,
      rows: t.rows.map((row) => {
        const mine = byRow.get(row.id);
        if (!mine || row.deletedAt) return row;
        const next = { ...row, updatedAt: now };
        for (const { columnId, from, to } of mine) {
          if (columnId === null) {
            if (row.section === from) next.section = to;
          } else if (row.cells?.[columnId] === from) {
            next.cells = { ...next.cells, [columnId]: to };
            if (to === undefined) delete next.cells[columnId];
          }
        }
        return next;
      }),
    };
  });

/**
 * Replaces text in the given cells ([{ rowId, columnId }]). Gives the changes, to undo them with changeCells, and how
 * many cells were skipped because the new text doesn't fit: letters in a number column, or a status that doesn't exist.
 */
export async function replaceCells(id, cells, find, replacement, options) {
  const { table } = await db.notes.get(id);
  const rows = new Map(liveRows(table).map((r) => [r.id, r]));
  const changes = [];
  let skipped = 0;
  for (const { rowId, columnId } of cells) {
    const row = rows.get(rowId);
    if (!row) continue;
    if (columnId === null) {
      const to = tidy(replaceText(row.section, find, replacement, options)).slice(0, TABLE_LIMITS.title);
      if (to !== row.section) changes.push({ rowId, columnId, from: row.section, to });
      continue;
    }
    const column = table.columns.find((c) => c.id === columnId);
    if (!column) continue;
    const from = row.cells[columnId];
    const text = replaceText(cellText(column, from), find, replacement, options);
    let to;
    try {
      const option = column.type === 'status' && text.trim() ? column.options.find((o) => sameText(o.label, text)) : null;
      if (option === undefined) throw new Error('No such status.');
      to = cleanValue(column, option ? option.id : text);
    } catch {
      skipped += 1;
      continue;
    }
    if (to !== from) changes.push({ rowId, columnId, from, to });
  }
  if (changes.length) await changeCells(id, changes);
  return { changes, skipped };
}

export const setSection = (id, rowId, text) =>
  changeRow(id, rowId, (row) => {
    const section = tidy(text).slice(0, TABLE_LIMITS.title);
    return section === row.section ? row : { ...row, section };
  });

/** A new row's first values: the next number in a numbered table, and the Pending status. */
function startingCells(table) {
  const cells = {};
  const [first] = table.columns;
  if (first?.type === 'number') {
    const numbers = liveRows(table).filter((r) => !isSection(r)).map((r) => Number(r.cells[first.id])).filter(Number.isInteger);
    if (numbers.length || !liveRows(table).length) cells[first.id] = String(Math.max(0, ...numbers) + 1);
  }
  const main = mainColumn(table);
  const pending = main?.options.find((o) => sameText(o.label, 'Pending'));
  if (pending) cells[main.id] = pending.id;
  return cells;
}

/** Adds a row (with these `cells` on top of what it starts with, and the `task` it was made from), or a heading with `section`, after a row (null for the top, left out for the end). */
export async function addRow(id, { afterId, section, cells, task } = {}) {
  const row = { id: newId() };
  await changeTable(id, (t, entry) => {
    if (liveRows(t).length >= TABLE_LIMITS.rows) throw new Error(`A table can have up to ${TABLE_LIMITS.rows} rows.`);
    Object.assign(row, { order: placeRow(t.rows, row, afterId), updatedAt: new Date().toISOString() });
    if (section !== undefined) row.section = section;
    else {
      row.cells = { ...startingCells(t), ...(fillsRows(entry) ? filledCells(t, toDayKey(), afterId) : {}), ...cells };
      if (task) row.task = task;
      const log = firstLog(t, row.cells, row.updatedAt);
      if (log) row.log = log;
    }
    return { ...t, rows: [...t.rows, row] };
  });
  return row;
}

/** Moves a row one place up (-1) or down (1). */
export const moveRow = (id, rowId, direction) =>
  changeRow(id, rowId, (row, t) => {
    const rows = liveRows(t);
    const to = rows.indexOf(row) + direction;
    if (to < 0 || to >= rows.length) return row;
    const after = direction > 0 ? rows[to].id : (rows[to - 1]?.id ?? null);
    return { ...row, order: placeRow(t.rows, row, after) };
  });

export const removeRow = (id, rowId) => changeRow(id, rowId, (row) => ({ ...row, deletedAt: new Date().toISOString() }));
export const bringBackRow = (id, rowId) => changeRow(id, rowId, (row) => ({ ...row, deletedAt: null }));

export const setColumns = (id, columns, main) => changeTable(id, (t) => applyColumns(t, columns, main));

/** Sets how wide each column is, in pixels and in the order of the columns; null lets the table size itself. */
export const setColumnWidths = (id, widths) =>
  changeTable(id, (t) => ({
    ...t,
    columns: t.columns.map(({ width: _, ...c }, i) => (widths?.[i] ? { ...c, width: clampWidth(widths[i]) } : c)),
    columnsAt: new Date().toISOString(),
  }));

/** The filled cells a change to the columns would empty: [{ name, count }]. Throws when the change can't be made. */
export function lostByColumns(table, columns, main) {
  const after = new Map(applyColumns(table, columns, main).rows.map((r) => [r.id, r]));
  const rows = liveRows(table).filter((r) => !isSection(r));
  return table.columns.flatMap((c) => {
    const count = rows.filter((r) => cellText(c, r.cells[c.id]) && !after.get(r.id).cells[c.id]).length;
    return count ? [{ name: c.name, count }] : [];
  });
}

/** Puts the rows of an Excel sheet into a table. Gives { summary, before }, where `before` is for undoImport. */
export async function importIntoTable(id, found, how) {
  let result;
  await changeTable(id, (t) => {
    const { table, summary, rowIds, colIds } = importRows(t, found, how);
    // Where each row and column of the file went, for its pictures.
    const where = {
      cols: Object.fromEntries(colIds.flatMap((colId, i) => (colId ? [[colId, found.cols?.[i]]] : []))),
      rows: Object.fromEntries([...rowIds].map(([i, rowId]) => [rowId, { at: found.lines?.[i]?.at }])),
    };
    result = { summary, before: t, where };
    return table;
  });
  return result;
}

/** Puts a table back as it was before an import. */
export const undoImport = (id, before) =>
  changeTable(id, (t) => {
    const now = new Date().toISOString();
    const old = new Map(before.rows.map((r) => [r.id, r]));
    return {
      ...before,
      columnsAt: now,
      rows: t.rows.map((row) => {
        const was = old.get(row.id);
        if (!was) return row.deletedAt ? row : { ...row, deletedAt: now, updatedAt: now };
        return was.updatedAt === row.updatedAt ? row : { ...was, deletedAt: was.deletedAt ?? null, updatedAt: now };
      }),
    };
  });

/** Moves a module or table to the trash, with the reminders of its rows. */
export async function deleteEntry(id) {
  const tables = new Set([id, ...(await db.notes.filter((n) => n.kind === 'table' && n.moduleId === id && !n.deletedAt).primaryKeys())]);
  await softDeleteNote(id);
  await followRemoved(id, (r) => tables.has(r.table));
}

/** Whether new rows of this table fill themselves in (utils/rowTools.js). */
export const setFillRows = (id, on) => updateNote(id, { fillRows: !!on });

/** Work view of a table: its board, timer, hours, charts, finished tasks and what changed in Excel. Off unless turned on. */
export const setWorkView = (id, on) => updateNote(id, { workView: !!on });

/** Brings a module or table back from the trash; a table brings its module with it. */
export async function restoreEntry(id) {
  const note = await db.notes.get(id);
  if (note?.kind === 'table') {
    const module = await db.notes.get(note.moduleId);
    if (!module) throw new Error('The module of this table was deleted permanently.');
    if (module.deletedAt) {
      await restoreNote(module.id);
      await followRestored(module.id);
    }
  }
  await restoreNote(id);
  await followRestored(id);
}

/** Deletes a module or table for good; a module takes its tables with it. */
export async function purgeEntry(id) {
  const tables = await db.notes.filter((n) => n.kind === 'table' && n.moduleId === id).primaryKeys();
  for (const tableId of tables) await purgeNote(tableId);
  await purgeNote(id);
}
