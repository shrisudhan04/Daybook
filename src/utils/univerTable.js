/**
 * A Onedesk table as a Univer spreadsheet, and back.
 *
 * The table (columns, rows, statuses) stays what Onedesk works from: progress, search, sync, the Excel link and
 * exports read it. The sheet is how it is shown and edited, like Excel. Row 1 of the sheet holds the column names;
 * each later row is one table row. Rows and columns carry their Onedesk id in Univer's `custom` field, so edits find
 * their way back even after rows are moved, inserted or deleted in the sheet. A heading row is one merged cell.
 *
 * Everything only the sheet knows (formatting, formulas, merges, widths, freeze, conditional formats...) is kept as
 * the sheet's own snapshot in `note.sheet`, with a stamp of the table it was made from. When the table changed
 * somewhere else (another device, the linked Excel file), the sheet is rebuilt from the table and each cell keeps its
 * own formatting and formula, found by row and column id.
 */
import { cleanValue, isSection, liveRows, newColumn, newOption, tidy } from './tables';
import { newId } from './cx';

export const SHEET_VERSION = 1;
/** Onedesk's own font (styles/tokens.css --font-ui), the sheet's default instead of Arial. */
export const SHEET_FONT = 'Onest Variable';
const DEFAULT_STYLE = { ff: SHEET_FONT, fs: 11 };
const HEADER_STYLE = { bl: 1, bg: { rgb: '#EEF1F5' }, vt: 2 };
const HEADING_STYLE = { bl: 1, bg: { rgb: '#E6ECFC' }, cl: { rgb: '#2442A8' } };

/** The colours status pills use, for the dropdown in a status column (light theme shades). */
export const STATUS_HEX = {
  green: '#1F7A44',
  blue: '#2F55D4',
  amber: '#9A6A00',
  red: '#C4372F',
  purple: '#6A4CE2',
  teal: '#0B7A75',
  orange: '#C2571A',
  pink: '#B83280',
  grey: '#6F788B',
};

/** A short fingerprint of what the table holds, to tell whether a saved sheet still matches it. */
export function tableStamp(table) {
  const rows = liveRows(table).map((r) => (isSection(r) ? [r.id, 's', r.section] : [r.id, r.cells]));
  const cols = table.columns.map((c) => [c.id, c.name, c.type, c.options?.map((o) => [o.id, o.label])]);
  const text = JSON.stringify([cols, rows]);
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${text.length}:${(h >>> 0).toString(36)}`;
}

const DAY_MS = 86400000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
/** An Excel/Univer date serial as 'YYYY-MM-DD'. */
export const serialToDay = (n) => new Date(EXCEL_EPOCH + Math.round(n) * DAY_MS).toISOString().slice(0, 10);
/** 'YYYY-MM-DD' as an Excel/Univer date serial. */
export const dayToSerial = (day) => Math.round((Date.parse(`${day}T00:00:00Z`) - EXCEL_EPOCH) / DAY_MS);

/** What a table cell shows in the sheet: a status by its name, a number as a number, a date as a date. */
function sheetCell(column, value) {
  if (value == null || value === '') return null;
  if (column.type === 'status') {
    const option = column.options.find((o) => o.id === value);
    return option ? { v: option.label } : null;
  }
  if (column.type === 'number') {
    const n = Number(String(value).replace(/[\s,]/g, ''));
    return Number.isFinite(n) && !String(value).includes('%') ? { v: n, t: 2 } : { v: String(value) };
  }
  if (column.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return { v: dayToSerial(value), t: 2, s: { n: { pattern: 'yyyy-mm-dd' } } };
  return { v: String(value) };
}

const cellKey = (rowId, colId) => `${rowId} ${colId}`;

/** Each cell's own formatting and formula in a saved sheet, by row and column id. */
function keptCells(saved) {
  const kept = new Map();
  const sheet = saved && Object.values(saved.snapshot?.sheets || {})[0];
  if (!sheet) return kept;
  const rowIds = sheet.rowData || {};
  const colIds = sheet.columnData || {};
  for (const [r, row] of Object.entries(sheet.cellData || {})) {
    const rowId = rowIds[r]?.custom?.id;
    if (!rowId) continue;
    for (const [c, cell] of Object.entries(row)) {
      const colId = colIds[c]?.custom?.id;
      if (!colId || !cell) continue;
      const style = typeof cell.s === 'string' ? saved.snapshot.styles?.[cell.s] : cell.s;
      if (style || cell.f) kept.set(cellKey(rowId, colId), { s: style, f: cell.f });
    }
  }
  return kept;
}

/**
 * The workbook for a table: its saved sheet when that still matches the table, otherwise one built from the table
 * that keeps each cell's own formatting and formulas from the saved sheet.
 */
export function workbookFor(entry) {
  const { table } = entry;
  const saved = entry.sheet;
  const stamp = tableStamp(table);
  if (saved?.version === SHEET_VERSION && saved.stamp === stamp && saved.snapshot) {
    return { ...saved.snapshot, defaultStyle: saved.snapshot.defaultStyle || DEFAULT_STYLE, id: entry.id };
  }
  const kept = keptCells(saved);
  const oldSheet = saved && Object.values(saved.snapshot?.sheets || {})[0];
  const oldWidths = new Map(Object.values(oldSheet?.columnData || {}).filter((c) => c?.custom?.id && c.w).map((c) => [c.custom.id, c.w]));

  const rows = liveRows(table);
  const columns = table.columns;
  const cellData = { 0: {} };
  const rowData = { 0: { custom: { header: true } } };
  const columnData = {};
  const mergeData = [];
  columns.forEach((c, i) => {
    cellData[0][i] = { v: c.name, s: HEADER_STYLE };
    columnData[i] = { w: oldWidths.get(c.id) || c.width || (c.type === 'status' ? 140 : 200), custom: { id: c.id, type: c.type } };
  });
  rows.forEach((row, n) => {
    const r = n + 1;
    cellData[r] = {};
    if (isSection(row)) {
      rowData[r] = { custom: { id: row.id, section: true } };
      cellData[r][0] = { v: row.section || '', s: HEADING_STYLE };
      if (columns.length > 1) mergeData.push({ startRow: r, endRow: r, startColumn: 0, endColumn: columns.length - 1 });
      return;
    }
    rowData[r] = { custom: { id: row.id } };
    columns.forEach((c, i) => {
      const cell = sheetCell(c, row.cells?.[c.id]);
      const own = kept.get(cellKey(row.id, c.id));
      if (!cell && !own) return;
      const next = { ...(cell || {}) };
      if (own?.s) next.s = { ...(cell?.s || {}), ...own.s };
      if (own?.f) next.f = own.f;
      cellData[r][i] = next;
    });
  });

  return {
    id: entry.id,
    name: entry.title,
    appVersion: '1',
    locale: 'enUS',
    styles: {},
    defaultStyle: DEFAULT_STYLE,
    sheetOrder: ['sheet'],
    sheets: {
      sheet: {
        id: 'sheet',
        name: entry.title.slice(0, 31) || 'Sheet1',
        rowCount: Math.max(100, rows.length + 50),
        columnCount: Math.max(26, columns.length + 6),
        defaultColumnWidth: 120,
        defaultRowHeight: 26,
        defaultStyle: DEFAULT_STYLE,
        freeze: { xSplit: 0, ySplit: 1, startRow: 1, startColumn: 0 },
        cellData,
        rowData,
        columnData,
        mergeData,
      },
    },
    resources: [],
  };
}

/** The text a sheet cell holds, whatever its kind. */
function textOf(cell) {
  if (!cell) return '';
  if (cell.v != null && cell.v !== '') return String(cell.v);
  // Rich text: the paragraphs' text.
  const body = cell.p?.body?.dataStream;
  return body ? body.replace(/\r\n?$/, '').replace(/[\r\n]+$/g, '') : '';
}

/** A sheet cell as a table value for `column`, or undefined; a new status label adds a status to `column`. */
function tableValue(column, cell) {
  if (column.type === 'date' && typeof cell?.v === 'number') return serialToDay(cell.v);
  const text = textOf(cell);
  if (!tidy(text)) return undefined;
  if (column.type === 'status') {
    const label = tidy(text);
    let option = column.options.find((o) => o.label.toLowerCase() === label.toLowerCase());
    if (!option) {
      option = newOption(label);
      column.options = [...column.options, option];
    }
    return option.id;
  }
  try {
    return cleanValue(column, text);
  } catch {
    // Something the column can't hold (letters in a number column): kept as it is in the sheet only.
    return column.type === 'text' ? text : undefined;
  }
}

/**
 * The table a sheet now holds, from `table` (the table the sheet was opened with).
 * Gives { table, ids }: `ids` are { rows: Map<sheetRow, id>, columns: Map<sheetColumn, id> } for rows and columns
 * the sheet had no id for yet (newly added), so the caller can write them into the open sheet.
 */
export function tableFromSheet(table, sheet, now = new Date().toISOString()) {
  const cellData = sheet.cellData || {};
  const rowData = sheet.rowData || {};
  const columnData = sheet.columnData || {};
  const header = cellData[0] || {};
  const lastColumn = Math.max(-1, ...Object.keys(header).map(Number), ...Object.keys(columnData).filter((c) => columnData[c]?.custom?.id).map(Number));
  const ids = { rows: new Map(), columns: new Map() };

  // Columns, left to right: known ones keep their id, type and statuses; a named new one is a text column.
  const byId = new Map(table.columns.map((c) => [c.id, c]));
  const columns = [];
  const at = []; // sheet column index for each column
  for (let c = 0; c <= lastColumn; c += 1) {
    const id = columnData[c]?.custom?.id;
    const name = tidy(textOf(header[c]));
    const known = id && byId.get(id);
    if (known) {
      columns.push({ ...known, options: known.options ? [...known.options] : undefined, name: name || known.name });
      at.push(c);
    } else if (name) {
      const added = newColumn(name, 'text');
      ids.columns.set(c, added.id);
      columns.push(added);
      at.push(c);
    }
  }
  for (const c of columns) if (c.options === undefined) delete c.options;
  const columnsChanged =
    columns.length !== table.columns.length ||
    columns.some((c, i) => c.id !== table.columns[i].id || c.name !== table.columns[i].name);

  // Rows, top to bottom after the header.
  const old = new Map(table.rows.map((r) => [r.id, r]));
  const seen = new Set();
  const rows = [];
  const lastRow = Math.max(0, ...Object.keys(cellData).map(Number), ...Object.keys(rowData).filter((r) => rowData[r]?.custom?.id).map(Number));
  let order = 0;
  for (let r = 1; r <= lastRow; r += 1) {
    const cells = cellData[r] || {};
    let id = rowData[r]?.custom?.id;
    const section = !!rowData[r]?.custom?.section;
    const values = {};
    columns.forEach((col, i) => {
      const v = tableValue(col, cells[at[i]]);
      if (v !== undefined) values[col.id] = v;
    });
    const empty = section ? !tidy(textOf(cells[0])) && !old.has(id) : !Object.keys(values).length;
    if (!id && empty) continue;
    if (id && seen.has(id)) id = null; // a copied row carries the id of the row it came from
    if (!id) {
      id = newId();
      ids.rows.set(r, id);
    }
    seen.add(id);
    order += 1;
    const before = old.get(id);
    const next = section ? { section: textOf(cells[0]) } : { cells: values };
    const same =
      before &&
      !before.deletedAt &&
      (section ? before.section === next.section : JSON.stringify(before.cells || {}) === JSON.stringify(values) && before.section === undefined);
    if (same) rows.push(before.order === order ? before : { ...before, order });
    else rows.push({ ...(before || {}), id, order, updatedAt: now, ...next, ...(section ? { cells: undefined } : { section: undefined }), deletedAt: undefined });
  }
  for (const r of rows) {
    if (r.cells === undefined) delete r.cells;
    if (r.section === undefined) delete r.section;
    if (r.deletedAt === undefined) delete r.deletedAt;
  }
  // Rows no longer in the sheet are deleted, as a delete in the table would.
  for (const r of table.rows) if (!seen.has(r.id)) rows.push(r.deletedAt ? r : { ...r, deletedAt: now, updatedAt: now });

  const optionsChanged = columns.some((c) => c.options && c.options.length !== byId.get(c.id)?.options?.length);
  return {
    table: {
      ...table,
      columns,
      columnsAt: columnsChanged || optionsChanged ? now : table.columnsAt,
      main: columns.some((c) => c.id === table.main) ? table.main : (columns.find((c) => c.type === 'status')?.id ?? null),
      rows,
    },
    ids,
  };
}
