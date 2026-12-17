// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASIC_ROWS, makeWorkbook } from './excelFixture';
import { readWorkbook } from '../src/utils/xlsx';
import { patchWorkbook } from '../src/utils/xlsxPatch';

// A stand-in for the Windows app's file bridge, holding one made-up file in memory.
const disk = { bytes: makeWorkbook(BASIC_ROWS), mtime: '2026-12-15T10:00:00.000Z', writes: 0, busy: false };
const touch = () => (disk.mtime = new Date(Date.parse(disk.mtime) + 60000).toISOString());
globalThis.window = {
  daybookDesktop: {
    excel: {
      pick: async () => ({ path: 'C:/OneDrive/Points.xlsx', name: 'Points.xlsx', bytes: disk.bytes, mtime: disk.mtime }),
      stat: async () => ({ mtime: disk.mtime }),
      read: async () => ({ bytes: disk.bytes, mtime: disk.mtime }),
      write: async (_p, bytes, mtime) => {
        if (disk.busy) return { error: 'busy' };
        if (mtime !== disk.mtime) return { error: 'changed' };
        disk.bytes = bytes;
        disk.writes += 1;
        return { mtime: touch() };
      },
      watch: async () => true,
      onChanged: () => () => {},
      backups: async () => null,
    },
  },
};

let svc;
let db;
let modules;
let tables;
let linkedId;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sheetText = (r, c) => readWorkbook(disk.bytes).find((s) => s.name === 'Points').rows[r]?.[c]?.text ?? '';

beforeAll(async () => {
  ({ db } = await import('../src/db/database'));
  modules = await import('../src/services/moduleService');
  tables = await import('../src/utils/tables');
  svc = await import('../src/services/excelLinkService');
}, 60000); // loading the app's database and services can be slow while the whole suite runs at once

afterAll(() => svc?.stopExcelLinks());

describe('the Windows app keeping a table and its Excel file matched', () => {
  it('links, then carries changes both ways, and waits while the file is busy', async () => {
    svc.startExcelLinks();
    const { module } = await modules.createModule({ title: 'Made-up module' });
    const file = await svc.chooseExcelFile();
    expect(file.sheets.map((s) => s.name)).toEqual(['Other', 'Points']);
    const entry = await svc.createLinkedTable(module.id, file, 'Points', { title: 'Points' });
    linkedId = entry.id;
    expect(entry.excel).toMatchObject({ name: 'Points.xlsx', sheet: 'Points' });
    await wait(1200);
    expect(disk.writes).toBe(0);

    // Changed in the app (as on the phone, synced here): written into the file.
    let note = await db.notes.get(entry.id);
    const status = note.table.columns.find((c) => c.name === 'Status');
    const first = tables.liveRows(note.table)[0];
    await modules.setCell(entry.id, first.id, status.id, status.options.find((o) => o.label === 'Completed').id);
    await svc.check();
    expect(sheetText(1, 2)).toBe('Completed');
    expect(disk.writes).toBe(1);

    // Changed in Excel online, arrived through OneDrive: shown in the table.
    disk.bytes = patchWorkbook(disk.bytes, 'Points', [{ r: 2, c: 1, text: 'Second point, edited online' }]).bytes;
    touch();
    await svc.check();
    note = await db.notes.get(entry.id);
    const point = note.table.columns.find((c) => c.name === 'Point');
    expect(tables.liveRows(note.table).map((r) => r.cells[point.id])).toEqual(['First point', 'Second point, edited online']);
    expect(note.excel.syncedAt).toBeTruthy();

    // Open in Excel on the PC: the change waits, and goes in once it can.
    disk.busy = true;
    await modules.setCell(entry.id, first.id, point.id, 'First point, from the app');
    await svc.check();
    note = await db.notes.get(entry.id);
    expect(note.excel.problem).toMatch(/open in Excel/);
    expect(sheetText(1, 1)).toBe('First point');
    disk.busy = false;
    await svc.check();
    expect(sheetText(1, 1)).toBe('First point, from the app');
    expect((await db.notes.get(entry.id)).excel.problem).toBeNull();

    // Nothing left to do.
    const writes = disk.writes;
    await svc.check();
    expect(disk.writes).toBe(writes);
  });

  it('adds a sheet made in Onedesk to the file, then carries its rows, and opens the file', async () => {
    const { addSheetTab } = await import('../src/services/newSheet');
    const made = await addSheetTab(linkedId, 'Made-up extra', { sameColumns: false });
    expect(made.excel).toMatchObject({ sheet: 'Made-up extra', newSheet: true });
    await svc.check();
    await wait(700);
    await svc.check();
    const sheetOf = () => readWorkbook(disk.bytes).find((s) => s.name === 'Made-up extra');
    expect(sheetOf().rows[0].map((c) => c?.text)).toEqual(['Item', 'Status', 'Remarks']);
    expect((await db.notes.get(made.id)).excel.newSheet).toBe(false);
    // The other sheets are still there, and the new tab isn't taken for a sheet added in Excel.
    expect(readWorkbook(disk.bytes).map((s) => s.name)).toEqual(['Other', 'Points', 'Made-up extra']);
    const row = await modules.addRow(made.id);
    await modules.setCell(made.id, row.id, made.table.columns[0].id, 'Made-up new row');
    await svc.check();
    await wait(700);
    await svc.check();
    expect(sheetOf().rows[1]?.[0]?.text).toBe('Made-up new row');
    const inModule = await db.notes.filter((n) => n.kind === 'table' && n.moduleId === made.moduleId && !n.deletedAt).toArray();
    expect(inModule.filter((t) => t.excel?.sheet === 'Made-up extra')).toHaveLength(1);
    expect(await svc.linkedPath(made.id)).toBe('C:/OneDrive/Points.xlsx');
  });
});
