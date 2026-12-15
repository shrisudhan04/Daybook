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
const sheetText = (name, r, c) => readWorkbook(disk.bytes).find((s) => s.name === name).rows[r]?.[c]?.text ?? '';

beforeAll(async () => {
  ({ db } = await import('../src/db/database'));
  modules = await import('../src/services/moduleService');
  tables = await import('../src/utils/tables');
  svc = await import('../src/services/excelLinkService');
}, 60000); // loading the app's database and services can be slow while the whole suite runs at once

afterAll(() => svc?.stopExcelLinks());

describe('a file with several sheets', () => {
  it('links each chosen sheet as a table of one file, and writes changes in both into the file', async () => {
    svc.startExcelLinks();
    const { module } = await modules.createModule({ title: 'Made-up module' });
    const file = await svc.chooseExcelFile();
    const [other, points] = await svc.createLinkedTables(module.id, file, ['Other', 'Points'], { title: 'Made-up file' });
    expect([other.title, points.title]).toEqual(['Other', 'Points']);
    expect(other.excel.group).toBe(points.excel.group);
    expect([other.excel.order, points.excel.order, points.excel.label]).toEqual([0, 1, 'Made-up file']);

    // A change in each sheet's table, both written into the one file.
    let note = await db.notes.get(points.id);
    const point = note.table.columns.find((c) => c.name === 'Point');
    await modules.setCell(points.id, tables.liveRows(note.table)[0].id, point.id, 'Changed in the app');
    note = await db.notes.get(other.id);
    const row = await modules.addRow(other.id);
    await modules.setCell(other.id, row.id ?? row, note.table.columns[0].id, 'Added in the app');
    await svc.check();
    await svc.check();
    expect(sheetText('Points', 1, 1)).toBe('Changed in the app');
    expect(sheetText('Other', 1, 0)).toBe('Added in the app');
    expect(sheetText('Other', 0, 0)).toBe('Leave me');
  });
});
