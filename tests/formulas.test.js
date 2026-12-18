import { describe, expect, it } from 'vitest';
import { evaluateTable, shiftFormula, columnLetter } from '../src/utils/formulas';
import { ruleStyles, newRule } from '../src/utils/highlightRules';
import { mergeTable, cleanValue } from '../src/utils/tables';

const table = (cells, extra = {}) => ({
  columns: [
    { id: 'a', name: 'Item', type: 'text' },
    { id: 'b', name: 'Qty', type: 'number' },
    { id: 'c', name: 'Price', type: 'number' },
    { id: 'd', name: 'Total', type: 'text' },
  ],
  rows: cells.map((c, i) => (c.section !== undefined ? { id: `r${i}`, order: i + 1, section: c.section } : { id: `r${i}`, order: i + 1, cells: c })),
  ...extra,
});
const calc = (t, row, col) => evaluateTable(t).get(row, col);

describe('formulas', () => {
  const t = table([
    { a: 'Pens', b: '2', c: '1.5', d: '=B1*C1' },
    { a: 'Books', b: '3', c: '10', d: '=B2*C2' },
    { a: 'Total', b: '=SUM(B1:B2)', d: '=SUM(D1:D2)' },
    { a: 'Check', d: '=IF(D3>30,"over","ok")' },
    { a: 'Joined', d: '=A1&" and "&A2' },
    { a: 'Count', d: '=COUNTIF(B1:B2,">2")' },
    { a: 'Bad', d: '=B1/0' },
    { a: 'Loop', d: '=D8+1' },
    { a: 'Name', d: '=NOPE(1)' },
    { a: 'Look', d: '=VLOOKUP("Books",A1:C2,3,FALSE)' },
    { a: 'Col', d: '=SUM(B:B)' },
  ]);
  it('works out arithmetic, sums, text and logic', () => {
    expect(calc(t, 'r0', 'd').text).toBe('3');
    expect(calc(t, 'r2', 'b').text).toBe('5');
    expect(calc(t, 'r2', 'd').text).toBe('33');
    expect(calc(t, 'r3', 'd').text).toBe('over');
    expect(calc(t, 'r4', 'd').text).toBe('Pens and Books');
    expect(calc(t, 'r5', 'd').text).toBe('1');
    expect(calc(t, 'r9', 'd').text).toBe('10');
    expect(calc(t, 'r10', 'd').text).toBe('10'); // 2 + 3 + 5: the column, its own formula total included
  });
  it('shows Excel errors', () => {
    expect(calc(t, 'r6', 'd').text).toBe('#DIV/0!');
    expect(calc(t, 'r7', 'd').text).toBe('#CIRC!');
    expect(calc(t, 'r8', 'd').text).toBe('#NAME?');
  });
  it('is null for plain cells', () => {
    expect(calc(t, 'r0', 'a')).toBeNull();
  });
  it('moves references when filled, keeping $ ones', () => {
    expect(shiftFormula('=B1*C1', 1, 0)).toBe('=B2*C2');
    expect(shiftFormula('=SUM($B$1:B3)+"A1"', 2, 1)).toBe('=SUM($B$1:C5)+"A1"');
    expect(shiftFormula('=A1', -1, 0)).toBe('=#REF!');
    expect(columnLetter(26)).toBe('AA');
  });
  it('lets number columns take formulas', () => {
    expect(cleanValue({ type: 'number', name: 'Qty' }, '=SUM(B1:B2)')).toBe('=SUM(B1:B2)');
  });
});

describe('highlight rules', () => {
  const t = table(
    [
      { a: 'Pens', b: '2', d: 'Waiting' },
      { a: 'Books', b: '12', d: 'Done' },
      { a: 'Pens', b: '=B1*10', d: 'Waiting' },
    ],
    {
      rules: [
        newRule({ cols: ['b'], op: 'gt', a: '10', look: 'green' }),
        newRule({ cols: ['a'], op: 'duplicate', look: 'yellow' }),
        newRule({ cols: ['d'], op: 'eq', a: 'waiting', look: 'red', row: true }),
      ],
    },
  );
  it('colours the cells that meet each rule, formula results included', () => {
    const s = ruleStyles(t, evaluateTable(t));
    expect(s.get('r1 b')).toEqual({ fill: 'green', color: 'green' });
    expect(s.get('r2 b')).toEqual({ fill: 'green', color: 'green' }); // =B1*10 → 20
    expect(s.get('r0 a')).toEqual({ fill: 'yellow', color: 'amber' });
    expect(s.has('r1 a')).toBe(false);
    expect(s.get('r0 c')).toEqual({ fill: 'red', color: 'red' }); // whole row
    expect(s.get('r2 a')).toEqual({ fill: 'yellow', color: 'amber' }); // the earlier rule wins
  });
  it('keep their newer copy when two devices merge', () => {
    const a = { table: { ...t, rules: [], rulesAt: '1' } };
    const b = { table: { ...t, rulesAt: '2' } };
    expect(mergeTable(a, b).table.rules).toHaveLength(3);
  });
});
