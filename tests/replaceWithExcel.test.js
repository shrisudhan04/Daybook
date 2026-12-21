import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { createModule } from '../src/services/moduleService';
import { replaceWithExcel } from '../src/services/replaceWithExcel';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';

// A table as an Excel sheet would give it: its own columns and rows.
const table = (names, rows) => {
  const columns = names.map((n) => newColumn(n, 'text'));
  return buildTable(columns, rows.map((r) => ({ cells: Object.fromEntries(r.map((v, i) => [columns[i].id, v])) })));
};
const tablesOf = async (moduleId) => (await db.notes.toArray()).filter((n) => n.kind === 'table' && n.moduleId === moduleId && !n.deletedAt).sort((a, b) => a.order - b.order);

beforeEach(async () => {
  await db.notes.clear();
});

describe('Replace with Excel', () => {
  it('one table: the file\'s columns and rows replace everything, the name and place stay, Undo brings it back', async () => {
    const { module, tables } = await createModule({
      title: 'Work',
      tables: [
        { title: 'First', table: table(['A'], [['a1']]) },
        { title: 'Plan', subtitle: 'Q1', table: table(['Old', 'Gone'], [['x', 'y'], ['z', 'w']]) },
        { title: 'Last', table: table(['B'], [['b1']]) },
      ],
    });
    const old = tables[1];
    const { added, undo } = await replaceWithExcel(module.id, [old.id], { tables: [{ title: 'Sheet1', subtitle: '', table: table(['Name', 'Owner', 'Due'], [['Fix', 'Sam', 'Mon']]) }] });

    const now = await tablesOf(module.id);
    expect(now.map((t) => t.title)).toEqual(['First', 'Plan', 'Last']); // same name, same place
    const fresh = now[1];
    expect(fresh.id).toBe(added[0].id);
    expect(fresh.subtitle).toBe('Q1');
    expect(fresh.table.columns.map((c) => c.name)).toEqual(['Name', 'Owner', 'Due']); // old columns gone
    expect(liveRows(fresh.table)).toHaveLength(1);
    expect((await db.notes.get(old.id)).deletedAt).toBeTruthy(); // in the Trash

    await undo();
    const back = await tablesOf(module.id);
    expect(back.map((t) => t.id)).toEqual(tables.map((t) => t.id));
    expect(back[1].table.columns.map((c) => c.name)).toEqual(['Old', 'Gone']);
  });

  it('the whole module: every table is replaced by the file\'s sheets, one table each', async () => {
    const { module, tables } = await createModule({ title: 'Work', tables: [{ title: 'A', table: table(['A'], [['1']]) }, { title: 'B', table: table(['B'], [['2']]) }] });
    const { undo } = await replaceWithExcel(
      module.id,
      tables.map((t) => t.id),
      { tables: [1, 2, 3].map((n) => ({ title: `Sheet ${n}`, subtitle: '', table: table(['C'], [[`${n}`]]) })) },
    );
    expect((await tablesOf(module.id)).map((t) => t.title)).toEqual(['Sheet 1', 'Sheet 2', 'Sheet 3']);
    await undo();
    expect((await tablesOf(module.id)).map((t) => t.title)).toEqual(['A', 'B']);
  });

  it('a file with nothing to read replaces nothing', async () => {
    const { module, tables } = await createModule({ title: 'Work', tables: [{ title: 'A', table: table(['A'], [['1']]) }] });
    await expect(replaceWithExcel(module.id, [tables[0].id], { tables: [] })).rejects.toThrow(/nothing in this file/);
    expect((await tablesOf(module.id)).map((t) => t.title)).toEqual(['A']);
  });
});
