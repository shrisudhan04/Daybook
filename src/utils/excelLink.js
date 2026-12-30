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
import { findLinks, linkSpans, safeHref, sameHref } from './textLinks';
import { applyRun, runsOf, withRuns } from './textRuns';
import { evaluateTable, isFormula, isPortableFormula, mapRefs, reanchorFormulas } from './formulas';

const norm = (column, text) => {
  const t = tidy(text).toLowerCase();
  if (column?.type === 'date') return parseDay(text) || t;
  if (column?.type === 'number') return t.replace(/[\s,]/g, '');
  return t;
};

/** What the reading of a sheet knows by now. A link kept by an older version is matched once more, for headings and links it missed. */
export const LINK_READS = 2;

/** The link for a table just made from a sheet: its rows and columns in the order sheetTable found them. */
export function linkFromImport(table, found) {
  const cols = {};
  found.cols.forEach((sheetCol, i) => {
    if (table.columns[i]) cols[table.columns[i].id] = sheetCol;
  });
  const rows = {};
  liveRows(table).forEach((row, i) => {
    const line = found.lines[i];
    if (!line) return;
    // A cell that came in as a formula is remembered as the sheet's formula; one that came in as its result, as that.
    const formulaCols = new Set(table.columns.filter((c) => isFormula(row.cells?.[c.id])).map((c) => c.id));
    rows[row.id] = lineState(line, cols, found.cols, formulaCols);
  });
  return { cols, rows, reads: LINK_READS };
}

/** `formulaCols`: the columns whose formulas are kept as formulas (as the sheet writes them); others keep what shows. */
function lineState(line, cols, foundCols, formulaCols) {
  if (line.section !== undefined) return { at: line.at, section: line.section };
  const texts = {};
  const links = {};
  for (const [id, sheetCol] of Object.entries(cols)) {
    const i = foundCols.indexOf(sheetCol);
    if (line.links?.[i]) links[id] = line.links[i];
    const form = line.forms?.[i];
    texts[id] = i < 0 ? '' : formulaCols?.has(id) && isPortableFormula(form) ? form : (line.texts[i] ?? '');
  }
  return { at: line.at, texts, ...(Object.keys(links).length ? { links } : {}), ...(line.more ? { more: line.more } : {}) };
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
 * changed; `patches` are the cells to write into the sheet ([{ r, c, text, type, styleFrom, link }]): `link` is the
 * address to put on the cell, null to take it off; with `linkOnly` the cell's text stays as it is.
 */
export function syncWithFile({ table, link, found, lastRow, fileTime, now = new Date().toISOString() }) {
  const columns = [...table.columns];
  let columnsChanged = false;
  const cols = {};
  for (const [id, sheetCol] of Object.entries(link.cols)) if (columns.some((c) => c.id === id)) cols[id] = sheetCol;

  // A column added in the sheet comes into the table; one called like a column only the table has (Hours, say) is that column.
  found.cols.forEach((sheetCol, i) => {
    if (Object.values(cols).includes(sheetCol)) return;
    const name = found.columns[i]?.name;
    const same = name ? columns.filter((c) => cols[c.id] === undefined && sameText(c.name, name)) : [];
    if (same.length === 1) {
      cols[same[0].id] = sheetCol;
      return;
    }
    if (columns.length >= TABLE_LIMITS.columns) return;
    const column = newColumn(found.columns[i]?.name || `Column ${i + 1}`);
    columns.push(column);
    cols[column.id] = sheetCol;
    columnsChanged = true;
  });
  const linked = columns.filter((c) => cols[c.id] !== undefined);
  // Formulas go both ways as real formulas, in text and number columns (the ones that take them in the app).
  const formulaCols = new Set(linked.filter((c) => c.type === 'text' || c.type === 'number').map((c) => c.id));
  const firstCol = Math.min(...Object.values(cols));
  const sectionStyle = Object.values(link.rows).find((s) => s.section !== undefined);

  const rows = new Map(table.rows.map((r) => [r.id, r]));
  const changedRows = new Map();
  const put = (row) => {
    rows.set(row.id, row);
    changedRows.set(row.id, row);
  };
  const patches = [];
  const nextLink = { cols, rows: {}, reads: LINK_READS };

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
  const patchCell = (state, column, text, row) => {
    const c = cols[column.id];
    const replace = replaces(column, text, state.texts?.[column.id]);
    patches.push({ r: state.at, c, type: column.type, ...(row ? sheetCell(row, column, text) : { text }), replace });
    // A cell carried on over the rows below: the rest goes, so it isn't read twice.
    const i = found.cols.indexOf(c);
    for (const extra of state.more || []) if (extra.i === i) patches.push({ r: extra.r, c, text: '' });
  };

  const before = Object.entries(link.rows)
    .map(([rowId, state]) => ({ rowId, state, sig: signature(state, linked) }))
    .sort((x, y) => x.state.at - y.state.at);
  const after = found.lines.map((line) => {
    const state = lineState(line, cols, found.cols, formulaCols);
    return { line, state, sig: signature(state, linked) };
  });
  /** What the sheet shows in a line, formulas as their results: for rows new to the table, whose formulas come next round. */
  const shown = (line) => lineState(line, cols, found.cols);
  const pairs = align(before, after);

  // Cell names differ: the app counts the table's rows and columns from A1, the sheet has its own places for them.
  const order = liveRows(table).map((r) => r.id);
  const atOf = new Map(); // row id → sheet row (0-based)
  for (const [old, now_] of pairs) if (old && now_) atOf.set(old.rowId, now_.state.at);
  const idAt = new Map([...atOf].map(([id, at]) => [at, id]));
  const colOfSheet = new Map(Object.entries(cols).map(([id, sheetCol]) => [sheetCol, id]));
  /** An app formula with the sheet's cell names; null while a name has no place in the sheet. */
  const toSheet = (formula) =>
    mapRefs(formula, ({ c, r }) => {
      const sheetCol = columns[c] ? cols[columns[c].id] : undefined;
      if (sheetCol === undefined) return null;
      if (r === null) return { c: sheetCol, r: null };
      const at = atOf.get(order[r - 1]);
      return at === undefined ? null : { c: sheetCol, r: at + 1 };
    });
  /** A sheet formula with the app's cell names; null while a name points outside the table. */
  const fromSheet = (formula) =>
    mapRefs(formula, ({ c, r }) => {
      const j = columns.findIndex((x) => x.id === colOfSheet.get(c));
      if (j < 0) return null;
      if (r === null) return { c: j, r: null };
      const n = order.indexOf(idAt.get(r - 1));
      return n < 0 ? null : { c: j, r: n + 1 };
    });
  let calc = null;
  const resultOf = (row, column) => (calc ||= evaluateTable(table)).get(row.id, column.id)?.text ?? '';
  /** The cell for the sheet: a formula with the sheet's names, and its result for whatever reads the file before Excel. */
  const sheetCell = (row, column, text) =>
    isPortableFormula(text) ? { text, formula: true, value: resultOf(row, column) } : { text };
  /** Onedesk writes over a formula in the sheet only when it holds one Onedesk shows as a formula, or writes one. */
  const replaces = (column, text, fileText) => formulaCols.has(column.id) && (isPortableFormula(text) || isPortableFormula(fileText));

  /** The one text a sheet row holds, when it holds only one: how a heading written by the app reads back when it isn't bold. */
  const onlyText = (texts) => {
    const all = Object.values(texts).filter((t) => tidy(t));
    return all.length === 1 ? all[0] : null;
  };
  /**
   * A row of the sheet that is a heading in the app. The sheet keeps all its cells; only the heading's text goes both
   * ways, with the cell it came from. Cells changed in the sheet go to the ones kept aside for Turn back into a row.
   */
  const matchHeading = (current, seen, file, appWins) => {
    const known = seen.section === undefined ? seen.texts || {} : file.texts; // written by the app: the sheet has just that text
    const plain = linked.filter((c) => c.type !== 'status');
    const head = plain.find((c) => tidy(known[c.id])) || plain[0];
    const texts = {};
    const aside = current.cellsBefore ? { ...current.cellsBefore } : null;
    let section = current.section;
    for (const column of linked) {
      const seenText = known[column.id] ?? '';
      const fileText = file.texts[column.id] ?? '';
      texts[column.id] = fileText;
      const fileMoved = norm(column, fileText) !== norm(column, seenText);
      if (isFormula(fileText) || isFormula(seenText)) {
        if (fileMoved) texts[column.id] = seenText; // compared again once it is a row
        continue;
      }
      let text = fileText;
      let take = fileMoved;
      if (column === head) {
        const appMoved = norm(column, section) !== norm(column, seenText);
        if (fileMoved && (!appMoved || !appWins)) section = tidy(fileText).slice(0, TABLE_LIMITS.title);
        else if (appMoved) {
          if (norm(column, section) !== norm(column, fileText)) patchCell(file, column, section);
          texts[column.id] = section;
          text = section;
          take = true;
        }
      }
      if (!take || !aside) continue;
      const value = valueFor(columnIndex(column.id), text);
      if (value === undefined) delete aside[column.id];
      else if (value !== null) aside[column.id] = value;
    }
    if (section !== current.section || (aside && linked.some((c) => aside[c.id] !== current.cellsBefore[c.id])))
      put({ ...current, section, ...(aside ? { cellsBefore: aside } : {}), updatedAt: now });
    nextLink.rows[current.id] = { at: file.at, texts, ...(file.more ? { more: file.more } : {}) };
  };
  /** A heading of the sheet turned into a row in the app: it stays a row, and cells filled in here go into the sheet. */
  const matchRow = (current, seen, file, appWins) => {
    const first = linked.find((c) => cols[c.id] === firstCol);
    const home = linked.find((c) => norm(null, appText(current, c)) === norm(null, seen.section)) || first;
    let text = file.section;
    if (norm(null, file.section) !== norm(null, seen.section) && (norm(null, appText(current, home)) === norm(null, seen.section) || !appWins)) {
      const value = valueFor(columnIndex(home.id), file.section);
      if (value !== null) put({ ...current, cells: { ...current.cells, [home.id]: value }, updatedAt: now });
    } else if (norm(null, appText(current, home)) !== norm(null, file.section)) {
      text = appText(current, home);
      patchCell({ at: file.at }, first, text);
    }
    const texts = { [first.id]: text };
    let filled = false;
    for (const column of linked) {
      if (column === home || column === first) continue;
      let app = appText(current, column);
      if (isPortableFormula(app) && formulaCols.has(column.id)) app = toSheet(app) ?? '';
      if (!tidy(app)) continue;
      patchCell({ at: file.at }, column, app, current);
      texts[column.id] = app;
      filled = true;
    }
    nextLink.rows[current.id] = filled ? { at: file.at, texts } : { at: file.at, section: text };
  };

  /** The link of a cell in the app: the one put on its text; an address simply written there counts when `written`, or when it is a link in the sheet already. */
  const linkOf = (row, column, text, others, written = false) => {
    const put_ = safeHref((runsOf(row, column.id, text) || []).find((s) => s.link)?.link);
    if (put_) return put_;
    const plain = findLinks(text)[0]?.href;
    return plain && (written || others.some((o) => o && sameHref(o, plain))) ? plain : '';
  };
  const linkable = (column) => found.links && column.type === 'text';
  /** The row with the sheet's link on a cell (none: its link taken off). */
  const withFileLink = (row, column, text, href) => {
    if (isFormula(text)) return row;
    const spans = applyRun(runsOf(row, column.id, text) || [], text.length, 0, text.length, { link: linkSpans(text, href) ? href : null });
    return withRuns(row, column.id, text, spans);
  };
  const withFileLinks = (row, state) => {
    let next = row;
    for (const column of linked) {
      const text = row.cells?.[column.id];
      if (linkable(column) && state.links?.[column.id] && typeof text === 'string') next = withFileLink(next, column, text, state.links[column.id]);
    }
    return next;
  };
  /** Has the link of a cell written into the sheet, with the cell's own patch when there is one. */
  const patchLink = (r, column, text, href) => {
    const c = cols[column.id];
    const own = patches.find((p) => p.r === r && p.c === c);
    if (own) Object.assign(own, { link: href || null, shown: text });
    else patches.push({ r, c, linkOnly: true, link: href || null, shown: text });
  };

  const placed = []; // rows in the sheet's order, for placing the ones that arrive
  const fromFile = new Set();
  for (const [old, now_] of pairs) {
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
          const known = seen.section ?? onlyText(seen.texts || {}) ?? '';
          const fileMoved = norm(null, file.section) !== norm(null, known);
          const appMoved = norm(null, current.section) !== norm(null, known);
          if (fileMoved && (!appMoved || !appWins)) put({ ...current, section: tidy(file.section).slice(0, TABLE_LIMITS.title), updatedAt: now });
          else if (appMoved) patches.push({ r: file.at, c: firstCol, text: current.section });
          nextLink.rows[current.id] = { at: file.at, section: fileMoved && (!appMoved || !appWins) ? file.section : current.section };
        } else if (isSection(current) && (seen.section === undefined || norm(null, onlyText(file.texts)) === norm(null, seen.section))) {
          matchHeading(current, seen, file, appWins); // made a heading here
        } else if (!isSection(current) && seen.section !== undefined) {
          matchRow(current, seen, file, appWins); // turned back into a row here
        } else {
          // The shape changed in the sheet: the sheet's shape wins.
          const next = { id: current.id, order: current.order, updatedAt: now };
          if (file.section !== undefined) next.section = tidy(file.section).slice(0, TABLE_LIMITS.title);
          else next.cells = cellsFrom(shown(now_.line), linked, valueFor, columnIndex);
          put(file.section === undefined ? withFileLinks(next, now_.state) : next);
          nextLink.rows[current.id] = file.section !== undefined ? file : shown(now_.line);
        }
        placed.push(current.id);
        continue;
      }
      const cells = { ...current.cells };
      let styled = current; // with the sheet's links
      let moved = false;
      const texts = {};
      const links = {};
      /** Matches a cell's link, once its text is settled: `from` says whose text it has now. */
      const matchLink = (column, text, from) => {
        const fileHref = file.links?.[column.id] || '';
        const seenHref = seen.links?.[column.id] || '';
        if (!linkable(column) || isFormula(text)) {
          if (seenHref) links[column.id] = seenHref;
          return;
        }
        if (from === 'file') {
          styled = withFileLink(styled, column, text, fileHref);
          if (fileHref) links[column.id] = fileHref;
          return;
        }
        const appHref = linkOf(current, column, text, [fileHref, seenHref], from === 'app');
        const fileChanged = !sameHref(fileHref, seenHref);
        const appChanged = !sameHref(appHref, seenHref);
        let href = fileHref;
        if (fileChanged && !sameHref(appHref, fileHref) && (!appChanged || !appWins)) styled = withFileLink(styled, column, text, fileHref);
        else if (appChanged && !sameHref(appHref, fileHref)) {
          patchLink(file.at, column, text, appHref);
          href = appHref;
        }
        if (href) links[column.id] = href;
      };
      for (const column of linked) {
        const seenText = seen.texts?.[column.id] ?? '';
        const fileText = file.texts[column.id] ?? '';
        let app = appText(current, column);
        if (isPortableFormula(app) && formulaCols.has(column.id)) {
          app = toSheet(app);
          // Names a row the sheet doesn't have yet: next time. And a #REF! (a row gone from the table, perhaps one
          // only emptied in the sheet) never goes over a formula that still works in Excel.
          if (app === null || (app.includes('#REF!') && isFormula(fileText) && !fileText.includes('#REF!'))) {
            texts[column.id] = seenText;
            continue;
          }
        }
        const fileMoved = norm(column, fileText) !== norm(column, seenText);
        const appMoved = norm(column, app) !== norm(column, seenText);
        texts[column.id] = fileText;
        if (fileMoved && (!appMoved || norm(column, app) === norm(column, fileText) || !appWins)) {
          if (isPortableFormula(fileText) && formulaCols.has(column.id)) {
            const mine = fromSheet(fileText);
            if (mine === null) {
              texts[column.id] = seenText; // names a row the table doesn't have yet: next time
              continue;
            }
            cells[column.id] = mine;
            moved = moved || mine !== current.cells?.[column.id];
            continue;
          }
          const value = valueFor(columnIndex(column.id), fileText);
          if (value === null) {
            texts[column.id] = app; // can't be shown in this column: leave both as they are
            continue;
          }
          if (value === undefined) delete cells[column.id];
          else cells[column.id] = value;
          moved = moved || cells[column.id] !== current.cells?.[column.id];
          matchLink(column, String(value ?? ''), 'file');
        } else if (appMoved) {
          patchCell(file, column, app, current);
          texts[column.id] = app;
          matchLink(column, app, 'app');
        } else matchLink(column, app);
      }
      if (moved || JSON.stringify(styled.runs) !== JSON.stringify(current.runs)) put({ ...styled, cells, updatedAt: now });
      nextLink.rows[current.id] = { at: file.at, texts, ...(Object.keys(links).length ? { links } : {}), ...(file.more ? { more: file.more } : {}) };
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
      // New in the sheet. Its formulas come next round, once the row has a place in the table.
      const state = now_.state.section !== undefined ? now_.state : shown(now_.line);
      let row = { id: newId(), updatedAt: now };
      if (state.section !== undefined) row.section = tidy(state.section).slice(0, TABLE_LIMITS.title);
      else row = withFileLinks({ ...row, cells: cellsFrom(state, linked, valueFor, columnIndex) }, now_.state);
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
  // Their places first, so formulas among them can name each other.
  const appended = liveRows({ rows: [...rows.values()] }).filter(
    (row) => !nextLink.rows[row.id] && (isSection(row) ? tidy(row.section) : linked.some((c) => appText(row, c))),
  );
  appended.forEach((row, i) => atOf.set(row.id, free + i));
  for (const row of appended) {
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
    const links = {};
    for (const column of linked) {
      let text = appText(row, column);
      if (isPortableFormula(text) && formulaCols.has(column.id)) text = toSheet(text) ?? ''; // no place for a name yet: next time
      texts[column.id] = text;
      if (!text) continue;
      patches.push({ r: free, c: cols[column.id], type: column.type, ...sheetCell(row, column, text), replace: replaces(column, text) });
      const href = linkable(column) && !isFormula(text) && linkOf(row, column, text, [], true);
      if (href) {
        patchLink(free, column, text, href);
        links[column.id] = href;
      }
    }
    nextLink.rows[row.id] = { at: free, texts, ...(Object.keys(links).length ? { links } : {}) };
    free += 1;
  }

  const tableChanged = changedRows.size > 0 || columnsChanged;
  const next = tableChanged
    ? {
        ...table,
        ...(columnsChanged ? { columns, columnsAt: now } : {}),
        rows: table.rows.map((r) => changedRows.get(r.id) || r).concat([...changedRows.values()].filter((r) => !table.rows.some((t) => t.id === r.id))),
      }
    : null;
  return {
    // Every formula here names cells by the table's places before this round: rows that came or went move them.
    table: next && reanchorFormulas(table, next, now, { all: true }),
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
  if (!first.patches.length) return { table: first.table, link: first.link, bytes: null, found };
  const written = patchWorkbook(bytes, sheetName, first.patches);
  if (!written.skipped.length) return { table: first.table, link: first.link, bytes: written.bytes, found };
  // Formula cells weren't written: match once more against the written file, so the table shows what the file has.
  const again = await syncBytes({ bytes: written.bytes, sheetName, headerRow, table: first.table || table, link: first.link, fileTime: now || new Date().toISOString(), now });
  return { table: again.table || first.table, link: again.link, bytes: again.bytes || written.bytes, found };
}
