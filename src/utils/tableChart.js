/**
 * What the charts of a table show: how many rows, or a number column added up (Hours, say), by status, by another
 * choice such as the service, or by day, week or month. Pure; the drawing is in components/modules/TableCharts.
 */
import { addDays, addMonths, addWeeks, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { fromDayKey, toDayKey } from './date';
import { dayColumn, numberColumn, subjectColumn } from './rowTools';
import { cellText, isSection, liveRows, mainColumn, tidy } from './tables';
import { hoursByDay, hoursColumn, round2, toHours } from './timeSpent';

const MOST_GROUPS = 12;
const PERIODS = { day: 14, week: 8, month: 6 };

/** What can be measured: [{ value, label }], where '' counts the rows. */
export function chartMeasures(table) {
  const number = numberColumn(table);
  const hours = hoursColumn(table);
  const columns = table.columns.filter((c) => (c.type === 'number' && c !== number) || c === hours);
  return [{ value: '', label: 'Number of rows' }, ...columns.map((c) => ({ value: c.id, label: c.name }))];
}

/** Text columns that work as a choice: the same few words come back in them (a service from an Excel file, say). */
export function repeatingColumns(table) {
  const rows = liveRows(table).filter((r) => !isSection(r));
  const skip = [numberColumn(table), subjectColumn(table), hoursColumn(table)];
  return table.columns.filter((c) => {
    if (c.type !== 'text' || skip.includes(c)) return false;
    const values = rows.map((r) => tidy(r.cells[c.id])).filter(Boolean);
    const kinds = new Set(values.map((v) => v.toLowerCase())).size;
    return kinds > 1 && kinds <= MOST_GROUPS && kinds <= values.length / 2 && values.length >= rows.length / 2;
  });
}

/** What it can be split by: [{ value, label }]. Text columns count when the same few words come back in them. */
export function chartGroups(table) {
  const main = mainColumn(table);
  const choices = [main, ...table.columns.filter((c) => c.type === 'status' && c !== main), ...repeatingColumns(table)];
  return [
    ...choices.filter(Boolean).map((c) => ({ value: c.id, label: c.name })),
    ...(dayColumn(table) ? [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }] : []),
  ];
}

/** `text(row, column)` gives a cell as shown, so a formula counts as its result. */
const measured = (table, measure, text) => {
  const column = measure && table.columns.find((c) => c.id === measure);
  return (row) => (column ? toHours(String(text(row, column)).replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[^\d.,\-]+$/, '')) || 0 : 1);
};
const plain = (row, c) => cellText(c, row.cells[c.id]);

/**
 * The chart: { kind: 'bars', items: [{ name, count, color }] } or { kind: 'time', data, series }, with `total`, and
 * `left`: how many rows it leaves out for having no date, or one outside the days shown.
 */
export function chartOf(table, rows, { measure = '', by, today, weekStartsOn = 1, text = plain }) {
  const data = rows.filter((r) => !isSection(r));
  const size = measured(table, measure, text);
  const sum = (list) => round2(list.reduce((n, r) => n + size(r), 0));
  if (PERIODS[by]) return overTime(table, data, { by, today, weekStartsOn, size, hours: !!measure && measure === hoursColumn(table)?.id });
  const column = table.columns.find((c) => c.id === by);
  if (!column) return { kind: 'bars', items: [], total: 0, left: 0 };
  let items;
  if (column.type === 'status') {
    const known = new Set(column.options.map((o) => o.id));
    items = column.options.map((o) => ({ name: o.label, color: o.color, count: sum(data.filter((r) => r.cells[column.id] === o.id)) }));
    items.push({ name: 'Not set', color: 'grey', count: sum(data.filter((r) => !known.has(r.cells[column.id]))) });
  } else {
    const groups = new Map();
    for (const r of data) {
      const name = tidy(text(r, column)) || 'Not set';
      const key = name.toLowerCase();
      if (!groups.has(key)) groups.set(key, { name, rows: [] });
      groups.get(key).rows.push(r);
    }
    items = [...groups.values()].map((g) => ({ name: g.name, count: sum(g.rows) })).sort((a, b) => b.count - a.count);
    if (items.length > MOST_GROUPS) items = [...items.slice(0, MOST_GROUPS - 1), { name: 'Other', count: round2(items.slice(MOST_GROUPS - 1).reduce((n, i) => n + i.count, 0)) }];
  }
  return { kind: 'bars', items: items.filter((i) => i.count > 0), total: sum(data), left: 0 };
}

function overTime(table, rows, { by, today, weekStartsOn, size, hours }) {
  const date = dayColumn(table);
  const main = mainColumn(table);
  const dayOf = (r) => (date && r.cells[date.id]) || null;
  const parts = rows.flatMap((r) => (hours ? hoursByDay(r, size(r), dayOf(r)) : [{ day: dayOf(r), n: size(r) }]).filter((p) => p.day).map((p) => ({ ...p, row: r })));
  const sum = (list) => round2(list.reduce((n, p) => n + p.n, 0));
  const startOf = { day: (d) => d, week: (d) => startOfWeek(d, { weekStartsOn }), month: startOfMonth }[by];
  const back = { day: (d, n) => addDays(d, -n), week: (d, n) => addWeeks(d, -n), month: (d, n) => addMonths(d, -n) }[by];
  // Up to today; an old table up to its last day.
  const last = parts.map((p) => p.day).filter((d) => d <= today).sort().at(-1);
  const first = toDayKey(back(startOf(fromDayKey(today)), PERIODS[by] - 1));
  const end = startOf(fromDayKey(last && last < first ? last : today));
  const periods = Array.from({ length: PERIODS[by] }, (_, i) => back(end, PERIODS[by] - 1 - i));
  const options = main ? [...main.options.map((o) => ({ id: o.id, label: o.label, color: o.color })), { id: null, label: 'Not set', color: 'grey' }] : [{ id: undefined, label: 'Rows', color: 'blue' }];
  const known = new Set(main?.options.map((o) => o.id));
  const is = (r, o) => !main || (o.id === null ? !known.has(r.cells[main.id]) : r.cells[main.id] === o.id);
  for (const p of parts) p.at = toDayKey(startOf(fromDayKey(p.day)));
  const shown = new Set();
  const data = periods.map((d) => {
    const startKey = toDayKey(d);
    const mine = parts.filter((p) => p.at === startKey);
    mine.forEach((p) => shown.add(p));
    const long = by === 'day' ? format(d, 'EEEE d MMM') : by === 'month' ? format(d, 'MMMM yyyy') : `${format(d, 'd MMM')} to ${format(endOfWeek(d, { weekStartsOn }), 'd MMM')}`;
    return { startKey, label: format(d, by === 'month' ? 'MMM' : 'd MMM'), long, ...Object.fromEntries(options.map((o, i) => [`s${i}`, sum(mine.filter((p) => is(p.row, o)))])) };
  });
  const series = options.map((o, i) => ({ key: `s${i}`, label: o.label, color: 'var(--tone)', className: `status--${o.color}` })).filter((s) => data.some((d) => d[s.key] > 0));
  return { kind: 'time', data, series, total: sum([...shown]), left: rows.length - new Set([...shown].map((p) => p.row)).size };
}
