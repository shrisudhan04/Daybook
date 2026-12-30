/**
 * Time spent on the rows of a table. While a timer runs, the row says when it started (row.timer, an ISO time that
 * syncs with the row, so it can be stopped on another device). Stopping adds the hours to the table's Hours column,
 * and notes the day they were spent on (row.spent = { day: hours }), since the row's own date can be another day.
 */
import { toDayKey } from './date';
import { applyColumns, isSection, liveRows, newColumn, tidy } from './tables';

const NAMES = /^(hours?|hrs?|time spent|time taken|duration|effort)( ?\(.*\))?$/i;

/** A cell as hours: 1.5, "1,5" and "2 h" are hours; anything else gives null, an empty cell 0. */
export function toHours(value) {
  const text = tidy(value).replace(/\s*(h|hrs?|hours?)$/i, '').replace(/^(\d+),(\d{1,2})$/, '$1.$2');
  if (!text) return 0;
  return /^\d*\.?\d+$/.test(text) ? Number(text) : null;
}

/** The column the hours go in: a number column called Hours (or alike), or a text one that holds hours only. */
export function hoursColumn(table) {
  const named = table.columns.filter((c) => NAMES.test(tidy(c.name)));
  const rows = liveRows(table).filter((r) => !isSection(r));
  return named.find((c) => c.type === 'number') || named.find((c) => c.type === 'text' && rows.every((r) => toHours(r.cells[c.id]) !== null)) || null;
}

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * The hours of a row by day: [{ day, n }]. What a timer counted is on the day it ran, the rest (typed in) on the row's
 * own date. A cell changed to less than the timers counted goes by the row's date alone.
 */
export function hoursByDay(row, total, date) {
  const timed = Object.entries(row.spent || {}).map(([day, n]) => ({ day, n }));
  const rest = round2(total - timed.reduce((sum, t) => sum + t.n, 0));
  if (rest < 0) return [{ day: date, n: total }];
  return rest > 0 ? [...timed, { day: date, n: rest }] : timed;
}

/** The rows with a timer running: normally one. */
export const running = (table) => liveRows(table).filter((r) => r.timer && !isSection(r));

/** 75 minutes as "1:15:00". */
export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export const withTimer = (table, rowId, now) => ({
  ...table,
  rows: table.rows.map((r) => (r.id === rowId && !isSection(r) && !r.timer ? { ...r, timer: now, updatedAt: now } : r)),
});

/**
 * Stops a row's timer and adds its time to the Hours column, which is made when the table has none. Gives
 * { table, hours, column, start }; `hours` null when the timer wasn't running. With `drop` the time isn't kept.
 */
export function stopTimer(table, rowId, now, { drop = false } = {}) {
  const row = table.rows.find((r) => r.id === rowId);
  if (!row?.timer) return { table, hours: null, column: null };
  const start = row.timer;
  const without = (r) => {
    const { timer: _, ...rest } = r;
    return { ...rest, updatedAt: now };
  };
  if (drop) return { table: { ...table, rows: table.rows.map((r) => (r === row ? without(r) : r)) }, hours: 0, column: null, start };
  let next = table;
  let column = hoursColumn(table);
  if (!column) {
    const taken = table.columns.some((c) => /^hours$/i.test(tidy(c.name)));
    column = newColumn(taken ? 'Hours (timer)' : 'Hours', 'number');
    next = applyColumns(table, [...table.columns, column], table.main, now);
  }
  const before = toHours(row.cells[column.id]);
  if (before === null) throw new Error(`The ${column.name} cell of this row isn't a plain number, so the time can't be added. Change it, then stop the timer again.`);
  const day = toDayKey(new Date(start));
  const hours = Math.max(0.01, round2((Date.parse(now) - Date.parse(start)) / 3600000));
  return {
    table: { ...next, rows: next.rows.map((r) => (r.id === rowId ? { ...without(r), cells: { ...r.cells, [column.id]: String(round2(before + hours)) }, spent: { ...r.spent, [day]: round2((r.spent?.[day] || 0) + hours) } } : r)) },
    hours,
    column,
    start,
  };
}
