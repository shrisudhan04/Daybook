import { db } from '../db/database';
import { newId } from '../utils/cx';
import {
  applyColumns, buildTable, cellText, isSection, liveRows, mainColumn, parseDay, placeRow, sameText, starterColumns, TABLE_LIMITS, tidy,
} from '../utils/tables';
import { createNote, purgeNote, restoreNote, softDeleteNote, updateNote } from './noteService';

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
    for (const { title, subtitle = '', table } of tables) {
      order += 1;
      added.push(
        await createNote({
          title: cleanTitle(title),
          kind: 'table',
          extra: { moduleId, order, subtitle: cleanSubtitle(subtitle), table: table || buildTable(starterColumns(), []) },
        }),
      );
    }
    return added;
  });
}

/** Changes the title and subtitle of a module or table. */
export const renameEntry = async (id, { title, subtitle }) =>
  updateNote(id, { title: cleanTitle(title), subtitle: cleanSubtitle(subtitle) });

/** Reads the table fresh and writes back a changed copy, so quick edits to different cells never undo each other. */
function changeTable(id, change) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (note?.kind !== 'table') throw new Error('This table no longer exists.');
    const table = change(note.table);
    return table === note.table ? note : updateNote(id, { table });
  });
}

const changeRow = (id, rowId, change) =>
  changeTable(id, (t) => {
    const row = t.rows.find((r) => r.id === rowId);
    if (!row) throw new Error('This row no longer exists.');
    const next = change(row, t);
    return next === row ? t : { ...t, rows: t.rows.map((r) => (r === row ? { ...next, updatedAt: new Date().toISOString() } : r)) };
  });

/** What gets stored for something typed into a column. Throws when it doesn't fit the column. */
function cleanValue(column, value) {
  const text = String(value ?? '').replace(/\s+$/, '');
  if (!text.trim()) return undefined;
  if (column.type === 'status') return column.options.some((o) => o.id === text) ? text : undefined;
  if (text.length > TABLE_LIMITS.cell) throw new Error(`Keep a cell under ${TABLE_LIMITS.cell} characters.`);
  if (column.type === 'number' && !/^[-+]?[\d\s,.]*\d%?$/.test(text.trim())) throw new Error(`"${column.name}" takes numbers only.`);
  if (column.type === 'date') {
    const day = parseDay(text);
    if (!day) throw new Error(`"${column.name}" takes dates only.`);
    return day;
  }
  return column.type === 'number' ? text.trim() : text;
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

/** Adds a row, or a heading with `section`, after a row (null for the top, left out for the end). */
export async function addRow(id, { afterId, section } = {}) {
  const row = { id: newId() };
  await changeTable(id, (t) => {
    if (liveRows(t).length >= TABLE_LIMITS.rows) throw new Error(`A table can have up to ${TABLE_LIMITS.rows} rows.`);
    Object.assign(row, { order: placeRow(t.rows, row, afterId), updatedAt: new Date().toISOString() });
    if (section !== undefined) row.section = section;
    else row.cells = startingCells(t);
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

/** The filled cells a change to the columns would empty: [{ name, count }]. Throws when the change can't be made. */
export function lostByColumns(table, columns, main) {
  const after = new Map(applyColumns(table, columns, main).rows.map((r) => [r.id, r]));
  const rows = liveRows(table).filter((r) => !isSection(r));
  return table.columns.flatMap((c) => {
    const count = rows.filter((r) => cellText(c, r.cells[c.id]) && !after.get(r.id).cells[c.id]).length;
    return count ? [{ name: c.name, count }] : [];
  });
}

export const deleteEntry = softDeleteNote;

/** Brings a module or table back from the trash; a table brings its module with it. */
export async function restoreEntry(id) {
  const note = await db.notes.get(id);
  if (note?.kind === 'table') {
    const module = await db.notes.get(note.moduleId);
    if (!module) throw new Error('The module of this table was deleted permanently.');
    if (module.deletedAt) await restoreNote(module.id);
  }
  return restoreNote(id);
}

/** Deletes a module or table for good; a module takes its tables with it. */
export async function purgeEntry(id) {
  const tables = await db.notes.filter((n) => n.kind === 'table' && n.moduleId === id).primaryKeys();
  for (const tableId of tables) await purgeNote(tableId);
  await purgeNote(id);
}
