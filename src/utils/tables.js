/**
 * Pure rules for module tables. A table is a note with kind 'table':
 *   table: { columns, columnsAt, main, rows }
 *   column: { id, name, type: text | number | date | status, options?, width? }
 *   option (of a status column): { id, label, color, done }
 *   row:    { id, order, updatedAt, deletedAt?, cells: { [columnId]: value } }  or  { ..., section: 'Heading' }
 * A status cell holds the option's id, so renaming or recolouring a status needs no change to the rows.
 */
import { newId } from './cx';
import { isDayKey } from './date';

export const TABLE_LIMITS = { rows: 2000, columns: 40, name: 120, label: 60, cell: 20000, title: 200, subtitle: 500 };

export const COLUMN_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'status', label: 'Status' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
];

/** Colour names, so light and dark can each use their own shade (styles/modules.css). */
export const COLORS = ['green', 'blue', 'amber', 'red', 'purple', 'teal', 'orange', 'pink', 'grey'];

const WORDS = {
  green: ['completed', 'complete', 'done', 'closed', 'confirmed', 'approved', 'passed', 'live', 'yes', 'resolved', 'tested', 'fixed', 'finished', 'low'],
  blue: ['in progress', 'ongoing', 'started', 'wip', 'in review', 'built', 'active', 'doing'],
  amber: ['pending', 'open', 'to do', 'todo', 'waiting', 'on hold', 'hold', 'medium'],
  red: ['blocked', 'rejected', 'failed', 'overdue', 'no', 'high', 'critical', 'urgent'],
  purple: ['query', 'question', 'new requirement', 'new'],
  orange: ['change', 'changed', 'rework', 'reopened'],
  grey: ['not started', 'n/a', 'na', 'cancelled', 'canceled', 'draft', 'deferred', 'not applicable'],
};
const COLOR_FOR = new Map(Object.entries(WORDS).flatMap(([color, words]) => words.map((w) => [w, color])));
const DONE_WORDS = new Set(['completed', 'complete', 'done', 'closed', 'finished', 'resolved']);
const WORKING_WORDS = new Set(['in progress', 'ongoing', 'started', 'wip', 'in review', 'active', 'doing']);
/** Words that say how far something is, unlike "Confirmed" or "Phase 1". */
const PROGRESS_WORDS = new Set([
  ...DONE_WORDS, ...WORDS.blue, 'pending', 'open', 'to do', 'todo', 'waiting', 'on hold', 'not started', 'blocked', 'overdue', 'query',
]);

export const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const sameText = (a, b) => tidy(a).toLowerCase() === tidy(b).toLowerCase();
export const isProgressWord = (s) => PROGRESS_WORDS.has(tidy(s).toLowerCase());
/** Work that is going on now, so its dot beats. */
export const isWorkingStatus = (s) => WORKING_WORDS.has(tidy(s).toLowerCase());
export const isKnownStatus = (s) => COLOR_FOR.has(tidy(s).toLowerCase());

export const newOption = (label = '', color) => ({
  id: `opt-${newId()}`,
  label: tidy(label),
  color: color || COLOR_FOR.get(tidy(label).toLowerCase()) || 'grey',
  done: DONE_WORDS.has(tidy(label).toLowerCase()),
});

/** Statuses made from the values in a column, each with a sensible colour. `from` is the value it stands for. */
export function optionsFrom(values) {
  const spare = ['blue', 'purple', 'teal', 'orange', 'pink', 'amber', 'red', 'green'];
  let next = 0;
  const options = [];
  for (const v of values) {
    const label = tidy(v).slice(0, TABLE_LIMITS.label);
    if (!label || options.some((o) => sameText(o.from, label))) continue;
    const known = COLOR_FOR.get(label.toLowerCase());
    options.push({ ...newOption(label, known || spare[next % spare.length]), from: label });
    if (!known) next += 1;
  }
  return options;
}

export const defaultStatuses = () => ['Pending', 'In progress', 'Completed'].map((l) => newOption(l));

/** Adds whichever of Pending, In progress and Completed is missing. */
export const withDefaultStatuses = (options) => [
  ...options,
  ...defaultStatuses().filter((d) => !options.some((o) => sameText(o.label, d.label) || (d.done && o.done))),
];

export const newColumn = (name = '', type = 'text') => ({
  id: `col-${newId()}`,
  name,
  type,
  ...(type === 'status' ? { options: defaultStatuses() } : {}),
});

/** What a table made by hand starts with. */
export const starterColumns = () => [newColumn('Item'), newColumn('Status', 'status'), newColumn('Remarks')];

export const isSection = (row) => row.section !== undefined;

/** The rows that still exist, in order. */
export const liveRows = (table) =>
  (table?.rows || []).filter((r) => !r.deletedAt).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

export const mainColumn = (table) =>
  table.columns.find((c) => c.id === table.main && c.type === 'status') || table.columns.find((c) => c.type === 'status') || null;

/** What a cell shows as text. */
export function cellText(column, value) {
  if (value == null || value === '') return '';
  if (column.type !== 'status') return String(value);
  return column.options.find((o) => o.id === value)?.label ?? '';
}

/** How many rows have each status of the main status column. */
export function progress(table) {
  const column = mainColumn(table);
  const rows = liveRows(table).filter((r) => !isSection(r));
  if (!column) return { column: null, total: rows.length, done: 0, counts: [], none: 0, used: false };
  const counts = column.options.map((option) => ({ option, count: rows.filter((r) => r.cells[column.id] === option.id).length }));
  const done = counts.filter((c) => c.option.done).reduce((n, c) => n + c.count, 0);
  return {
    column,
    // Whether the status is used at all: a row moved off the status every row starts at. Onedesk adds a status to
    // every table (sheets from Excel too), so a table where it was never touched has nothing to show progress of.
    used: done > 0 || counts.some((c, i) => i > 0 && c.count > 0),
    total: rows.length,
    done,
    counts,
    none: rows.length - counts.reduce((n, c) => n + c.count, 0),
  };
}

/** Totals over several tables; only tables whose status is used count towards completed. */
export function moduleProgress(tables) {
  return tables.reduce(
    (sum, t) => {
      const p = progress(t.table);
      return { rows: sum.rows + p.total, total: sum.total + (p.used ? p.total : 0), done: sum.done + (p.used ? p.done : 0) };
    },
    { rows: 0, total: 0, done: 0 },
  );
}

const DEFAULT_WIDTH = 180;
export const clampWidth = (px) => Math.round(Math.min(1200, Math.max(60, px)));

/** The width of each column, once any of them was set; null while the table sizes itself. */
export const columnWidths = (columns) => (columns.some((c) => c.width) ? columns.map((c) => c.width || DEFAULT_WIDTH) : null);

const SNIPPET = 90;
/** A long text cut down to the part around what was searched for. */
function snippet(text, query) {
  const at = text.toLowerCase().indexOf(query);
  const start = at + query.length > SNIPPET ? Math.max(0, at - 30) : 0;
  const part = text.slice(start, start + SNIPPET);
  return `${start ? '…' : ''}${part}${start + SNIPPET < text.length ? '…' : ''}`;
}

const MOST_FOUND = { module: 4, table: 6, row: 12 };

/**
 * Modules, tables and rows that contain the text: [{ type, key, moduleId, tableId?, rowId?, text, where }].
 * `modules` is [{ module, tables }]. Titles come before rows, and the rows of table `first` before other rows.
 */
export function findInModules(modules, query, first) {
  const text = tidy(query).toLowerCase();
  if (!text) return [];
  const has = (value) => tidy(value).toLowerCase().includes(text);
  const found = { module: [], table: [], row: [] };
  const entries = modules.flatMap(({ module, tables }) => tables.map((table) => ({ module, table })));
  for (const { module } of modules) {
    if (has(module.title) || has(module.subtitle))
      found.module.push({ type: 'module', key: module.id, moduleId: module.id, text: module.title, where: module.subtitle || 'Module' });
  }
  for (const { module, table } of entries) {
    if (has(table.title) || has(table.subtitle))
      found.table.push({ type: 'table', key: table.id, moduleId: module.id, tableId: table.id, text: table.title, where: `Table in ${module.title}` });
  }
  for (const { module, table } of [...entries.filter((e) => e.table.id === first), ...entries.filter((e) => e.table.id !== first)]) {
    if (found.row.length >= MOST_FOUND.row) break;
    const { columns } = table.table;
    const numbered = columns[0]?.type === 'number' ? columns[0] : null;
    for (const row of liveRows(table.table)) {
      const base = { moduleId: module.id, tableId: table.id, rowId: row.id, key: row.id };
      if (isSection(row)) {
        if (has(row.section)) found.row.push({ ...base, type: 'section', text: snippet(tidy(row.section), text), where: `Heading in ${table.title}` });
        continue;
      }
      const column = columns.find((c) => has(cellText(c, row.cells[c.id])));
      if (!column) continue;
      // A number or a status says little by itself, so show what the row is about.
      const main = columns.find((c) => c.type === 'text' && row.cells[c.id]);
      const shown = column.type === 'text' || !main ? column : main;
      const number = numbered && numbered !== shown && row.cells[numbered.id];
      found.row.push({
        ...base,
        type: 'row',
        text: snippet(tidy(cellText(shown, row.cells[shown.id])), text),
        where: [table.title, number && `${numbered.name} ${number}`, column !== main && column !== numbered && `${column.name}${shown === column ? '' : `: ${cellText(column, row.cells[column.id])}`}`]
          .filter(Boolean)
          .join(' · '),
      });
    }
  }
  return Object.entries(MOST_FOUND).flatMap(([type, most]) => found[type].slice(0, most));
}

/** Rows that match the search and the chosen status, with the headings that still have rows under them. */
export function visibleRows(table, { query = '', status = null } = {}) {
  const rows = liveRows(table);
  const text = tidy(query).toLowerCase();
  const column = mainColumn(table);
  if (!text && !status) return rows;
  const out = [];
  let heading = null;
  let headingMatches = false;
  for (const row of rows) {
    if (isSection(row)) {
      heading = row;
      headingMatches = !!text && row.section.toLowerCase().includes(text);
      continue;
    }
    const value = column && row.cells[column.id];
    const known = column?.options.some((o) => o.id === value);
    if (status && (status === 'none' ? known : value !== status)) continue;
    if (text && !headingMatches && !table.columns.some((c) => tidy(cellText(c, row.cells[c.id])).toLowerCase().includes(text))) continue;
    if (heading) out.push(heading);
    heading = null;
    out.push(row);
  }
  return out;
}

/** Rows numbered 1, 2, 3 with `row` put in after `afterId` (null for the top, undefined for the end). */
export function placeRow(rows, row, afterId) {
  const others = liveRows({ rows }).filter((r) => r.id !== row.id);
  const at = afterId === undefined ? others.length : afterId === null ? 0 : others.findIndex((r) => r.id === afterId) + 1;
  const before = others[at - 1]?.order;
  const after = others[at]?.order;
  if (before === undefined) return after === undefined ? 1 : after - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** '2026-12-14' from that form, 14 Dec 2026, 14-Dec-26 or 14/12/2026; null for anything else. */
export function parseDay(value) {
  const text = tidy(value);
  if (isDayKey(text)) return text;
  const m = /^(\d{1,2})[\s/.-]+(\d{1,2}|[a-z]{3,9})[\s/.,-]+(\d{4}|\d{2})$/i.exec(text);
  if (!m) return null;
  const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  if (month < 1 || month > 12 || new Date(year, month - 1, Number(m[1])).getDate() !== Number(m[1])) return null;
  return `${year}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** What gets stored for something typed into a column. Throws when it doesn't fit the column. */
export function cleanValue(column, value) {
  const text = String(value ?? '').replace(/\s+$/, '');
  if (!text.trim()) return undefined;
  if (column.type === 'status') return column.options.some((o) => o.id === text) ? text : undefined;
  if (text.length > TABLE_LIMITS.cell) throw new Error(`Keep a cell under ${TABLE_LIMITS.cell} characters.`);
  if ((column.type === 'number' || column.type === 'text') && /^=\s*\S/.test(text.trim())) return text.trim(); // a formula
  if (column.type === 'number' && !/^[-+]?[\d\s,.]*\d%?$/.test(text.trim())) throw new Error(`"${column.name}" takes numbers only.`);
  if (column.type === 'date') {
    const day = parseDay(text);
    if (!day) throw new Error(`"${column.name}" takes dates only.`);
    return day;
  }
  return column.type === 'number' ? text.trim() : text;
}

/** Throws with a message to show when the columns can't be used as they are. */
export function checkColumns(columns) {
  if (!columns.length) throw new Error('A table needs at least one column.');
  if (columns.length > TABLE_LIMITS.columns) throw new Error(`A table can have up to ${TABLE_LIMITS.columns} columns.`);
  columns.forEach((c, i) => {
    if (!tidy(c.name)) throw new Error(`Give column ${i + 1} a name.`);
    if (columns.some((o, j) => j < i && sameText(o.name, c.name))) throw new Error(`Two columns are called "${tidy(c.name)}".`);
    if (c.type !== 'status') return;
    if (!c.options?.length) throw new Error(`Add at least one status to "${tidy(c.name)}".`);
    c.options.forEach((o, k) => {
      if (!tidy(o.label)) throw new Error(`Give every status in "${tidy(c.name)}" a name.`);
      if (c.options.some((p, j) => j < k && sameText(p.label, o.label)))
        throw new Error(`"${tidy(c.name)}" has the status "${tidy(o.label)}" twice.`);
    });
  });
}

export const cleanColumn = ({ id, name, type, options, width }) => ({
  id,
  name: tidy(name).slice(0, TABLE_LIMITS.name),
  type,
  ...(type === 'status'
    ? { options: options.map((o) => ({ id: o.id, label: tidy(o.label).slice(0, TABLE_LIMITS.label), color: o.color, done: !!o.done })) }
    : {}),
  ...(width ? { width } : {}),
});

/** Changes a table's columns and statuses, and converts the cells of columns whose type changed. */
export function applyColumns(table, columns, main, now = new Date().toISOString()) {
  checkColumns(columns);
  const before = new Map(table.columns.map((c) => [c.id, c]));
  const convert = (column, value) => {
    const old = before.get(column.id);
    if (!old || value == null || value === '') return undefined;
    if (column.type === 'status') {
      if (column.options.some((o) => o.id === value)) return value;
      const text = cellText(old, value);
      return text ? column.options.find((o) => sameText(o.from ?? o.label, text))?.id : undefined;
    }
    const text = cellText(old, value);
    if (column.type !== 'date' || old.type === 'date') return text || undefined;
    const day = parseDay(text);
    if (!day) throw new Error(`"${tidy(column.name)}" can't be a date column: "${text.slice(0, 40)}" isn't a date.`);
    return day;
  };
  const rows = table.rows.map((row) => {
    if (isSection(row) || row.deletedAt) return row;
    const cells = {};
    for (const c of columns) {
      const v = convert(c, row.cells[c.id]);
      if (v !== undefined) cells[c.id] = v;
    }
    const keys = new Set([...Object.keys(cells), ...Object.keys(row.cells)]);
    return [...keys].every((k) => cells[k] === row.cells[k]) ? row : { ...row, cells, updatedAt: now };
  });
  const clean = columns.map(cleanColumn);
  const status = clean.filter((c) => c.type === 'status');
  return { ...table, columns: clean, columnsAt: now, main: (status.find((c) => c.id === main) || status[0])?.id ?? null, rows };
}

/** Both sides' rows, each with its latest edit; the columns come from whoever changed them last. */
export function mergeTable(winner, loser) {
  const a = winner.table || { columns: [], rows: [] };
  const b = loser.table || { columns: [], rows: [] };
  const rows = new Map(a.rows.map((r) => [r.id, r]));
  for (const r of b.rows) {
    const mine = rows.get(r.id);
    if (!mine || (r.updatedAt || '') > (mine.updatedAt || '')) rows.set(r.id, r);
  }
  const shape = (b.columnsAt || '') > (a.columnsAt || '') ? b : a;
  const look = (b.rulesAt || '') > (a.rulesAt || '') ? b : a; // highlight rules: the newer list
  const table = { columns: shape.columns, columnsAt: shape.columnsAt, main: shape.main, rows: [...rows.values()] };
  if (look.rules) Object.assign(table, { rules: look.rules, rulesAt: look.rulesAt });
  return { ...winner, table };
}

/** A whole table from columns and plain rows: each is { section } or { cells }. */
export function buildTable(columns, rows, main, now = new Date().toISOString()) {
  checkColumns(columns);
  const clean = columns.map(cleanColumn);
  return {
    columns: clean,
    columnsAt: now,
    main: main ?? clean.find((c) => c.type === 'status')?.id ?? null,
    rows: rows.map((r, i) => ({
      id: newId(),
      order: i + 1,
      updatedAt: now,
      ...(r.section !== undefined ? { section: r.section } : { cells: r.cells, ...(r.runs ? { runs: r.runs } : {}) }),
    })),
  };
}
