/**
 * Sorting, filtering and finding in a module table, the way Excel does it. None of it changes the table itself.
 *   sort:    { column, dir: 'asc' | 'desc' }
 *   filters: { [columnId]: { type, values: [key] } or { type, op, value, value2? } }
 */
import { parseDay, cellText, isSection, liveRows, tidy, visibleRows } from './tables';

export const BLANK = '';

/** What makes two cells the same in a filter. A status is known by its id, so renaming it keeps the filter. */
export const cellKey = (column, value) =>
  column.type === 'status' ? (column.options.some((o) => o.id === value) ? value : BLANK) : tidy(cellText(column, value)).toLowerCase();

const asNumber = (text) => {
  const t = text.replace(/[\s,%]/g, '');
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Compares two texts of a column: numbers by value and before other text, the rest alphabetically. */
function compare(column, a, b) {
  if (column.type === 'number') {
    const [x, y] = [asNumber(a), asNumber(b)];
    if (x !== null && y !== null) return x - y;
    if (x !== null || y !== null) return x !== null ? -1 : 1;
  }
  return collator.compare(a, b);
}

export const CONDITIONS = {
  text: [
    { value: 'contains', label: 'Contains' },
    { value: 'notContains', label: 'Does not contain' },
    { value: 'equals', label: 'Equals' },
    { value: 'notEquals', label: 'Does not equal' },
    { value: 'starts', label: 'Begins with' },
    { value: 'ends', label: 'Ends with' },
  ],
  number: [
    { value: 'equals', label: 'Equals' },
    { value: 'notEquals', label: 'Does not equal' },
    { value: 'above', label: 'Greater than' },
    { value: 'atLeast', label: 'Greater than or equal to' },
    { value: 'below', label: 'Less than' },
    { value: 'atMost', label: 'Less than or equal to' },
    { value: 'between', label: 'Between' },
  ],
  date: [
    { value: 'equals', label: 'On' },
    { value: 'below', label: 'Before' },
    { value: 'above', label: 'After' },
    { value: 'between', label: 'Between' },
  ],
};
CONDITIONS.status = CONDITIONS.text;

export const SORT_LABELS = {
  text: ['Sort A to Z', 'Sort Z to A'],
  status: ['Sort A to Z', 'Sort Z to A'],
  number: ['Sort smallest to largest', 'Sort largest to smallest'],
  date: ['Sort oldest to newest', 'Sort newest to oldest'],
};

/** Why a condition can't be used yet, or '' when it can. */
export function conditionProblem(column, { op, value, value2 }) {
  for (const v of op === 'between' ? [value, value2] : [value]) {
    if (!tidy(v)) return 'Fill in what to compare with.';
    if (column.type === 'number' && asNumber(tidy(v)) === null) return 'Write a number.';
    if (column.type === 'date' && !parseDay(v)) return 'Choose a date.';
  }
  return '';
}

function meets(column, text, { op, value, value2 }) {
  const a = tidy(text).toLowerCase();
  const b = tidy(value).toLowerCase();
  if (column.type === 'number' || column.type === 'date') {
    const of = (t) => (column.type === 'number' ? asNumber(t) : parseDay(t));
    const [x, y] = [of(a), of(b)];
    if (op === 'notEquals') return x !== y;
    if (x === null || y === null) return false;
    if (op === 'equals') return x === y;
    if (op === 'above') return x > y;
    if (op === 'atLeast') return x >= y;
    if (op === 'below') return x < y;
    if (op === 'atMost') return x <= y;
    const z = of(tidy(value2));
    return z !== null && x >= (y < z ? y : z) && x <= (y < z ? z : y);
  }
  if (op === 'contains') return a.includes(b);
  if (op === 'notContains') return !a.includes(b);
  if (op === 'starts') return a.startsWith(b);
  if (op === 'ends') return a.endsWith(b);
  return op === 'notEquals' ? a !== b : a === b;
}

/** The filters that still fit the table: not those of a column that was removed or became another type. */
export const usableFilters = (table, filters = {}) =>
  table.columns.flatMap((column) => {
    const filter = filters[column.id];
    return filter?.type === column.type ? [{ column, filter }] : [];
  });

/** The rows to show. Headings stay where they are, with the matching rows under each in the order you sort by. */
export function viewRows(table, { query, status, filters, sort, day, only } = {}) {
  let rows = visibleRows(table, { query, status });
  const active = usableFilters(table, filters).map(({ column, filter }) => {
    const values = filter.values && new Set(filter.values);
    return (row) => (values ? values.has(cellKey(column, row.cells[column.id])) : meets(column, cellText(column, row.cells[column.id]), filter));
  });
  // `day` is { column, value }: only the rows of that day.
  if (day) active.push((row) => row.cells[day.column] === day.value);
  // `only` is a map or set of the row ids to keep.
  if (only) active.push((row) => only.has(row.id));
  if (active.length) {
    const kept = rows.filter((r) => isSection(r) || active.every((test) => test(r)));
    rows = kept.filter((r, i) => !isSection(r) || (kept[i + 1] && !isSection(kept[i + 1])));
  }
  const column = sort && table.columns.find((c) => c.id === sort.column);
  if (!column) return rows;
  const out = [];
  let group = [];
  const flush = () => {
    const texts = new Map(group.map((r) => [r, tidy(cellText(column, r.cells[column.id]))]));
    group.sort((a, b) => {
      const [x, y] = [texts.get(a), texts.get(b)];
      if (!x || !y) return (x ? 0 : 1) - (y ? 0 : 1); // blanks last, either way
      return sort.dir === 'desc' ? compare(column, y, x) : compare(column, x, y);
    });
    out.push(...group);
    group = [];
  };
  for (const row of rows) {
    if (isSection(row)) {
      flush();
      out.push(row);
    } else group.push(row);
  }
  flush();
  return out;
}

/** What a column's filter can choose from, given the other filters: [{ key, label, color? }], blanks last. */
export function filterChoices(table, column, filters = {}) {
  const others = { ...filters, [column.id]: undefined };
  const found = new Map();
  for (const row of viewRows(table, { filters: others })) {
    if (isSection(row)) continue;
    const value = row.cells[column.id];
    const key = cellKey(column, value);
    if (!found.has(key)) {
      found.set(key, { key, label: key === BLANK ? '' : tidy(cellText(column, value)), color: column.options?.find((o) => o.id === value)?.color });
    }
  }
  return [...found.values()].sort((a, b) => {
    if (!a.label || !b.label) return (a.label ? 0 : 1) - (b.label ? 0 : 1);
    return compare(column, a.label, b.label);
  });
}

/** A pattern for the text as typed, with Excel's two options. */
function pattern(find, { matchCase, whole } = {}) {
  const text = find.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  return new RegExp(whole ? `^${text}$` : text, matchCase ? 'gu' : 'giu');
}

/** The cells of `rows` that contain the text, row by row: [{ rowId, columnId }]; columnId is null for a heading. */
export function findCells(table, rows, find, options = {}) {
  if (!find) return [];
  const test = pattern(find, options);
  const has = (text) => text !== '' && text.search(test) >= 0;
  const columns = options.column ? table.columns.filter((c) => c.id === options.column) : table.columns;
  return rows.flatMap((row) => {
    if (isSection(row)) return !options.column && has(row.section) ? [{ rowId: row.id, columnId: null }] : [];
    return columns.filter((c) => has(cellText(c, row.cells[c.id]))).map((c) => ({ rowId: row.id, columnId: c.id }));
  });
}

/** A text cut into parts, to mark the matches: [{ text, match }]. */
export function splitMatches(text, find, options) {
  const parts = [];
  let at = 0;
  if (find) {
    for (const m of text.matchAll(pattern(find, options))) {
      if (m.index > at) parts.push({ text: text.slice(at, m.index), match: false });
      parts.push({ text: m[0], match: true });
      at = m.index + m[0].length;
    }
  }
  if (at < text.length) parts.push({ text: text.slice(at), match: false });
  return parts;
}

/** The text with every match replaced; what you replace with is used exactly as typed. */
export const replaceText = (text, find, replacement, options) => text.replace(pattern(find, options), () => replacement);

export const rowCount = (rows) => rows.filter((r) => !isSection(r)).length;
export const allRowCount = (table) => rowCount(liveRows(table));
