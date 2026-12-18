import { describe, expect, it } from 'vitest';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';
import { addColumns, clearCells, copyText, deleteColumns, deleteRows, parseClipboard, pasteGrid, restoreTable, shiftDown, shiftLeft, shiftRight, shiftUp } from '../src/utils/tableEdits';

const NOW = '2026-12-18T12:00:00.000Z';
function make() {
  const a = newColumn('A');
  const b = newColumn('B');
  const s = newColumn('Status', 'status');
  const table = buildTable([a, b, s], [1, 2, 3, 4].map((n) => ({ cells: { [a.id]: `a${n}`, [b.id]: `b${n}`, [s.id]: s.options[0].id } })), undefined, '2026-01-01T00:00:00.000Z');
  const ids = liveRows(table).map((r) => r.id);
  return { table, a: a.id, b: b.id, s: s.id, ids };
}
const col = (table, colId) => liveRows(table).map((r) => r.cells[colId]);

describe('Excel actions on a table', () => {
  it('clears cells', () => {
    const { table, a, ids } = make();
    const t = clearCells(table, { rows: [ids[1]], cols: [a] }, NOW);
    expect(col(t, a)).toEqual(['a1', undefined, 'a3', 'a4']);
    expect(t.rows[1].updatedAt).toBe(NOW);
    expect(t.rows[0].updatedAt).not.toBe(NOW);
  });
  it('shifts cells up and down in the selected columns only', () => {
    const { table, a, b, ids } = make();
    const up = shiftUp(table, { rows: [ids[1]], cols: [a] }, ids, NOW);
    expect(col(up, a)).toEqual(['a1', 'a3', 'a4', undefined]);
    expect(col(up, b)).toEqual(['b1', 'b2', 'b3', 'b4']);
    const down = shiftDown(table, { rows: [ids[1]], cols: [a] }, ids, NOW);
    expect(col(down, a)).toEqual(['a1', undefined, 'a2', 'a3', 'a4']);
    expect(liveRows(down)).toHaveLength(5);
  });
  it('shifts cells left and right in the selected rows', () => {
    const { table, a, b, s, ids } = make();
    const left = shiftLeft(table, { rows: [ids[0]], cols: [a] }, NOW);
    expect(liveRows(left)[0].cells[a]).toBe('b1');
    expect(liveRows(left)[0].cells[b]).toBe('Pending'); // a status moved into a text column keeps its name
    expect(liveRows(left)[0].cells[s]).toBeUndefined();
    const right = shiftRight(table, { rows: [ids[0]], cols: [a] }, NOW);
    expect(right.columns).toHaveLength(4);
    expect(liveRows(right)[0].cells[a]).toBeUndefined();
    expect(liveRows(right)[0].cells[b]).toBe('a1');
  });
  it('deletes rows and columns, adds columns', () => {
    const { table, a, ids } = make();
    expect(liveRows(deleteRows(table, [ids[0], ids[2]], NOW)).map((r) => r.cells[a])).toEqual(['a2', 'a4']);
    const noA = deleteColumns(table, [a], NOW);
    expect(noA.columns.map((c) => c.name)).toEqual(['B', 'Status']);
    expect(() => deleteColumns(table, table.columns.map((c) => c.id), NOW)).toThrow();
    expect(addColumns(table, 1, 2, NOW).table.columns.map((c) => c.name)).toEqual(['A', 'Column 4', 'Column 5', 'B', 'Status']);
  });
  it('copies as Excel text and pastes it back, adding rows when needed', () => {
    const { table, a, s, ids } = make();
    const text = copyText(table, { rows: ids.slice(0, 2), cols: [a, s] });
    expect(text).toBe('a1\tPending\na2\tPending');
    expect(parseClipboard('x\t"y\tz"\n"multi\nline"\t\r\n')).toEqual([['x', 'y\tz'], ['multi\nline', '']]);
    const { table: t, skipped } = pasteGrid(table, [['n1', 'x', 'In progress'], ['n2', 'x', 'Nope'], ['n3'], ['n4'], ['n5']], ids[1], a, ids, NOW);
    expect(col(t, a)).toEqual(['a1', 'n1', 'n2', 'n3', 'n4', 'n5']);
    expect(skipped).toBe(1);
    expect(liveRows(t)[1].cells[s]).not.toBe(liveRows(table)[1].cells[s]);
  });
  it('undoes by putting the table back', () => {
    const { table, a, ids } = make();
    const changed = deleteColumns(deleteRows(table, [ids[0]], NOW), [a], NOW);
    const back = restoreTable(changed, table, NOW);
    expect(col(back, a)).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(back.columns).toHaveLength(3);
    expect(back.rows[0].updatedAt).toBe(NOW);
  });
});
