import { describe, expect, it } from 'vitest';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';
import { allHave, clearStyles, cssFor, fillRows, formatShown, pasteStyle, styleCells, styleOf } from '../src/utils/cellStyle';

const NOW = '2026-12-18T12:00:00.000Z';
function make() {
  const a = newColumn('A');
  const b = newColumn('B');
  const table = buildTable([a, b], [1, 2].map((n) => ({ cells: { [a.id]: `a${n}`, [b.id]: String(n * 1.5) } })), undefined, '2026-01-01T00:00:00.000Z');
  return { table, a: a.id, b: b.id, ids: liveRows(table).map((r) => r.id) };
}

describe('cell styles', () => {
  it('sets and removes style keys on the selection only', () => {
    const { table, a, b, ids } = make();
    const t = styleCells(table, { rows: [ids[0]], cols: [a, b] }, { b: true, color: 'red' }, NOW);
    expect(styleOf(liveRows(t)[0], a)).toEqual({ b: true, color: 'red' });
    expect(liveRows(t)[1].styles).toBeUndefined();
    expect(liveRows(t)[0].updatedAt).toBe(NOW);
    expect(allHave(t, { rows: [ids[0]], cols: [a, b] }, 'b')).toBe(true);
    const off = styleCells(t, { rows: [ids[0]], cols: [a] }, { b: false, color: null }, NOW);
    expect(styleOf(liveRows(off)[0], a)).toEqual({});
    expect(styleOf(liveRows(off)[0], b)).toEqual({ b: true, color: 'red' });
  });
  it('paints, clears and colours rows', () => {
    const { table, a, b, ids } = make();
    const t = pasteStyle(styleCells(table, { rows: [ids[0]], cols: [a] }, { i: true }, NOW), { rows: ids, cols: [b] }, { u: true, fill: 'yellow' }, NOW);
    expect(styleOf(liveRows(t)[1], b)).toEqual({ u: true, fill: 'yellow' });
    const filled = fillRows(t, [ids[1]], 'green', NOW);
    expect(liveRows(filled)[1].fill).toBe('green');
    const clean = clearStyles(filled, { rows: ids, cols: [a, b] }, NOW, true);
    expect(liveRows(clean).every((r) => !r.styles && !r.fill)).toBe(true);
  });
  it('turns a style into CSS, the cell over the row colour', () => {
    expect(cssFor({ b: true, u: true, s: true, align: 'center' }, 'green')).toMatchObject({ fontWeight: 700, textDecoration: 'underline line-through', textAlign: 'center' });
    expect(cssFor({ fill: 'yellow' }, 'green').background).toContain('245');
  });
  it('shows numbers in their format without changing them', () => {
    expect(formatShown('0.256', { fmt: 'percent' }, 'en-US')).toBe('25.6%');
    expect(formatShown('1234.5', { fmt: 'number' }, 'en-US')).toBe('1,234.50');
    expect(formatShown('3.14159', { dp: 2 }, 'en-US')).toBe('3.14');
    expect(formatShown('12', { fmt: 'currency', cur: 'USD' }, 'en-US')).toBe('$12.00');
    expect(formatShown('hello', { fmt: 'number' }, 'en-US')).toBe('hello');
  });
});
