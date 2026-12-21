import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { moveColumn } from '../src/hooks/useColumnDrag';
import { createModule, setColumns } from '../src/services/moduleService';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';

const cols = ['A', 'B', 'C', 'D'].map((n) => ({ id: n, name: n }));
const order = (list) => list.map((c) => c.id).join('');

describe('dragging a column heading', () => {
  it('puts the column before or after the heading it is dropped on', () => {
    expect(order(moveColumn(cols, 'A', 'C', true))).toBe('BCAD');
    expect(order(moveColumn(cols, 'A', 'C', false))).toBe('BACD');
    expect(order(moveColumn(cols, 'D', 'A', false))).toBe('DABC');
    expect(order(moveColumn(cols, 'B', 'D', true))).toBe('ACDB');
  });

  it('dropped where it already is, nothing changes', () => {
    expect(moveColumn(cols, 'B', 'A', true)).toBe(cols);
    expect(moveColumn(cols, 'B', 'C', false)).toBe(cols);
    expect(moveColumn(cols, 'B', 'gone', false)).toBe(cols);
  });

  it('cells and formulas follow the moved column', async () => {
    const [price, total] = [newColumn('Price', 'number'), newColumn('Total', 'text')];
    const { tables } = await createModule({ title: 'M', tables: [{ title: 'T', table: buildTable([price, total], [{ cells: { [price.id]: '5', [total.id]: '=A1*2' } }]) }] });
    const t = tables[0];
    await setColumns(t.id, moveColumn(t.table.columns, total.id, price.id, false), t.table.main);
    const now = (await db.notes.get(t.id)).table;
    expect(now.columns.map((c) => c.name)).toEqual(['Total', 'Price']);
    const row = liveRows(now)[0];
    expect(row.cells[price.id]).toBe('5');
    expect(row.cells[total.id]).toBe('=B1*2'); // still points at Price
  });
});
