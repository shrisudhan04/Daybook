/**
 * Excel's editing actions on a Onedesk table, as plain functions from a table to the new table.
 *
 * A selection is `{ rows, cols }`: row ids (top to bottom, as shown) and column ids (left to right). `shownIds` is
 * every row id as the table shows it now (sorting and filters applied), which is what "the cells below" means.
 * Heading rows are skipped by cell actions, as they have no cells. Each changed row gets `updatedAt` = `now`, so sync
 * keeps the change.
 */
import { cellText, cleanValue, isSection, newColumn, tidy } from './tables';
import { newId } from './cx';

const byId = (table) => new Map(table.rows.map((r) => [r.id, r]));

/** A table value for `column` from text, or undefined when it can't hold it (a new status name adds the status). */
export function valueFromText(column, text) {
  if (!tidy(text)) return undefined;
  if (column.type === 'status') return column.options.find((o) => o.label.toLowerCase() === tidy(text).toLowerCase())?.id;
  try {
    return cleanValue(column, text);
  } catch {
    return undefined;
  }
}

/** Puts `values` (Map rowId → { colId: value|undefined }) into the rows, marking each changed row. */
function withValues(table, values, now) {
  return {
    ...table,
    rows: table.rows.map((row) => {
      const mine = values.get(row.id);
      if (!mine || isSection(row) || row.deletedAt) return row;
      const cells = { ...row.cells };
      let changed = false;
      for (const [colId, v] of Object.entries(mine)) {
        if (cells[colId] === v) continue;
        changed = true;
        if (v === undefined) delete cells[colId];
        else cells[colId] = v;
      }
      return changed ? { ...row, cells, updatedAt: now } : row;
    }),
  };
}

/** Moves a value from one column to another: as it is when the type is the same, else through its text. */
function carry(table, fromCol, toCol, value) {
  if (value === undefined) return undefined;
  const from = table.columns.find((c) => c.id === fromCol);
  const to = table.columns.find((c) => c.id === toCol);
  if (from.type === to.type && (from.type !== 'status' || from.id === to.id)) return value;
  return valueFromText(to, cellText(from, value));
}

/** Clears the selected cells (Delete key). */
export function clearCells(table, { rows, cols }, now) {
  return withValues(table, new Map(rows.map((id) => [id, Object.fromEntries(cols.map((c) => [c, undefined]))])), now);
}

/** Delete… → Shift cells up: in the selected columns, the cells below move up over the selection. */
export function shiftUp(table, { rows, cols }, shownIds, now) {
  const all = byId(table);
  const list = shownIds.filter((id) => !isSection(all.get(id)));
  const sel = rows.filter((id) => !isSection(all.get(id)));
  if (!sel.length) return table;
  const top = list.indexOf(sel[0]);
  const height = sel.length;
  const values = new Map();
  for (let i = top; i < list.length; i += 1) {
    const from = all.get(list[i + height]);
    values.set(list[i], Object.fromEntries(cols.map((c) => [c, from ? from.cells[c] : undefined])));
  }
  return withValues(table, values, now);
}

/** Insert… → Shift cells down: in the selected columns, cells move down to make room; new rows take what spills. */
export function shiftDown(table, { rows, cols }, shownIds, now) {
  let t = table;
  const all = byId(t);
  const sel = rows.filter((id) => !isSection(all.get(id)));
  if (!sel.length) return table;
  let list = shownIds.filter((id) => !isSection(all.get(id)));
  const height = sel.length;
  // Values pushed past the last row need rows of their own.
  const spill = list.slice(-height).filter((id) => cols.some((c) => all.get(id).cells[c] !== undefined)).length;
  if (spill) {
    t = addRows(t, list[list.length - 1], spill, now).table;
    list = [...list, ...t.rows.slice(-spill).map((r) => r.id)];
  }
  const rowsNow = byId(t);
  const top = list.indexOf(sel[0]);
  const values = new Map();
  for (let i = list.length - 1; i >= top; i -= 1) {
    const from = i - height >= top ? rowsNow.get(list[i - height]) : null;
    values.set(list[i], Object.fromEntries(cols.map((c) => [c, from ? from.cells[c] : undefined])));
  }
  return withValues(t, values, now);
}

/** Delete… → Shift cells left: in the selected rows, the cells to the right move left over the selection. */
export function shiftLeft(table, { rows, cols }, now) {
  const order = table.columns.map((c) => c.id);
  const left = order.indexOf(cols[0]);
  const width = cols.length;
  const all = byId(table);
  const values = new Map();
  for (const id of rows) {
    const row = all.get(id);
    if (!row || isSection(row)) continue;
    const next = {};
    for (let i = left; i < order.length; i += 1) {
      const from = order[i + width];
      next[order[i]] = from ? carry(table, from, order[i], row.cells[from]) : undefined;
    }
    values.set(id, next);
  }
  return withValues(table, values, now);
}

/** Insert… → Shift cells right: in the selected rows, cells move right; a column is added when something spills. */
export function shiftRight(table, { rows, cols }, now) {
  let t = table;
  const width = cols.length;
  const all = byId(t);
  const lastCols = t.columns.slice(-width).map((c) => c.id);
  const spills = rows.some((id) => !isSection(all.get(id)) && lastCols.some((c) => all.get(id).cells[c] !== undefined));
  if (spills) t = addColumns(t, t.columns.length, width, now).table;
  const order = t.columns.map((c) => c.id);
  const left = order.indexOf(cols[0]);
  const values = new Map();
  for (const id of rows) {
    const row = all.get(id);
    if (!row || isSection(row)) continue;
    const next = {};
    for (let i = order.length - 1; i >= left; i -= 1) {
      const from = i - width >= left ? order[i - width] : null;
      next[order[i]] = from ? carry(t, from, order[i], row.cells[from]) : undefined;
    }
    values.set(id, next);
  }
  return withValues(t, values, now);
}

/** Delete… → Entire row. */
export function deleteRows(table, rowIds, now) {
  const gone = new Set(rowIds);
  return { ...table, rows: table.rows.map((r) => (gone.has(r.id) && !r.deletedAt ? { ...r, deletedAt: now, updatedAt: now } : r)) };
}

/** `count` empty rows right after the row `afterId` (null: at the top). Gives { table, ids }. */
export function addRows(table, afterId, count, now) {
  const live = table.rows.filter((r) => !r.deletedAt).sort((a, b) => a.order - b.order);
  const at = afterId === null ? 0 : live.findIndex((r) => r.id === afterId) + 1;
  const ids = Array.from({ length: count }, () => newId());
  const fresh = ids.map((id) => ({ id, order: 0, updatedAt: now, cells: {} }));
  const next = [...live.slice(0, at), ...fresh, ...live.slice(at)];
  const order = new Map(next.map((r, i) => [r.id, i + 1]));
  const rows = [...table.rows, ...fresh].map((r) => {
    const o = order.get(r.id);
    if (o === undefined || o === r.order) return r;
    return r.updatedAt === now ? { ...r, order: o } : { ...r, order: o, updatedAt: now };
  });
  return { table: { ...table, rows }, ids };
}

/** Delete… → Entire column. A table keeps at least one column. */
export function deleteColumns(table, colIds, now) {
  const gone = new Set(colIds);
  const columns = table.columns.filter((c) => !gone.has(c.id));
  if (!columns.length) throw new Error('A table needs at least one column.');
  const rows = table.rows.map((r) => {
    if (isSection(r) || r.deletedAt || !colIds.some((c) => r.cells[c] !== undefined)) return r;
    const cells = { ...r.cells };
    for (const c of colIds) delete cells[c];
    return { ...r, cells, updatedAt: now };
  });
  const main = columns.some((c) => c.id === table.main) ? table.main : (columns.find((c) => c.type === 'status')?.id ?? null);
  return { ...table, columns, columnsAt: now, main, rows };
}

/** Insert… → Entire column: `count` new text columns at position `at`. Gives { table, ids }. */
export function addColumns(table, at, count, now) {
  const names = new Set(table.columns.map((c) => c.name.toLowerCase()));
  const fresh = [];
  for (let n = 1; fresh.length < count; n += 1) {
    const name = `Column ${table.columns.length + n}`;
    if (!names.has(name.toLowerCase())) fresh.push(newColumn(name));
  }
  const columns = [...table.columns.slice(0, at), ...fresh, ...table.columns.slice(at)];
  return { table: { ...table, columns, columnsAt: now }, ids: fresh.map((c) => c.id) };
}

/** Copy: the selection as tab-separated text, as Excel puts it on the clipboard. */
export function copyText(table, { rows, cols }) {
  const all = byId(table);
  const columns = cols.map((id) => table.columns.find((c) => c.id === id));
  const quote = (s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return rows
    .map((id) => {
      const row = all.get(id);
      if (isSection(row)) return quote(row.section || '');
      return columns.map((c) => quote(cellText(c, row.cells[c.id]))).join('\t');
    })
    .join('\n');
}

/** Tab-separated text (from Excel, Sheets or Onedesk) as rows of cells; quoted cells may hold tabs and new lines. */
export function parseClipboard(text) {
  const out = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  out.push(row);
  return out;
}

/**
 * Paste: `grid` (rows of text) from the top-left cell (`rowId`, `colId`) on, over the rows as shown; rows are added
 * at the end when the paste is taller than what's left. Cells a column can't hold are skipped and counted.
 * Gives { table, skipped, rows, cols } (the pasted area, to select it).
 */
export function pasteGrid(table, grid, rowId, colId, shownIds, now) {
  let t = table;
  const all = byId(t);
  let list = shownIds.filter((id) => !isSection(all.get(id)));
  const top = Math.max(0, list.indexOf(rowId));
  const left = t.columns.findIndex((c) => c.id === colId);
  const need = top + grid.length - list.length;
  if (need > 0) {
    const made = addRows(t, list[list.length - 1] ?? null, need, now);
    t = made.table;
    list = [...list, ...made.ids];
  }
  const cols = t.columns.slice(left, left + Math.max(...grid.map((r) => r.length)));
  const values = new Map();
  let skipped = 0;
  grid.forEach((cells, i) => {
    const id = list[top + i];
    const next = {};
    cells.forEach((text, j) => {
      const col = cols[j];
      if (!col) return;
      const v = valueFromText(col, text);
      if (v === undefined && tidy(text)) skipped += 1;
      else next[col.id] = v;
    });
    values.set(id, next);
  });
  return { table: withValues(t, values, now), skipped, rows: list.slice(top, top + grid.length), cols: cols.map((c) => c.id) };
}

/** Undo: the table as it was, with every row that differs from now marked as changed now (so sync keeps it). */
export function restoreTable(current, before, now) {
  const was = byId(before);
  const rows = current.rows.map((r) => {
    const old = was.get(r.id);
    if (!old) return r.deletedAt ? r : { ...r, deletedAt: now, updatedAt: now };
    return JSON.stringify(old) === JSON.stringify(r) ? r : { ...old, updatedAt: now };
  });
  for (const r of before.rows) if (!rows.some((x) => x.id === r.id)) rows.push({ ...r, updatedAt: now });
  const sameColumns = JSON.stringify(before.columns) === JSON.stringify(current.columns);
  return { ...current, columns: before.columns, main: before.main, columnsAt: sameColumns ? current.columnsAt : now, rows };
}

