import { describe, expect, it } from 'vitest';
import { BASIC_ROWS, makeWorkbook } from './excelFixture';
import { readWorkbook } from '../src/utils/xlsx';
import { addSheet, patchWorkbook, sheetNameProblem } from '../src/utils/xlsxPatch';

describe('adding a sheet to an Excel file', () => {
  it('adds it after the others with its headings, and leaves the rest as it was', () => {
    const before = makeWorkbook(BASIC_ROWS);
    const names = readWorkbook(before).map((s) => s.name);
    const bytes = addSheet(before, 'Made-up new', ['Item', 'Status', 'Notes & more']);
    const book = readWorkbook(bytes);
    expect(book.map((s) => s.name)).toEqual([...names, 'Made-up new']);
    const added = book.find((s) => s.name === 'Made-up new');
    expect(added.rows[0].map((c) => c?.text)).toEqual(['Item', 'Status', 'Notes & more']);
    // The other sheets are untouched, and the new one takes cells like any other.
    expect(book.find((s) => s.name === 'Other').rows[0][0].text).toBe('Leave me');
    const { bytes: again } = patchWorkbook(bytes, 'Made-up new', [{ r: 1, c: 0, text: 'First row' }]);
    expect(readWorkbook(again).find((s) => s.name === 'Made-up new').rows[1][0].text).toBe('First row');
  });

  it('refuses a name Excel would refuse, or one already there', () => {
    const before = makeWorkbook(BASIC_ROWS);
    expect(() => addSheet(before, 'points', [])).toThrow(/already has a sheet/);
    expect(sheetNameProblem('a/b')).toMatch(/can’t have/);
    expect(sheetNameProblem('x'.repeat(32))).toMatch(/31/);
    expect(sheetNameProblem('  ')).toMatch(/name/);
    expect(sheetNameProblem('Fine name', ['Other'])).toBe('');
  });
});
