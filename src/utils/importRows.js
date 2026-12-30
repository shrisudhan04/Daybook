/**
 * Puts the rows of an Excel sheet (as found by sheetTable) into a table that already exists.
 * Columns are matched by name. Pure: gives a changed copy of the table and what it would do.
 */
import { newId } from './cx';
import { linksIn } from './textLinks';
import { runsOf } from './textRuns';
import {
  cellText, checkColumns, cleanColumn, cleanValue, isSection, liveRows, mainColumn, newOption, optionsFrom, sameText, TABLE_LIMITS, tidy,
} from './tables';

const keyOf = (column, value) => {
  const text = tidy(cellText(column, value)).toLowerCase();
  const number = column.type === 'number' ? Number(text.replace(/[\s,]/g, '')) : NaN;
  return text && !Number.isNaN(number) ? String(number) : text;
};
const pairs = (table, found) =>
  found.columns.flatMap((from) => {
    const to = from.id !== found.madeStatus && table.columns.find((c) => sameText(c.name, from.name));
    return to ? [{ from, to }] : [];
  });
const dataRows = (rows) => rows.filter((r) => !isSection(r));

/** Values by key, or null when two rows share one, so it can't tell rows apart. */
function index(rows, column) {
  const map = new Map();
  for (const row of rows) {
    const key = keyOf(column, row.cells[column.id]);
    if (!key) continue;
    if (map.has(key)) return null;
    map.set(key, row);
  }
  return map.size ? map : null;
}

/** The columns that tell the same row in the file and the table: those in both, with no value twice. */
export const keyColumns = (table, found) => {
  const mine = dataRows(liveRows(table));
  return pairs(table, found)
    .filter(({ from, to }) => to.type !== 'status' && index(mine, to) && index(dataRows(found.rows), from))
    .map(({ to }) => to)
    .sort((a, b) => (b.type === 'number') - (a.type === 'number'));
};

/** How the file seems to be meant: a newer copy of this table, or rows to add. { mode, key } */
export function suggestImport(table, found) {
  const both = pairs(table, found);
  for (const key of keyColumns(table, found)) {
    const { from } = both.find((p) => p.to === key);
    const mine = index(dataRows(liveRows(table)), key);
    const matched = dataRows(found.rows).flatMap((row) => {
      const old = mine.get(keyOf(from, row.cells[from.id]));
      return old ? [{ row, old }] : [];
    });
    // Row number 1 is in every file, so something else has to be the same too.
    const alike = matched.filter(({ row, old }) =>
      key.type === 'text' || both.some((p) => p.to !== key && p.to.type === 'text' && row.cells[p.from.id] && sameText(row.cells[p.from.id], old.cells[p.to.id])),
    );
    if (alike.length && alike.length >= matched.length / 2) return { mode: 'update', key: key.id };
  }
  return { mode: 'add', key: keyColumns(table, found)[0]?.id ?? null };
}

/**
 * mode 'update': rows with the same value in column `key` are changed, the others added under their heading;
 *      'add':    all rows go at the end;
 *      'replace': they take the place of the rows there are.
 * An empty cell in the file never empties a cell of the table.
 */
export function importRows(table, found, { mode, key }, now = new Date().toISOString()) {
  const columns = table.columns.map((c) => ({ ...c, ...(c.options ? { options: [...c.options] } : {}) }));
  const summary = { added: 0, updated: 0, headings: 0, misfits: 0, newColumns: [], newStatuses: [] };
  const target = new Map();
  for (const from of found.columns) {
    if (from.id === found.madeStatus) continue;
    let to = columns.find((c) => sameText(c.name, from.name));
    if (!to) {
      to = cleanColumn(from);
      columns.push(to);
      summary.newColumns.push(to.name);
    }
    target.set(from, to);
  }
  checkColumns(columns);

  /** What to store for a value from the file; undefined for an empty one or one that doesn't fit the column. */
  const convert = (from, to, value) => {
    const text = cellText(from, value);
    if (!text.trim()) return undefined;
    if (to.type === 'status') {
      const label = tidy(text).slice(0, TABLE_LIMITS.label);
      let option = to.options.find((o) => sameText(o.label, label));
      if (!option) {
        option = newOption(label, optionsFrom([label])[0].color);
        to.options.push(option);
        summary.newStatuses.push(option.label);
      }
      return option.id;
    }
    try {
      return cleanValue(to, text);
    } catch {
      summary.misfits += 1;
      return undefined;
    }
  };

  const main = mainColumn({ ...table, columns });
  const pending = main?.options.find((o) => sameText(o.label, 'Pending'));
  const old = liveRows(table);
  const list = mode === 'replace' ? [] : [...old]; // the rows in their new order
  const keyFrom = mode === 'update' ? [...target].find(([, to]) => to.id === key) : null;
  const mine = keyFrom && index(dataRows(old), keyFrom[1]);
  const changed = new Map();
  const fresh = new Set();
  const insert = (row, at = list.length) => {
    const made = { id: newId(), updatedAt: now, ...row };
    fresh.add(made);
    list.splice(at, 0, made);
    return made.id;
  };
  let heading = null; // the text of the heading we are under in the file
  const rowIds = new Map(); // the file's row (its place in found.rows) → the table's
  for (const [at0, row] of found.rows.entries()) {
    if (isSection(row)) {
      heading = row.section;
      if (mode !== 'update') {
        insert({ section: heading });
        summary.headings += 1;
      }
      continue;
    }
    const cells = {};
    const runs = {}; // the links that came with the file
    for (const [from, to] of target) {
      const value = convert(from, to, row.cells[from.id]);
      if (value !== undefined) cells[to.id] = value;
      if (value !== undefined && to.type === 'text' && row.runs?.[from.id]?.text === value) runs[to.id] = row.runs[from.id];
    }
    const before = mine?.get(keyOf(keyFrom[0], row.cells[keyFrom[0].id]));
    if (before) {
      const news = Object.entries(cells).filter(([id, v]) => tidy(v) !== tidy(before.cells[id]));
      // A link on text that stays as it is: only when the cell has no link of its own yet.
      const links = Object.entries(runs).filter(([id, run]) => cells[id] === run.text && (news.some(([n]) => n === id) || (before.cells[id] === run.text && !linksIn(run.text, runsOf(before, id, run.text)).length)));
      rowIds.set(at0, before.id);
      if (news.length || links.length) {
        changed.set(before.id, {
          ...before,
          cells: { ...before.cells, ...Object.fromEntries(news) },
          ...(links.length ? { runs: { ...before.runs, ...Object.fromEntries(links) } } : {}),
          updatedAt: now,
        });
        summary.updated += 1;
      }
      continue;
    }
    if (pending && cells[main.id] === undefined) cells[main.id] = pending.id;
    summary.added += 1;
    let at = list.length;
    if (mode === 'update' && heading !== null) {
      let top = list.findIndex((r) => isSection(r) && sameText(r.section, heading));
      if (top < 0) {
        insert({ section: heading });
        summary.headings += 1;
        top = list.length - 1;
      }
      const next = list.findIndex((r, i) => i > top && isSection(r));
      at = next < 0 ? list.length : next;
    }
    rowIds.set(at0, insert({ cells, ...(Object.keys(runs).length ? { runs } : {}) }, at));
  }
  if (list.length > TABLE_LIMITS.rows) throw new Error(`A table can have up to ${TABLE_LIMITS.rows} rows; this would make ${list.length}.`);

  // New rows get places between their neighbours, so the others don't change.
  const first = mode === 'replace' ? Math.max(0, ...old.map((r) => r.order)) : 0;
  for (let i = 0; i < list.length; i += 1) {
    if (!fresh.has(list[i])) continue;
    let end = i;
    while (end < list.length && fresh.has(list[end])) end += 1;
    const low = i ? list[i - 1].order : end < list.length ? list[end].order - (end - i) - 1 : first;
    const step = end < list.length ? (list[end].order - low) / (end - i + 1) : 1;
    for (let j = i; j < end; j += 1) list[j].order = low + step * (j - i + 1);
    i = end;
  }

  const shape = summary.newColumns.length || summary.newStatuses.length;
  return {
    summary,
    rowIds,
    colIds: found.columns.map((from) => target.get(from)?.id ?? null),
    table: {
      ...table,
      ...(shape ? { columns, columnsAt: now, main: main?.id ?? null } : {}),
      rows: [
        ...table.rows.map((r) => (mode === 'replace' && !r.deletedAt ? { ...r, deletedAt: now, updatedAt: now } : changed.get(r.id) || r)),
        ...list.filter((r) => fresh.has(r)),
      ],
    },
  };
}
