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
import { isFormula, shiftFormula } from './formulas';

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
  const out = { ...current, columns: before.columns, main: before.main, columnsAt: sameColumns ? current.columnsAt : now, rows };
  // Highlight rules come back too (a rule change is undone like any other).
  if (JSON.stringify(before.rules || []) !== JSON.stringify(current.rules || [])) Object.assign(out, { rules: before.rules || [], rulesAt: now });
  return out;
}


/* ---------- Fill handle (drag the corner of a selection, as in Excel) ---------- */

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)$/;
const TRAILING = /^(.*?)(\d+)(\D*)$/;
const dayAdd = (day, n) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const tidyNumber = (n) => String(Number(n.toFixed(10)));

/**
 * How a run of values continues: a function from a position (0..n-1 are the values themselves, n and up after them,
 * -1 and down before them) to the value there. `mode` 'copy' repeats them; 'series' continues numbers, dates and
 * "Item 1"-like texts; 'auto' is Excel's choice (one number is copied, everything else that can continue does).
 */
export function seriesOf(values, type, mode) {
  const n = values.length;
  const repeat = (p) => values[((p % n) + n) % n];
  if (mode === 'copy' || !n) return repeat;
  const texts = values.map((v) => (v == null ? '' : String(v).trim()));
  if (type === 'date' && texts.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t))) {
    const step = n > 1 ? dayDiff(texts[0], texts[n - 1]) / (n - 1) : 1;
    return (p) => dayAdd(texts[0], Math.round(step * p));
  }
  if (texts.every((t) => NUMBER.test(t))) {
    if (mode === 'auto' && n === 1) return repeat;
    const nums = texts.map(Number);
    const step = n > 1 ? (nums[n - 1] - nums[0]) / (n - 1) : 1;
    return (p) => tidyNumber(nums[0] + step * p);
  }
  const parts = texts.map((t) => TRAILING.exec(t));
  if (type !== 'status' && parts.every(Boolean) && parts.every((m) => m[1] === parts[0][1] && m[3] === parts[0][3])) {
    const nums = parts.map((m) => Number(m[2]));
    const step = n > 1 ? (nums[n - 1] - nums[0]) / (n - 1) : 1;
    const width = parts[0][2].length;
    return (p) => {
      const k = Math.round(nums[0] + step * p);
      return `${parts[0][1]}${k < 0 ? k : String(k).padStart(width, '0')}${parts[0][3]}`;
    };
  }
  return repeat;
}

/**
 * Fills from the selected cells (`source`) over the cells dragged to (`target`, the new cells only, in shown order),
 * going 'down', 'up', 'right' or 'left'. `mode`: 'auto' | 'copy' | 'series' | 'formats' (formatting only) |
 * 'values' (without formatting). Headings are skipped. Gives the new table.
 */
export function fillCells(table, source, target, direction, mode, now) {
  const rowsById = new Map(table.rows.map((r) => [r.id, r]));
  const vertical = direction === 'down' || direction === 'up';
  const back = direction === 'up' || direction === 'left';
  const withValues = mode !== 'formats';
  const withStyle = mode !== 'values';
  const valueMode = mode === 'series' ? 'series' : mode === 'copy' ? 'copy' : 'auto';
  const updates = new Map(); // rowId → { cells, styles }
  const put = (rowId, colId, value, style) => {
    const row = rowsById.get(rowId);
    const u = updates.get(rowId) || { cells: { ...row.cells }, styles: { ...(row.styles || {}) } };
    if (withValues) {
      if (value === undefined || value === '') delete u.cells[colId];
      else u.cells[colId] = value;
    }
    if (withStyle) {
      if (style) u.styles[colId] = style;
      else delete u.styles[colId];
    }
    updates.set(rowId, u);
  };
  const srcRows = source.rows.filter((id) => !isSection(rowsById.get(id)));
  const tgtRows = target.rows.filter((id) => !isSection(rowsById.get(id)));
  // Formulas move their references by how far they are filled, as in Excel.
  const rowAt = new Map(table.rows.filter((r) => !r.deletedAt).sort((x, y) => x.order - y.order).map((r, i) => [r.id, i]));
  const colAt = new Map(table.columns.map((c, i) => [c.id, i]));

  if (vertical) {
    const order = back ? [...tgtRows].reverse() : tgtRows; // nearest first
    for (const colId of source.cols) {
      const column = table.columns.find((c) => c.id === colId);
      const values = srcRows.map((id) => rowsById.get(id).cells[colId]);
      const styles = srcRows.map((id) => rowsById.get(id).styles?.[colId]);
      const next = seriesOf(values, column.type, valueMode);
      const n = srcRows.length;
      order.forEach((rowId, k) => {
        const p = back ? -(k + 1) : n + k;
        const from = srcRows[((p % n) + n) % n];
        const own = values[((p % n) + n) % n];
        const v = isFormula(own) ? shiftFormula(own, rowAt.get(rowId) - rowAt.get(from), 0) : next(p);
        put(rowId, colId, column.type === 'status' || column.type === 'date' ? v : v == null ? undefined : String(v), styles[((p % n) + n) % n]);
      });
    }
  } else {
    const order = back ? [...target.cols].reverse() : target.cols;
    for (const rowId of srcRows) {
      const row = rowsById.get(rowId);
      const cols = source.cols.map((id) => table.columns.find((c) => c.id === id));
      const texts = cols.map((c) => cellText(c, row.cells[c.id]));
      const next = seriesOf(texts, 'text', valueMode);
      const n = cols.length;
      const repeats = valueMode === 'copy' || (valueMode === 'auto' && !fillsAsSeries(texts, 'text'));
      order.forEach((colId, k) => {
        const p = back ? -(k + 1) : n + k;
        const to = table.columns.find((c) => c.id === colId);
        const from = cols[((p % n) + n) % n];
        const own = row.cells[from.id];
        const value = isFormula(own) ? shiftFormula(own, 0, colAt.get(colId) - colAt.get(from.id)) : repeats && from.type === to.type && (from.type !== 'status' || from.id === to.id) ? row.cells[from.id] : valueFromText(to, next(p));
        put(rowId, colId, value, row.styles?.[from.id]);
      });
    }
  }
  return {
    ...table,
    rows: table.rows.map((row) => {
      const u = updates.get(row.id);
      if (!u) return row;
      const next = { ...row, cells: u.cells, styles: u.styles, updatedAt: now };
      if (!Object.keys(u.styles).length) delete next.styles;
      return JSON.stringify(next.cells) === JSON.stringify(row.cells) && JSON.stringify(next.styles) === JSON.stringify(row.styles) ? row : next;
    }),
  };
}

/** Whether a fill of these values has a series to offer (Excel shows "Fill Series" either way; this is its default). */
export const fillsAsSeries = (values, type) => seriesOf(values, type, 'auto')(values.length) !== seriesOf(values, type, 'copy')(values.length);

/* ---------- Headings made from rows, and merged cells ---------- */

const touch = (table, ids, change, now) => {
  const set = new Set(ids);
  let changed = false;
  const rows = table.rows.map((r) => {
    if (!set.has(r.id)) return r;
    const next = change(r);
    if (next === r) return r;
    changed = true;
    return { ...next, updatedAt: now };
  });
  return changed ? { ...table, rows } : table;
};

/**
 * Turn into heading: each row becomes a heading line with its first text as the heading. The row's cells are kept
 * aside (cellsBefore), so Turn back into a row gives them back exactly.
 */
export function rowsToHeadings(table, rowIds, now) {
  return touch(
    table,
    rowIds,
    (r) => {
      if (isSection(r)) return r;
      const first = table.columns.find((c) => c.type !== 'status' && tidy(cellText(c, r.cells[c.id])));
      const next = { ...r, section: first ? tidy(cellText(first, r.cells[first.id])) : '', cellsBefore: r.cells, cells: {} };
      delete next.merge;
      return next;
    },
    now,
  );
}

/** Turn back into a row: the heading becomes an ordinary row again (its text in the first column, if it had none). */
export function headingsToRows(table, rowIds, now) {
  const first = table.columns.find((c) => c.type === 'text') || table.columns[0];
  return touch(
    table,
    rowIds,
    (r) => {
      if (!isSection(r)) return r;
      const { section, cellsBefore, ...rest } = r;
      const cells = cellsBefore && Object.keys(cellsBefore).length ? cellsBefore : section && first ? { [first.id]: section } : {};
      return { ...rest, cells };
    },
    now,
  );
}

/**
 * Merge cells: the selection becomes one cell, shown with the top-left cell's value (the others are kept, hidden,
 * and come back with Unmerge). Saved on the top-left cell's row: row.merge[colId] = { rows: [ids], cols: [ids] }.
 * Merges inside the selection are replaced. Headings can't be part of one.
 */
export function mergeCells(table, { rows, cols }, now) {
  const all = byId(table);
  const ids = rows.filter((id) => all.get(id) && !isSection(all.get(id)));
  if (!ids.length || (ids.length < 2 && cols.length < 2)) return table;
  let t = unmergeCells(table, { rows: ids, cols }, now);
  t = touch(t, [ids[0]], (r) => ({ ...r, merge: { ...(r.merge || {}), [cols[0]]: { rows: ids, cols } } }), now);
  return t;
}

/** Unmerge: every merge that starts in or covers the selection is split back into its cells. */
export function unmergeCells(table, { rows, cols }, now) {
  const rowSet = new Set(rows);
  const colSet = new Set(cols);
  const hit = (m) => m.rows.some((id) => rowSet.has(id)) && m.cols.some((id) => colSet.has(id));
  const owners = table.rows.filter((r) => r.merge && Object.values(r.merge).some(hit)).map((r) => r.id);
  return touch(
    table,
    owners,
    (r) => {
      const merge = Object.fromEntries(Object.entries(r.merge).filter(([, m]) => !hit(m)));
      const next = { ...r, merge };
      if (!Object.keys(merge).length) delete next.merge;
      return next;
    },
    now,
  );
}

/**
 * How merges look in the rows and columns as shown now: Map "r:c" → { rowSpan, colSpan } for the cell that shows a
 * merge, and "r:c" → 'covered' for the cells under it. A merge spans the rows and columns of it that follow on
 * one after another in this view (a sort or filter that breaks it up shows less of it); a heading ends it.
 */
export function mergeLayout(rows, columns) {
  const out = new Map();
  const colAt = new Map(columns.map((c, i) => [c.id, i]));
  rows.forEach((row, r) => {
    if (!row.merge || isSection(row)) return;
    for (const [colId, m] of Object.entries(row.merge)) {
      const c = colAt.get(colId);
      if (c === undefined || out.has(`${r}:${c}`)) continue;
      const mCols = new Set(m.cols);
      const mRows = new Set(m.rows);
      let colSpan = 1;
      while (c + colSpan < columns.length && mCols.has(columns[c + colSpan].id)) colSpan += 1;
      let rowSpan = 1;
      while (r + rowSpan < rows.length && mRows.has(rows[r + rowSpan].id) && !isSection(rows[r + rowSpan])) rowSpan += 1;
      if (rowSpan === 1 && colSpan === 1) continue;
      out.set(`${r}:${c}`, { rowSpan, colSpan });
      for (let i = 0; i < rowSpan; i += 1) {
        for (let j = 0; j < colSpan; j += 1) if (i || j) out.set(`${r + i}:${c + j}`, 'covered');
      }
    }
  });
  return out;
}
