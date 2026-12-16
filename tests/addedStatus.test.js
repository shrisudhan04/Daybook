import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { createNote } from '../src/services/noteService';
import { dropAddedStatus } from '../src/services/addedStatusCleanup';
import { sheetTable } from '../src/utils/sheetTable';
import { mergeTable } from '../src/utils/tables';

const cell = (text) => ({ text, kind: 'text', bold: false });
const sheet = { name: 'Made-up', rows: [[cell('Name'), cell('Url')], [cell('Made-up one'), cell('https://made-up.example')]], merges: [] };

const opts = [{ id: 'p', label: 'Pending' }, { id: 'c', label: 'Completed', done: true }];
const linked = (statusCells) =>
  createNote({
    title: 'Made-up linked',
    kind: 'table',
    extra: {
      table: {
        main: 's',
        columns: [{ id: 'n', name: 'Name', type: 'text' }, { id: 's', name: 'Status', type: 'status', options: opts }],
        rows: statusCells.map((s, i) => ({ id: `r${i}`, cells: { n: `Made-up ${i}`, ...(s ? { s } : {}) } })),
      },
      excel: { name: 'Made-up.xlsx', sheet: 'Made-up', link: { cols: { n: 0 }, rows: {} } },
    },
  });

describe('no Status column that the sheet does not have', () => {
  it('a table from a sheet has only its columns', () => {
    const found = sheetTable(sheet);
    expect(found.columns.map((c) => c.name)).toEqual(['Name', 'Url']);
    expect(found.main).toBe(null);
  });

  it('the Status Onedesk added to linked tables goes when unused, and stays when used', async () => {
    const unused = await linked(['p', 'p', null]);
    const used = await linked(['p', 'c']);
    await dropAddedStatus();
    const a = await db.notes.get(unused.id);
    expect(a.table.columns.map((c) => c.name)).toEqual(['Name']);
    expect(a.table.main).toBe(null);
    expect(a.table.rows.every((r) => !('s' in r.cells))).toBe(true);
    expect((await db.notes.get(used.id)).table.columns.map((c) => c.name)).toEqual(['Name', 'Status']);
    // An older copy (the Excel panel's, say) saved later still loses its Status column in a sync merge.
    const stale = { ...unused, updatedAt: '2999-01-01T00:00:00.000Z', table: { ...unused.table, columnsAt: unused.table.columnsAt } };
    expect(mergeTable(stale, a).table.columns.map((c) => c.name)).toEqual(['Name']);
  });
});
