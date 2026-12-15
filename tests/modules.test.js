import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, db as phone } from '../src/db/database';
import { syncOnce } from '../src/sync/engine';
import { exportBackup, importBackup } from '../src/services/backupService';
import { sheetNames, tablesWorkbook } from '../src/services/excelExport';
import { changeCells, importIntoTable, replaceCells, undoImport } from '../src/services/moduleService';
import { conditionProblem, filterChoices, findCells, splitMatches, viewRows } from '../src/utils/tableView';
import { importRows, keyColumns, suggestImport } from '../src/utils/importRows';
import { softDeleteNote } from '../src/services/noteService';
import {
  addRow, addTables, bringBackRow, createModule, lostByColumns, moveRow, purgeEntry, removeRow, renameEntry, restoreEntry, setCell, setColumns, setColumnWidths, setSection,
} from '../src/services/moduleService';
import { sheetTable, tableFromSheet } from '../src/utils/sheetTable';
import { buildTable, cellText, columnWidths, findInModules, isSection, liveRows, mainColumn, newColumn, newOption, optionsFrom, parseDay, progress, visibleRows } from '../src/utils/tables';
import { columnLetter, parseAddress, readWorkbook } from '../src/utils/xlsx';
import { createFakeCloud } from './fakeCloud';

const tick = () => new Promise((r) => setTimeout(r, 5));
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** A small Excel file. A cell is a string, a number, { n, style }, { strong } or null. Styles: 1 date, 2 percent, 3 bold. */
function workbook(sheets) {
  const strings = [];
  const shared = (s) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1);
  const files = {};
  Object.entries(sheets).forEach(([, { rows, merges = [] }], i) => {
    const data = rows
      .map((row, r) => {
        const cells = (row || [])
          .map((v, c) => {
            if (v == null) return '';
            const at = `${columnLetter(c)}${r + 1}`;
            if (typeof v === 'number') return `<c r="${at}"><v>${v}</v></c>`;
            if (v.n !== undefined) return `<c r="${at}" s="${v.style}"><v>${v.n}</v></c>`;
            return `<c r="${at}" t="s"${v.strong ? ' s="3"' : ''}><v>${shared(v.strong || v)}</v></c>`;
          })
          .join('');
        return cells && `<row r="${r + 1}">${cells}</row>`;
      })
      .join('');
    const merged = merges.length ? `<mergeCells>${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0"?><worksheet><sheetData>${data}</sheetData>${merged}</worksheet>`;
  });
  const names = Object.entries(sheets);
  files['xl/workbook.xml'] = `<workbook xmlns:r="r"><sheets>${names
    .map(([n, s], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"${s.hidden ? ' state="hidden"' : ''}/>`)
    .join('')}</sheets></workbook>`;
  const link = (id, type, target) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`;
  files['xl/_rels/workbook.xml.rels'] = `<Relationships>${names.map((_, i) => link(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('')}${link('s', 'sharedStrings', 'sharedStrings.xml')}${link('t', 'styles', 'styles.xml')}</Relationships>`;
  files['xl/sharedStrings.xml'] = `<sst>${strings.map((s) => `<si><r><t xml:space="preserve">${escape(s)}</t></r></si>`).join('')}</sst>`;
  files['xl/styles.xml'] =
    '<styleSheet><fonts><font/><font><b/></font></fonts><cellXfs><xf numFmtId="0" fontId="0"/><xf numFmtId="14" fontId="0"/><xf numFmtId="9" fontId="0"/><xf numFmtId="0" fontId="1"/></cellXfs></styleSheet>';
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
const firstSheet = (sheet) => readWorkbook(workbook({ Sheet1: sheet }))[0];
const asText = (found) =>
  found.rows.map((r) => r.section ?? found.columns.map((c) => cellText(c, r.cells[c.id])));

beforeEach(async () => {
  await Promise.all(phone.tables.map((t) => t.clear()));
});

describe('reading Excel files', () => {
  it('reads text, numbers, dates and percentages from every sheet', () => {
    const sheets = readWorkbook(
      workbook({
        'R&amp;D': { rows: [['A <b> & c', 1.5, { n: 46370, style: 1 }, { n: 0.25, style: 2 }, 0.1 + 0.2]] },
        Old: { hidden: true, rows: [null, ['x']] },
      }),
    );
    expect(sheets.map((s) => [s.name, s.hidden])).toEqual([['R&D', false], ['Old', true]]);
    expect(sheets[0].rows[0].map((c) => c.text)).toEqual(['A <b> & c', '1.5', '2026-12-14', '25%', '0.3']);
    expect(sheets[0].rows[0][2].kind).toBe('date');
    expect(sheets[1].rows[1][0].text).toBe('x');
  });

  it('says what to do with a file it cannot read', () => {
    expect(() => readWorkbook(strToU8('hello'))).toThrow("isn't an Excel workbook");
    expect(() => readWorkbook(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow('save it as .xlsx');
    expect(() => readWorkbook(zipSync({ 'word/document.xml': strToU8('<a/>') }))).toThrow("isn't an Excel workbook");
  });

  it('turns column letters into numbers and back', () => {
    expect(parseAddress('AB12')).toEqual({ row: 11, col: 27 });
    expect(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'].map((l) => columnLetter(parseAddress(`${l}1`).col))).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
});

describe('finding the table in a sheet', () => {
  it('takes a title, a subtitle and the columns whatever they are called', () => {
    const t = sheetTable(
      firstSheet({
        rows: [['Fruit stock'], ['Counted weekly'], null, ['Fruit', 'Crates', 'Counted on'], ['Apple', 12, { n: 46370, style: 1 }], ['Plum', 3, { n: 46371, style: 1 }]],
      }),
    );
    expect([t.title, t.subtitle, t.headerRow, t.count]).toEqual(['Fruit stock', 'Counted weekly', 3, 2]);
    // With nothing to mark in the file, the table gets a status column of its own.
    expect(t.columns.map((c) => [c.name, c.type])).toEqual([['Fruit', 'text'], ['Crates', 'number'], ['Counted on', 'date'], ['Status', 'status']]);
    expect(asText(t)).toEqual([['Apple', '12', '2026-12-14', 'Pending'], ['Plum', '3', '2026-12-15', 'Pending']]);
  });

  it('makes statuses from the values of a status column and adds the missing usual ones', () => {
    const t = sheetTable(firstSheet({ rows: [['Job', 'Status'], ['Paint', 'Done'], ['Sand', 'done '], ['Saw', 'Stuck']] }));
    const [, status] = t.columns;
    expect(t.main).toBe(status.id);
    expect(status.options.map((o) => [o.label, o.done])).toEqual([['Done', true], ['Stuck', false], ['Pending', false], ['In progress', false]]);
    expect(progress(tableFromSheet(t))).toMatchObject({ total: 3, done: 2 });
  });

  it('understands sections that repeat the headings, and text that runs on in the next row', () => {
    const head = [null, 'Point', 'Kind', 'Current status', 'Remarks'];
    const t = sheetTable(
      firstSheet({
        rows: [
          ['No.', 'Garden:'], head,
          [1, 'Water the plants', 'Change', 'Completed', 'Daily'],
          [null, 'and the trees'],
          [2, 'Cut the grass', 'Change', 'Query'],
          null,
          [null, 'House:'], head,
          [3, 'Clean the windows', 'New', 'Pending'],
        ],
        merges: ['C3:C4'],
      }),
    );
    expect(t.title).toBe('');
    expect(t.columns.map((c) => c.name)).toEqual(['No.', 'Point', 'Kind', 'Current status', 'Remarks']);
    expect(mainColumn(t).name).toBe('Current status');
    expect(asText(t)).toEqual([
      'Garden',
      ['1', 'Water the plants\nand the trees', 'Change', 'Completed', 'Daily'],
      ['2', 'Cut the grass', 'Change', 'Query', ''],
      'House',
      ['3', 'Clean the windows', 'New', 'Pending', ''],
    ]);
  });

  it('repeats a value merged over several rows, and sees a bold row as a section', () => {
    const t = sheetTable(
      firstSheet({
        rows: [['Area', 'Task', 'Owner'], [{ strong: 'Ground floor' }], ['Hall', 'Sweep', 'Asha'], [null, 'Mop', 'Ben']],
        merges: ['A3:A4'],
      }),
    );
    expect(asText(t)).toEqual(['Ground floor', ['Hall', 'Sweep', 'Asha', 'Pending'], ['Hall', 'Mop', 'Ben', 'Pending']]);
  });

  it('lets you choose the headings, or none', () => {
    const sheet = firstSheet({ rows: [['a', 'b'], ['c', 'd']] });
    expect(asText(sheetTable(sheet, { headerRow: -1 })).map((r) => r.slice(0, 2))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(sheetTable(sheet, { headerRow: -1 }).columns[0].name).toBe('Column A');
    expect(sheetTable(sheet, { headerRow: 1 })).toMatchObject({ title: 'a b', count: 0 });
    expect(sheetTable(firstSheet({ rows: [] }))).toBeNull();
  });

  it('gives columns with the same or no name their own names', () => {
    const t = sheetTable(firstSheet({ rows: [['Date', 'Date', null], ['x', 'y', 'z'], ['x', 'y', 'z']] }), { headerRow: 0 });
    expect(t.columns.slice(0, 3).map((c) => c.name)).toEqual(['Date', 'Date 2', 'Column C']);
  });
});

const start = async () => {
  const { module, tables } = await createModule({ title: ' Garden ', subtitle: 'Spring', tables: [{ title: 'Jobs' }] });
  return { module, id: tables[0].id, get: async () => (await phone.notes.get(tables[0].id)).table };
};

describe('tables made by hand', () => {
  it('starts with an item, a status and remarks, and new rows are pending', async () => {
    const { module, id, get } = await start();
    expect(module).toMatchObject({ title: 'Garden', subtitle: 'Spring', kind: 'module' });
    const row = await addRow(id);
    const t = await get();
    expect(t.columns.map((c) => c.name)).toEqual(['Item', 'Status', 'Remarks']);
    expect(cellText(t.columns[1], row.cells[t.columns[1].id])).toBe('Pending');
    await expect(createModule({ title: '  ' })).rejects.toThrow('Write a title');
  });

  it('edits cells, and refuses what does not fit the column', async () => {
    const { id, get } = await start();
    const number = newColumn('Cost', 'number');
    const date = newColumn('By', 'date');
    const t = await get();
    await setColumns(id, [...t.columns, number, date], t.main);
    const row = await addRow(id);
    await setCell(id, row.id, t.columns[0].id, 'Rake  ');
    await setCell(id, row.id, number.id, '1,200.50');
    await setCell(id, row.id, date.id, '14 Dec 2026');
    const [saved] = liveRows(await get());
    expect(saved.cells).toMatchObject({ [t.columns[0].id]: 'Rake', [number.id]: '1,200.50', [date.id]: '2026-12-14' });
    await expect(setCell(id, row.id, number.id, 'lots')).rejects.toThrow('numbers only');
    await setCell(id, row.id, t.columns[0].id, '');
    expect(liveRows(await get())[0].cells).not.toHaveProperty(t.columns[0].id);
  });

  it('adds rows in place, moves them, and brings a deleted one back', async () => {
    const { id, get } = await start();
    const item = (await get()).columns[0].id;
    const names = async () => liveRows(await get()).map((r) => r.section ?? r.cells[item]);
    const rows = [];
    for (const name of ['a', 'b', 'c']) {
      const row = await addRow(id);
      await setCell(id, row.id, item, name);
      rows.push(row);
    }
    const between = await addRow(id, { afterId: rows[0].id });
    await setCell(id, between.id, item, 'a2');
    const heading = await addRow(id, { afterId: null, section: '' });
    await setSection(id, heading.id, 'Tools');
    expect(await names()).toEqual(['Tools', 'a', 'a2', 'b', 'c']);
    await moveRow(id, rows[2].id, -1);
    await moveRow(id, heading.id, 1);
    await moveRow(id, rows[0].id, -1);
    expect(await names()).toEqual(['a', 'Tools', 'a2', 'c', 'b']);
    await removeRow(id, rows[2].id);
    expect(await names()).toEqual(['a', 'Tools', 'a2', 'b']);
    await bringBackRow(id, rows[2].id);
    expect(await names()).toEqual(['a', 'Tools', 'a2', 'c', 'b']);
  });

  it('keeps each table its own statuses; renaming and recolouring keeps the rows marked', async () => {
    const { module, id, get } = await start();
    const [other] = await addTables(module.id, [{ title: 'Other' }]);
    const row = await addRow(id);
    const t = await get();
    const status = t.columns[1];
    const columns = t.columns.map((c) =>
      c !== status ? c : { ...c, options: [{ ...c.options[0], label: 'Waiting', color: 'pink' }, newOption('Blocked', 'red'), ...c.options.slice(1)] },
    );
    await setColumns(id, columns, t.main);
    const after = await get();
    expect(cellText(after.columns[1], liveRows(after)[0].cells[status.id])).toBe('Waiting');
    expect(progress(after).counts.map((c) => [c.option.label, c.option.color, c.count])).toEqual([
      ['Waiting', 'pink', 1], ['Blocked', 'red', 0], ['In progress', 'blue', 0], ['Completed', 'green', 0],
    ]);
    expect((await phone.notes.get(other.id)).table.columns[1].options[0].label).toBe('Pending');
    expect(row.id).toBe(liveRows(after)[0].id);
  });

  it('turns a text column into a status column and back, and says what a change would empty', async () => {
    const { id, get } = await start();
    const t = await get();
    const [item, status, remarks] = t.columns;
    for (const text of ['Low', 'High', 'Low']) {
      const row = await addRow(id);
      await setCell(id, row.id, remarks.id, text);
    }
    const asStatus = { ...remarks, type: 'status', options: optionsFrom(['Low', 'High']) };
    asStatus.options[0].label = 'Minor';
    await setColumns(id, [item, status, asStatus], t.main);
    let now = await get();
    expect(liveRows(now).map((r) => cellText(now.columns[2], r.cells[remarks.id]))).toEqual(['Minor', 'High', 'Minor']);

    const fewer = now.columns.map((c) => (c.id === remarks.id ? { ...c, options: c.options.slice(1) } : c));
    expect(lostByColumns(now, fewer, now.main)).toEqual([{ name: 'Remarks', count: 2 }]);
    expect(lostByColumns(now, now.columns, now.main)).toEqual([]);

    await setColumns(id, now.columns.map((c) => (c.id === remarks.id ? { ...c, type: 'text' } : c)), now.main);
    now = await get();
    expect(liveRows(now).map((r) => r.cells[remarks.id])).toEqual(['Minor', 'High', 'Minor']);
    expect(() => lostByColumns(now, now.columns.map((c) => ({ ...c, type: 'date' })), null)).toThrow("isn't a date");
    await expect(setColumns(id, [item, { ...item, id: 'x' }], null)).rejects.toThrow('Two columns');
  });

  it('searches and filters, keeping the headings of the rows that match', async () => {
    const { id, get } = await start();
    const item = (await get()).columns[0].id;
    await addRow(id, { section: 'Front' });
    const a = await addRow(id);
    await addRow(id, { section: 'Back' });
    const b = await addRow(id);
    await setCell(id, a.id, item, 'Rose bed');
    await setCell(id, b.id, item, 'Shed');
    const t = await get();
    const names = (rows) => rows.map((r) => (isSection(r) ? r.section : r.cells[item]));
    expect(names(visibleRows(t, { query: 'rose' }))).toEqual(['Front', 'Rose bed']);
    expect(names(visibleRows(t, { query: 'back' }))).toEqual(['Back', 'Shed']);
    const done = t.columns[1].options.find((o) => o.done).id;
    await setCell(id, b.id, t.main, done);
    expect(names(visibleRows(await get(), { status: done }))).toEqual(['Back', 'Shed']);
  });

  it('keeps the widths you give the columns, through a change of columns, until they are reset', async () => {
    const { id, get } = await start();
    expect(columnWidths((await get()).columns)).toBeNull();
    await setColumnWidths(id, [300, 10, 150.4]);
    let t = await get();
    expect(columnWidths(t.columns)).toEqual([300, 60, 150]);
    await setColumns(id, [...t.columns, newColumn('New')], t.main);
    t = await get();
    expect(columnWidths(t.columns)).toEqual([300, 60, 150, 180]);
    await setColumnWidths(id, null);
    expect(columnWidths((await get()).columns)).toBeNull();
  });

  it('finds modules, tables, headings and rows, the open table first', async () => {
    const { module, id, get } = await start();
    const [other] = await addTables(module.id, [{ title: 'Garden tools' }]);
    const item = (await get()).columns[0].id;
    const row = await addRow(id);
    await setCell(id, row.id, item, `${'Long text. '.repeat(20)}Water the GARDEN\nbeds`);
    const heading = await addRow(id, { section: 'Garden wall' });
    const elsewhere = await addRow(other.id);
    await setCell(other.id, elsewhere.id, other.table.columns[0].id, 'Garden fork');
    const entries = [{ module, tables: [await phone.notes.get(id), await phone.notes.get(other.id)] }];
    const found = findInModules(entries, ' garden', other.id);
    expect(found.map((f) => [f.type, f.rowId ?? f.tableId ?? f.moduleId])).toEqual([
      ['module', module.id], ['table', other.id], ['row', elsewhere.id], ['row', row.id], ['section', heading.id],
    ]);
    expect(found[3].text).toMatch(/^….*Water the GARDEN beds$/);
    expect(found[3].where).toBe('Jobs');
    const byStatus = findInModules(entries, 'pending', id)[0];
    expect(byStatus).toMatchObject({ rowId: row.id, where: 'Jobs · Status: Pending' });
    expect(findInModules(entries, 'nowhere')).toEqual([]);
    expect(findInModules(entries, ' ')).toEqual([]);
  });

  it('reads dates written in the usual ways', () => {
    expect(['2026-12-14', '14 Dec 2026', '14-Dec-26', '14/12/2026', '31/2/2026', 'soon'].map(parseDay)).toEqual([
      '2026-12-14', '2026-12-14', '2026-12-14', '2026-12-14', null, null,
    ]);
  });
});

describe('sorting, filtering and finding', () => {
  const columns = [newColumn('No.', 'number'), newColumn('Job'), newColumn('By', 'date'), newColumn('Status', 'status')];
  const [no, job, by, status] = columns.map((c) => c.id);
  const [pending, started, done] = columns[3].options.map((o) => o.id);
  const row = (n, j, d, s) => ({ cells: Object.fromEntries([[no, n], [job, j], [by, d], [status, s]].filter(([, v]) => v)) });
  const table = buildTable(columns, [
    row('10', 'paint', '2026-12-20', pending),
    { section: 'Garden' },
    row('9', 'Water $1', '2026-12-14', done),
    row('', 'apple tree'),
    row('1,000', 'Water (all)', '2026-01-05', started),
    { section: 'House' },
    row('2', 'Phase 10', '', pending),
    row('3', 'phase 2', '2027-01-01', done),
  ]);
  const jobs = (view) => viewRows(table, view).map((r) => r.section ?? r.cells[job]);
  const only = (column, filter) => ({ filters: { [column]: { type: columns.find((c) => c.id === column).type, ...filter } } });

  it('sorts under each heading, with numbers by value and blanks last', () => {
    expect(jobs({ sort: { column: no, dir: 'asc' } })).toEqual(['paint', 'Garden', 'Water $1', 'Water (all)', 'apple tree', 'House', 'Phase 10', 'phase 2']);
    expect(jobs({ sort: { column: no, dir: 'desc' } })).toEqual(['paint', 'Garden', 'Water (all)', 'Water $1', 'apple tree', 'House', 'phase 2', 'Phase 10']);
    expect(jobs({ sort: { column: job, dir: 'asc' } })).toEqual(['paint', 'Garden', 'apple tree', 'Water (all)', 'Water $1', 'House', 'phase 2', 'Phase 10']);
    expect(jobs({ sort: { column: by, dir: 'desc' } }).slice(1, 5)).toEqual(['Garden', 'Water $1', 'Water (all)', 'apple tree']);
    expect(jobs({ sort: { column: 'gone', dir: 'asc' } })).toEqual(jobs({}));
  });

  it('filters by values and by conditions, and drops headings with nothing under them', () => {
    expect(jobs(only(status, { values: [done, ''] }))).toEqual(['Garden', 'Water $1', 'apple tree', 'House', 'phase 2']);
    expect(jobs(only(no, { op: 'above', value: '9' }))).toEqual(['paint', 'Garden', 'Water (all)']);
    expect(jobs(only(no, { op: 'between', value: '10', value2: '3' }))).toEqual(['paint', 'Garden', 'Water $1', 'House', 'phase 2']);
    expect(jobs(only(by, { op: 'below', value: '2026-12-20' }))).toEqual(['Garden', 'Water $1', 'Water (all)']);
    expect(jobs(only(job, { op: 'starts', value: 'WATER' }))).toEqual(['Garden', 'Water $1', 'Water (all)']);
    expect(jobs(only(status, { op: 'notContains', value: 'pend' }))).toEqual(['Garden', 'Water $1', 'apple tree', 'Water (all)', 'House', 'phase 2']);
    // A filter made while the column had another type no longer counts.
    expect(jobs({ filters: { [no]: { type: 'text', values: ['x'] } } })).toEqual(jobs({}));
    expect(conditionProblem(columns[0], { op: 'above', value: 'x' })).not.toBe('');
    expect(conditionProblem(columns[0], { op: 'between', value: '1', value2: '' })).not.toBe('');
    expect(conditionProblem(columns[0], { op: 'above', value: '1' })).toBe('');
  });

  it('offers the values the other filters leave, sorted, blanks last', () => {
    expect(filterChoices(table, columns[0]).map((c) => c.label)).toEqual(['2', '3', '9', '10', '1,000', '']);
    const filters = { [status]: { type: 'status', values: [done] }, [no]: { type: 'number', values: ['9'] } };
    expect(filterChoices(table, columns[0], filters).map((c) => c.label)).toEqual(['3', '9']);
  });

  it('finds and replaces text as typed, skips what does not fit, and undoes', async () => {
    const { module } = await start();
    const [{ id }] = await addTables(module.id, [{ title: 'Find', table }]);
    const get = async () => (await phone.notes.get(id)).table;
    const rows = () => viewRows(table);
    expect(findCells(table, rows(), 'water').length).toBe(2);
    expect(findCells(table, rows(), 'water', { matchCase: true })).toEqual([]);
    expect(findCells(table, rows(), 'phase 2', { whole: true }).length).toBe(1);
    expect(findCells(table, rows(), '$1').length).toBe(1);
    expect(findCells(table, rows(), 'house')).toEqual([{ rowId: table.rows[5].id, columnId: null }]);
    expect(findCells(table, rows(), 'pending', { column: job })).toEqual([]);

    expect(splitMatches('Built, not rebuilt', 'built')).toEqual([
      { text: 'Built', match: true }, { text: ', not re', match: false }, { text: 'built', match: true },
    ]);
    expect(splitMatches('Built', 'uilt', { whole: true })).toEqual([{ text: 'Built', match: false }]);

    const water = await replaceCells(id, findCells(table, rows(), 'Water'), 'water', '$& it');
    expect(water).toMatchObject({ skipped: 0 });
    expect((await get()).rows[2].cells[job]).toBe('$& it $1');
    await changeCells(id, water.changes.map((c) => ({ ...c, from: c.to, to: c.from })));
    expect((await get()).rows.map((r) => r.cells)).toEqual(table.rows.map((r) => r.cells));

    const statuses = await replaceCells(id, findCells(table, rows(), 'Pending'), 'pending', 'completed');
    expect(statuses.changes.map((c) => c.to)).toEqual([done, done]);
    expect(await replaceCells(id, findCells(table, rows(), 'In progress'), 'In progress', 'Nope')).toEqual({ changes: [], skipped: 1 });
    expect(await replaceCells(id, findCells(table, rows(), '10', { column: no }), '10', 'ten')).toEqual({ changes: [], skipped: 1 });
  });
});

describe('exporting to Excel', () => {
  it('writes a sheet per table that gives the same table when uploaded again', async () => {
    const columns = [newColumn('No.', 'number'), newColumn('Job'), newColumn('By', 'date'), newColumn('Status', 'status')];
    const [no, job, by, status] = columns.map((c) => c.id);
    const [pending, , done] = columns[3].options.map((o) => o.id);
    const table = buildTable(columns, [
      { section: 'Garden <1> & more' },
      { cells: { [no]: '1', [job]: ' Water "it"\nand wait', [by]: '2026-12-14', [status]: done } },
      { cells: { [no]: '1,200.5', [job]: '=1+1', [status]: pending } },
      { section: 'House' },
      { cells: { [no]: '3', [job]: 'Paint', [by]: '2027-01-02', [status]: pending } },
    ]);
    table.rows[4].deletedAt = '2026-12-14T00:00:00.000Z';
    const book = readWorkbook(tablesWorkbook([{ title: 'Jobs', subtitle: 'This week', table }, { title: 'Jobs', table }]));
    expect(book.map((s) => s.name)).toEqual(['Jobs', 'Jobs (2)']);
    const again = sheetTable(book[0]);
    expect(again).toMatchObject({ title: 'Jobs', subtitle: 'This week' });
    expect(again.columns.map((c) => [c.name, c.type])).toEqual([['No.', 'number'], ['Job', 'text'], ['By', 'date'], ['Status', 'status']]);
    expect(asText(again)).toEqual([
      'Garden <1> & more',
      ['1', 'Water "it"\nand wait', '2026-12-14', 'Completed'],
      ['1200.5', '=1+1', '', 'Pending'],
      'House',
    ]);
  });

  it('gives sheets names Excel accepts', () => {
    expect(sheetNames(['A/B: [x]?', '', 'a b x', 'History', 'x'.repeat(40), 'X'.repeat(40), "'quoted'"])).toEqual([
      'A B x', 'Table', 'a b x (2)', 'History (2)', 'x'.repeat(31), `${'X'.repeat(27)} (2)`, 'quoted',
    ]);
  });
});

describe('importing Excel into a table', () => {
  const columns = [newColumn('No.', 'number'), newColumn('Job'), newColumn('Status', 'status'), newColumn('Own notes')];
  const [no, job, status, notes] = columns.map((c) => c.id);
  const [pending, started, done] = columns[2].options.map((o) => o.id);
  const table = buildTable(columns, [
    { section: 'Garden' },
    { cells: { [no]: '1', [job]: 'Water', [status]: pending, [notes]: 'keep' } },
    { cells: { [no]: '2', [job]: 'Dig', [status]: started } },
    { section: 'House' },
    { cells: { [no]: '3', [job]: 'Paint', [status]: done } },
  ]);
  const cell = (text, kind = 'text') => (text ? { text, kind } : undefined);
  const sheet = (rows) => sheetTable({ name: 'S', merges: [], rows: rows.map((r) => r.map((v) => (typeof v === 'number' ? cell(String(v), 'number') : cell(v)))) });
  const newer = () =>
    sheet([
      ['No.', 'Job', 'Status', 'Owner'],
      [1, 'Water', 'Completed', 'Asha'],
      [2, '', 'In progress', 'Ben'],
      [3, 'Paint', 'Parked', 'Asha'],
      [4, 'Mow', 'Pending', 'Ben'],
    ]);
  const look = (t) => liveRows(t).map((r) => r.section ?? t.columns.map((c) => cellText(c, r.cells[c.id])));

  it('updates the rows with the same number, adds the others, and keeps what the file leaves empty', () => {
    const found = newer();
    expect(keyColumns(table, found).map((c) => c.name)).toEqual(['No.', 'Job']);
    const how = suggestImport(table, found);
    expect(how).toEqual({ mode: 'update', key: no });
    const { table: next, summary } = importRows(table, found, how);
    expect(summary).toEqual({ added: 1, updated: 3, headings: 0, misfits: 0, newColumns: ['Owner'], newStatuses: ['Parked'] });
    expect(look(next)).toEqual([
      'Garden',
      ['1', 'Water', 'Completed', 'keep', 'Asha'],
      ['2', 'Dig', 'In progress', '', 'Ben'],
      'House',
      ['3', 'Paint', 'Parked', '', 'Asha'],
      ['4', 'Mow', 'Pending', '', 'Ben'],
    ]);
    expect(table.columns.length).toBe(4);
    expect(importRows(next, found, how).summary).toMatchObject({ added: 0, updated: 0, newColumns: [], newStatuses: [] });
  });

  it('adds to the end when the file is about something else, and leaves out what does not fit', () => {
    const found = sheet([['No.', 'Job', 'Size'], [1, 'Cook', 'L'], ['x', 'Bake', 'M']]);
    expect(suggestImport(table, found).mode).toBe('add');
    const { table: next, summary } = importRows(table, found, { mode: 'add' });
    expect(summary).toMatchObject({ added: 2, misfits: 1, newColumns: ['Size'] });
    expect(look(next).slice(-2)).toEqual([['1', 'Cook', 'Pending', '', 'L'], ['', 'Bake', 'Pending', '', 'M']]);
  });

  it('puts a new row under its heading', () => {
    const found = { ...newer(), rows: [] };
    const [a, b] = found.columns;
    found.rows = [{ section: 'garden' }, { cells: { [a.id]: '7', [b.id]: 'Rake' } }, { cells: { [a.id]: '8', [b.id]: 'Hoe' } }, { section: 'Car' }, { cells: { [a.id]: '9', [b.id]: 'Wash' } }];
    const { table: next } = importRows(table, found, { mode: 'update', key: no });
    expect(look(next).map((r) => (Array.isArray(r) ? r[1] : r))).toEqual(['Garden', 'Water', 'Dig', 'Rake', 'Hoe', 'House', 'Paint', 'Car', 'Wash']);
  });

  it('replaces all rows, and undo brings them back', async () => {
    const { module } = await start();
    const [{ id }] = await addTables(module.id, [{ title: 'Import', table }]);
    const get = async () => (await phone.notes.get(id)).table;
    for (const mode of ['replace', 'update', 'add']) {
      const { before, summary } = await importIntoTable(id, newer(), { mode, key: no });
      expect(summary.added).toBe(mode === 'update' ? 1 : 4);
      if (mode === 'replace') expect(look(await get()).map((r) => r[1])).toEqual(['Water', '', 'Paint', 'Mow']);
      await undoImport(id, before);
      expect(look(await get())).toEqual(look(table));
    }
  });
});

describe('trash, backup and sync', () => {
  it('restores a table with its module, and deletes a module with its tables', async () => {
    const { module, tables } = await createModule({ title: 'M', tables: [{ title: 'T' }] });
    await softDeleteNote(tables[0].id);
    await softDeleteNote(module.id);
    await restoreEntry(tables[0].id);
    expect((await phone.notes.toArray()).every((n) => !n.deletedAt)).toBe(true);
    expect((await phone.activity.toArray()).map((a) => a.type)).toEqual(expect.arrayContaining(['module_created', 'table_deleted', 'module_restored']));
    await purgeEntry(module.id);
    expect(await phone.notes.count()).toBe(0);
    expect(await phone.tombstones.count()).toBe(2);
  });

  it('comes back from a backup', async () => {
    const { tables } = await createModule({ title: 'M', tables: [{ title: 'T' }] });
    await addRow(tables[0].id);
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    await importBackup(backup, 'replace');
    expect(liveRows((await phone.notes.get(tables[0].id)).table)).toHaveLength(1);
  });

  it('keeps edits made to different rows on two devices, and deletes only what was deleted', async () => {
    const laptop = createDatabase('daybook-laptop-modules');
    await Promise.all(laptop.tables.map((t) => t.clear()));
    const cloud = createFakeCloud();
    const { tables } = await createModule({ title: 'M', tables: [{ title: 'T' }] });
    const id = tables[0].id;
    const rows = [await addRow(id), await addRow(id), await addRow(id)];
    const item = tables[0].table.columns[0].id;
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);

    await setCell(id, rows[0].id, item, 'From the phone');
    await removeRow(id, rows[2].id);
    await tick();
    const there = await laptop.notes.get(id);
    const at = new Date().toISOString();
    await laptop.notes.put({
      ...there,
      updatedAt: at,
      table: { ...there.table, rows: there.table.rows.map((r) => (r.id === rows[1].id ? { ...r, updatedAt: at, cells: { ...r.cells, [item]: 'From the laptop' } } : r)) },
    });
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    await syncOnce(phone, cloud.transport);

    for (const device of [phone, laptop]) {
      expect(liveRows((await device.notes.get(id)).table).map((r) => r.cells[item])).toEqual(['From the phone', 'From the laptop']);
      expect(await device.notes.count()).toBe(2); // no conflicted copies
    }
  });

  it('renames a module or table', async () => {
    const { module } = await createModule({ title: 'M' });
    await renameEntry(module.id, { title: 'New name', subtitle: ' Sub ' });
    expect(await phone.notes.get(module.id)).toMatchObject({ title: 'New name', subtitle: 'Sub' });
  });
});

describe('online tables', () => {
  it('keeps only the link of an online Excel file, checks it, edits it and syncs it', async () => {
    const { addTables: add, createModule: make, renameEntry: rename } = await import('../src/services/moduleService');
    const { fileKind: kindOf } = await import('../src/services/documentService');
    const { module } = await make({ title: 'Budgets' });
    await expect(add(module.id, [{ title: 'Bad', link: 'javascript:alert(1)' }])).rejects.toThrow('https://');
    expect(await phone.notes.filter((n) => n.kind === 'table').count()).toBe(0);

    const [online] = await add(module.id, [
      { title: 'Budget 2027', link: 'https://example-my.sharepoint.com/:x:/g/personal/someone/cQob1h-WPFN?e=1' },
    ]);
    expect(online.link).toContain('sharepoint.com/:x:/');
    expect(kindOf(online)).toBe('sheet');
    expect(online.table.rows).toEqual([]);

    await rename(online.id, { title: 'Budget 2028', subtitle: 'Finance', link: 'docs.google.com/spreadsheets/d/abc/edit' });
    const edited = await phone.notes.get(online.id);
    expect([edited.title, edited.subtitle, edited.link]).toEqual(['Budget 2028', 'Finance', 'https://docs.google.com/spreadsheets/d/abc/edit']);
    await expect(rename(online.id, { title: 'x', link: 'nope' })).rejects.toThrow('https://');

    const laptop = createDatabase('daybook-laptop-online-tables');
    await Promise.all(laptop.tables.map((t) => t.clear()));
    const cloud = createFakeCloud();
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    expect((await laptop.notes.get(online.id)).link).toBe('https://docs.google.com/spreadsheets/d/abc/edit');
    laptop.close();
  });
});
