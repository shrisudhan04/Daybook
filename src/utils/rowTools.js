/**
 * What makes a table work as a daily log: today's rows, a text of the rows to paste in a message, new rows that fill
 * themselves in, and when each row's status changed. Pure rules; the table's own shape is in utils/tables.js.
 */
import { cellText, isSection, liveRows, mainColumn, sameText, tidy } from './tables';
import { hoursColumn } from './timeSpent';

const MOST_CHOICES = 12;

/** The column that says which day a row belongs to: the first date column. */
export const dayColumn = (table) => table.columns.find((c) => c.type === 'date') || null;

/** How many rows are of that day; 0 without a date column. */
export function rowsOfDay(table, day) {
  const column = dayColumn(table);
  return column ? liveRows(table).filter((r) => !isSection(r) && r.cells[column.id] === day).length : 0;
}

const WHOLE = /^\d{1,9}$/;

/** The column that numbers the rows (S No.): the first one, when it holds whole numbers only. Also as text, as from Excel. */
export function numberColumn(table) {
  const [first] = table.columns;
  if (first?.type !== 'number' && first?.type !== 'text') return null;
  const values = liveRows(table).filter((r) => !isSection(r)).map((r) => tidy(r.cells[first.id])).filter(Boolean);
  if (first.type === 'number') return values.length && !values.some((v) => WHOLE.test(v)) ? null : first;
  return values.length && values.every((v) => WHOLE.test(v)) ? first : null;
}

/** The text column that says what a row is about: the one with the most text in it. */
export function subjectColumn(table) {
  const number = numberColumn(table);
  const rows = liveRows(table).filter((r) => !isSection(r));
  const size = (c) => rows.reduce((n, r) => n + String(r.cells[c.id] ?? '').length, 0);
  return table.columns.filter((c) => c.type === 'text' && c !== number).reduce((best, c) => (!best || size(c) > size(best) ? c : best), null);
}

/** Text columns that work as a choice: the same few words come back in them (a service from an Excel file, say). */
export function repeatingColumns(table) {
  const rows = liveRows(table).filter((r) => !isSection(r));
  const skip = [numberColumn(table), subjectColumn(table), hoursColumn(table)];
  return table.columns.filter((c) => {
    if (c.type !== 'text' || skip.includes(c)) return false;
    const values = rows.map((r) => tidy(r.cells[c.id])).filter(Boolean);
    const kinds = new Set(values.map((v) => v.toLowerCase())).size;
    return kinds > 1 && kinds <= MOST_CHOICES && kinds <= values.length / 2 && values.length >= rows.length / 2;
  });
}

/** Whether a table is a daily log: as switched in its log settings, else by its name (Log, Logbook). */
export const isLog = (entry) => entry.fillRows ?? /\blog(s|book|books)?\b/i.test(entry.title || '');

/** Whether new rows fill themselves in: as switched, else in a log, and in a table used as one (Work view on, or with rows that repeat). */
export const fillsRows = (entry) => entry.fillRows ?? (isLog(entry) || !!entry.workView || entry.repeats?.length > 0);

/**
 * The values a new row starts with in such a table: the next number, today, and what the row before it has in the
 * choices left of the main status (the Service, say). Choices right of it (who it waits on) differ per row: left empty.
 */
export function filledCells(table, day, afterId) {
  const cells = {};
  const all = liveRows(table);
  const rows = all.filter((r) => !isSection(r));
  const number = numberColumn(table);
  if (number) {
    const numbers = rows.map((r) => tidy(r.cells[number.id])).filter((v) => WHOLE.test(v)).map(Number);
    cells[number.id] = String(Math.max(0, ...numbers) + 1);
  }
  const date = dayColumn(table);
  if (date) cells[date.id] = day;
  const at = afterId === undefined ? all.length : all.findIndex((r) => r.id === afterId) + 1;
  const last = all.slice(0, at).findLast((r) => !isSection(r));
  const main = mainColumn(table);
  const words = repeatingColumns(table); // a service that came from Excel as text
  for (const c of table.columns.slice(0, table.columns.indexOf(main))) {
    if (words.includes(c) && last?.cells[c.id]) cells[c.id] = last.cells[c.id];
    if (c.type === 'status' && last && c.options.some((o) => o.id === last.cells[c.id])) cells[c.id] = last.cells[c.id];
  }
  return cells;
}

/**
 * The rows as a text to paste in a message:
 *   Logbook, 30 Dec 2026
 *   - The task [Completed]
 *     Service: Both · Remarks: Ask first
 * A row nothing was written in yet (only what fills itself in) is left out. Gives { text, count }.
 * `columns` are the ones showing; `text(row, column)` gives a cell as shown; `skip` are the columns to leave out.
 */
export function updateText({ title, day, table, rows, columns = table.columns, text = (r, c) => cellText(c, r.cells[c.id]), skip = [] }) {
  const main = mainColumn(table);
  const number = numberColumn(table);
  const subject = columns.includes(subjectColumn(table)) ? subjectColumn(table) : null;
  const rest = columns.filter((c) => c !== main && c !== number && c !== subject && !skip.includes(c.id));
  const written = table.columns.filter((c) => c.type === 'text' && c !== number);
  const lines = [[title, day].filter(Boolean).join(', ')];
  let count = 0;
  for (const row of rows) {
    if (isSection(row)) {
      lines.push('', tidy(row.section));
      continue;
    }
    if (written.length && !written.some((c) => tidy(text(row, c)))) continue;
    const status = main && columns.includes(main) ? tidy(text(row, main)) : '';
    const about = subject ? String(text(row, subject)).split('\n').map(tidy).filter(Boolean) : [];
    const facts = rest.map((c) => [c.name, tidy(text(row, c))]).filter(([, v]) => v).map(([name, v]) => `${name}: ${v}`);
    if (!about.length && !facts.length && !status) continue;
    if (!about.length && facts.length) about.push(facts.shift());
    count += 1;
    const tag = status ? ` [${status}]` : '';
    lines.push(`- ${about[0] || ''}${tag}`.replace(/^- {2}/, '- '), ...about.slice(1).map((l) => `  ${l}`));
    if (facts.length) lines.push(`  ${facts.join(' · ')}`);
  }
  return { text: lines.join('\n').trim(), count };
}

const MOST_CHANGES = 50;

/** The first entry of a row's history. */
export const firstLog = (table, cells, now) => {
  const main = mainColumn(table);
  return main ? [{ at: now, to: cellText(main, cells[main.id]) }] : null;
};

/**
 * Adds to each row's `log` ([{ at, from, to }], as words, so a status removed later still reads well) when its main
 * status changed between two versions of the table. The log only ever grows: an undo is a change of its own.
 */
export function withStatusLog(before, after, now) {
  if (before === after || !before?.rows || !after?.rows) return after;
  const [was, is] = [mainColumn(before), mainColumn(after)];
  // Another column shows the status now: that isn't a change of the rows.
  const comparable = was && is && was.id === is.id;
  const old = new Map(before.rows.map((r) => [r.id, r]));
  let changed = false;
  const rows = after.rows.map((row) => {
    const past = old.get(row.id);
    if (!past || past === row) return row;
    let log = past.log;
    if (comparable && !isSection(row) && !isSection(past)) {
      const [from, to] = [cellText(was, past.cells?.[was.id]), cellText(is, row.cells?.[is.id])];
      const same = past.cells?.[was.id] === row.cells?.[is.id]; // only renamed
      if (!same && !sameText(from, to)) log = [...(log || []), { at: now, from, to }].slice(-MOST_CHANGES);
    }
    if (log === row.log) return row;
    changed = true;
    const { log: _, ...plain } = row;
    return log ? { ...plain, log } : plain;
  });
  return changed ? { ...after, rows } : after;
}
