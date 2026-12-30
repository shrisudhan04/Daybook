// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { BASIC_ROWS, makeWorkbook } from './excelFixture';

// A stand-in for the Windows app's file bridge, holding one made-up file in memory.
const disk = { bytes: makeWorkbook(BASIC_ROWS), mtime: '2026-12-16T10:00:00.000Z' };
const touch = () => (disk.mtime = new Date(Date.parse(disk.mtime) + 60000).toISOString());
globalThis.window = {
  daybookDesktop: {
    excel: {
      pick: async () => ({ path: 'C:/OneDrive/Made-up.xlsx', name: 'Made-up.xlsx', bytes: disk.bytes, mtime: disk.mtime }),
      stat: async () => ({ mtime: disk.mtime }),
      read: async () => ({ bytes: disk.bytes, mtime: disk.mtime }),
      write: async (_p, bytes, mtime) => {
        if (mtime !== disk.mtime) return { error: 'changed' };
        disk.bytes = bytes;
        return { mtime: touch() };
      },
      watch: async () => true,
      onChanged: () => () => {},
      backups: async () => null,
    },
  },
};

/** Adds a sheet to the made-up workbook, as if it was added in Excel. */
function addSheet(bytes, name, n) {
  const files = unzipSync(bytes);
  const edit = (path, fn) => (files[path] = strToU8(fn(strFromU8(files[path]))));
  edit('xl/workbook.xml', (x) => x.replace('</sheets>', `<sheet name="${name}" sheetId="${n}" r:id="rId${n + 10}"/></sheets>`));
  edit('xl/_rels/workbook.xml.rels', (x) =>
    x.replace(
      '</Relationships>',
      `<Relationship Id="rId${n + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/></Relationships>`,
    ),
  );
  edit('[Content_Types].xml', (x) =>
    x.replace('</Types>', `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
  );
  const cell = (ref, text) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
  files[`xl/worksheets/sheet${n}.xml`] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">${cell('A1', 'Item')}${cell('B1', 'Owner')}</row><row r="2">${cell('A2', `Made-up ${name} item`)}${cell('B2', 'Someone')}</row></sheetData></worksheet>`,
  );
  return zipSync(files);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let svc;
let db;
let modules;
const group = async (gid) =>
  (await db.notes.filter((n) => n.kind === 'table' && n.excel?.group === gid && !n.deletedAt).toArray()).sort((a, b) => a.excel.order - b.excel.order);

beforeAll(async () => {
  ({ db } = await import('../src/db/database'));
  modules = await import('../src/services/moduleService');
  svc = await import('../src/services/excelLinkService');
  await import('../src/services/excelPictures'); // loaded when first needed; not part of what is timed here
}, 60000);

afterAll(() => svc?.stopExcelLinks());

describe('a sheet added to a linked Excel file', () => {
  it('shows up as a new tab; sheets left out when linking, or deleted in the app, stay out', async () => {
    svc.startExcelLinks();
    const { module } = await modules.createModule({ title: 'Made-up module' });
    const file = await svc.chooseExcelFile();
    const [entry] = await svc.createLinkedTables(module.id, file, ['Points'], { title: 'Made-up points' });
    const gid = entry.excel.group;
    await wait(1200);
    await svc.check();
    expect((await group(gid)).map((t) => t.excel.sheet)).toEqual(['Points']);

    // A sheet is added in Excel and the file syncs: it becomes a tab beside Points; "Other" (left out) does not.
    disk.bytes = addSheet(disk.bytes, 'Extra', 3);
    touch();
    await svc.check();
    await wait(1200);
    let tabs = await group(gid);
    expect(tabs.map((t) => t.excel.sheet)).toEqual(['Points', 'Extra']);
    expect(tabs[1].title).toBe('Extra');
    expect(tabs[1].table.rows.length).toBe(1);
    expect(tabs[1].moduleId).toBe(module.id);

    // Checking again adds nothing more.
    touch();
    await Promise.all([svc.check(), svc.check()]);
    expect((await group(gid)).length).toBe(2);

    // The new tab is deleted in the app: it stays out, while a later sheet still comes in.
    await db.notes.update(tabs[1].id, { deletedAt: new Date().toISOString() });
    await wait(1200);
    disk.bytes = addSheet(disk.bytes, 'Later', 4);
    touch();
    await svc.check();
    tabs = await group(gid);
    expect(tabs.map((t) => t.excel.sheet)).toEqual(['Points', 'Later']);
  });
});
