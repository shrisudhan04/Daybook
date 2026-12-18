import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { isPortableFormula, reanchorFormulas } from '../src/utils/formulas';
import { readWorkbook } from '../src/utils/xlsx';
import { patchWorkbook } from '../src/utils/xlsxPatch';
import { makeWorkbook } from './excelFixture';

const col = (id, type = 'number') => ({ id, name: id, type });
const table = (ids, cells = {}) => ({
  columns: [col('a'), col('b')],
  rows: ids.map((id, i) => ({ id, order: i, updatedAt: 't0', cells: cells[id] || { a: String(i + 1) } })),
});

describe('formulas kept pointing at the same cells, as in Excel', () => {
  const before = table(['r1', 'r2', 'r3', 'r4'], { r4: { a: '4', b: '=A2*2' }, r3: { a: '3', b: '=SUM(A1:A3)' } });

  it('moves names when a row above goes, and shrinks a range', () => {
    const after = { ...before, rows: before.rows.filter((r) => r.id !== 'r1') };
    const out = reanchorFormulas(before, after, 't1');
    const cell = (id) => out.rows.find((r) => r.id === id).cells.b;
    expect(cell('r4')).toBe('=A1*2');
    expect(cell('r3')).toBe('=SUM(A1:A2)');
  });

  it('a name whose row went becomes #REF!', () => {
    const after = { ...before, rows: before.rows.filter((r) => r.id !== 'r2') };
    expect(reanchorFormulas(before, after, 't1').rows.find((r) => r.id === 'r4').cells.b).toBe('=#REF!*2');
  });

  it('moves names when a row is put in above, and leaves cells the change wrote', () => {
    const rows = [{ id: 'r0', order: -1, updatedAt: 't1', cells: { a: '0' } }, ...before.rows];
    rows[4] = { ...rows[4], cells: { ...rows[4].cells, a: '=B1' } }; // typed now, against the new places
    const out = reanchorFormulas(before, { ...before, rows }, 't1');
    expect(out.rows.find((r) => r.id === 'r4').cells).toEqual({ a: '=B1', b: '=A3*2' });
  });

  it('undo puts formulas back as they were, the row that comes back included', () => {
    const after = reanchorFormulas(before, { ...before, rows: before.rows.map((r) => (r.id === 'r1' ? { ...r, deletedAt: 't1' } : r)) }, 't1');
    const r1 = { ...before.rows[0], cells: { a: '1', b: '=A2' } };
    const withR1 = { ...after, rows: after.rows.map((r) => (r.id === 'r1' ? { ...r1, deletedAt: 't1' } : r)) };
    const undone = reanchorFormulas(withR1, { ...withR1, rows: withR1.rows.map((r) => (r.id === 'r1' ? r1 : before.rows.find((b) => b.id === r.id))) }, 't2');
    expect(undone.rows.map((r) => r.cells.b)).toEqual(['=A2', undefined, '=SUM(A1:A3)', '=A2*2']);
  });

  it('a column that went becomes #REF!; nothing moves when nothing moved', () => {
    expect(reanchorFormulas(before, before, 't1')).toBe(before);
    const after = { ...before, columns: [before.columns[1]] };
    expect(reanchorFormulas(before, after, 't1').rows.find((r) => r.id === 'r4').cells.b).toBe('=#REF!*2');
  });

  it('knows which formulas can go to Excel and back', () => {
    expect(isPortableFormula('=SUM(A1:A3)*2')).toBe(true);
    expect(isPortableFormula('=#REF!+1')).toBe(true);
    expect(isPortableFormula('=IF(A1="a!b",1,2)')).toBe(true);
    expect(isPortableFormula('=Sheet2!A1')).toBe(false);
    expect(isPortableFormula('=SUM(Table1[Total])')).toBe(false);
    expect(isPortableFormula('=not a formula')).toBe(false);
  });
});

describe('formulas in xlsx files', () => {
  it("reads copies of a shared formula from the first one", () => {
    const bytes = makeWorkbook(
      '<row r="1"><c r="A1"><v>1</v></c><c r="B1"><f t="shared" ref="B1:B3" si="0">A1*2</f><v>2</v></c></row>' +
        '<row r="2"><c r="A2"><v>2</v></c><c r="B2"><f t="shared" si="0"/><v>4</v></c></row>' +
        '<row r="3"><c r="A3"><v>3</v></c><c r="B3"><f t="shared" si="0"/><v>6</v></c></row>',
    );
    const rows = readWorkbook(bytes).find((s) => s.name === 'Points').rows;
    expect(rows.map((r) => r[1].formula)).toEqual(['=A1*2', '=A2*2', '=A3*2']);
    expect(rows[2][1].text).toBe('6');
  });

  it('drops calcChain when formula cells change, and has Excel work formulas out on opening', () => {
    const files = unzipSync(makeWorkbook('<row r="1"><c r="A1"><f>1+1</f><v>2</v></c></row>'));
    files['xl/calcChain.xml'] = strToU8('<calcChain><c r="A1" i="1"/></calcChain>');
    files['xl/_rels/workbook.xml.rels'] = strToU8(
      strFromU8(files['xl/_rels/workbook.xml.rels']).replace('</Relationships>', '<Relationship Id="rId9" Type="x/calcChain" Target="calcChain.xml"/></Relationships>'),
    );
    const out = unzipSync(patchWorkbook(zipSync(files), 'Points', [{ r: 0, c: 0, text: '5', type: 'number', replace: true }]).bytes);
    expect(out['xl/calcChain.xml']).toBeUndefined();
    expect(strFromU8(out['xl/_rels/workbook.xml.rels'])).not.toContain('calcChain');
    expect(strFromU8(out['xl/workbook.xml'])).toContain('<calcPr fullCalcOnLoad="1"/></workbook>');
    expect(strFromU8(out['xl/worksheets/sheet1.xml'])).toContain('<c r="A1"><v>5</v></c>');
  });

  it('leaves a formula alone for a patch not marked replace', () => {
    const bytes = makeWorkbook('<row r="1"><c r="A1"><f>1+1</f><v>2</v></c></row>');
    const out = patchWorkbook(bytes, 'Points', [{ r: 0, c: 0, text: '5' }]);
    expect(out.skipped).toHaveLength(1);
  });
});
