/**
 * Works out the table in an Excel sheet, whatever its columns are: where the headings are, the
 * title above them, the section headings in between, and what kind of values each column holds.
 */
import {
  buildTable, isKnownStatus, isProgressWord, newColumn, optionsFrom, sameText, TABLE_LIMITS, tidy, withDefaultStatuses,
} from './tables';
import { columnLetter } from './xlsx';
import { isPortableFormula, mapRefs } from './formulas';
import { linkSpans } from './textLinks';

const STATUS_NAME = /\b(status|state|stage|phase|priority|progress|severity)\b/i;
const HEADER_SEARCH = 25;
const MOST_STATUSES = 15;
/** What a numbering column holds: 1, 12., 3.4, A-7, REQ-104. */
const NUMBERING = /^[a-z#]{0,5}[-. ]?\d[\d.\-/]*\)?$/i;

/** The columns of a row that have something in them. */
const filled = (row) => (row || []).flatMap((cell, c) => (cell?.text ? [c] : []));
const usedRows = (rows) => rows.flatMap((row, r) => (filled(row).length ? [r] : []));

/** The most likely row of headings (0-based), or -1 when the sheet has none. */
export function findHeader(rows) {
  const used = usedRows(rows);
  const widest = Math.max(0, ...used.map((r) => filled(rows[r]).length));
  return (
    used.slice(0, HEADER_SEARCH).find((r) => {
      const cells = filled(rows[r]);
      return cells.length >= widest * 0.6 && cells.every((c) => rows[r][c].kind === 'text' && rows[r][c].text.length <= 80);
    }) ?? -1
  );
}

/** The status column that shows how far each row is, if there is one. */
function findMain(columns, rows) {
  const status = columns.filter((c) => c.type === 'status');
  const share = (c) => {
    const values = rows.filter((r) => r.cells?.[c.id]).map((r) => c.options.find((o) => o.id === r.cells[c.id]).label);
    return values.length ? values.filter(isProgressWord).length / values.length : 0;
  };
  const best = status.map((c) => ({ c, share: share(c) })).sort((a, b) => b.share - a.share)[0];
  if (best?.share > 0) return { main: best.c, showsProgress: true };
  return { main: status.find((c) => /status|state|progress/i.test(c.name)) || null, showsProgress: false };
}

/**
 * The table in a sheet: { title, subtitle, columns, rows, main, madeStatus, headerRow, count, left }.
 * Pass `headerRow` (0-based, -1 for none) to choose the headings yourself. Null for an empty sheet.
 */
export function sheetTable(sheet, { headerRow } = {}) {
  const source = sheet.rows;
  const header = headerRow ?? findHeader(source);
  const used = usedRows(source);
  if (!used.length) return null;
  const above = used.filter((r) => r < header);
  const below = used.filter((r) => r > header);
  const headerCells = header >= 0 ? filled(source[header]) : [];
  const cols = [...new Set([...headerCells, ...below.flatMap((r) => filled(source[r]))])]
    .sort((a, b) => a - b)
    .slice(0, TABLE_LIMITS.columns);

  /** Some sheets write the headings again above each section. */
  const repeatsHeader = (r) => {
    if (headerCells.length < 2) return false;
    const same = headerCells.filter((c) => source[r][c] && sameText(source[r][c].text, source[header][c].text)).length;
    return same >= headerCells.length * 0.6;
  };
  const sectioned = below.some(repeatsHeader);

  // A heading can sit a row higher than the others ("No." beside the first section's title).
  const borrowed = new Set();
  const names = [];
  for (const c of cols) {
    let name = header >= 0 ? source[header][c]?.text : '';
    const higher = above.filter((r) => source[r][c] && filled(source[r]).length > 1).pop();
    if (!name && higher !== undefined) {
      name = source[higher][c].text;
      borrowed.add(`${higher}:${c}`);
    }
    name = tidy(name || `Column ${columnLetter(c)}`).slice(0, TABLE_LIMITS.name - 4);
    let unique = name;
    for (let n = 2; names.some((x) => sameText(x, unique)); n += 1) unique = `${name} ${n}`;
    names.push(unique);
  }

  const headingText = (r) =>
    tidy(filled(source[r]).filter((c) => !borrowed.has(`${r}:${c}`)).map((c) => source[r][c].text).join(' ')).replace(/\s*:$/, '');
  const topRows = above.filter((r) => headingText(r));
  const tops = topRows.map(headingText);
  const firstSection = sectioned ? tops.pop() : undefined;
  const firstSectionAt = sectioned ? topRows[topRows.length - 1] : undefined;
  const [title = '', ...rest] = tops;

  const mergeAt = (r, c) => sheet.merges.find((m) => r >= m.top && r <= m.bottom && c >= m.left && c <= m.right);
  /** The cell this one is the lower part of, for cells merged downwards. */
  const upperCell = (r, c) => {
    const m = mergeAt(r, c);
    return m && m.left === c && m.top < r && m.top > header ? source[m.top]?.[c] : undefined;
  };
  const numbered = below.filter((r) => source[r][cols[0]]?.kind === 'number').length >= below.length * 0.5;

  // Headings without bold or merged cells: words alone in a column that numbers the rows (or is empty for them), or the
  // only coloured cell, with a row of the table under them.
  const full = below.filter((r) => filled(source[r]).length > 1);
  const firstOf = full.flatMap((r) => (source[r][cols[0]]?.text ? [source[r][cols[0]].text] : []));
  const numbering = full.length > 1 && firstOf.filter((t) => NUMBERING.test(t)).length >= firstOf.length * 0.6;
  const words = (r) => {
    const cells = filled(source[r]);
    const cell = source[r][cells[0]];
    return cells.length === 1 && cell.kind === 'text' && cell.text.length <= 120 && !cell.text.includes('\n') && !NUMBERING.test(cell.text);
  };
  const looksLikeHeading = (r, i) => {
    if (!words(r)) return false;
    let next = i + 1;
    while (next < below.length && words(below[next])) next += 1;
    if (next >= below.length || filled(source[below[next]]).length < 2) return false;
    const [c] = filled(source[r]);
    const stands = source[r][c].fill && full.filter((f) => source[f][c]?.fill).length < full.length * 0.3;
    return stands || (numbering && c === cols[0]);
  };

  const isSectionRow = (r, i) => {
    const cells = filled(source[r]);
    if (sectioned) return cells.length <= 2 && i + 1 < below.length && repeatsHeader(below[i + 1]);
    if (cells.length !== 1 || cols.length < 3 || cols.some((c) => upperCell(r, c))) return false;
    const m = mergeAt(r, cells[0]);
    return (m && m.right > m.left) || source[r][cells[0]].bold || looksLikeHeading(r, i);
  };
  /** A row with one cell that only carries on the text of the row above. */
  const continues = (r) =>
    filled(source[r]).length === 1 && cols.length > 2 && (cols.some((c) => upperCell(r, c)) || (numbered && !source[r][cols[0]]));

  // { section, at } or { values: [{ text, kind }], at }: `at` is the sheet row it starts on.
  const raw = firstSection ? [{ section: firstSection, at: firstSectionAt }] : [];
  below.forEach((r, i) => {
    if (repeatsHeader(r)) return;
    if (isSectionRow(r, i)) {
      raw.push({ section: headingText(r), at: r });
      return;
    }
    const last = raw[raw.length - 1];
    if (last?.values && continues(r)) {
      const at = cols.indexOf(filled(source[r])[0]);
      const { text, link } = source[r][cols[at]];
      const href = last.values[at]?.link || link;
      last.values[at] = { text: last.values[at] ? `${last.values[at].text}\n${text}` : text, kind: 'text', ...(href ? { link: href } : {}) };
      (last.more ||= []).push({ r, i: at });
      return;
    }
    raw.push({ values: cols.map((c) => source[r][c] || upperCell(r, c)), at: r });
  });
  const kept = raw.slice(0, TABLE_LIMITS.rows);

  const columns = names.map((name, i) => {
    const values = kept.flatMap((r) => (r.values?.[i] ? [r.values[i]] : []));
    if (!values.length) return newColumn(name);
    if (values.every((v) => v.kind === 'date')) return newColumn(name, 'date');
    if (values.every((v) => v.kind === 'number')) return newColumn(name, 'number');
    const short = values.every((v) => v.text.length <= 40 && !v.text.includes('\n'));
    if (short && (STATUS_NAME.test(name) || values.every((v) => isKnownStatus(v.text)))) {
      const options = optionsFrom(values.map((v) => v.text));
      if (options.length <= MOST_STATUSES) return { ...newColumn(name, 'status'), options };
    }
    return newColumn(name);
  });

  // A formula comes in as one, with the table's cell names (its rows and columns counted from A1); one that names a
  // cell outside the table comes in as its result.
  const lineAt = new Map(kept.map((r, n) => [r.at, n]));
  const asTableFormula = (formula) =>
    mapRefs(formula, ({ c, r }) => {
      const j = cols.indexOf(c);
      if (j < 0) return null;
      if (r === null) return { c: j, r: null };
      const n = lineAt.get(r - 1);
      return n === undefined ? null : { c: j, r: n + 1 };
    });
  const rows = kept.map((r) => {
    if (!r.values) return { section: r.section.slice(0, TABLE_LIMITS.title) };
    const cells = {};
    const runs = {};
    r.values.forEach((v, i) => {
      if (!v) return;
      const c = columns[i];
      const formula = isPortableFormula(v.formula) && (c.type === 'text' || c.type === 'number') ? asTableFormula(v.formula) : null;
      if (formula) cells[c.id] = formula;
      else if (v.text) cells[c.id] = c.type === 'status' ? c.options.find((o) => sameText(o.from, v.text)).id : v.text.slice(0, TABLE_LIMITS.cell);
      const spans = c.type === 'text' && !formula && linkSpans(cells[c.id], v.link);
      if (spans) runs[c.id] = { text: cells[c.id], spans };
    });
    return { cells, ...(Object.keys(runs).length ? { runs } : {}) };
  });

  // The table has the sheet's columns only: a status column only when the sheet has one.
  const { main, showsProgress } = findMain(columns, rows);
  const madeStatus = null;
  if (main && showsProgress) main.options = withDefaultStatuses(main.options);

  return {
    title: title.slice(0, TABLE_LIMITS.title),
    subtitle: rest.join(' ').slice(0, TABLE_LIMITS.subtitle),
    columns,
    rows,
    main: main?.id ?? null,
    madeStatus, // the column that isn't in the sheet
    headerRow: header,
    count: rows.filter((r) => r.cells).length,
    // Where each row and column is in the sheet, to keep the table and a linked file matched.
    cols,
    // `forms`: the formula in each cell that holds one (as the sheet writes it), beside `texts`, what it shows.
    lines: kept.map((r) =>
      r.values
        ? {
            at: r.at,
            texts: r.values.map((v) => v?.text ?? ''),
            ...(r.values.some((v) => v?.formula) ? { forms: r.values.map((v) => v?.formula ?? null) } : {}),
            ...(r.values.some((v) => v?.link) ? { links: r.values.map((v) => v?.link ?? null) } : {}),
            ...(r.more ? { more: r.more } : {}),
          }
        : { at: r.at, section: r.section },
    ),
    links: !!sheet.links, // whether the reader knows which cells are links
    left: raw.length - kept.length,
  };
}

/** What is stored for a table found in a sheet. */
export const tableFromSheet = (found) => buildTable(found.columns, found.rows, found.main);
