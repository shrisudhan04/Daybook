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

describe('fill handle', () => {
  it('continues numbers, dates and numbered texts like Excel', async () => {
    const { seriesOf } = await import('../src/utils/tableEdits');
    expect([0, 1, 2].map(seriesOf(['9'], 'number', 'auto'))).toEqual(['9', '9', '9']);
    expect([1, 2].map(seriesOf(['9'], 'number', 'series'))).toEqual(['10', '11']);
    expect([2, 3].map(seriesOf(['2', '4'], 'number', 'auto'))).toEqual(['6', '8']);
    expect([1, -1].map(seriesOf(['2026-12-30'], 'date', 'auto'))).toEqual(['2026-12-31', '2026-12-29']);
    expect([1, 2].map(seriesOf(['Stage 6'], 'text', 'auto'))).toEqual(['Stage 7', 'Stage 8']);
    expect([1, 2].map(seriesOf(['Item 01'], 'text', 'auto'))).toEqual(['Item 02', 'Item 03']);
    expect([1, 2, 3].map(seriesOf(['a', 'b'], 'text', 'auto'))).toEqual(['b', 'a', 'b']);
    expect([1].map(seriesOf(['Stage 6'], 'text', 'copy'))).toEqual(['Stage 6']);
  });
  it('fills down, up and across, with or without formatting', async () => {
    const { fillCells } = await import('../src/utils/tableEdits');
    const { table, a, b, ids } = make();
    const styled = { ...table, rows: table.rows.map((r) => (r.id === ids[0] ? { ...r, styles: { [a]: { b: true } } } : r)) };
    const down = fillCells(styled, { rows: [ids[0]], cols: [a] }, { rows: ids.slice(1), cols: [a] }, 'down', 'auto', NOW);
    expect(col(down, a)).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(liveRows(down)[3].styles[a]).toEqual({ b: true });
    const copy = fillCells(styled, { rows: [ids[0]], cols: [a] }, { rows: ids.slice(1, 3), cols: [a] }, 'down', 'copy', NOW);
    expect(col(copy, a)).toEqual(['a1', 'a1', 'a1', 'a4']);
    const formats = fillCells(styled, { rows: [ids[0]], cols: [a] }, { rows: [ids[1]], cols: [a] }, 'down', 'formats', NOW);
    expect(col(formats, a)[1]).toBe('a2');
    expect(liveRows(formats)[1].styles[a]).toEqual({ b: true });
    const values = fillCells(styled, { rows: [ids[0]], cols: [a] }, { rows: [ids[1]], cols: [a] }, 'down', 'values', NOW);
    expect(liveRows(values)[1].styles).toBeUndefined();
    const up = fillCells(table, { rows: [ids[3]], cols: [a] }, { rows: ids.slice(0, 3), cols: [a] }, 'up', 'series', NOW);
    expect(col(up, a)).toEqual(['a1', 'a2', 'a3', 'a4']);
    const across = fillCells(table, { rows: [ids[0]], cols: [a] }, { rows: [ids[0]], cols: [b] }, 'right', 'copy', NOW);
    expect(liveRows(across)[0].cells[b]).toBe('a1');
  });
});

import { headingsToRows, mergeCells, mergeLayout, rowsToHeadings, unmergeCells } from '../src/utils/tableEdits';

describe('headings from rows and merged cells', () => {
  const base = () => ({
    columns: [
      { id: 'a', name: 'A', type: 'text' },
      { id: 'b', name: 'B', type: 'text' },
      { id: 'c', name: 'C', type: 'text' },
    ],
    rows: [
      { id: 'r1', order: 1, cells: { a: 'Eligibility and business rules' } },
      { id: 'r2', order: 2, cells: { a: '1', b: 'x', c: 'y' } },
      { id: 'r3', order: 3, cells: { a: '2', b: 'z' } },
    ],
  });

  it('turns a row into a heading and back, keeping its cells', () => {
    const t = rowsToHeadings(base(), ['r1', 'r2'], 'now');
    expect(t.rows[0].section).toBe('Eligibility and business rules');
    expect(t.rows[1].section).toBe('1');
    const back = headingsToRows(t, ['r1', 'r2'], 'now');
    expect(back.rows[1].cells).toEqual({ a: '1', b: 'x', c: 'y' });
    expect(back.rows[1].section).toBeUndefined();
  });

  it('merges a block of cells and lays it out, and unmerges it', () => {
    const t = mergeCells(base(), { rows: ['r2', 'r3'], cols: ['b', 'c'] }, 'now');
    expect(t.rows[1].merge).toEqual({ b: { rows: ['r2', 'r3'], cols: ['b', 'c'] } });
    const layout = mergeLayout(t.rows, t.columns);
    expect(layout.get('1:1')).toEqual({ rowSpan: 2, colSpan: 2 });
    expect(layout.get('1:2')).toBe('covered');
    expect(layout.get('2:1')).toBe('covered');
    expect(layout.get('2:2')).toBe('covered');
    expect(layout.has('2:0')).toBe(false);
    // Shown without r3 (filtered): only the columns stay merged.
    expect(mergeLayout([t.rows[0], t.rows[1]], t.columns).get('1:1')).toEqual({ rowSpan: 1, colSpan: 2 });
    const back = unmergeCells(t, { rows: ['r3'], cols: ['c'] }, 'now');
    expect(back.rows[1].merge).toBeUndefined();
  });

  it('does not merge a single cell', () => {
    const t = base();
    expect(mergeCells(t, { rows: ['r2'], cols: ['b'] }, 'now')).toBe(t);
  });
});
