/**
 * What a daily log does by itself, each day: rows that repeat, and rows that wait too long. Pure rules; the daily run
 * is in services/dailyRows.js. Both are kept with the table's note:
 *   repeats:  [{ id, cells: { [columnId]: value }, days: [0-6, 0 is Sunday] }]
 *   waitDays: how many days a row may wait; 0 or missing is off
 *   waitTold: { [rowId]: since }, the waits a reminder was already set for
 */
import { getDay } from 'date-fns';
import { atTime, fromDayKey, toDayKey } from './date';
import { filledCells, firstLog, numberColumn, dayColumn, subjectColumn } from './rowTools';
import { hoursColumn } from './timeSpent';
import { cellText, isSection, liveRows, mainColumn, placeRow, sameText, TABLE_LIMITS, tidy } from './tables';

export const isWaitingStatus = (label) => /^(waiting|pending|(on )?hold|blocked)\b/i.test(tidy(label));

/** Since when a row has the waiting status it has now (an ISO time or a day); null when it isn't waiting, or it can't be told. */
export function waitingSince(table, row) {
  const main = mainColumn(table);
  if (!main || isSection(row) || !isWaitingStatus(cellText(main, row.cells[main.id]))) return null;
  // From one kind of waiting to another it goes on waiting.
  const log = row.log || [];
  let first = null;
  for (let i = log.length - 1; i >= 0 && isWaitingStatus(log[i].to); i -= 1) first = log[i];
  const date = dayColumn(table);
  const day = (date && row.cells[date.id]) || null;
  if (!first) return day;
  // Waiting since it was added: a row written down later than its own date counts from that date.
  return first.from === undefined && day && day < toDayKey(new Date(first.at)) ? day : first.at;
}

/** For how many days a row has been waiting; 0 when it isn't. */
export function waitingDays(table, row, today) {
  const since = waitingSince(table, row);
  if (!since) return 0;
  const from = since.length > 10 ? toDayKey(new Date(since)) : since;
  return Math.max(0, Math.round((fromDayKey(today) - fromDayKey(from)) / 86400000));
}

/** The rows waiting for at least `limit` days, as a map of their id to the days. */
export function waitingTooLong(table, limit, today) {
  const late = new Map();
  if (!(limit > 0)) return late;
  for (const row of liveRows(table)) {
    const days = waitingDays(table, row, today);
    if (days >= limit) late.set(row.id, days);
  }
  return late;
}

/** What a repeating row takes from the row it is made from: not its number, date, hours or status, which are each day's own. */
export function repeatCells(table, row) {
  const own = [numberColumn(table), dayColumn(table), hoursColumn(table), mainColumn(table)].filter(Boolean).map((c) => c.id);
  return Object.fromEntries(table.columns.filter((c) => !own.includes(c.id) && c.type !== 'date' && row.cells[c.id] && !String(row.cells[c.id]).startsWith('=')).map((c) => [c.id, row.cells[c.id]]));
}

export const repeatName = (table, repeat) => {
  const subject = subjectColumn(table);
  const text = (c) => tidy(cellText(c, repeat.cells[c.id]));
  return (subject && text(subject)) || table.columns.map(text).find(Boolean) || 'Row';
};

/** The row's id is made from the day, so two devices that both add it end up with one row. */
export const repeatRowId = (repeat, day) => `repeat-${repeat.id}-${day}`;

/** The table with the rows that repeat on this day added, each once: one you deleted stays deleted. */
export function withRepeats(table, repeats, day, now) {
  let next = table;
  for (const repeat of repeats || []) {
    const id = repeatRowId(repeat, day);
    if (!repeat.days?.includes(getDay(fromDayKey(day))) || next.rows.some((r) => r.id === id) || liveRows(next).length >= TABLE_LIMITS.rows) continue;
    const [number, date, main] = [numberColumn(next), dayColumn(next), mainColumn(next)];
    const filled = filledCells(next, day);
    const cells = {};
    for (const c of [number, date]) if (c && filled[c.id]) cells[c.id] = filled[c.id];
    const pending = main?.options.find((o) => sameText(o.label, 'Pending'));
    if (pending) cells[main.id] = pending.id;
    for (const c of next.columns) if (repeat.cells[c.id] && (c.type !== 'status' || c.options.some((o) => o.id === repeat.cells[c.id]))) cells[c.id] = repeat.cells[c.id];
    // As old as the day itself, so what another device already did with this row today stays.
    const row = { id, updatedAt: atTime(day, '00:00').toISOString(), cells };
    row.order = placeRow(next.rows, row);
    const log = firstLog(next, cells, now);
    if (log) row.log = log;
    next = { ...next, rows: [...next.rows, row] };
  }
  return next;
}
