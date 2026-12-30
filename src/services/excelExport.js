/**
 * Writes module tables to an Excel workbook, one sheet per table: title, subtitle, coloured statuses,
 * section headings, and real numbers and dates. Uploading the file again gives the same table.
 * Loaded on demand (it needs the zip library).
 */
import { strToU8, zipSync } from 'fflate';
import { cellText, COLORS, columnWidths, isSection, liveRows } from '../utils/tables';
import { columnLetter } from '../utils/xlsx';
import { linksIn } from '../utils/textLinks';
import { runsOf } from '../utils/textRuns';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Text and background of each status colour, as in the light theme. */
const TONES = {
  green: ['1F7A44', 'E0EFE6'],
  blue: ['1F63BD', 'E1EBF7'],
  amber: ['8F6200', 'F3EBD9'],
  red: ['C4372F', 'F8E4E2'],
  purple: ['6446D1', 'EAE6F9'],
  teal: ['00756A', 'DCEEEC'],
  orange: ['B4490F', 'F6E6DD'],
  pink: ['B3376E', 'F6E3EC'],
  grey: ['5B6477', 'E9EBEE'],
};
const STYLE = { title: 1, subtitle: 2, header: 3, section: 4, cell: 5, date: 6 };
const LINK_STYLE = 7 + COLORS.length;
const styleOfColor = (color) => 7 + Math.max(0, COLORS.indexOf(color));

const escape = (s) =>
  String(s)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function styles() {
  const font = (extra, color = '182034', size = 11) => `<font>${extra}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/><family val="2"/></font>`;
  const fill = (color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const tones = COLORS.map((c) => TONES[c]);
  const fonts = [font(''), font('<b/>', '182034', 16), font('', '4A5468'), font('<b/>'), ...tones.map(([text]) => font('<b/>', text)), font('<u/>', '1F63BD')];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', fill('DCE4FA'), fill('F0F2F6'), ...tones.map(([, back]) => fill(back))];
  const side = (name) => `<${name} style="thin"><color rgb="FFDDE2EA"/></${name}>`;
  const xf = (fontId, fillId, borderId, { format = 0, wrap = true } = {}) =>
    `<xf numFmtId="${format}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${wrap ? ' wrapText="1"' : ''}/></xf>`;
  const xfs = [
    xf(0, 0, 0), xf(1, 0, 0, { wrap: false }), xf(2, 0, 0, { wrap: false }), xf(3, 2, 1), xf(3, 3, 1, { wrap: false }), xf(0, 0, 1), xf(0, 0, 1, { format: 14 }),
    ...tones.map((_, i) => xf(4 + i, 4 + i, 1)),
    xf(4 + tones.length, 0, 1),
  ];
  const list = (name, items) => `<${name} count="${items.length}">${items.join('')}</${name}>`;
  return `${HEAD}<styleSheet xmlns="${MAIN}">${list('fonts', fonts)}${list('fills', fills)}${list('borders', [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border>`,
  ])}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

const text = (at, value, style) => (value === '' ? `<c r="${at}" s="${style}"/>` : `<c r="${at}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`);
const number = (at, value, style) => `<c r="${at}" s="${style}"><v>${value}</v></c>`;

function cell(at, column, value) {
  const shown = cellText(column, value);
  if (column.type === 'status') {
    const option = column.options.find((o) => o.id === value);
    return text(at, shown, option ? styleOfColor(option.color) : STYLE.cell);
  }
  if (column.type === 'date' && shown) {
    const days = Date.parse(`${shown}T00:00:00Z`) / 86400000 + 25569;
    if (days >= 61) return number(at, days, STYLE.date);
  }
  // Longer numbers would lose digits in Excel, so they stay text.
  if (column.type === 'number' && /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(shown) && shown.replace(/\D/g, '').length <= 15)
    return number(at, Number(shown.replace(/,/g, '')), STYLE.cell);
  return text(at, shown, STYLE.cell);
}

/** Column widths in characters: yours when you set them, otherwise from what is in them. */
function widths(columns, rows) {
  const set = columnWidths(columns);
  return columns.map((c, i) => {
    if (set) return Math.round((set[i] / 7.5) * 10) / 10;
    const longest = Math.max(...[c.name, ...rows.map((r) => (isSection(r) ? '' : cellText(c, r.cells[c.id])))].flatMap((t) => t.split('\n')).map((t) => t.length));
    return Math.min(60, Math.max(8, longest + 3));
  });
}

const EMU = 9525; // Excel's units in a pixel
const PICTURE = { width: 120, height: 90, gap: 6 };

/** The pictures of a row laid out in their cells, under the text: { placed: [{ c, x, y, w, h, id }], height } in pixels. */
function layPictures(row, columns, wide, pictures) {
  const placed = [];
  const { gap } = PICTURE;
  // Lines of 20 pixels, as many as the longest text of the row needs.
  const lines = (t, i) => t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(1, wide[i] - 1))), 0);
  let height = Math.max(20, ...columns.map((c, i) => lines(cellText(c, row.cells[c.id]), i) * 20));
  columns.forEach((c, i) => {
    const list = (row.images?.[c.id] || []).filter((x) => pictures.has(x.id));
    if (!list.length) return;
    const right = wide[i] * 7 + 5;
    const value = cellText(c, row.cells[c.id]);
    let x = gap;
    let y = (value ? lines(value, i) * 20 : 0) + gap;
    let tall = 0;
    for (const { id } of list) {
      const p = pictures.get(id);
      const scale = Math.min(1, PICTURE.width / p.width, PICTURE.height / p.height, (right - 2 * gap) / p.width);
      const w = Math.max(8, Math.round(p.width * scale));
      const h = Math.max(8, Math.round(p.height * scale));
      if (x > gap && x + w + gap > right) {
        x = gap;
        y += tall + gap;
        tall = 0;
      }
      placed.push({ c: i, x, y, w, h, id });
      x += w + gap;
      tall = Math.max(tall, h);
    }
    height = Math.max(height, y + tall + gap);
  });
  // Excel's rows end at 409 points (545 pixels): what is lower is moved up into the row.
  return { placed: placed.map((p) => ({ ...p, y: Math.max(0, Math.min(p.y, 540 - p.h)) })), height: Math.min(545, height) };
}

/** The drawing part of a sheet, and the pictures it uses in order. */
function drawing(placed, pictures) {
  const used = [...new Set(placed.map((p) => p.id))];
  const xml = `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${placed
    .map(
      (p, i) =>
        `<xdr:oneCellAnchor><xdr:from><xdr:col>${p.c}</xdr:col><xdr:colOff>${p.x * EMU}</xdr:colOff><xdr:row>${p.r}</xdr:row><xdr:rowOff>${p.y * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${p.w * EMU}" cy="${p.h * EMU}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="${escape(pictures.get(p.id).name || 'Picture')}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId${used.indexOf(p.id) + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${p.w * EMU}" cy="${p.h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`,
    )
    .join('')}</xdr:wsDr>`;
  return { xml, used };
}

/** One sheet: its XML, the addresses its cells link to (Excel keeps one link per cell), and its pictures' places. */
function sheet({ title, subtitle, table }, pictures) {
  const { columns } = table;
  const rows = liveRows(table);
  const last = columnLetter(columns.length - 1);
  const lines = [];
  const merges = [];
  const links = [];
  const placed = [];
  const wide = widths(columns, rows).map((w, i) => (rows.some((r) => r.images?.[columns[i].id]?.some((x) => pictures.has(x.id))) ? Math.max(w, 19) : w));
  const add = (cells, extra = '') => {
    const r = lines.length + 1;
    lines.push(`<row r="${r}"${extra}>${cells(r)}</row>`);
    return r;
  };
  add((r) => text(`A${r}`, title, STYLE.title), ' ht="24" customHeight="1"');
  if (subtitle) add((r) => text(`A${r}`, subtitle, STYLE.subtitle));
  const top = add((r) => columns.map((c, i) => text(`${columnLetter(i)}${r}`, c.name, STYLE.header)).join(''));
  for (const row of rows) {
    if (isSection(row)) {
      const r = add((n) => columns.map((_, i) => text(`${columnLetter(i)}${n}`, i ? '' : row.section, STYLE.section)).join(''));
      if (columns.length > 1) merges.push(`<mergeCell ref="A${r}:${last}${r}"/>`);
    } else {
      const linkAt = columns.map((c) => {
        const value = c.type === 'text' ? cellText(c, row.cells[c.id]) : '';
        return (value && linksIn(value, runsOf(row, c.id, value))[0]?.href) || null;
      });
      const pics = row.images ? layPictures(row, columns, wide, pictures) : { placed: [] };
      const r = add(
        (n) => columns.map((c, i) => (linkAt[i] ? text(`${columnLetter(i)}${n}`, cellText(c, row.cells[c.id]), LINK_STYLE) : cell(`${columnLetter(i)}${n}`, c, row.cells[c.id]))).join(''),
        pics.placed.length ? ` ht="${pics.height * 0.75}" customHeight="1"` : '',
      );
      linkAt.forEach((href, i) => href && links.push({ at: `${columnLetter(i)}${r}`, href }));
      placed.push(...pics.placed.map((p) => ({ ...p, r: r - 1 })));
    }
  }
  const xml = `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${wide
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${columns[i].hidden ? ' hidden="1"' : ''}/>`)
    .join('')}</cols><sheetData>${lines.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}${links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.at}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : ''}${placed.length ? `<drawing r:id="rId${links.length + 1}"/>` : ''}</worksheet>`;
  return { xml, links, drawing: placed.length ? drawing(placed, pictures) : null };
}

/** Names Excel accepts: at most 31 characters, none of []:*?/\\, and no two the same. */
export function sheetNames(titles) {
  const used = new Set(['history']); // Excel keeps this one for itself
  return titles.map((t) => {
    const name = t.replace(/[[\]:*?/\\]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^'+|'+$/g, '') || 'Table';
    let out = name.slice(0, 31).trim();
    for (let n = 2; used.has(out.toLowerCase()); n += 1) out = `${name.slice(0, 31 - ` (${n})`.length).trim()} (${n})`;
    used.add(out.toLowerCase());
    return out;
  });
}

/** The bytes of a workbook with one sheet per table: each is { title, subtitle, table }. `pictures`: picture id → { ext, data, width, height, name }. */
export function tablesWorkbook(tables, pictures = new Map()) {
  const names = sheetNames(tables.map((t) => t.title));
  const each = (fn) => names.map((name, i) => fn(i + 1, name)).join('');
  const sheets = tables.map((t) => sheet(t, pictures));
  const media = [...new Set(sheets.flatMap((s) => s.drawing?.used || []))];
  const mediaName = (id) => `image${media.indexOf(id) + 1}.${pictures.get(id).ext}`;
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...new Set(media.map((id) => pictures.get(id).ext))].map((ext) => `<Default Extension="${ext}" ContentType="image/${ext}"/>`).join('')}<Override PartName="/xl/workbook.xml" ContentType="${XLSX}.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}${sheets.map((s, i) => (s.drawing ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : '')).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((n, name) => `<sheet name="${escape(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles(),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.xml])),
    ...Object.fromEntries(
      sheets.flatMap((s, i) =>
        s.links.length || s.drawing
          ? [
              [
                `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
                `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s.links.map((l, n) => `<Relationship Id="rId${n + 1}" Type="${REL}/hyperlink" Target="${escape(l.href)}" TargetMode="External"/>`).join('')}${s.drawing ? `<Relationship Id="rId${s.links.length + 1}" Type="${REL}/drawing" Target="../drawings/drawing${i + 1}.xml"/>` : ''}</Relationships>`,
              ],
              ...(s.drawing
                ? [
                    [`xl/drawings/drawing${i + 1}.xml`, s.drawing.xml],
                    [
                      `xl/drawings/_rels/drawing${i + 1}.xml.rels`,
                      `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s.drawing.used.map((id, n) => `<Relationship Id="rId${n + 1}" Type="${REL}/image" Target="../media/${mediaName(id)}"/>`).join('')}</Relationships>`,
                    ],
                  ]
                : []),
            ]
          : [],
      ),
    ),
  };
  return zipSync({
    ...Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])),
    ...Object.fromEntries(media.map((id) => [`xl/media/${mediaName(id)}`, pictures.get(id).data])),
  });
}

export const tablesExcelFile = (tables, pictures) => new Blob([tablesWorkbook(tables, pictures)], { type: XLSX });
