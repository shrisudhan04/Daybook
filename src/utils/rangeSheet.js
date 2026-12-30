/**
 * A sheet as readWorkbook gives one ({ name, hidden, rows, merges }), from a used range as Excel's APIs give it
 * (Microsoft Graph and the Excel add-in API alike): { address, values, numberFormat, formulas }. Adds `formulas`,
 * the "row:col" of every cell holding a formula, which Onedesk never writes over.
 */
import { linkAddress } from './textLinks';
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
      let cell = cellFromValue(value, range.numberFormat?.[i]?.[j]);
      const f = range.formulas?.[i]?.[j];
      if (typeof f === 'string' && f.startsWith('=')) {
        formulas.add(`${r}:${c}`);
        cell = { ...(cell || { text: '', kind: 'text', bold: false }), formula: f };
      }
      if (cell) cells[c] = cell;
    });
    if (cells.length) rows[r] = cells;
  });
  // What the add-in can also tell, cell by cell: bold, coloured, and the link on it.
  (range?.properties || []).forEach((line, i) =>
    line.forEach((p, j) => {
      const cell = rows[start.row + i]?.[start.col + j];
      if (!cell) return;
      if (p?.format?.font?.bold) cell.bold = true;
      const href = /^(https?:|mailto:|www\.)/i.test(p?.hyperlink?.address || '') && linkAddress(p.hyperlink.address);
      if (href) cell.link = href;
    }),
  );
  return { name, hidden, rows, merges: [], formulas, links: !!range?.properties };
}

/** What Excel gets for a cell typed in Onedesk: formulas, numbers and dates as such, other text kept as text. */
export function cellValue(p) {
  const text = p.text ?? '';
  if (!text) return '';
  if (p.formula) return text;
  if (p.type === 'number' && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (p.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  // A leading apostrophe keeps text as text, where Excel would make it a formula, number or date.
  return /^[=+\-@]|^\d|^(true|false)$/i.test(text) ? `'${text}` : text;
}

/**
 * The patches to write, in runs of cells side by side in one row: [{ address, values: [[…]] }], to be set as the
 * range's formulas (plain values are written as they are). Cells holding a formula are left out, so they stay as
 * they are, unless the patch is marked `replace`.
 */
export function cellRuns(patches, formulas) {
  const kept = patches.filter((p) => !p.linkOnly && (p.replace || !formulas.has(`${p.r}:${p.c}`))).sort((a, b) => a.r - b.r || a.c - b.c);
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
