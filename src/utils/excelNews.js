/**
 * What came from an Excel file into its table, to look back at: note.excel.news = [{ at, first, rows }], newest first.
 *   rows: [{ rowId, kind: 'changed' | 'added' | 'removed', about, cells: [{ name, from, to }] }], `more`: rows left out
 * It syncs with the table, so it is kept short.
 */
import { subjectColumn } from './rowTools';
import { cellText, isSection, sameText, tidy } from './tables';

const MOST = { batches: 8, rows: 25, cells: 8, text: 160 };
const SAME_SITTING_MS = 15 * 60000;
const short = (s) => (s.length > MOST.text ? `${s.slice(0, MOST.text - 1)}…` : s);

/** The rows that differ between a table and what the file made of it; empty when only order or looks changed. */
export function rowsChanged(before, after) {
  const old = new Map(before.rows.map((r) => [r.id, r]));
  const subject = subjectColumn(after) || after.columns.find((c) => c.type === 'text');
  const about = (row) => short(isSection(row) ? tidy(row.section) : tidy(subject && cellText(subject, row.cells?.[subject.id])) || after.columns.map((c) => tidy(cellText(c, row.cells?.[c.id]))).find(Boolean) || 'Empty row');
  const was = new Map(before.columns.map((c) => [c.id, c]));
  const out = [];
  for (const row of after.rows) {
    const past = old.get(row.id);
    old.delete(row.id);
    if (past === row) continue;
    const [lived, lives] = [!!past && !past.deletedAt, !row.deletedAt];
    if (!lived && lives) out.push({ rowId: row.id, kind: 'added', about: about(row), cells: [] });
    else if (lived && !lives) out.push({ rowId: row.id, kind: 'removed', about: about(past), cells: [] });
    else if (lived && lives) {
      const cells = [];
      if (isSection(row) || isSection(past)) {
        const [from, to] = [isSection(past) ? past.section : 'A row', isSection(row) ? row.section : 'A row'];
        if (from !== to || isSection(row) !== isSection(past)) cells.push({ name: 'Heading', from: short(tidy(from)), to: short(tidy(to)) });
      } else
        for (const c of after.columns) {
          const from = was.has(c.id) ? tidy(cellText(was.get(c.id), past.cells?.[c.id])) : '';
          const to = tidy(cellText(c, row.cells?.[c.id]));
          if (from !== to) cells.push({ name: c.name, from: short(from), to: short(to) });
        }
      if (cells.length) out.push({ rowId: row.id, kind: 'changed', about: about(row), cells: cells.slice(0, MOST.cells) });
    }
  }
  for (const past of old.values()) if (!past.deletedAt) out.push({ rowId: past.id, kind: 'removed', about: about(past), cells: [] });
  return out;
}

/** Later changes on top of earlier ones: a cell keeps the value it started from, and one that is back is left out. */
function combine(earlier, later) {
  const rows = new Map(earlier.map((r) => [r.rowId, r]));
  for (const r of later) {
    const e = rows.get(r.rowId);
    if (!e) rows.set(r.rowId, r);
    else if (r.kind === 'removed') {
      if (e.kind === 'added') rows.delete(r.rowId);
      else rows.set(r.rowId, r);
    } else if (e.kind === 'added') rows.set(r.rowId, { ...e, about: r.about });
    else if (e.kind === 'removed') rows.set(r.rowId, { ...r, kind: 'changed' });
    else {
      const cells = e.cells.map((c) => ({ ...c }));
      for (const c of r.cells) {
        const mine = cells.find((x) => sameText(x.name, c.name));
        if (mine) mine.to = c.to;
        else cells.push(c);
      }
      const left = cells.filter((c) => c.from !== c.to).slice(0, MOST.cells);
      if (left.length) rows.set(r.rowId, { ...r, cells: left });
      else rows.delete(r.rowId);
    }
  }
  return [...rows.values()];
}

/** The news with what a round just brought. Rounds shortly after each other (someone typing in Excel) become one. */
export function withNews(news = [], before, after, now) {
  const rows = after ? rowsChanged(before, after) : [];
  if (!rows.length) return news;
  const [last, ...rest] = news;
  const joins = last && Date.parse(now) - Date.parse(last.at) < SAME_SITTING_MS && Date.parse(now) - Date.parse(last.first || last.at) < 4 * SAME_SITTING_MS;
  const all = joins ? combine(last.rows, rows) : rows;
  const older = joins ? rest : news;
  if (!all.length) return older;
  const more = (joins && last.more ? last.more : 0) + Math.max(0, all.length - MOST.rows);
  return [{ at: now, first: joins ? last.first || last.at : now, rows: all.slice(0, MOST.rows), ...(more ? { more } : {}) }, ...older].slice(0, MOST.batches);
}

/** "3 rows changed, 1 added" */
export function newsLine(batches) {
  const count = (kind) => batches.reduce((n, b) => n + b.rows.filter((r) => r.kind === kind).length, 0);
  const more = batches.reduce((n, b) => n + (b.more || 0), 0);
  const words = [['changed', count('changed')], ['added', count('added')], ['deleted', count('removed')]].filter(([, n]) => n);
  const parts = words.map(([word, n], i) => (i ? `${n} ${word}` : `${n} ${n === 1 ? 'row' : 'rows'} ${word}`));
  return [...parts, ...(more ? [`${more} more`] : [])].join(', ');
}
