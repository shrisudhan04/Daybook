/**
 * Writes values into some cells of an Excel workbook (.xlsx) and leaves everything else as it was: other cells,
 * their formatting, other sheets, formulas, merged cells, pictures. Only the one sheet's XML is changed.
 * Cells holding a formula are only overwritten by a patch marked `replace`; the others come back in `skipped`.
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

function cellXml(ref, style, { text, type, formula, value }, ns = '') {
  const s = style ? ` s="${style}"` : '';
  const c = `${ns}c`;
  if (text === '' || text == null) return `<${c} r="${ref}"${s}/>`;
  const plain = String(text);
  if (formula) {
    // A real formula, with its result as Onedesk worked it out for whatever reads the file before Excel recalculates.
    const f = `<${ns}f>${escapeXml(plain.replace(/^=\s*/, ''))}</${ns}f>`;
    const result = String(value ?? '');
    if (NUMBER.test(result)) return `<${c} r="${ref}"${s}>${f}<${ns}v>${Number(result)}</${ns}v></${c}>`;
    if (/^#[A-Z0-9/]+[!?]?$/.test(result)) return `<${c} r="${ref}"${s} t="e">${f}<${ns}v>${escapeXml(result)}</${ns}v></${c}>`;
    if (result) return `<${c} r="${ref}"${s} t="str">${f}<${ns}v>${escapeXml(result)}</${ns}v></${c}>`;
    return `<${c} r="${ref}"${s}>${f}</${c}>`;
  }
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
 * Writes `patches` ([{ r, c, text, type, styleFrom, link, linkOnly }], 0-based row and column; type 'date' | 'number' | other;
 * link an address to put on the cell, null to take it off, with linkOnly the cell itself stays;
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
  let formulasChanged = false;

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
    if (p.linkOnly) continue;
    const r = p.r + 1;
    let row = byNumber.get(r);
    if (!row) {
      row = { r, attrs: ` r="${r}"`, cells: [], prefix, added: true };
      byNumber.set(r, row);
      rows.push(row);
    }
    const ref = `${columnLetter(p.c)}${r}`;
    const old = row.cells.find((c) => c.col === p.c);
    const wasFormula = !!old && /<(\w+:)?f\b/.test(old.inner);
    if (wasFormula && !p.replace) {
      skipped.push(p);
      continue;
    }
    if (wasFormula || p.formula) formulasChanged = true;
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

  const links = patches.filter((p) => p.link !== undefined && !skipped.includes(p));
  if (links.length) out = patchLinks(files, path, out, links);
  files[path] = strToU8(out);
  if (patches.every((p) => p.linkOnly)) return { bytes: zipSync(files, { level: 6 }), skipped };
  // Formulas that use the cells written are worked out again when Excel opens the file.
  if (patches.length > skipped.length) recalculateOnOpen(files, formulasChanged);
  return { bytes: zipSync(files, { level: 6 }), skipped };
}

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** What comes after a sheet's links in its XML, in Excel's order. */
const AFTER_LINKS =
  'printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|drawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst';

/** Puts links on cells of a sheet ([{ r, c, link }], null takes one off), and leaves its other links as they were. Gives the sheet's XML. */
function patchLinks(files, path, xml, links) {
  let out = xml;
  const root = /<(\w+:)?worksheet\b[^>]*>/.exec(out);
  const ns = root[1] || '';
  let r = new RegExp(`xmlns:(\\w+)\\s*=\\s*"${REL_NS}"`).exec(root[0])?.[1];
  if (!r) {
    r = 'r';
    out = out.replace(root[0], root[0].replace(/\/?>$/, ` xmlns:r="${REL_NS}"$&`));
  }
  const relsPath = path.replace(/([^/]+)$/, '_rels/$1.rels');
  let rels = files[relsPath] ? strFromU8(files[relsPath]) : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  rels = rels.replace(/<Relationships\b([^>]*)\/>/, '<Relationships$1></Relationships>');
  const ids = new Set([...rels.matchAll(/\sId\s*=\s*"([^"]*)"/g)].map((m) => m[1]));

  const block = new RegExp(`<${ns}hyperlinks\\b[^>]*?(?:/>|>([\\s\\S]*?)</${ns}hyperlinks>)`).exec(out);
  const at = new Set(links.map((l) => `${l.r}:${l.c}`));
  const kept = [...(block?.[1] || '').matchAll(/<(?:\w+:)?hyperlink\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?hyperlink>)/g)].flatMap(([tag]) => {
    const [a, b = a] = (attr(tag, 'ref') || '').split(':').map(parseAddress);
    if (!a || !b) return [tag];
    const hit = links.some((l) => l.r >= a.row && l.r <= b.row && l.c >= a.col && l.c <= b.col);
    if (!hit) return [tag];
    // A link over several cells: the others keep it, each as its own.
    const rest = [];
    for (let y = a.row; y <= b.row; y += 1)
      for (let x = a.col; x <= b.col; x += 1) if (!at.has(`${y}:${x}`)) rest.push(tag.replace(/\sref\s*=\s*"[^"]*"/, ` ref="${columnLetter(x)}${y + 1}"`).replace(/\s\w+:uid\s*=\s*"[^"]*"/, ''));
    return rest;
  });
  let n = 1;
  for (const l of links) {
    if (!l.link) continue;
    while (ids.has(`rId${n}`)) n += 1;
    ids.add(`rId${n}`);
    rels = rels.replace('</Relationships>', () => `<Relationship Id="rId${n}" Type="${REL_NS}/hyperlink" Target="${escapeXml(l.link)}" TargetMode="External"/></Relationships>`);
    kept.push(`<${ns}hyperlink ref="${columnLetter(l.c)}${l.r + 1}" ${r}:id="rId${n}"/>`);
  }
  files[relsPath] = strToU8(rels);
  const next = kept.length ? `<${ns}hyperlinks>${kept.join('')}</${ns}hyperlinks>` : '';
  if (block) return out.slice(0, block.index) + next + out.slice(block.index + block[0].length);
  // After the last part that comes before links (which can hold parts of its own), before the first that comes after.
  const from = Math.max(...['sheetData', 'mergeCells', 'conditionalFormatting', 'dataValidations'].map((t) => out.lastIndexOf(`</${ns}${t}>`)), 0);
  const place = new RegExp(`<${ns}(?:${AFTER_LINKS})\\b|</${ns}worksheet>`, 'g');
  place.lastIndex = from;
  const found = place.exec(out);
  return found ? out.slice(0, found.index) + next + out.slice(found.index) : out;
}

/**
 * After cells were written, Excel works every formula out when it opens the file. When formula cells changed, Excel's
 * list of them (calcChain) goes too, as it would no longer match and Excel would call the file broken; Excel makes it again.
 */
function recalculateOnOpen(files, formulasChanged) {
  const bookPath = Object.keys(files).find((n) => /(^|\/)workbook\.xml$/.test(n));
  const folder = bookPath.slice(0, bookPath.lastIndexOf('/') + 1);
  if (formulasChanged) dropCalcChain(files, folder);
  setFullCalc(files, bookPath);
}

function dropCalcChain(files, folder) {
  for (const name of Object.keys(files)) if (/(^|\/)calcChain\.xml$/i.test(name)) delete files[name];
  const relsPath = `${folder}_rels/workbook.xml.rels`;
  if (files[relsPath])
    files[relsPath] = strToU8(strFromU8(files[relsPath]).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/gi, ''));
  if (files['[Content_Types].xml'])
    files['[Content_Types].xml'] = strToU8(strFromU8(files['[Content_Types].xml']).replace(/<Override\b[^>]*calcChain[^>]*\/>/gi, ''));
}

function setFullCalc(files, bookPath) {
  let book = strFromU8(files[bookPath]);
  const calcPr = /<(\w+:)?calcPr\b([^>]*?)(\/?)>/.exec(book);
  if (calcPr) {
    const attrs = `${calcPr[2].replace(/\sfullCalcOnLoad\s*=\s*"[^"]*"/, '')} fullCalcOnLoad="1"`;
    book = book.slice(0, calcPr.index) + `<${calcPr[1] || ''}calcPr${attrs}${calcPr[3]}>` + book.slice(calcPr.index + calcPr[0].length);
  } else {
    // calcPr has its place among the workbook's parts: before these, or else at the end.
    const ns = /<(\w+:)?workbook\b/.exec(book)?.[1] || '';
    const next = /<(\w+:)?(oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b|<\/(\w+:)?workbook>/.exec(book);
    if (next) book = `${book.slice(0, next.index)}<${ns}calcPr fullCalcOnLoad="1"/>${book.slice(next.index)}`;
  }
  files[bookPath] = strToU8(book);
}

/** Excel's rules for a sheet's name. Returns why `name` can't be one, or '' when it can. `taken`: names in use. */
export function sheetNameProblem(name, taken = []) {
  const n = (name || '').trim();
  if (!n) return 'Give the sheet a name.';
  if (n.length > 31) return 'A sheet name can be at most 31 characters long.';
  if (/[:\\/?*[\]]/.test(n)) return 'A sheet name can’t have : \\ / ? * [ or ] in it.';
  if (/^'|'$/.test(n)) return 'A sheet name can’t start or end with an apostrophe.';
  if (/^history$/i.test(n)) return '"History" is a name Excel keeps for itself.';
  if (taken.some((t) => t.toLowerCase() === n.toLowerCase())) return `The file already has a sheet called "${n}".`;
  return '';
}

/**
 * Adds a sheet called `name` after the others, with `headers` in its first row (kept in sight as you scroll), and leaves the
 * rest of the workbook as it was. Throws when a sheet of that name is there already.
 */
export function addSheet(bytes, name, headers = []) {
  const files = unzipSync(bytes);
  const bookPath = Object.keys(files).find((n) => /(^|\/)workbook\.xml$/.test(n));
  if (!bookPath) throw new Error("This file isn't an Excel workbook.");
  const folder = bookPath.slice(0, bookPath.lastIndexOf('/') + 1);
  const relsPath = `${folder}_rels/workbook.xml.rels`;
  let book = strFromU8(files[bookPath]);
  let rels = strFromU8(files[relsPath] || new Uint8Array());
  const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const sheets = [...book.matchAll(/<(\w+:)?sheet\b([^>]*?)\/?>/g)];
  const taken = sheets.map((m) => decode(attr(m[2], 'name') || ''));
  const problem = sheetNameProblem(name, taken);
  if (problem) throw new Error(problem);
  if (!/<Relationships\b/.test(rels)) throw new Error("This workbook's sheets can't be read.");

  // A part name and ids nothing else uses.
  let n = 1;
  while (files[`${folder}worksheets/sheet${n}.xml`]) n += 1;
  const part = `worksheets/sheet${n}.xml`;
  const ids = new Set([...rels.matchAll(/\sId\s*=\s*"([^"]*)"/g)].map((m) => m[1]));
  let r = 1;
  while (ids.has(`rId${r}`)) r += 1;
  const relId = `rId${r}`;
  const sheetId = Math.max(0, ...sheets.map((m) => Number(attr(m[2], 'sheetId')) || 0)) + 1;

  // The sheet: the headings in row 1, written as text.
  const cells = headers.map((h, c) => cellXml(`${columnLetter(c)}1`, undefined, { text: h, type: 'text' })).join('');
  const last = headers.length ? `${columnLetter(headers.length - 1)}1` : 'A1';
  files[`${folder}${part}`] = strToU8(
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      `<dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<sheetFormatPr defaultRowHeight="15"/><sheetData>${headers.length ? `<row r="1">${cells}</row>` : ''}</sheetData></worksheet>`,
  );

  // The workbook lists it, its relationships point at it, and the package says what kind of part it is.
  const ns = sheets[0]?.[1] || '';
  const entry = `<${ns}sheet name="${escapeXml(name.trim())}" sheetId="${sheetId}" r:id="${relId}"/>`;
  if (/<(\w+:)?sheets\b[^>]*\/>/.test(book)) book = book.replace(/<((\w+:)?sheets)\b([^>]*)\/>/, `<$1$3>${entry}</$1>`);
  else book = book.replace(/<\/((\w+:)?sheets)>/, `${entry}</$1>`);
  // The workbook may name the relationships namespace differently; the sheet entry uses r: as Excel does.
  if (!/xmlns:r\s*=/.test(book)) book = book.replace(/<((\w+:)?workbook)\b/, '<$1 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  files[bookPath] = strToU8(book);
  rels = rels.replace(
    /<\/Relationships>/,
    `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${part}"/></Relationships>`,
  );
  files[relsPath] = strToU8(rels);
  const typesPath = '[Content_Types].xml';
  if (files[typesPath]) {
    const types = strFromU8(files[typesPath]);
    const partName = `/${folder}${part}`;
    if (!types.includes(`PartName="${partName}"`))
      files[typesPath] = strToU8(
        types.replace(
          /<\/Types>/,
          `<Override PartName="${partName}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
        ),
      );
  }
  // A list of sheet titles some programs keep in docProps/app.xml is left alone: Excel rebuilds it when it saves.
  return zipSync(files, { level: 6 });
}
