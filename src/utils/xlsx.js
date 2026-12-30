/**
 * Reads the cells of an Excel workbook (.xlsx, .xlsm) as text: a zip of XML files.
 * Formulas give their last saved result; a link on a cell comes with it. Charts and comments are left out, and
 * pictures are read on their own (xlsxPictures).
 */
import { strFromU8, unzipSync } from 'fflate';
import { shiftFormula } from './formulas';
import { linkAddress } from './textLinks';

const MAX_FILE = 15 * 1024 * 1024;
const MAX_UNPACKED = 150 * 1024 * 1024;
const NOT_EXCEL = "This file isn't an Excel workbook. Choose a .xlsx file.";

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  s.includes('&')
    ? s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
        if (name) return ENTITIES[name] ?? all;
        const code = hex ? parseInt(hex, 16) : Number(dec);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      })
    : s;
/** Excel writes control characters as _x000D_. */
const unescapeText = (s) =>
  s.replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, '\n');

const local = (name) => name.slice(name.indexOf(':') + 1);

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;

/** A small XML reader: { name, attrs, children, text }, with namespace prefixes dropped. */
export function parseXml(source) {
  const root = { name: '', attrs: {}, children: [], text: '' };
  const stack = [root];
  for (const m of source.matchAll(TOKEN)) {
    const top = stack[stack.length - 1];
    if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[local(a[1])] = decode(a[2] ?? a[3]);
      const node = { name: local(m[3]), attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[2]) {
      if (stack.length > 1) stack.pop();
    } else if (m[1] !== undefined) top.text += m[1];
    else if (m[6]) top.text += decode(m[6]);
  }
  return root;
}

const child = (node, name) => node?.children.find((c) => c.name === name);
const all = (node, name) => node?.children.filter((c) => c.name === name) || [];

/** The text of a string item, without the pronunciation guides Japanese files carry. */
const richText = (node) =>
  (node?.children || [])
    .map((c) => (c.name === 't' ? c.text : c.name === 'r' ? all(c, 't').map((t) => t.text).join('') : ''))
    .join('');

/** 0-based { row, col } of an address such as "B12". */
export function parseAddress(ref) {
  const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref || '');
  if (!m) return null;
  const col = [...m[1].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return { row: Number(m[2]) - 1, col };
}

export function columnLetter(index) {
  let out = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

const isDateId = (id) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

/** 'date', 'percent' or 'number', from a number format such as "d/m/yyyy" or "0.0%". */
function formatOfCode(raw) {
  const code = (raw || '').split(';')[0].replace(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]/g, '');
  if (code && !/general/i.test(code) && /[ymdhs]/i.test(code)) return 'date';
  return code.includes('%') ? 'percent' : 'number';
}

function formatOf(id, custom) {
  if (isDateId(id)) return 'date';
  return id === 9 || id === 10 ? 'percent' : formatOfCode(custom.get(id));
}

function readStyles(root) {
  const sheet = child(root, 'styleSheet');
  const custom = new Map(all(child(sheet, 'numFmts'), 'numFmt').map((f) => [Number(f.attrs.numFmtId), f.attrs.formatCode || '']));
  const bold = all(child(sheet, 'fonts'), 'font').map((f) => {
    const b = child(f, 'b');
    return !!b && b.attrs.val !== '0' && b.attrs.val !== 'false';
  });
  const coloured = all(child(sheet, 'fills'), 'fill').map((f) => {
    const p = child(f, 'patternFill');
    return !!child(f, 'gradientFill') || (!!p && !!p.attrs.patternType && !['none', 'gray125'].includes(p.attrs.patternType));
  });
  return all(child(sheet, 'cellXfs'), 'xf').map((x) => ({
    format: formatOf(Number(x.attrs.numFmtId || 0), custom),
    bold: !!bold[Number(x.attrs.fontId || 0)],
    fill: !!coloured[Number(x.attrs.fillId || 0)],
  }));
}

const pad = (n) => String(n).padStart(2, '0');

/** { text, kind } of a number, following its format: a date, a percentage or just a number. */
function readNumber(raw, format, date1904) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return { text: raw, kind: 'text' };
  if (format === 'date' && n >= 0 && n < 2958466) {
    const total = Math.round(n * 1440);
    const minutes = total % 1440;
    const time = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
    if (n < 1) return { text: time, kind: 'text' };
    const days = Math.floor(total / 1440) + (date1904 ? 1462 : 0);
    // Excel believes 1900 was a leap year, so its day numbers are one too high from March 1900.
    const day = new Date(Date.UTC(1899, 11, days < 60 ? 31 : 30) + days * 86400000).toISOString().slice(0, 10);
    return minutes ? { text: `${day} ${time}`, kind: 'text' } : { text: day, kind: 'date' };
  }
  if (format === 'percent') return { text: `${Number((n * 100).toPrecision(12))}%`, kind: 'text' };
  return { text: String(Number(n.toPrecision(15))), kind: 'number' };
}

function readCell(c, { strings, styles, date1904 }) {
  const raw = child(c, 'v')?.text ?? '';
  const style = styles[Number(c.attrs.s || 0)];
  switch (c.attrs.t) {
    case 's':
      return { text: strings[Number(raw)] ?? '', kind: 'text' };
    case 'inlineStr':
      return { text: richText(child(c, 'is')), kind: 'text' };
    case 'b':
      return { text: raw === '1' ? 'Yes' : 'No', kind: 'text' };
    case 'd':
      return { text: raw.slice(0, 10), kind: 'date' };
    case 'str':
    case 'e':
      return { text: raw, kind: 'text' };
    default:
      return raw === '' ? { text: '', kind: 'text' } : readNumber(raw, style?.format, date1904);
  }
}

/** A cell's formula, with "=" in front, or undefined. Copies of a shared formula are worked out from the first. */
function readFormula(c, row, col, shared) {
  const f = child(c, 'f');
  if (!f) return undefined;
  const text = unescapeText(f.text || '').trim();
  if (f.attrs.t === 'shared' && f.attrs.si !== undefined) {
    if (text) shared.set(f.attrs.si, { formula: `=${text}`, row, col });
    else {
      const first = shared.get(f.attrs.si);
      return first ? shiftFormula(first.formula, row - first.row, col - first.col) : undefined;
    }
  }
  return text ? `=${text}` : undefined;
}

/** A link's target as an address to open; null for a file or a place in the workbook. */
const webAddress = (target) => (/^(https?:|mailto:|www\.)/i.test(target || '') ? linkAddress(target.trim().replace(/\s/g, '%20')) : null);

/** The address in =HYPERLINK("address", …), or null. */
function formulaLink(formula) {
  const m = /^=\s*HYPERLINK\(\s*"((?:[^"]|"")*)"/i.exec(formula || '');
  return m && webAddress(m[1].replace(/""/g, '"'));
}

/** Puts the sheet's links on the cells they are on. Links to a place in the workbook, or to a file, don't open here. */
function addLinks(sheet, rows, targets) {
  for (const h of all(child(sheet, 'hyperlinks'), 'hyperlink')) {
    const target = targets.get(h.attrs.id);
    const href = target && webAddress(h.attrs.location && !target.includes('#') ? `${target}#${h.attrs.location}` : target);
    if (!href) continue;
    const [a, b = a] = (h.attrs.ref || '').split(':').map(parseAddress);
    if (!a || !b) continue;
    for (let r = a.row; r <= Math.min(b.row, rows.length - 1); r += 1)
      for (let c = a.col; c <= Math.min(b.col, (rows[r]?.length ?? 0) - 1); c += 1) if (rows[r][c]?.text) rows[r][c].link = href;
  }
}

function readSheet(root, context, targets) {
  const sheet = child(root, 'worksheet');
  const rows = [];
  const shared = new Map();
  let rowAt = -1;
  for (const r of all(child(sheet, 'sheetData'), 'row')) {
    rowAt = r.attrs.r ? Number(r.attrs.r) - 1 : rowAt + 1;
    let col = -1;
    const cells = [];
    for (const c of all(r, 'c')) {
      col = parseAddress(c.attrs.r)?.col ?? col + 1;
      // A picture placed in the cell itself: Excel keeps #VALUE! under it for programs that can't show it.
      const cell = c.attrs.t === 'e' && c.attrs.vm ? { text: '', kind: 'text' } : readCell(c, context);
      const text = unescapeText(cell.text).trim();
      const formula = readFormula(c, rowAt, col, shared);
      const link = formulaLink(formula);
      const style = context.styles[Number(c.attrs.s || 0)];
      if (text || (formula && !link))
        cells[col] = {
          text, kind: cell.kind, bold: !!style?.bold, ...(style?.fill ? { fill: true } : {}), ...(link ? { link } : formula ? { formula } : {}),
        };
    }
    if (cells.length) rows[rowAt] = cells;
  }
  const merges = all(child(sheet, 'mergeCells'), 'mergeCell').flatMap((m) => {
    const [a, b] = (m.attrs.ref || '').split(':').map(parseAddress);
    return a && b ? [{ top: a.row, left: a.col, bottom: b.row, right: b.col }] : [];
  });
  addLinks(sheet, rows, targets);
  return { rows, merges, links: true };
}

/**
 * Every worksheet: [{ name, hidden, rows, merges, links }]. `rows[r][c]` is { text, kind, bold } or empty, with `fill`
 * when it is coloured, `link` when it opens an address and `formula`. `links`: this reader knows which cells are links.
 */
export function readWorkbook(bytes) {
  if (bytes.length > MAX_FILE) throw new Error('This file is too big. Choose an Excel file under 15 MB.');
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new Error('This is an old or password-protected Excel file. In Excel, save it as .xlsx without a password, then upload it again.');
  let unpacked = 0;
  let files;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/\.(xml|rels)$/i.test(f.name) || /\/(media|drawings|charts)\//.test(f.name)) return false;
        unpacked += f.originalSize;
        return unpacked <= MAX_UNPACKED;
      },
    });
  } catch {
    throw new Error(NOT_EXCEL);
  }
  if (unpacked > MAX_UNPACKED) throw new Error('This file is too big for a table. Keep only the sheets you need, then upload it again.');
  const part = (name) => (files[name] ? parseXml(strFromU8(files[name])) : null);
  const bookPath = Object.keys(files).find((n) => /(^|\/)workbook\.xml$/.test(n));
  if (!bookPath) throw new Error(NOT_EXCEL);
  const folder = bookPath.slice(0, bookPath.lastIndexOf('/') + 1);
  const links = new Map(
    all(child(part(`${folder}_rels/workbook.xml.rels`), 'Relationships'), 'Relationship').map((r) => [r.attrs.Id, r.attrs]),
  );
  const pathOf = (target) => (target.startsWith('/') ? target.slice(1) : folder + target.replace(/^\.\//, ''));
  const partOfType = (type) => {
    const link = [...links.values()].find((l) => l.Type?.endsWith(`/${type}`));
    return link ? part(pathOf(link.Target)) : null;
  };
  const book = child(part(bookPath), 'workbook');
  const context = {
    strings: all(child(partOfType('sharedStrings'), 'sst'), 'si').map(richText),
    styles: readStyles(partOfType('styles')),
    date1904: ['1', 'true'].includes(child(book, 'workbookPr')?.attrs.date1904),
  };
  return all(child(book, 'sheets'), 'sheet').flatMap((s) => {
    const link = links.get(s.attrs.id);
    const path = link?.Type?.endsWith('/worksheet') ? pathOf(link.Target) : null;
    const root = path ? part(path) : null;
    if (!root) return [];
    const rels = part(path.replace(/([^/]+)$/, '_rels/$1.rels'));
    const targets = new Map(all(child(rels, 'Relationships'), 'Relationship').filter((r) => r.attrs.Type?.endsWith('/hyperlink')).map((r) => [r.attrs.Id, r.attrs.Target || '']));
    return [{ name: s.attrs.name || 'Sheet', hidden: !!s.attrs.state && s.attrs.state !== 'visible', ...readSheet(root, context, targets) }];
  });
}

/**
 * A cell as readWorkbook gives it ({ text, kind, bold }, or null when empty), from what Excel online's API gives for
 * it: its value and number format. Excel online doesn't say what is bold, so nothing is.
 */
export function cellFromValue(value, numberFormat) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return { text: value ? 'Yes' : 'No', kind: 'text', bold: false };
  if (typeof value === 'number') return { ...readNumber(value, formatOfCode(numberFormat), false), bold: false };
  const text = String(value).trim();
  return text ? { text, kind: 'text', bold: false } : null;
}
