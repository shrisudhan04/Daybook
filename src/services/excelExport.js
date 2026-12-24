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
  const fonts = [font(''), font('<b/>', '182034', 16), font('', '4A5468'), font('<b/>'), ...tones.map(([text]) => font('<b/>', text))];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', fill('DCE4FA'), fill('F0F2F6'), ...tones.map(([, back]) => fill(back))];
  const side = (name) => `<${name} style="thin"><color rgb="FFDDE2EA"/></${name}>`;
  const xf = (fontId, fillId, borderId, { format = 0, wrap = true } = {}) =>
    `<xf numFmtId="${format}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${wrap ? ' wrapText="1"' : ''}/></xf>`;
  const xfs = [
    xf(0, 0, 0), xf(1, 0, 0, { wrap: false }), xf(2, 0, 0, { wrap: false }), xf(3, 2, 1), xf(3, 3, 1, { wrap: false }), xf(0, 0, 1), xf(0, 0, 1, { format: 14 }),
    ...tones.map((_, i) => xf(4 + i, 4 + i, 1)),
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

/** One sheet: its XML and, for the links in its cells, the addresses they go to (Excel keeps one link per cell). */
function sheet({ title, subtitle, table }) {
  const { columns } = table;
  const rows = liveRows(table);
  const last = columnLetter(columns.length - 1);
  const lines = [];
  const merges = [];
  const links = [];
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
      const r = add((n) => columns.map((c, i) => cell(`${columnLetter(i)}${n}`, c, row.cells[c.id])).join(''));
      columns.forEach((c, i) => {
        const value = c.type === 'text' ? cellText(c, row.cells[c.id]) : '';
        const [link] = value ? linksIn(value, runsOf(row, c.id, value)) : [];
        if (link) links.push({ at: `${columnLetter(i)}${r}`, href: link.href });
      });
    }
  }
  const xml = `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${top}" topLeftCell="A${top + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths(columns, rows)
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${columns[i].hidden ? ' hidden="1"' : ''}/>`)
    .join('')}</cols><sheetData>${lines.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}${links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.at}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : ''}</worksheet>`;
  return { xml, links };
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

/** The bytes of a workbook with one sheet per table: each is { title, subtitle, table }. */
export function tablesWorkbook(tables) {
  const names = sheetNames(tables.map((t) => t.title));
  const each = (fn) => names.map((name, i) => fn(i + 1, name)).join('');
  const sheets = tables.map(sheet);
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${XLSX}.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((n, name) => `<sheet name="${escape(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': styles(),
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s.xml])),
    ...Object.fromEntries(
      sheets.flatMap((s, i) =>
        s.links.length
          ? [
              [
                `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
                `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s.links.map((l, n) => `<Relationship Id="rId${n + 1}" Type="${REL}/hyperlink" Target="${escape(l.href)}" TargetMode="External"/>`).join('')}</Relationships>`,
              ],
            ]
          : [],
      ),
    ),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])));
}

export const tablesExcelFile = (tables) => new Blob([tablesWorkbook(tables)], { type: XLSX });
