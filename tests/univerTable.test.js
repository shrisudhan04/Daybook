import { describe, expect, it } from 'vitest';
import { buildTable, newColumn } from '../src/utils/tables';
import { SHEET_VERSION, tableFromSheet, tableStamp, workbookFor } from '../src/utils/univerTable';

const make = () => {
  const item = newColumn('Item');
  const status = newColumn('Status', 'status');
  const due = newColumn('Due', 'date');
  const table = buildTable([item, status, due], [
    { cells: { [item.id]: 'Templates', [status.id]: status.options[0].id, [due.id]: '2026-12-18' } },
    { section: 'Phase 2' },
    { cells: { [item.id]: 'Arab list' } },
  ]);
  return { entry: { id: 't1', title: 'Tasks', table }, item, status, due };
};
const sheetOf = (book) => book.sheets[book.sheetOrder[0]];

describe('Onedesk table as a sheet', () => {
  it('goes to a sheet and back unchanged', () => {
    const { entry } = make();
    const sheet = sheetOf(workbookFor(entry));
    const { table, ids } = tableFromSheet(entry.table, sheet);
    expect(tableStamp(table)).toBe(tableStamp(entry.table));
    expect(ids.rows.size + ids.columns.size).toBe(0);
  });

  it('shows statuses by name and dates as dates, with a header row and a merged heading', () => {
    const { entry } = make();
    const sheet = sheetOf(workbookFor(entry));
    expect(sheet.cellData[0][0].v).toBe('Item');
    expect(sheet.cellData[1][1].v).toBe('Pending');
    expect(sheet.cellData[1][2].t).toBe(2);
    expect(sheet.mergeData).toHaveLength(1);
    expect(sheet.rowData[2].custom.section).toBe(true);
  });

  it('reads edits back: changed cell, new status, new row, deleted row, new column', () => {
    const { entry, item, status } = make();
    const sheet = sheetOf(workbookFor(entry));
    sheet.cellData[1][0] = { v: 'Templates (done)' };
    sheet.cellData[1][1] = { v: 'Blocked' };
    delete sheet.cellData[3];
    delete sheet.rowData[3];
    sheet.cellData[5] = { 0: { v: 'New one' } };
    sheet.cellData[0][3] = { v: 'Owner' };
    const { table, ids } = tableFromSheet(entry.table, sheet, '2026-12-18T10:00:00.000Z');
    const live = table.rows.filter((r) => !r.deletedAt);
    expect(live).toHaveLength(3);
    expect(live[0].cells[item.id]).toBe('Templates (done)');
    const blocked = table.columns.find((c) => c.id === status.id).options.find((o) => o.label === 'Blocked');
    expect(live[0].cells[status.id]).toBe(blocked.id);
    expect(table.rows.find((r) => r.deletedAt).cells[item.id]).toBe('Arab list');
    expect(ids.rows.get(5)).toBe(live[2].id);
    expect(table.columns.map((c) => c.name)).toEqual(['Item', 'Status', 'Due', 'Owner']);
  });

  it('keeps a saved sheet when it still matches, and keeps cell formatting when the table changed elsewhere', () => {
    const { entry, item } = make();
    const book = workbookFor(entry);
    sheetOf(book).cellData[1][0].s = { bl: 1 };
    sheetOf(book).cellData[3][0].f = '=UPPER("x")';
    const saved = { ...entry, sheet: { version: SHEET_VERSION, stamp: tableStamp(entry.table), snapshot: book } };
    expect(sheetOf(workbookFor(saved)).cellData[1][0].s).toEqual({ bl: 1 });
    // Another device changed a cell: rebuilt from the table, the bold and the formula stay on their cells.
    const changed = structuredClone(saved);
    changed.table.rows[0].cells[item.id] = 'Changed elsewhere';
    const rebuilt = sheetOf(workbookFor(changed));
    expect(rebuilt.cellData[1][0].v).toBe('Changed elsewhere');
    expect(rebuilt.cellData[1][0].s).toMatchObject({ bl: 1 });
    expect(rebuilt.cellData[3][0].f).toBe('=UPPER("x")');
  });
});
