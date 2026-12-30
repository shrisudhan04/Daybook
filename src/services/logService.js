/** Finished tasks as rows of a daily log, and the timers of rows (utils/timeSpent). */
import { db } from '../db/database';
import { fillsRows, dayColumn, subjectColumn } from '../utils/rowTools';
import { isSection, liveRows, mainColumn, sameText } from '../utils/tables';
import { running, stopTimer, withTimer } from '../utils/timeSpent';
import { toDayKey } from '../utils/date';
import { addRow, editTable, removeRow } from './moduleService';

const LAST = 'daybook-task-log';

/** The tables that are a log (a Logbook, or one with Fill in new rows on) with Work view on, the one used last first. */
export async function logTables() {
  const modules = new Set((await db.notes.filter((n) => n.kind === 'module' && !n.deletedAt).toArray()).map((m) => m.id));
  const tables = await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt && !!n.table && n.workView && modules.has(n.moduleId) && fillsRows(n)).toArray();
  const usable = tables.filter((t) => dayColumn(t.table) && logSubject(t.table));
  const last = localStorage.getItem(LAST);
  return usable.sort((a, b) => (b.id === last) - (a.id === last) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

const logSubject = (table) => subjectColumn(table) || null;

export const isLogged = (table, taskId) => liveRows(table).some((r) => r.task === taskId);

/** What a finished task puts in a new row, on top of what fills itself in. */
export function cellsOfTask(table, task, day) {
  const cells = { [logSubject(table).id]: task.title };
  const main = mainColumn(table);
  const done = main?.options.find((o) => o.done);
  if (done) cells[main.id] = done.id;
  const date = dayColumn(table);
  if (date) cells[date.id] = day;
  // A category called like one of the log's choices (a service, say) picks that one.
  for (const c of table.columns) {
    const option = c.type === 'status' && c !== main && task.category && c.options.find((o) => sameText(o.label, task.category));
    if (option) cells[c.id] = option.id;
  }
  return cells;
}

/** Adds a finished task to a log. Gives the row. */
export async function logTask(task, tableId) {
  const entry = await db.notes.get(tableId);
  if (!entry?.table || entry.deletedAt) throw new Error('This log no longer exists.');
  const row = await addRow(tableId, { cells: cellsOfTask(entry.table, task, toDayKey()), task: task.id });
  localStorage.setItem(LAST, tableId);
  return row;
}
export const unlogTask = (tableId, rowId) => removeRow(tableId, rowId);

/**
 * Starts a row's timer. Only one runs at a time: any other is stopped first, and its time added. Gives what was
 * stopped: [{ id, title, hours }].
 */
export async function startRowTimer(id, rowId) {
  const stopped = [];
  for (const t of await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt && !!n.table?.rows?.some((r) => r.timer && !r.deletedAt)).toArray()) {
    for (const row of running(t.table)) {
      if (t.id === id && row.id === rowId) return stopped;
      const { hours } = await stopRowTimer(t.id, row.id);
      if (hours !== null) stopped.push({ id: t.id, title: t.title, hours });
    }
  }
  await editTable(id, (t) => {
    const row = t.rows.find((r) => r.id === rowId);
    if (!row || row.deletedAt || isSection(row)) throw new Error('This row no longer exists.');
    return withTimer(t, rowId, new Date().toISOString());
  });
  return stopped;
}

/** Stops a row's timer. Gives { hours, column, made, linked, before }: `made` when
 * the Hours column is new, `linked` when the table has an Excel file, `before` the row as it was, for undoStop. */
export async function stopRowTimer(id, rowId, options) {
  let out;
  await editTable(id, (t) => {
    const { table, ...rest } = stopTimer(t, rowId, new Date().toISOString(), options);
    out = { ...rest, made: table.columns.length > t.columns.length, linked: false, before: t.rows.find((r) => r.id === rowId) };
    return table;
  });
  out.linked = !!(await db.notes.get(id))?.excel;
  return out;
}

/** The timer goes on as if it had not been stopped. */
export const undoStop = (id, { before, column }) =>
  editTable(id, (t) => ({
    ...t,
    rows: t.rows.map((r) => {
      if (r.id !== before.id) return r;
      const cells = { ...r.cells };
      if (column) {
        if (before.cells[column.id] === undefined) delete cells[column.id];
        else cells[column.id] = before.cells[column.id];
      }
      const { spent: _, ...rest } = r;
      return { ...rest, ...(before.spent ? { spent: before.spent } : {}), cells, timer: before.timer, updatedAt: new Date().toISOString() };
    }),
  }));
