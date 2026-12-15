/**
 * Keeps a table and an Excel sheet on the PC the same, both ways.
 *
 * `link` is what the two last agreed on: { cols: { columnId: sheetColumn }, rows: { rowId: { at, texts, more, section } } },
 * with `texts` the sheet's text of each linked column. Each time, the table and the sheet are compared with it:
 * whichever side moved since is copied to the other. When both changed the same cell, the newer one wins: the row's
 * last edit against the file's save time.
 */
import { newId } from './cx';
import { cellText, isSection, liveRows, newColumn, newOption, parseDay, sameText, TABLE_LIMITS, tidy } from './tables';

const norm = (column, text) => {
  const t = tidy(text).toLowerCase();
  if (column?.type === 'date') return parseDay(text) || t;
  if (column?.type === 'number') return t.replace(/[\s,]/g, '');
  return t;
};

/** The link for a table just made from a sheet: its rows and columns in the order sheetTable found them. */
export function linkFromImport(table, found) {
  const cols = {};
  found.cols.forEach((sheetCol, i) => {
    if (table.columns[i]) cols[table.columns[i].id] = sheetCol;
  });
  const rows = {};
  liveRows(table).forEach((row, i) => {
    const line = found.lines[i];
    if (line) rows[row.id] = lineState(line, cols, found.cols);
  });
  return { cols, rows };
}

function lineState(line, cols, foundCols) {
  if (line.section !== undefined) return { at: line.at, section: line.section };
  const texts = {};
  for (const [id, sheetCol] of Object.entries(cols)) {
    const i = foundCols.indexOf(sheetCol);
    texts[id] = i >= 0 ? line.texts[i] ?? '' : '';
  }
  return { at: line.at, texts, ...(line.more ? { more: line.more } : {}) };
}

const signature = (state, columns) =>
  state.section !== undefined
    ? `§${tidy(state.section).toLowerCase()}`
    : columns.map((c) => norm(c, state.texts?.[c.id] ?? '')).join('\u0001');

/** Pairs the rows the link knew with the sheet's rows now: same text first, then in order within each gap. */
function align(before, after) {
  const pairs = [];
  let start = 0;
  while (start < before.length && start < after.length && before[start].sig === after[start].sig) {
    pairs.push([before[start], after[start]]);
    start += 1;
  }
  let endA = before.length;
  let endB = after.length;
  const tail = [];
  while (endA > start && endB > start && before[endA - 1].sig === after[endB - 1].sig) {
    tail.unshift([before[endA - 1], after[endB - 1]]);
    endA -= 1;
    endB -= 1;
  }
  const a = before.slice(start, endA);
  const b = after.slice(start, endB);
  // Longest run of unchanged rows in the middle, then the rest paired in order.
  const n = a.length;
  const m = b.length;
  const middle = [];
  if (n && m && n * m <= 4_000_000) {
    const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1)
      for (let j = m - 1; j >= 0; j -= 1) lcs[i][j] = a[i].sig === b[j].sig ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    let i = 0;
    let j = 0;
    let gapA = [];
    let gapB = [];
    const closeGap = () => {
      const k = Math.min(gapA.length, gapB.length);
      for (let x = 0; x < k; x += 1) middle.push([gapA[x], gapB[x]]);
      gapA.slice(k).forEach((o) => middle.push([o, null]));
      gapB.slice(k).forEach((l) => middle.push([null, l]));
      gapA = [];
      gapB = [];
    };
    while (i < n && j < m) {
      if (a[i].sig === b[j].sig) {
        closeGap();
        middle.push([a[i], b[j]]);
        i += 1;
        j += 1;
      } else if (lcs[i + 1][j] >= lcs[i][j + 1]) gapA.push(a[i++]);
      else gapB.push(b[j++]);
    }
    gapA.push(...a.slice(i));
    gapB.push(...b.slice(j));
    closeGap();
  } else {
    const k = Math.min(n, m);
    for (let x = 0; x < k; x += 1) middle.push([a[x], b[x]]);
    a.slice(k).forEach((o) => middle.push([o, null]));
    b.slice(k).forEach((l) => middle.push([null, l]));
  }
  return [...pairs, ...middle, ...tail];
}

/**
 * One round. `found` is sheetTable of the sheet now (with its header row kept), `lastRow` the sheet's last used row,
 * `fileTime` when the file was saved (ISO). Returns { table, link, patches }: `table` is null when nothing in it
 * changed; `patches` are the cells to write into the sheet ([{ r, c, text, type, styleFrom }]).
 */
export function syncWithFile({ table, link, found, lastRow, fileTime, now = new Date().toISOString() }) {
  const columns = [...table.columns];
  let columnsChanged = false;
  const cols = {};
  for (const [id, sheetCol] of Object.entries(link.cols)) if (columns.some((c) => c.id === id)) cols[id] = sheetCol;

  // A column added in the sheet comes into the table.
  found.cols.forEach((sheetCol, i) => {
    if (Object.values(cols).includes(sheetCol) || columns.length >= TABLE_LIMITS.columns) return;
    const column = newColumn(found.columns[i]?.name || `Column ${i + 1}`);
    columns.push(column);
    cols[column.id] = sheetCol;
    columnsChanged = true;
  });
  const linked = columns.filter((c) => cols[c.id] !== undefined);
  const firstCol = Math.min(...Object.values(cols));
  const sectionStyle = Object.values(link.rows).find((s) => s.section !== undefined);

  const rows = new Map(table.rows.map((r) => [r.id, r]));
  const changedRows = new Map();
  const put = (row) => {
    rows.set(row.id, row);
    changedRows.set(row.id, row);
  };
  const patches = [];
  const nextLink = { cols, rows: {} };

  /** The value a cell gets for the sheet's text: undefined for empty, null when it doesn't fit the column. */
  const valueFor = (columnIndex, text) => {
    const column = columns[columnIndex];
    if (!tidy(text)) return undefined;
    if (column.type === 'status') {
      let option = column.options.find((o) => sameText(o.label, text) || sameText(o.from, text));
      if (!option) {
        if (tidy(text).length > TABLE_LIMITS.label) return null;
        option = newOption(text);
        columns[columnIndex] = { ...column, options: [...column.options, option] };
        columnsChanged = true;
      }
      return option.id;
    }
    if (column.type === 'date') return parseDay(text) ?? null;
    if (column.type === 'number') return /^[-+]?[\d\s,.]*\d%?$/.test(text.trim()) ? text.trim() : null;
    return text.slice(0, TABLE_LIMITS.cell);
  };
  const columnIndex = (id) => columns.findIndex((c) => c.id === id);
  const appText = (row, column) => cellText(columns[columnIndex(column.id)], row.cells?.[column.id]);
  const patchCell = (state, column, text) => {
    const c = cols[column.id];
    patches.push({ r: state.at, c, text, type: column.type });
    // A cell carried on over the rows below: the rest goes, so it isn't read twice.
    const i = found.cols.indexOf(c);
    for (const extra of state.more || []) if (extra.i === i) patches.push({ r: extra.r, c, text: '' });
  };

  const before = Object.entries(link.rows)
    .map(([rowId, state]) => ({ rowId, state, sig: signature(state, linked) }))
    .sort((x, y) => x.state.at - y.state.at);
  const after = found.lines.map((line) => {
    const state = lineState(line, cols, found.cols);
    return { line, state, sig: signature(state, linked) };
  });

  const placed = []; // rows in the sheet's order, for placing the ones that arrive
  const fromFile = new Set();
  for (const [old, now_] of align(before, after)) {
    if (old && now_) {
      const row = rows.get(old.rowId);
      const seen = old.state;
      const file = now_.state;
      if (!row || row.deletedAt) {
        // Deleted in the app: emptied in the sheet, unless the sheet changed it later.
        if (!row || old.sig === now_.sig || (row.deletedAt || '') > fileTime) {
          if (file.section !== undefined) patches.push({ r: file.at, c: firstCol, text: '' });
          else for (const column of linked) patchCell(file, column, '');
          continue;
        }
        put({ ...row, deletedAt: null, updatedAt: now });
      }
      const current = rows.get(old.rowId);
      const appWins = (current.updatedAt || '') > fileTime;
      if (file.section !== undefined || isSection(current)) {
        if (file.section !== undefined && isSection(current)) {
          const fileMoved = norm(null, file.section) !== norm(null, seen.section ?? '');
          const appMoved = norm(null, current.section) !== norm(null, seen.section ?? '');
          if (fileMoved && (!appMoved || !appWins)) put({ ...current, section: tidy(file.section).slice(0, TABLE_LIMITS.title), updatedAt: now });
          else if (appMoved) patches.push({ r: file.at, c: firstCol, text: current.section });
          nextLink.rows[current.id] = { at: file.at, section: fileMoved && (!appMoved || !appWins) ? file.section : current.section };
        } else {
          // A heading in one and a row in the other: the sheet's shape wins.
          const next = { id: current.id, order: current.order, updatedAt: now };
          if (file.section !== undefined) next.section = tidy(file.section).slice(0, TABLE_LIMITS.title);
          else next.cells = cellsFrom(file, linked, valueFor, columnIndex);
          put(next);
          nextLink.rows[current.id] = file;
        }
        placed.push(current.id);
        continue;
      }
      const cells = { ...current.cells };
      let moved = false;
      const texts = {};
      for (const column of linked) {
        const seenText = seen.texts?.[column.id] ?? '';
        const fileText = file.texts[column.id] ?? '';
        const app = appText(current, column);
        const fileMoved = norm(column, fileText) !== norm(column, seenText);
        const appMoved = norm(column, app) !== norm(column, seenText);
        texts[column.id] = fileText;
        if (fileMoved && (!appMoved || norm(column, app) === norm(column, fileText) || !appWins)) {
          const value = valueFor(columnIndex(column.id), fileText);
          if (value === null) {
            texts[column.id] = app; // can't be shown in this column: leave both as they are
            continue;
          }
          if (value === undefined) delete cells[column.id];
          else cells[column.id] = value;
          moved = moved || cells[column.id] !== current.cells?.[column.id];
        } else if (appMoved) {
          patchCell(file, column, app);
          texts[column.id] = app;
        }
      }
      if (moved) put({ ...current, cells, updatedAt: now });
      nextLink.rows[current.id] = { at: file.at, texts, ...(file.more ? { more: file.more } : {}) };
      placed.push(current.id);
    } else if (old) {
      // Gone from the sheet: gone from the table too, unless it was changed here since.
      const row = rows.get(old.rowId);
      if (!row || row.deletedAt) continue;
      const appMoved = old.state.section !== undefined
        ? norm(null, row.section ?? '') !== norm(null, old.state.section)
        : linked.some((c) => norm(c, appText(row, c)) !== norm(c, old.state.texts?.[c.id] ?? ''));
      if (!appMoved || (row.updatedAt || '') <= fileTime) put({ ...row, deletedAt: now, updatedAt: now });
      // Otherwise it stays, and goes back into the sheet below as a row of the table's own.
    } else {
      // New in the sheet.
      const state = now_.state;
      const row = { id: newId(), updatedAt: now };
      if (state.section !== undefined) row.section = tidy(state.section).slice(0, TABLE_LIMITS.title);
      else row.cells = cellsFrom(state, linked, valueFor, columnIndex);
      put(row);
      fromFile.add(row.id);
      nextLink.rows[row.id] = state;
      placed.push(row.id);
    }
  }

  // Order: rows that arrived from the sheet go between their neighbours.
  const ordered = liveRows({ rows: [...rows.values()].filter((r) => !fromFile.has(r.id)) });
  for (let i = 0; i < placed.length; i += 1) {
    const id = placed[i];
    if (!fromFile.has(id)) continue;
    const prev = i > 0 ? ordered.find((r) => r.id === placed[i - 1]) : null;
    const nextIndex = prev ? ordered.indexOf(prev) + 1 : 0;
    const before_ = prev?.order ?? (ordered[0] ? ordered[0].order - 1 : 0);
    const after_ = ordered[nextIndex]?.order;
    const order = after_ === undefined ? before_ + 1 : (before_ + after_) / 2;
    const row = { ...rows.get(id), order };
    put(row);
    ordered.splice(nextIndex, 0, row);
  }

  // Rows made in the app go at the end of the sheet.
  let free = Math.max(lastRow, ...Object.values(nextLink.rows).map((s) => s.at)) + 1;
  for (const row of liveRows({ rows: [...rows.values()] })) {
    if (nextLink.rows[row.id]) continue;
    if (isSection(row)) {
      if (!tidy(row.section)) continue;
      patches.push({
        r: free,
        c: firstCol,
        text: row.section,
        ...(sectionStyle ? { styleFrom: { r: sectionStyle.at, c: firstCol } } : {}),
      });
      nextLink.rows[row.id] = { at: free, section: row.section };
      free += 1;
      continue;
    }
    const texts = {};
    let any = false;
    for (const column of linked) {
      texts[column.id] = appText(row, column);
      if (!texts[column.id]) continue;
      any = true;
      patches.push({ r: free, c: cols[column.id], text: texts[column.id], type: column.type });
    }
    if (!any) continue; // an empty row waits until something is typed in it
    nextLink.rows[row.id] = { at: free, texts };
    free += 1;
  }

  const tableChanged = changedRows.size > 0 || columnsChanged;
  return {
    table: tableChanged
      ? {
          ...table,
          ...(columnsChanged ? { columns, columnsAt: now } : {}),
          rows: table.rows.map((r) => changedRows.get(r.id) || r).concat([...changedRows.values()].filter((r) => !table.rows.some((t) => t.id === r.id))),
        }
      : null,
    link: nextLink,
    patches,
  };
}

function cellsFrom(state, linked, valueFor, columnIndex) {
  const cells = {};
  for (const column of linked) {
    const value = valueFor(columnIndex(column.id), state.texts?.[column.id] ?? '');
    if (value !== undefined && value !== null) cells[column.id] = value;
  }
  return cells;
}

/**
 * One whole round on the file's bytes: reads the sheet, matches it with the table and writes what changed in the app
 * into the file. Returns { table, link, bytes, found }: `table` null when unchanged, `bytes` null when the file
 * stays as it is. Throws when the sheet is gone or the file can't be read.
 */
export async function syncBytes({ bytes, sheetName, headerRow, table, link, fileTime, now }) {
  const [{ readWorkbook }, { sheetTable }, { patchWorkbook }] = await Promise.all([
    import('./xlsx'),
    import('./sheetTable'),
    import('./xlsxPatch'),
  ]);
  const sheet = readWorkbook(bytes).find((s) => s.name === sheetName);
  if (!sheet) throw new Error(`The sheet "${sheetName}" isn't in the file any more.`);
  const found = sheetTable(sheet, { headerRow }) || { cols: [], columns: [], lines: [] };
  const lastRow = sheet.rows.length - 1;
  const first = syncWithFile({ table, link, found, lastRow, fileTime, now });
  if (!first.patches.length) return { table: first.table, link: first.link, bytes: null };
  const written = patchWorkbook(bytes, sheetName, first.patches);
  if (!written.skipped.length) return { table: first.table, link: first.link, bytes: written.bytes };
  // Formula cells weren't written: match once more against the written file, so the table shows what the file has.
  const again = await syncBytes({ bytes: written.bytes, sheetName, headerRow, table: first.table || table, link: first.link, fileTime: now || new Date().toISOString(), now });
  return { table: again.table || first.table, link: again.link, bytes: again.bytes || written.bytes };
}
