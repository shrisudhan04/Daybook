/**
 * Rows shown under headings by status, service, day, week or month. Only a way of looking: the table's own order and
 * headings stay as they are. The headings made here are rows { id: 'group:…', section, group: { key, count, hours } }.
 */
import { addDays, format, startOfWeek } from 'date-fns';
import { fromDayKey, toDayKey } from './date';
import { dayColumn } from './rowTools';
import { cellText, isSection, tidy } from './tables';
import { hoursColumn, round2, toHours } from './timeSpent';

const PERIODS = ['day', 'week', 'month'];
const plain = (row, c) => cellText(c, row.cells[c.id]);

/** "22 – 28 Dec 2026", with the month and year said once when they are the same. */
export function weekName(start) {
  const [a, b] = [fromDayKey(start), addDays(fromDayKey(start), 6)];
  const from = a.getFullYear() !== b.getFullYear() ? 'd MMM yyyy' : a.getMonth() !== b.getMonth() ? 'd MMM' : 'd';
  return `${format(a, from)} – ${format(b, 'd MMM yyyy')}`;
}

export const weekStart = (day, weekStartsOn = 1) => toDayKey(startOfWeek(fromDayKey(day), { weekStartsOn }));

/** Whether a table can be grouped `by` this: one of the periods, or a column it still has. */
export const canGroup = (table, by) => (PERIODS.includes(by) ? !!dayColumn(table) : table.columns.some((c) => c.id === by));

/**
 * The rows with a heading above each group: statuses in their own order, words A to Z, days with the newest first, and
 * what isn't filled in last. `folded` holds the keys of the groups to show closed.
 */
export function groupRows(table, rows, by, { today, weekStartsOn = 1, text = plain, folded = {} } = {}) {
  if (!canGroup(table, by)) return rows;
  const period = PERIODS.includes(by);
  const column = period ? dayColumn(table) : table.columns.find((c) => c.id === by);
  const hours = hoursColumn(table);
  const groups = new Map();
  for (const row of rows) {
    if (isSection(row)) continue;
    let key;
    let name;
    let color;
    if (period) {
      const day = row.cells[column.id] || '';
      key = !day ? '' : by === 'day' ? day : by === 'week' ? weekStart(day, weekStartsOn) : day.slice(0, 7);
      if (key && by === 'day') name = `${format(fromDayKey(key), 'EEEE, d MMM yyyy')}${key === today ? ' (today)' : ''}`;
      else if (key && by === 'week') name = `${weekName(key)}${today && key === weekStart(today, weekStartsOn) ? ' (this week)' : ''}`;
      else if (key) name = format(fromDayKey(`${key}-01`), 'MMMM yyyy');
    } else if (column.type === 'status') {
      const option = column.options.find((o) => o.id === row.cells[column.id]);
      key = option?.id || '';
      name = option?.label;
      color = option?.color;
    } else {
      name = tidy(text(row, column));
      key = name.toLowerCase();
    }
    if (!groups.has(key)) groups.set(key, { key, name: key ? name : period ? 'No date' : 'Not set', color, rows: [] });
    groups.get(key).rows.push(row);
  }
  const place = (g) => column.options.findIndex((o) => o.id === g.key);
  const order = [...groups.values()].sort((a, b) => {
    if (!a.key || !b.key) return (a.key ? 0 : 1) - (b.key ? 0 : 1);
    if (period) return b.key.localeCompare(a.key);
    return column.type === 'status' ? place(a) - place(b) : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
  return order.flatMap((g) => {
    const total = hours ? round2(g.rows.reduce((n, r) => n + (toHours(text(r, hours)) || 0), 0)) : 0;
    const head = { id: `group:${by}:${g.key}`, section: g.name, group: { key: g.key, count: g.rows.length, hours: total, color: g.color, folded: !!folded[g.key] } };
    return folded[g.key] ? [head] : [head, ...g.rows];
  });
}
