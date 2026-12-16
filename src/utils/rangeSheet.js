/**
 * A sheet as readWorkbook gives one ({ name, hidden, rows, merges }), from a used range as Excel's APIs give it
 * (Microsoft Graph and the Excel add-in API alike): { address, values, numberFormat, formulas }. Adds `formulas`,
 * the "row:col" of every cell holding a formula, which Onedesk never writes over.
 */
import { cellFromValue, columnLetter, parseAddress } from './xlsx';

export function sheetFromRange(name, hidden, range) {
  const start = parseAddress(String(range?.address || 'A1').split('!').pop().split(':')[0].replace(/\$/g, '')) || { row: 0, col: 0 };
  const rows = [];
  const formulas = new Set();
  (range?.values || []).forEach((line, i) => {
    const r = start.row + i;
    const cells = [];
    line.forEach((value, j) => {
      const c = start.col + j;
      const cell = cellFromValue(value, range.numberFormat?.[i]?.[j]);
      if (cell) cells[c] = cell;
      const f = range.formulas?.[i]?.[j];
      if (typeof f === 'string' && f.startsWith('=')) formulas.add(`${r}:${c}`);
    });
    if (cells.length) rows[r] = cells;
  });
  return { name, hidden, rows, merges: [], formulas };
}

/** What Excel gets for a cell typed in Onedesk: numbers and dates as such, other text kept as text. */
export function cellValue(p) {
  const text = p.text ?? '';
  if (!text) return '';
  if (p.type === 'number' && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (p.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  // A leading apostrophe keeps text as text, where Excel would make it a formula, number or date.
  return /^[=+\-@]|^\d|^(true|false)$/i.test(text) ? `'${text}` : text;
}

/**
 * The patches to write, in runs of cells side by side in one row: [{ address, values: [[…]] }]. Cells holding a
 * formula are left out, so they stay as they are.
 */
export function cellRuns(patches, formulas) {
  const kept = patches.filter((p) => !formulas.has(`${p.r}:${p.c}`)).sort((a, b) => a.r - b.r || a.c - b.c);
  const runs = [];
  for (const p of kept) {
    const last = runs[runs.length - 1];
    if (last && last.r === p.r && last.right === p.c - 1) {
      last.values[0].push(cellValue(p));
      last.right = p.c;
    } else runs.push({ r: p.r, left: p.c, right: p.c, values: [[cellValue(p)]] });
  }
  return runs.map((run) => ({ address: `${columnLetter(run.left)}${run.r + 1}:${columnLetter(run.right)}${run.r + 1}`, values: run.values }));
}
