import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { createModule, deleteEntry, restoreEntry } from '../src/services/moduleService';
import { addSheetTab, moveSheet, newSheetProblem, renameSheet } from '../src/services/newSheet';
import { replaceWithExcel } from '../src/services/replaceWithExcel';
import { nextSheetName, sheetGroup, sheetName, sheetsTitle, sheetsWith } from '../src/utils/sheetGroups';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';

const table = (names, rows) => {
  const columns = names.map((n) => newColumn(n, 'text'));
  return buildTable(columns, rows.map((r) => ({ cells: Object.fromEntries(r.map((v, i) => [columns[i].id, v])) })));
};
const live = async () => (await db.notes.toArray()).filter((n) => n.kind === 'table' && !n.deletedAt);
const titles = async (id) => sheetsWith(await db.notes.get(id), await live()).map((t) => t.title);

let module;
let first;
let other;
beforeEach(async () => {
  await db.notes.clear();
  const made = await createModule({
    title: 'Made-up module',
    tables: [
      { title: 'January', table: table(['Item', 'Cost'], [['Paint', '10']]) },
      { title: 'Alone', table: table(['A'], [['a']]) },
    ],
  });
  module = made.module;
  [first, other] = made.tables;
});

describe('Add sheet on a table made in Onedesk', () => {
  it('makes the table and the new ones sheets of one another, in order, and leaves other tables alone', async () => {
    const feb = await addSheetTab(first.id, ' February ');
    const mar = await addSheetTab(feb.id, 'March', { sameColumns: false });
    expect(await titles(first.id)).toEqual(['January', 'February', 'March']);
    expect(await titles(other.id)).toEqual(['Alone']);
    expect(sheetGroup(await db.notes.get(other.id))).toBeNull();
    expect(feb.moduleId).toBe(module.id);
    expect(feb.excel).toBeUndefined();

    // Same columns, their own ids, no rows; or the starter columns. The first sheet keeps its rows.
    expect(feb.table.columns.map((c) => c.name)).toEqual(['Item', 'Cost']);
    expect(feb.table.columns[0].id).not.toBe(first.table.columns[0].id);
    expect(liveRows(feb.table)).toHaveLength(0);
    expect(mar.table.columns.map((c) => c.name)).toEqual(['Item', 'Status', 'Remarks']);
    expect(liveRows((await db.notes.get(first.id)).table)).toHaveLength(1);
  });

  it('refuses a name already used, or one Excel would not take, and then changes nothing', async () => {
    expect(await newSheetProblem(first, 'sheet1')).toMatch(/already a sheet/);
    expect(await newSheetProblem(first, 'Alone')).toBe('');
    await expect(addSheetTab(first.id, 'Sheet1')).rejects.toThrow(/already a sheet/);
    await expect(addSheetTab(first.id, 'a/b')).rejects.toThrow(/can’t have/);
    expect(sheetGroup(await db.notes.get(first.id))).toBeNull();
    expect(await live()).toHaveLength(2);
  });

  it('a table alone is Sheet1; its tab is renamed without renaming the table, also before a sheet is added', async () => {
    const tabs = async () => sheetsWith(await db.notes.get(first.id), await live()).map(sheetName);
    expect(await tabs()).toEqual(['Sheet1']);
    expect(nextSheetName([first])).toBe('Sheet2');
    await renameSheet(first.id, ' Costs ');
    expect(await titles(first.id)).toEqual(['January']);
    const two = await addSheetTab(first.id, 'Sheet2');
    expect(await tabs()).toEqual(['Costs', 'Sheet2']);
    expect(nextSheetName([await db.notes.get(first.id), two])).toBe('Sheet3');
    await expect(renameSheet(two.id, 'costs')).rejects.toThrow(/already a sheet/);
    await renameSheet(two.id, 'SHEET2'); // its own name, written differently
    await renameSheet(two.id, 'Paint');
    expect(await tabs()).toEqual(['Costs', 'Paint']);
    expect(await titles(first.id)).toEqual(['January', 'Paint']);
  });

  it('sheets are reordered; the table keeps its name, and its card its place, category and pin', async () => {
    await db.notes.update(first.id, { groupId: 'g1', groupRank: 2, pinned: true });
    const two = await addSheetTab(first.id, 'Two');
    const three = await addSheetTab(first.id, 'Three');
    const tabs = async () => sheetsWith(await db.notes.get(first.id), await live());

    await moveSheet(three.id, 0);
    expect((await tabs()).map(sheetName)).toEqual(['Three', 'Sheet1', 'Two']);
    expect(sheetsTitle(await tabs())).toBe('January');
    expect((await tabs())[0]).toMatchObject({ groupId: 'g1', groupRank: 2, pinned: true, order: first.order });

    await moveSheet(first.id, 2);
    expect((await tabs()).map(sheetName)).toEqual(['Three', 'Two', 'Sheet1']);
    await moveSheet(two.id, 0);
    expect((await tabs()).map(sheetName)).toEqual(['Two', 'Three', 'Sheet1']);
    expect((await tabs())[0]).toMatchObject({ groupId: 'g1', pinned: true, order: first.order });

    // Renaming still reaches the right one, and a new sheet goes last.
    await renameSheet(first.id, 'Costs');
    await renameSheet(two.id, 'Zwei');
    await addSheetTab(two.id, 'Four');
    expect((await tabs()).map(sheetName)).toEqual(['Zwei', 'Three', 'Costs', 'Four']);
    expect((await db.notes.get(first.id)).title).toBe('January');
    expect(sheetsTitle(await tabs())).toBe('January');
  });

  it('a deleted sheet leaves the tabs and comes back in its place', async () => {
    const feb = await addSheetTab(first.id, 'February');
    await addSheetTab(first.id, 'March');
    await deleteEntry(feb.id);
    expect(await titles(first.id)).toEqual(['January', 'March']);
    await restoreEntry(feb.id);
    expect(await titles(first.id)).toEqual(['January', 'February', 'March']);
  });

  it('a sheet replaced with what an Excel file holds stays among its sheets', async () => {
    const feb = await addSheetTab(first.id, 'February');
    await replaceWithExcel(module.id, [feb.id], { tables: [{ title: 'Sheet1', table: table(['New'], [['x']]) }] });
    expect(await titles(first.id)).toEqual(['January', 'February']);
  });

  it('does not work on a deleted table', async () => {
    await deleteEntry(first.id);
    await expect(addSheetTab(first.id, 'February')).rejects.toThrow(/no longer exists/);
  });
});
