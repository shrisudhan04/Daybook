// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// A made-up workbook, answering Excel's add-in API (Office.js) the way the Onedesk panel uses it.
const book = {
  settings: {},
  saved: 0,
  writes: [],
  sheets: [
    { name: 'Points', visibility: 'Visible', rows: [['Item', 'Owner', 'Total'], ['Made-up point one', 'Asha', '=1+1'], ['Made-up point two', 'Ben', '=2+2']] },
    { name: 'Hidden', visibility: 'Hidden', rows: [['A', 'B'], ['x', 'y']] },
  ],
  onChanged: [],
};
const letters = (n) => (n < 26 ? String.fromCharCode(65 + n) : letters(Math.floor(n / 26) - 1) + letters(n % 26));
const colOf = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const shown = (v) => (typeof v === 'string' && /^=[\d+*/ -]+$/.test(v) ? eval(v.slice(1)) : v); // eslint-disable-line no-eval
const changeInExcel = (fn) => {
  fn();
  book.onChanged.forEach((h) => h({}));
};

function sheetObject(sheet) {
  if (!sheet) return { isNullObject: true };
  return {
    isNullObject: false,
    getUsedRangeOrNullObject() {
      const width = Math.max(...sheet.rows.map((r) => r.length));
      const grid = sheet.rows.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? ''));
      return {
        isNullObject: false,
        load() {},
        address: `${sheet.name}!A1:${letters(width - 1)}${grid.length}`,
        values: grid.map((r) => r.map(shown)),
        formulas: grid,
        numberFormat: grid.map((r) => r.map(() => 'General')),
      };
    },
    freezePanes: { freezeRows: (n) => (sheet.frozen = n) },
    getRange(address) {
      const [, l, t] = /^([A-Z]+)(\d+)/.exec(address);
      return {
        format: { font: {} },
        // Onedesk writes a range's formulas (plain values among them), as Excel takes both that way.
        set values(values) {
          this.formulas = values;
        },
        set formulas(values) {
          book.writes.push(address);
          values.forEach((line, i) =>
            line.forEach((v, j) => {
              const row = (sheet.rows[Number(t) - 1 + i] ||= []);
              row[colOf(l) + j] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
            }),
          );
        },
      };
    },
  };
}

globalThis.window = {
  Office: {
    HostType: { Excel: 'Excel' },
    AsyncResultStatus: { Succeeded: 'succeeded' },
    onReady: async () => ({ host: 'Excel' }),
    context: {
      document: {
        url: 'https://made-up.sharepoint.com/Made-up%20plan.xlsx',
        settings: {
          get: (k) => book.settings[k],
          set: (k, v) => (book.settings[k] = v),
          saveAsync: (cb) => {
            book.saved += 1;
            cb({ status: 'succeeded' });
          },
        },
      },
    },
  },
  Excel: {
    run: async (fn) =>
      fn({
        sync: async () => {},
        workbook: {
          worksheets: {
            load() {},
            get items() {
              return book.sheets.map((s, i) => ({ name: s.name, visibility: s.visibility, position: i }));
            },
            getItemOrNullObject: (name) => sheetObject(book.sheets.find((s) => s.name === name)),
            add: (name) => {
              const sheet = { name, visibility: 'Visible', rows: [] };
              book.sheets.push(sheet);
              book.onChanged.forEach((h) => h({}));
              return sheetObject(sheet);
            },
            onChanged: { add: (h) => book.onChanged.push(h) },
            onAdded: { add: (h) => book.onChanged.push(h) },
          },
        },
      }),
  },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let wb;
let db;
let modules;
let notes;
let links;
const cellOf = (table, rowText, columnName) => {
  const col = table.columns.find((c) => c.name === columnName);
  return table.rows.find((r) => !r.deletedAt && r.cells?.[table.columns[0].id] === rowText)?.cells?.[col.id];
};

beforeAll(async () => {
  ({ db } = await import('../src/db/database'));
  modules = await import('../src/services/moduleService');
  notes = await import('../src/services/noteService');
  links = await import('../src/services/sheetLinks');
  wb = await import('../src/addin/excelWorkbook');
}, 60000);

afterAll(() => wb?.workbookLinks.stop());

describe('the Onedesk panel in Excel', () => {
  let id;

  it('links the visible sheets and keeps the link inside the workbook', async () => {
    expect(await wb.inExcel()).toBe(true);
    expect(wb.workbookName()).toBe('Made-up plan.xlsx');
    const sheets = await links.sheetsOf(wb.workbookSource);
    expect(sheets.map((s) => [s.name, s.hidden])).toEqual([['Points', false], ['Hidden', true]]);
    const { module } = await modules.createModule({ title: 'Made-up module' });
    const workbook = await wb.ensureWorkbookId();
    expect(book.saved).toBe(1);
    expect(book.settings['Office.AutoShowTaskpaneWithDocument']).toBe(true);
    const [entry] = await links.createSheetTables(module.id, { name: wb.workbookName(), sheets }, ['Points'], {}, { addin: { workbook } });
    ({ id } = entry);
    expect(wb.isThisWorkbook(entry)).toBe(true);
    await wb.workbookSource.watch(() => wb.workbookLinks.soon(50));
    wb.workbookLinks.start();
    await wait(1200);
    await wb.workbookLinks.check();
    expect(book.writes).toEqual([]);
  });

  it('takes changes made in Excel', async () => {
    changeInExcel(() => (book.sheets[0].rows[2][1] = 'Chitra'));
    await wait(300);
    await wb.workbookLinks.check();
    expect(cellOf((await db.notes.get(id)).table, 'Made-up point two', 'Owner')).toBe('Chitra');
  });

  it('writes changes made in Onedesk into the workbook, formulas as real formulas', async () => {
    const note = await db.notes.get(id);
    const [item, owner, total] = ['Item', 'Owner', 'Total'].map((n) => note.table.columns.find((c) => c.name === n));
    const now = new Date().toISOString();
    const rows = note.table.rows.map((r) =>
      r.cells[item.id] === 'Made-up point one' ? { ...r, cells: { ...r.cells, [owner.id]: 'Dev', [total.id]: '7' }, updatedAt: now } : r,
    );
    // C1 is the table's first Total: C2 in the sheet, below the headings. "=not a formula" can't be one: it goes as text.
    rows.push({ id: 'made-up-row', order: rows.length, cells: { [item.id]: 'Made-up point three', [owner.id]: '=not a formula', [total.id]: '=C1+1' }, updatedAt: now });
    await notes.updateNote(id, { table: { ...note.table, rows } });
    book.writes = [];
    await wait(1200);
    await wb.workbookLinks.check();
    expect(book.sheets[0].rows[1]).toEqual(['Made-up point one', 'Dev', 7]); // typed over its =1+1
    expect(book.sheets[0].rows[3]).toEqual(['Made-up point three', '=not a formula', '=C2+1']);
    expect(book.writes).toEqual(['B2:C2', 'A4:C4']);
    book.writes = [];
    await wb.workbookLinks.check();
    expect(book.writes).toEqual([]);
  });

  it('reads the sheet again each time the panel opens, for changes made while it was closed', async () => {
    const before = (await wb.workbookSource.version()).tag;
    vi.resetModules();
    const again = await import('../src/addin/excelWorkbook');
    await again.workbookSource.watch(() => {});
    expect((await again.workbookSource.version()).tag).not.toBe(before);
  });

  it('adds a sheet made in Onedesk to the workbook, then carries its rows', async () => {
    const { addSheetTab, newSheetProblem } = await import('../src/services/newSheet');
    const first = await db.notes.get(id);
    expect(await newSheetProblem(first, 'points')).toMatch(/already has a sheet/);
    const made = await addSheetTab(id, 'Made-up extra', { sameColumns: true });
    expect(made.excel).toMatchObject({ sheet: 'Made-up extra', newSheet: true, group: (await db.notes.get(id)).excel.group });
    expect(made.table.columns.map((c) => c.name)).toEqual(first.table.columns.map((c) => c.name));
    expect(made.table.rows).toEqual([]);
    await wb.workbookLinks.check();
    const sheet = book.sheets.find((x) => x.name === 'Made-up extra');
    expect(sheet.rows[0]).toEqual(first.table.columns.map((c) => c.name));
    expect(sheet.frozen).toBe(1);
    expect((await db.notes.get(made.id)).excel.newSheet).toBe(false);
    // A row added in Onedesk goes into the new sheet.
    const rowId = await modules.addRow(made.id);
    await modules.setCell(made.id, typeof rowId === 'string' ? rowId : rowId.id, made.table.columns[0].id, 'Made-up new row');
    await wb.workbookLinks.check();
    await wb.workbookLinks.check();
    expect(sheet.rows[1]?.[0]).toBe('Made-up new row');
  });

  it('says when the workbook was never saved, and its tables take its name once it is', async () => {
    const doc = window.Office.context.document;
    const url = doc.url;
    doc.url = '';
    expect(wb.savedName()).toBe(null);
    expect(wb.workbookName()).toBe(wb.UNSAVED_NAME);
    const { module } = await modules.createModule({ title: 'Made-up unsaved module' });
    const sheets = await links.sheetsOf(wb.workbookSource);
    const [entry] = await links.createSheetTables(module.id, { name: wb.workbookName(), sheets }, ['Points'], {}, { addin: { workbook: 'made-up-unsaved' } });
    expect(entry.title).toBe('Points'); // one sheet without a typed title keeps the sheet's name
    await notes.updateNote(entry.id, { title: 'Unsaved workbook' });
    doc.url = 'https://made-up.sharepoint.com/Budget%202027.xlsx';
    await wb.followSavedName([await db.notes.get(entry.id)]);
    const after = await db.notes.get(entry.id);
    expect(after.excel).toMatchObject({ name: 'Budget 2027.xlsx', label: 'Budget 2027' });
    expect(after.title).toBe('Budget 2027');
    doc.url = url;
  });

  it('leaves tables of other workbooks alone', async () => {
    const other = await db.notes.get(id);
    const copy = { ...other, id: 'made-up-other', excel: { ...other.excel, addin: { workbook: 'another-workbook' } } };
    expect(wb.isThisWorkbook(copy)).toBe(false);
  });

  it('says when a linked sheet is gone', async () => {
    changeInExcel(() => (book.sheets[0].name = 'Renamed'));
    await wait(300);
    await wb.workbookLinks.check();
    expect((await db.notes.get(id)).excel.problem).toBe('The sheet "Points" isn\'t in the workbook any more.');
  });
});
