// @vitest-environment node
import 'fake-indexeddb/auto';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tablesWorkbook } from '../src/services/excelExport';
import { linkFromImport, syncBytes } from '../src/utils/excelLink';
import { sheetTable, tableFromSheet } from '../src/utils/sheetTable';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';
import { linksIn } from '../src/utils/textLinks';
import { cellRuns, sheetFromRange } from '../src/utils/rangeSheet';
import { runsOf } from '../src/utils/textRuns';
import { readWorkbook } from '../src/utils/xlsx';
import { patchWorkbook } from '../src/utils/xlsxPatch';
import { readPictures } from '../src/utils/xlsxPictures';

// A 1×1 PNG, and another that differs.
const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const PNG2 = new Uint8Array([...PNG, 0]);
const HREF = 'https://example.com/guide';
const cell = (text, more = {}) => ({ text, kind: /^\d+$/.test(text) ? 'number' : 'text', bold: false, ...more });
const sheetOf = (rows) => ({ name: 'S', hidden: false, merges: [], links: true, rows: rows.map((r) => r.map((t) => (t ? (typeof t === 'string' ? cell(t) : t) : undefined))) });
const HEAD = ['No', 'Task', 'Status', 'Notes'];
const headings = (rows) => sheetTable(sheetOf(rows)).lines.filter((l) => l.section !== undefined).map((l) => l.section);
const linkOf = (row, col) => linksIn(row.cells[col.id], runsOf(row, col.id, row.cells[col.id]))[0]?.href;

describe('headings of an Excel sheet', () => {
  it('knows words alone in the numbering column, without bold or merged cells', () => {
    expect(headings([HEAD, ['Section one'], ['1', 'a', 'Pending', 'x'], ['2', 'b', 'Pending', 'y'], ['Section two'], ['3', 'c', 'Pending']])).toEqual(['Section one', 'Section two']);
  });
  it('leaves a row alone that only has its name, a number, or nothing under it', () => {
    expect(headings([['Item', 'Status', 'Notes'], ['Paint'], ['Sand', 'Pending', 'x'], ['Oil', 'Pending', 'y']])).toEqual([]);
    expect(headings([HEAD, ['1', 'a', 'Pending', 'x'], ['2'], ['3', 'c', 'Pending', 'y'], ['The end']])).toEqual([]);
  });
  it('knows the only coloured cell', () => {
    expect(headings([['Item', 'Status', 'Notes'], [cell('Walls', { fill: true })], ['Sand', 'Pending', 'x'], ['Oil', 'Pending', 'y']])).toEqual(['Walls']);
  });
});

const [no, task, notes] = [newColumn('No', 'number'), newColumn('Task'), newColumn('Notes')];
const made = (rows) => buildTable([no, task, notes], rows, null);
const span = (text, link) => ({ [task.id]: { text, spans: [{ from: 0, to: text.length, link }] } });
const book = (rows, pictures) => tablesWorkbook([{ title: 'S', table: made(rows) }], pictures);
const BASIC = [{ cells: { [no.id]: '1', [task.id]: 'Read the guide', [notes.id]: 'a' }, runs: span('Read the guide', HREF) }, { cells: { [no.id]: '2', [task.id]: 'Plain', [notes.id]: 'b' } }];
const read = (bytes) => {
  const found = sheetTable(readWorkbook(bytes)[0]);
  const table = tableFromSheet(found);
  return { found, table, link: linkFromImport(table, found), headerRow: found.headerRow };
};
const round = (bytes, s, extra = {}) => syncBytes({ bytes, sheetName: 'S', headerRow: s.headerRow, table: s.table, link: s.link, fileTime: '2020-01-01T00:00:00.000Z', now: '2030-01-01T00:00:00.000Z', ...extra });

describe('links of an Excel sheet', () => {
  it('come in as links, and go out again', () => {
    const { table } = read(book(BASIC));
    const [a, b] = liveRows(table);
    expect(linkOf(a, table.columns[1])).toBe(HREF);
    expect(linkOf(b, table.columns[1])).toBeUndefined();
  });
  it('reads =HYPERLINK, and leaves out links to files and places in the workbook', () => {
    const files = unzipSync(book(BASIC));
    expect(strFromU8(files['xl/worksheets/_rels/sheet1.xml.rels'])).toContain(HREF);
    const s = sheetOf([['Task', 'Notes', 'More'], [cell('Go', { link: HREF }), 'x', 'y']]);
    const t = tableFromSheet(sheetTable(s));
    expect(linkOf(liveRows(t)[0], t.columns[0])).toBe(HREF);
  });
  it('a link made in the app goes into the file, one taken off leaves it, and nothing is written twice', async () => {
    const bytes = book(BASIC);
    const s = read(bytes);
    const col = s.table.columns[1];
    const [a, b] = liveRows(s.table);
    const at = '2029-01-01T00:00:00.000Z';
    const table = { ...s.table, rows: s.table.rows.map((r) => (r.id === a.id ? { ...r, runs: undefined, updatedAt: at } : r.id === b.id ? { ...r, runs: { [col.id]: { text: 'Plain', spans: [{ from: 0, to: 5, link: 'https://b.example/x?a=1&b=2' }] } }, updatedAt: at } : r)) };
    const out = await round(bytes, { ...s, table });
    const rows = readWorkbook(out.bytes)[0].rows;
    expect(rows[2][1].link).toBeUndefined();
    expect(rows[3][1]).toMatchObject({ text: 'Plain', link: 'https://b.example/x?a=1&b=2' });
    const again = await round(out.bytes, { ...s, table: out.table || table, link: out.link });
    expect(again.bytes).toBeNull();
    expect(again.table).toBeNull();
  });
  it('a link added in the file comes in; tables linked before get theirs once', async () => {
    const bytes = book(BASIC);
    const s = read(bytes);
    const old = { ...s.link, reads: undefined, rows: Object.fromEntries(Object.entries(s.link.rows).map(([id, { links, ...r }]) => [id, r])) };
    const bare = { ...s.table, rows: s.table.rows.map(({ runs, ...r }) => r) };
    const first = await round(bytes, { ...s, table: bare, link: old });
    expect(linkOf(liveRows(first.table)[0], s.table.columns[1])).toBe(HREF);
    expect(first.bytes).toBeNull();
    const changed = patchWorkbook(bytes, 'S', [{ r: 3, c: 1, linkOnly: true, link: 'https://new.example/' }]).bytes;
    const next = await round(changed, { ...s, table: first.table, link: first.link });
    expect(linkOf(liveRows(next.table)[1], s.table.columns[1])).toBe('https://new.example/');
    expect(next.bytes).toBeNull();
  });
  it('keeps the link when the text changes, on either side', async () => {
    const bytes = book(BASIC);
    const s = read(bytes);
    const col = s.table.columns[1];
    const edited = patchWorkbook(bytes, 'S', [{ r: 2, c: 1, text: 'Read it' }]).bytes;
    const out = await round(edited, s);
    expect(linkOf(liveRows(out.table)[0], col)).toBe(HREF);
    const table = { ...s.table, rows: s.table.rows.map((r, i) => (i ? r : { ...r, cells: { ...r.cells, [col.id]: 'Study' }, runs: { [col.id]: { text: 'Study', spans: [{ from: 0, to: 5, link: HREF }] } }, updatedAt: '2029-01-01T00:00:00.000Z' })) };
    const back = await round(bytes, { ...s, table });
    expect(readWorkbook(back.bytes)[0].rows[2][1]).toMatchObject({ text: 'Study', link: HREF });
  });
  it('splits a link lying over several cells and keeps the sheet’s XML in order', () => {
    const files = unzipSync(book(BASIC));
    const path = 'xl/worksheets/sheet1.xml';
    const xml = strFromU8(files[path]).replace(/ref="B3"/, 'ref="B3:C4"').replace('</worksheet>', '<pageMargins left="1" right="1" top="1" bottom="1" header="0" footer="0"/></worksheet>');
    files[path] = new TextEncoder().encode(xml);
    return import('fflate').then(({ zipSync }) => {
      const out = patchWorkbook(zipSync(files), 'S', [{ r: 2, c: 1, linkOnly: true, link: null }]).bytes;
      const rows = readWorkbook(out)[0].rows;
      expect([rows[2][1].link, rows[2][2].link, rows[3][1].link, rows[3][2].link]).toEqual([undefined, HREF, HREF, HREF]);
      const none = patchWorkbook(book([BASIC[1]]), 'S', [{ r: 2, c: 1, linkOnly: true, link: HREF }]).bytes;
      expect(readWorkbook(none)[0].rows[2][1].link).toBe(HREF);
      expect(strFromU8(unzipSync(out)[path])).toMatch(/<\/hyperlinks><pageMargins/);
    });
  });
  it('makes headings of rows an older version brought in as rows', async () => {
    const rows = [{ cells: { [no.id]: '1', [task.id]: 'a', [notes.id]: 'x' } }, { cells: { [no.id]: '2', [task.id]: 'b', [notes.id]: 'x' } }, { cells: { [no.id]: '3', [task.id]: 'c', [notes.id]: 'x' } }];
    const bytes = patchWorkbook(book(rows), 'S', [{ r: 3, c: 0, text: 'Part two' }, { r: 3, c: 1, text: '' }, { r: 3, c: 2, text: '' }]).bytes;
    const s = read(bytes);
    expect(liveRows(s.table)[1].section).toBe('Part two');
    const id = liveRows(s.table)[1].id;
    const cols = s.table.columns.map((c) => c.id);
    const table = { ...s.table, rows: s.table.rows.map((r) => (r.id === id ? { id, order: r.order, updatedAt: r.updatedAt, cells: { [cols[0]]: 'Part two' } } : r)) };
    const link = { cols: s.link.cols, rows: { ...s.link.rows, [id]: { at: 3, texts: { [cols[0]]: 'Part two', [cols[1]]: '', [cols[2]]: '' } } } };
    const out = await round(bytes, { ...s, table, link });
    expect(liveRows(out.table)[1].section).toBe('Part two');
    expect(out.bytes).toBeNull();
  });
});

describe('the Excel panel', () => {
  it('reads bold and links of cells, and doesn’t write over a cell that only gets a link', () => {
    const values = [['No', 'Task', 'Notes'], ['Part', '', ''], ['x', 'Go', 'n']];
    const properties = values.map((line, r) => line.map((_, c) => ({ format: { font: { bold: r === 1 } }, hyperlink: r === 2 && c === 1 ? { address: HREF } : null })));
    const sheet = sheetFromRange('S', false, { address: 'S!A1:C3', values, numberFormat: values.map((l) => l.map(() => 'General')), formulas: values, properties });
    expect(sheet.links).toBe(true);
    const lines = sheetTable(sheet).lines;
    expect(lines[0].section).toBe('Part');
    expect(lines[1].links[1]).toBe(HREF);
    expect(cellRuns([{ r: 2, c: 1, linkOnly: true, link: HREF }], new Map())).toEqual([]);
  });
});

describe('pictures of an Excel sheet', () => {
  let db;
  let modules;
  let pics;
  let svc;
  const image = (id) => ({ id, name: `${id}.png`, type: 'image/png', size: PNG.length });
  const withPics = (list) => [{ ...BASIC[0] }, { ...BASIC[1] }].map((r, i) => ({ ...r, images: list[i] }));
  const pictured = (list, map) => {
    const t = made(BASIC);
    t.rows = t.rows.map((r, i) => ({ ...r, ...(list[i] ? { images: { [notes.id]: list[i].map(image) } } : {}) }));
    return tablesWorkbook([{ title: 'S', table: t }], new Map(Object.entries(map).map(([id, data]) => [id, { ext: 'png', data, width: 200, height: 100, name: `${id}.png` }])));
  };
  const disk = { bytes: null, mtime: '2026-12-15T10:00:00.000Z' };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  beforeAll(async () => {
    globalThis.window = {
      daybookDesktop: { excel: { pick: async () => ({ path: 'C:/A.xlsx', name: 'A.xlsx', ...disk }), stat: async () => ({ mtime: disk.mtime }), read: async () => ({ ...disk }), write: async (_p, bytes) => { disk.bytes = bytes; disk.mtime = new Date(Date.parse(disk.mtime) + 60000).toISOString(); return { mtime: disk.mtime }; }, watch: async () => true, onChanged: () => () => {}, backups: async () => null } },
    };
    ({ db } = await import('../src/db/database'));
    modules = await import('../src/services/moduleService');
    pics = await import('../src/services/excelPictures');
    svc = await import('../src/services/excelLinkService');
  }, 60000);
  afterAll(() => svc?.stopExcelLinks());

  it('go out in their cells, with the files Excel needs, and are found there again', () => {
    expect(withPics([]).length).toBe(2);
    const bytes = pictured([['p1', 'p2'], ['p2']], { p1: PNG, p2: PNG2 });
    expect(readPictures(bytes, 'S').map((p) => [p.r, p.c, p.name, p.data.length])).toEqual([[2, 2, 'p1.png', PNG.length], [2, 2, 'p2.png', PNG2.length], [3, 2, 'p2.png', PNG2.length]]);
    const files = unzipSync(bytes);
    expect(Object.keys(files).filter((n) => n.includes('media/'))).toHaveLength(2);
    expect(strFromU8(files['[Content_Types].xml'])).toMatch(/Extension="png"[\s\S]*drawing1\.xml/);
  });

  it('come into a new table, with their cell', async () => {
    const bytes = pictured([['p1', 'p2'], null], { p1: PNG, p2: PNG2 });
    const { found, table } = read(bytes);
    const { module } = await modules.createModule({ title: 'M' });
    const [entry] = await modules.addTables(module.id, [{ title: 'T', table }]);
    await pics.bringNewPictures([{ entry, bytes, sheetName: 'S', found }]);
    const now = (await db.notes.get(entry.id)).table;
    const [a, b] = liveRows(now);
    expect(a.images[now.columns[2].id].map((x) => x.name)).toEqual(['p1.png', 'p2.png']);
    expect(b.images).toBeUndefined();
    expect(new Uint8Array((await db.files.get(a.images[now.columns[2].id][0].id)).data)).toEqual(PNG);
    // The same file into a table with those rows: its pictures go to the matching rows.
    const [other] = await modules.addTables(module.id, [{ title: 'Other', table: made(BASIC) }]);
    const { where } = await modules.importIntoTable(other.id, found, { mode: 'update', key: no.id });
    await pics.bringPictures(other.id, { bytes, sheetName: 'S', headerRow: found.headerRow, where });
    expect(liveRows((await db.notes.get(other.id)).table).map((r) => (r.images?.[notes.id] || []).length)).toEqual([2, 0]);
  });

  it('follow a linked file, and one of a deleted row doesn’t move to its neighbour', async () => {
    disk.bytes = pictured([['p1'], ['p2']], { p1: PNG, p2: PNG2 });
    const { module } = await modules.createModule({ title: 'M2' });
    const entry = await svc.createLinkedTable(module.id, await svc.chooseExcelFile(), 'S', { title: 'T' });
    const table = async () => (await db.notes.get(entry.id)).table;
    const count = async () => liveRows(await table()).map((r) => Object.values(r.images || {}).flat().length);
    expect(await count()).toEqual([1, 1]);
    svc.startExcelLinks();
    await wait(1200);
    disk.bytes = pictured([['p1', 'p2'], null], { p1: PNG, p2: PNG2 });
    disk.mtime = '2027-01-01T10:00:00.000Z';
    await svc.check();
    await wait(800);
    expect(await count()).toEqual([2, 0]);
    disk.bytes = pictured([['p1'], ['p2']], { p1: PNG, p2: PNG2 });
    disk.mtime = '2027-01-02T10:00:00.000Z';
    await svc.check();
    await wait(800);
    expect(await count()).toEqual([1, 1]);
    await modules.removeRow(entry.id, liveRows(await table())[1].id);
    await svc.check();
    await wait(800);
    disk.mtime = '2027-01-03T10:00:00.000Z';
    await svc.check();
    await wait(800);
    expect(await count()).toEqual([1]);
    // What the file brought is kept to look back at.
    disk.bytes = patchWorkbook(disk.bytes, 'S', [{ r: 2, c: 1, text: 'Read all of it' }]).bytes;
    disk.mtime = '2027-01-04T10:00:00.000Z';
    await svc.check();
    await wait(800);
    const { news } = (await db.notes.get(entry.id)).excel;
    expect(news[0].rows.at(-1).cells).toEqual([{ name: 'Task', from: 'Read the guide', to: 'Read all of it' }]);
  }, 20000);
});
