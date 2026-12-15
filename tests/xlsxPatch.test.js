import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { BASIC_ROWS, makeWorkbook } from './excelFixture';
import { readWorkbook } from '../src/utils/xlsx';
import { patchWorkbook } from '../src/utils/xlsxPatch';

const sheetOf = (bytes, name = 'Points') => readWorkbook(bytes).find((s) => s.name === name);
const text = (sheet, r, c) => sheet.rows[r]?.[c]?.text ?? '';

describe('writing cells into an Excel file', () => {
  it('changes only the cells asked, keeps styles, other sheets and formulas', () => {
    const before = makeWorkbook(BASIC_ROWS);
    const { bytes, skipped } = patchWorkbook(before, 'Points', [
      { r: 1, c: 2, text: 'In progress' },
      { r: 1, c: 1, text: 'First point & more <b>\nsecond line' },
      { r: 2, c: 3, text: '2027-01-05', type: 'date' },
      { r: 2, c: 0, text: '9', type: 'number' }, // a formula: left alone
      { r: 3, c: 0, text: '3', type: 'number' },
      { r: 3, c: 1, text: 'Third point' },
      { r: 3, c: 3, text: '2027-02-01', type: 'date' },
    ]);
    expect(skipped).toEqual([{ r: 2, c: 0, text: '9', type: 'number' }]);
    const sheet = sheetOf(bytes);
    expect(text(sheet, 1, 2)).toBe('In progress');
    expect(text(sheet, 1, 1)).toBe('First point & more <b>\nsecond line');
    expect(text(sheet, 2, 3)).toBe('2027-01-05');
    expect(sheet.rows[2][3].kind).toBe('date'); // the date style stayed
    expect(text(sheet, 2, 0)).toBe('2');
    expect([text(sheet, 3, 0), text(sheet, 3, 1), text(sheet, 3, 3)]).toEqual(['3', 'Third point', '2027-02-01']);
    expect(sheet.rows[3][3].kind).toBe('date'); // a new cell takes the style of the one above
    expect(text(sheet, 1, 0)).toBe('1');
    expect(sheet.rows[0][0].bold).toBe(true);
    expect(text(sheetOf(bytes, 'Other'), 0, 0)).toBe('Leave me');
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).toContain('<f>A2+1</f>');
    expect(xml).toContain('<dimension ref="A1:D4"/>');
    // Untouched rows stay exactly as they were.
    expect(xml).toContain('<row r="1" spans="1:4"><c r="A1" s="1" t="s"><v>0</v></c>');
  });

  it('clears a cell, and says when the sheet is gone', () => {
    const { bytes } = patchWorkbook(makeWorkbook(BASIC_ROWS), 'Points', [{ r: 1, c: 1, text: '' }]);
    expect(text(sheetOf(bytes), 1, 1)).toBe('');
    expect(() => patchWorkbook(makeWorkbook(BASIC_ROWS), 'Gone', [])).toThrow('Gone');
  });
});

describe('a date into an empty cell', () => {
  it('takes the date look of the cell above, not the plain look of the empty cell', () => {
    const rows = BASIC_ROWS + '<row r="4"><c r="A4"><v>3</v></c><c r="D4"/></row>';
    const { bytes } = patchWorkbook(makeWorkbook(rows), 'Points', [{ r: 3, c: 3, text: '2027-01-05', type: 'date' }]);
    const xml = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
    expect(xml).toMatch(/<c r="D4" s="2"><v>46392<\/v><\/c>/);
  });
});
