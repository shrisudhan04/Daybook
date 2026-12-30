import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../src/utils/xlsx';
import { sheetTable, tableFromSheet } from '../src/utils/sheetTable';
import { linkFromImport, syncBytes } from '../src/utils/excelLink';
import { patchWorkbook } from '../src/utils/xlsxPatch';
import { cellText, liveRows, newColumn } from '../src/utils/tables';
import { headingsToRows, rowsToHeadings } from '../src/utils/tableEdits';
import { evaluateTable, isFormula, reanchorFormulas } from '../src/utils/formulas';
import { strFromU8, unzipSync } from 'fflate';
import { BASIC_ROWS, makeWorkbook } from './excelFixture';

const T0 = '2026-12-15T10:00:00.000Z';
const later = (min) => new Date(Date.parse(T0) + min * 60000).toISOString();

/** A table made from the made-up file, as New table > Excel file on this PC does. */
function connect(bytes) {
  const sheet = readWorkbook(bytes).find((s) => s.name === 'Points');
  const found = sheetTable(sheet);
  const table = tableFromSheet(found);
  table.rows.forEach((r) => (r.updatedAt = T0));
  return { table, link: linkFromImport(table, found), headerRow: found.headerRow };
}

/** What the table shows: one line per row, "cell | cell | ...", formulas as their results. */
const view = (table) => {
  const calc = evaluateTable(table);
  return liveRows(table).map((r) =>
    r.section !== undefined
      ? `# ${r.section}`
      : table.columns.map((c) => (isFormula(r.cells[c.id]) ? calc.get(r.id, c.id)?.text ?? '' : cellText(c, r.cells[c.id]))).join(' | '),
  );
};
/** What the sheet holds, the same way. */
const sheetView = (bytes) =>
  readWorkbook(bytes)
    .find((s) => s.name === 'Points')
    .rows.slice(1)
    .filter(Boolean)
    .map((r) => [0, 1, 2, 3].map((c) => r[c]?.text ?? '').join(' | '));

const sheetXml = (bytes) => strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);

async function round(state, fileTime, now) {
  const out = await syncBytes({ bytes: state.bytes, sheetName: 'Points', headerRow: state.headerRow, table: state.table, link: state.link, fileTime, now });
  return { ...state, table: out.table || state.table, link: out.link, bytes: out.bytes || state.bytes, wrote: !!out.bytes, changed: !!out.table };
}

const setCell = (table, rowIndex, columnName, value, at) => {
  const row = liveRows(table)[rowIndex];
  const column = table.columns.find((c) => c.name === columnName);
  const v = column.type === 'status' ? column.options.find((o) => o.label === value)?.id : value;
  return { ...table, rows: table.rows.map((r) => (r === row ? { ...r, cells: { ...r.cells, [column.id]: v }, updatedAt: at } : r)) };
};

async function start() {
  const bytes = makeWorkbook(BASIC_ROWS);
  return { bytes, ...connect(bytes) };
}

describe('a table linked to an Excel file', () => {
  it('starts matched: nothing to do either way', async () => {
    const s = await start();
    expect(view(s.table)).toEqual(['1 | First point | Pending | 2026-12-14', '2 | Second point | Completed | 2026-12-15']);
    const r = await round(s, T0, later(1));
    expect([r.wrote, r.changed]).toEqual([false, false]);
  });

  it('takes a change made in the file', async () => {
    let s = await start();
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 1, c: 2, text: 'Completed' }, { r: 2, c: 1, text: 'Second point, edited online' }]).bytes;
    s = await round(s, later(5), later(6));
    expect(s.wrote).toBe(false);
    expect(view(s.table)).toEqual(['1 | First point | Completed | 2026-12-14', '2 | Second point, edited online | Completed | 2026-12-15']);
    expect((await round(s, later(5), later(7))).changed).toBe(false);
  });

  it('writes a change made in the app into the file, keeping the date a date', async () => {
    let s = await start();
    s.table = setCell(s.table, 0, 'Status', 'Completed', later(2));
    s.table = setCell(s.table, 1, 'Due', '2027-03-01', later(2));
    s = await round(s, T0, later(3));
    expect(s.wrote).toBe(true);
    expect(sheetView(s.bytes)).toEqual(['1 | First point | Completed | 2026-12-14', '2 | Second point | Completed | 2027-03-01']);
    const again = await round(s, later(3), later(4));
    expect([again.wrote, again.changed]).toEqual([false, false]);
  });

  it('adds rows made in the app at the end of the sheet, and keeps them matched', async () => {
    let s = await start();
    s.table = { ...s.table, rows: [...s.table.rows, { id: 'new-1', order: 3, updatedAt: later(2), cells: {} }] };
    s.table = setCell(s.table, 2, 'Point', 'Third point from the app', later(2));
    s.table = setCell(s.table, 2, 'Status', 'Pending', later(2));
    s = await round(s, T0, later(3));
    expect(sheetView(s.bytes)).toEqual([
      '1 | First point | Pending | 2026-12-14',
      '2 | Second point | Completed | 2026-12-15',
      ' | Third point from the app | Pending | ',
    ]);
    const again = await round(s, later(3), later(4));
    expect([again.wrote, again.changed]).toEqual([false, false]);
    expect(view(again.table)).toHaveLength(3);
  });

  it('takes a row put in the middle of the sheet, in its place, and keeps the others matched', async () => {
    let s = await start();
    // Someone inserts a row between the two online: the second moves down to row 4.
    const rows =
      BASIC_ROWS.replace('<row r="3" spans="1:4"><c r="A3"><f>A2+1</f><v>2</v></c><c r="B3" t="s"><v>6</v></c><c r="C3" t="s"><v>7</v></c><c r="D3" s="2"><v>46371</v></c></row>', '') +
      '<row r="3"><c r="A3"><v>5</v></c><c r="B3" t="inlineStr"><is><t>Inserted online</t></is></c><c r="C3" t="inlineStr"><is><t>Query</t></is></c></row>' +
      '<row r="4"><c r="A4"><v>2</v></c><c r="B4" t="s"><v>6</v></c><c r="C4" t="s"><v>7</v></c><c r="D4" s="2"><v>46371</v></c></row>';
    s.bytes = makeWorkbook(rows);
    s = await round(s, later(5), later(6));
    expect(view(s.table)).toEqual([
      '1 | First point | Pending | 2026-12-14',
      '5 | Inserted online | Query | ',
      '2 | Second point | Completed | 2026-12-15',
    ]);
    // A later change in the app goes to the moved row.
    s.table = setCell(s.table, 2, 'Point', 'Second point, from the app', later(7));
    s = await round(s, later(5), later(8));
    expect(sheetView(s.bytes)[2]).toBe('2 | Second point, from the app | Completed | 2026-12-15');
  });

  it('empties a row deleted in the app, and drops a row deleted in the file', async () => {
    let s = await start();
    const first = liveRows(s.table)[0];
    const deleted = { ...s.table, rows: s.table.rows.map((r) => (r === first ? { ...r, deletedAt: later(2), updatedAt: later(2) } : r)) };
    s.table = reanchorFormulas(s.table, deleted, later(2)); // as the app saves it
    s = await round(s, T0, later(3));
    // A3 (=A2+1) names a row gone from the table: #REF! in the app, but the sheet's row is only emptied, so Excel's
    // formula still works and stays.
    expect(view(s.table)[0].startsWith('#REF! |')).toBe(true);
    expect(sheetXml(s.bytes)).toContain('<f>A2+1</f>');
    expect(sheetView(s.bytes)).toEqual(['2 | Second point | Completed | 2026-12-15']);
    expect((await round(s, later(3), later(4))).wrote).toBe(false);

    let t = await start();
    t.bytes = patchWorkbook(t.bytes, 'Points', [0, 1, 2, 3].map((c) => ({ r: 1, c, text: '' }))).bytes;
    t = await round(t, later(5), later(6));
    expect(view(t.table)).toEqual(['#REF! | Second point | Completed | 2026-12-15']);
    expect((await round(t, later(6), later(7))).wrote).toBe(false); // and the file's formula is left alone
  });

  it('when both sides changed a cell, the newer one wins', async () => {
    let s = await start();
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 1, c: 1, text: 'Changed online' }]).bytes;
    s.table = setCell(s.table, 0, 'Point', 'Changed in the app', later(10));
    s = await round(s, later(5), later(11)); // the app's change is newer
    expect(sheetView(s.bytes)[0]).toContain('Changed in the app');

    let t = await start();
    t.table = setCell(t.table, 0, 'Point', 'Changed in the app', later(2));
    t.bytes = patchWorkbook(t.bytes, 'Points', [{ r: 1, c: 1, text: 'Changed online' }]).bytes;
    t = await round(t, later(9), later(10)); // the file's change is newer
    expect(view(t.table)[0]).toContain('Changed online');
    expect(t.wrote).toBe(false);
  });

  it('brings formulas in as formulas, named by the table (the header row moves them)', async () => {
    const s = await start();
    expect(liveRows(s.table)[1].cells[s.table.columns[0].id]).toBe('=A1+1'); // A3 is =A2+1 in the sheet
    expect(view(s.table)[1].startsWith('2 |')).toBe(true);
  });

  it('a value typed over a formula in the app replaces it in the file', async () => {
    let s = await start();
    s.table = setCell(s.table, 1, 'No.', '7', later(2)); // A3 is =A2+1
    s = await round(s, T0, later(3));
    expect(sheetView(s.bytes)[1].startsWith('7 |')).toBe(true);
    expect(sheetXml(s.bytes)).not.toContain('<f>');
    expect((await round(s, later(3), later(4))).wrote).toBe(false);
  });

  it('writes a formula typed in the app as a real Excel formula, with the sheet\'s cell names', async () => {
    let s = await start();
    s.table = setCell(s.table, 1, 'Point', '=B1&" (again)"', later(2));
    s = await round(s, T0, later(3));
    expect(sheetXml(s.bytes)).toContain('<f>B2&amp;&quot; (again)&quot;</f>');
    expect(sheetView(s.bytes)[1]).toContain('First point (again)'); // its result, for whatever reads the file first
    expect(strFromU8(unzipSync(s.bytes)['xl/workbook.xml'])).toContain('fullCalcOnLoad="1"');
    const again = await round(s, later(3), later(4));
    expect([again.wrote, again.changed]).toEqual([false, false]);
  });

  it('takes a formula changed in Excel, named by the table', async () => {
    let s = await start();
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 2, c: 0, text: '=A2*10', formula: true, value: '10', replace: true }]).bytes;
    s = await round(s, later(5), later(6));
    expect(liveRows(s.table)[1].cells[s.table.columns[0].id]).toBe('=A1*10');
    expect(view(s.table)[1].startsWith('10 |')).toBe(true);
    expect(s.wrote).toBe(false);
  });

  it('keeps a formula pointing at its row when a row is added above in Excel', async () => {
    let s = await start();
    // Excel: a row put in above row 3 moves A3 (=A2+1) to A4, and it still reads =A2+1.
    s.bytes = makeWorkbook(BASIC_ROWS.replace(/<row r="3".*$/, '') +
      '<row r="3"><c r="A3"><v>5</v></c><c r="B3" t="inlineStr"><is><t>Put in</t></is></c></row>' +
      '<row r="4"><c r="A4"><f>A2+1</f><v>2</v></c><c r="B4" t="s"><v>6</v></c><c r="C4" t="s"><v>7</v></c><c r="D4" s="2"><v>46371</v></c></row>');
    s = await round(s, later(5), later(6));
    s = await round(s, later(5), later(7));
    const rows = liveRows(s.table);
    expect(rows.map((r) => r.cells[s.table.columns[1].id])).toEqual(['First point', 'Put in', 'Second point']);
    expect(rows[2].cells[s.table.columns[0].id]).toBe('=A1+1');
    expect((await round(s, later(5), later(8))).wrote).toBe(false);
  });

  it('adds a status the file uses that the table had not seen', async () => {
    let s = await start();
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 2, c: 2, text: 'On hold' }]).bytes;
    s = await round(s, later(5), later(6));
    expect(view(s.table)[1]).toBe('2 | Second point | On hold | 2026-12-15');
  });
});

describe('headings made in the app, in a table linked to an Excel file', () => {
  const id = (table, i) => liveRows(table)[i].id;

  it('a row turned into a heading stays one, and the file keeps its cells', async () => {
    let s = await start();
    const before = sheetView(s.bytes);
    s.table = rowsToHeadings(s.table, [id(s.table, 0)], later(1));
    s = await round(s, T0, later(2));
    s = await round(s, T0, later(3));
    expect(view(s.table)).toEqual(['# 1', '1 | Second point | Completed | 2026-12-15']); // its first cell is =A1+1, and a heading counts as empty
    expect(sheetView(s.bytes)).toEqual(before);
  });

  it('turned back into a row, it has its cells again, with what the file changed meanwhile', async () => {
    let s = await start();
    s.table = rowsToHeadings(s.table, [id(s.table, 0)], later(1));
    s = await round(s, T0, later(2));
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 1, c: 1, text: 'First, edited in Excel' }]).bytes;
    s = await round(s, later(5), later(6));
    expect(view(s.table)[0]).toBe('# 1');
    s.table = headingsToRows(s.table, [id(s.table, 0)], later(7));
    s = await round(s, later(5), later(8));
    expect(view(s.table)[0]).toBe('1 | First, edited in Excel | Pending | 2026-12-14');
    expect(sheetView(s.bytes)[0]).toContain('First, edited in Excel');
  });

  it('a heading renamed in the app or in the file is renamed in the other, and stays a heading', async () => {
    let s = await start();
    s.table = rowsToHeadings(s.table, [id(s.table, 0)], later(1));
    s = await round(s, T0, later(2));
    s.table = { ...s.table, rows: s.table.rows.map((r) => (r.section !== undefined ? { ...r, section: '9', updatedAt: later(3) } : r)) };
    s = await round(s, T0, later(4));
    expect(sheetView(s.bytes)[0]).toMatch(/^9 \| First point/);
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 1, c: 0, text: '7', type: 'number' }]).bytes;
    s = await round(s, later(8), later(9));
    expect(view(s.table)[0]).toBe('# 7');
    s.table = headingsToRows(s.table, [id(s.table, 0)], later(10));
    expect(view(s.table)[0]).toBe('7 | First point | Pending | 2026-12-14');
  });

  it('a heading added in the app stays one once it is in the file', async () => {
    let s = await start();
    s.table = { ...s.table, rows: [...s.table.rows, { id: 'h', order: 99, section: 'Eligibility', updatedAt: later(1) }] };
    s = await round(s, T0, later(2));
    s = await round(s, later(2), later(3));
    s = await round(s, later(2), later(4));
    expect(view(s.table)[2]).toBe('# Eligibility');
    expect(view(s.table)).toHaveLength(3);
    expect([s.wrote, s.changed]).toEqual([false, false]);
  });

  it('a heading of the file turned into a row stays a row, and takes cells', async () => {
    const bytes = makeWorkbook(`${BASIC_ROWS}<row r="4"><c r="A4" s="1" t="inlineStr"><is><t>Rules</t></is></c></row>`);
    let s = { bytes, ...connect(bytes) };
    expect(view(s.table)[2]).toBe('# Rules');
    s.table = headingsToRows(s.table, [id(s.table, 2)], later(1));
    const row = view(s.table)[2];
    s = await round(s, T0, later(2));
    s = await round(s, T0, later(3));
    expect(view(s.table)[2]).toBe(row);
    s.table = setCell(s.table, 2, 'Status', 'Completed', later(4));
    s = await round(s, T0, later(5));
    s = await round(s, later(5), later(6));
    expect(view(s.table)[2]).toContain('Completed');
    expect(sheetView(s.bytes)[2]).toContain('Completed');
  });

  it('joins a column only the app has with one called the same that is added in the file', async () => {
    let s = await start();
    const hours = newColumn('Hours', 'number');
    s.table = { ...s.table, columns: [...s.table.columns, hours] };
    s.table = setCell(s.table, 0, 'Hours', '1.5', later(1));
    s = await round(s, T0, later(2));
    expect(s.wrote).toBe(false); // the file has no place for it yet
    s.bytes = patchWorkbook(s.bytes, 'Points', [{ r: 0, c: 4, text: 'Hours' }]).bytes;
    s = await round(s, later(5), later(6));
    expect(s.table.columns.filter((c) => c.name === 'Hours')).toEqual([hours]);
    expect(readWorkbook(s.bytes).find((x) => x.name === 'Points').rows[1][4]?.text).toBe('1.5');
    expect(liveRows(s.table)[0].cells[hours.id]).toBe('1.5');
  });
});
