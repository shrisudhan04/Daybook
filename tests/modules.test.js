import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, db as phone } from '../src/db/database';
import { syncOnce } from '../src/sync/engine';
import { exportBackup, importBackup } from '../src/services/backupService';
import { softDeleteNote } from '../src/services/noteService';
import {
  addRow, addTables, bringBackRow, createModule, lostByColumns, moveRow, purgeEntry, removeRow, renameEntry, restoreEntry, setCell, setColumns, setSection,
} from '../src/services/moduleService';
import { sheetTable, tableFromSheet } from '../src/utils/sheetTable';
import { cellText, isSection, liveRows, mainColumn, newColumn, newOption, optionsFrom, parseDay, progress, visibleRows } from '../src/utils/tables';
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

describe('tables made by hand', () => {
  const start = async () => {
    const { module, tables } = await createModule({ title: ' Garden ', subtitle: 'Spring', tables: [{ title: 'Jobs' }] });
    return { module, id: tables[0].id, get: async () => (await phone.notes.get(tables[0].id)).table };
  };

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

  it('reads dates written in the usual ways', () => {
    expect(['2026-12-14', '14 Dec 2026', '14-Dec-26', '14/12/2026', '31/2/2026', 'soon'].map(parseDay)).toEqual([
      '2026-12-14', '2026-12-14', '2026-12-14', '2026-12-14', null, null,
    ]);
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
