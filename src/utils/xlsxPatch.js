/**
 * Writes values into some cells of an Excel workbook (.xlsx) and leaves everything else as it was: other cells,
 * their formatting, other sheets, formulas, merged cells, pictures. Only the one sheet's XML is changed.
 * Cells holding a formula are never overwritten: they come back in `skipped`.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { columnLetter, parseAddress } from './xlsx';

const attr = (attrs, name) => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(attrs)?.[1];
const escapeXml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Characters XML can't hold at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** The part path of a sheet, by its name. */
function sheetPath(files, sheetName) {
  const bookPath = Object.keys(files).find((n) => /(^|\/)workbook\.xml$/.test(n));
  if (!bookPath) throw new Error("This file isn't an Excel workbook.");
  const folder = bookPath.slice(0, bookPath.lastIndexOf('/') + 1);
  const book = strFromU8(files[bookPath]);
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const sheet = [...book.matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)].find((m) => decode(attr(m[1], 'name') || '') === sheetName);
  if (!sheet) throw new Error(`The sheet "${sheetName}" isn't in the file any more.`);
  const id = attr(sheet[1], '(?:\\w+:)?id');
  const rels = strFromU8(files[`${folder}_rels/workbook.xml.rels`] || new Uint8Array());
  const rel = [...rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)].find((m) => attr(m[1], 'Id') === id);
  const target = rel && attr(rel[1], 'Target');
  if (!target) throw new Error(`The sheet "${sheetName}" can't be read.`);
  return target.startsWith('/') ? target.slice(1) : folder + target.replace(/^\.\//, '');
}

/** Days since 1899-12-30, as Excel counts them, for '2026-12-14'. */
function excelDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

const NUMBER = /^[-+]?\d+(\.\d+)?$/;

function cellXml(ref, style, { text, type }, ns = '') {
  const s = style ? ` s="${style}"` : '';
  const c = `${ns}c`;
  if (text === '' || text == null) return `<${c} r="${ref}"${s}/>`;
  const plain = String(text);
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(plain)) return `<${c} r="${ref}"${s}><${ns}v>${excelDay(plain)}</${ns}v></${c}>`;
  const number = plain.replace(/[\s,]/g, '');
  if (type === 'number' && NUMBER.test(number)) return `<${c} r="${ref}"${s}><${ns}v>${Number(number)}</${ns}v></${c}>`;
  return `<${c} r="${ref}"${s} t="inlineStr"><${ns}is><${ns}t xml:space="preserve">${escapeXml(plain)}</${ns}t></${ns}is></${c}>`;
}

const ROW = /<(\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1?row>)/g;
const CELL = /<(\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1?c>)/g;

/** The rows of sheetData: [{ r, attrs, cells: [{ col, xml, attrs, inner }] }]. */
function readRows(data) {
  const rows = [];
  let at = 0;
  for (const m of data.matchAll(ROW)) {
    at = Number(attr(m[2], 'r')) || at + 1;
    let col = -1;
    const cells = [];
    for (const c of (m[3] || '').matchAll(CELL)) {
      col = parseAddress(attr(c[2], 'r'))?.col ?? col + 1;
      cells.push({ col, xml: c[0], attrs: c[2], inner: c[3] || '' });
    }
    rows.push({ r: at, attrs: m[2], cells, prefix: m[1] || '' });
  }
  return rows;
}

/**
 * Writes `patches` ([{ r, c, text, type, styleFrom }], 0-based row and column; type 'date' | 'number' | other;
 * styleFrom { r, c } is a cell to copy the look of) into the sheet
 * called `sheetName`. Returns { bytes, skipped }: `skipped` are the patches aimed at formula cells, left alone.
 */
export function patchWorkbook(bytes, sheetName, patches) {
  const files = unzipSync(bytes);
  const path = sheetPath(files, sheetName);
  if (!files[path]) throw new Error(`The sheet "${sheetName}" can't be read.`);
  const xml = strFromU8(files[path]);
  const data = /<(\w+:)?sheetData\b[^>]*?(?:\/>|>([\s\S]*?)<\/\1?sheetData>)/.exec(xml);
  if (!data) throw new Error(`The sheet "${sheetName}" can't be read.`);
  const prefix = data[1] || '';
  const rows = readRows(data[2] || '');
  const byNumber = new Map(rows.map((r) => [r.r, r]));
  const skipped = [];

  /** The style of the nearest cell above in this column, for a cell that is new. */
  const filled = (cell) => /<(\w+:)?(v|is)\b/.test(cell.inner || cell.xml || '');
  const styleAbove = (r, col, mustHoldValue = false) => {
    for (let n = r - 1; n >= Math.max(1, r - 50); n -= 1) {
      const cell = byNumber.get(n)?.cells.find((c) => c.col === col);
      if (cell && (!mustHoldValue || filled(cell))) return attr(cell.attrs, 's');
    }
    return undefined;
  };

  for (const p of patches) {
    const r = p.r + 1;
    let row = byNumber.get(r);
    if (!row) {
      row = { r, attrs: ` r="${r}"`, cells: [], prefix, added: true };
      byNumber.set(r, row);
      rows.push(row);
    }
    const ref = `${columnLetter(p.c)}${r}`;
    const old = row.cells.find((c) => c.col === p.c);
    if (old && /<(\w+:)?f\b/.test(old.inner)) {
      skipped.push(p);
      continue;
    }
    const like = p.styleFrom && byNumber.get(p.styleFrom.r + 1)?.cells.find((c) => c.col === p.styleFrom.c);
    // A date into an empty cell takes the look of the date above it, so it shows as a date and not as a number.
    const dateIntoEmpty = p.type === 'date' && p.text && (!old || !filled(old));
    const style = like
      ? attr(like.attrs, 's')
      : dateIntoEmpty
        ? styleAbove(r, p.c, true) ?? (old ? attr(old.attrs, 's') : undefined)
        : old
          ? attr(old.attrs, 's')
          : styleAbove(r, p.c);
    const next = { col: p.c, xml: cellXml(ref, style, p, row.prefix), attrs: '', inner: '' };
    next.attrs = style ? ` r="${ref}" s="${style}"` : ` r="${ref}"`;
    row.cells = [...row.cells.filter((c) => c.col !== p.c), next].sort((a, b) => a.col - b.col);
    row.changed = true;
  }

  rows.sort((a, b) => a.r - b.r);
  const rowXml = (row) => {
    if (!row.changed && !row.added) return null;
    // `spans` is only a hint for Excel, and may no longer fit.
    const attrs = row.attrs.replace(/\sspans\s*=\s*"[^"]*"/, '');
    const tag = `${row.prefix}row`;
    return row.cells.length ? `<${tag}${attrs}>${row.cells.map((c) => c.xml).join('')}</${tag}>` : `<${tag}${attrs}/>`;
  };
  // Rebuild sheetData from the original text, so untouched rows stay byte for byte as they were.
  const original = [...(data[2] || '').matchAll(ROW)];
  let inner = '';
  let i = 0;
  const flush = (upTo) => {
    while (i < rows.length && rows[i].added && rows[i].r < upTo) inner += rowXml(rows[i++]);
  };
  let at = 0;
  for (const m of original) {
    at = Number(attr(m[2], 'r')) || at + 1;
    flush(at);
    const row = rows[i]?.r === at ? rows[i++] : null;
    inner += (row && rowXml(row)) || m[0];
  }
  flush(Infinity);
  const tag = `${prefix}sheetData`;
  let out = xml.slice(0, data.index) + `<${tag}>${inner}</${tag}>` + xml.slice(data.index + data[0].length);

  // Keep the used range covering the new cells.
  const maxRow = Math.max(...rows.map((r) => r.r), 1);
  const maxCol = Math.max(0, ...rows.flatMap((r) => r.cells.map((c) => c.col)));
  out = out.replace(/(<(?:\w+:)?dimension\b[^>]*\sref\s*=\s*")([^"]*)(")/, (all, a, ref, b) => {
    const [first, last] = ref.split(':');
    const end = parseAddress(last || first);
    if (!end) return all;
    const wanted = `${columnLetter(Math.max(end.col, maxCol))}${Math.max(end.row + 1, maxRow)}`;
    return `${a}${first}:${wanted}${b}`;
  });

  files[path] = strToU8(out);
  return { bytes: zipSync(files, { level: 6 }), skipped };
}
