import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { addRow, createModule, deleteEntry, editTable, removeRow, bringBackRow, restoreEntry, setCell, setFillRows } from '../src/services/moduleService';
import { saveReminder } from '../src/services/reminderService';
import { softDeleteTask } from '../src/services/taskService';
import { buildTable, newColumn, newOption } from '../src/utils/tables';
import { restoreTable } from '../src/utils/tableEdits';
import { viewRows } from '../src/utils/tableView';
import { fillsRows, numberColumn, rowsOfDay, subjectColumn, updateText } from '../src/utils/rowTools';
import { toDayKey, addDaysKey } from '../src/utils/date';

const today = toDayKey();
/** The user's kind of table: number, day, task, service, status, waiting on, remarks. */
function logTable(numberType = 'number') {
  const [no, day, task, service, status, waiting, remarks] = [
    newColumn('S No.', numberType), newColumn('Item', 'date'), newColumn('Task'), newColumn('Service', 'status'), newColumn('Status', 'status'), newColumn('Waiting', 'status'), newColumn('Remarks'),
  ];
  const [both, one] = (service.options = [newOption('Both'), newOption('One')]);
  const [maya] = (waiting.options = [newOption('Maya')]);
  const [pending, , done] = status.options;
  const rows = [
    { cells: { [no.id]: '1', [day.id]: '2026-12-22', [task.id]: 'First task to do', [service.id]: both.id, [status.id]: done.id } },
    { cells: { [no.id]: '2', [day.id]: today, [task.id]: 'Second\n\nwith a line', [service.id]: one.id, [status.id]: pending.id, [waiting.id]: maya.id, [remarks.id]: 'Ask' } },
  ];
  return { table: buildTable([no, day, task, service, status, waiting, remarks], rows, status.id), c: { no, day, task, service, status, waiting, remarks }, o: { both, one, maya, pending, done } };
}
async function make(title = 'Logbook', type) {
  const made = logTable(type);
  const { module, tables } = await createModule({ title: 'Work', tables: [{ title, table: made.table }] });
  return { ...made, module, id: tables[0].id };
}
const rowsOf = async (id) => (await db.notes.get(id)).table.rows;
const words = (row) => row.log?.map((l) => [l.from, l.to]);

beforeEach(async () => {
  await Promise.all([db.notes.clear(), db.tasks.clear(), db.activity.clear()]);
});

describe('new rows that fill themselves in', () => {
  it.each(['number', 'text'])('gives the next number (a %s column), today, the service above and Pending', async (type) => {
    const { id, c, o } = await make('Logbook', type);
    const row = await addRow(id);
    expect(row.cells).toEqual({ [c.no.id]: '3', [c.day.id]: today, [c.service.id]: o.one.id, [c.status.id]: o.pending.id });
  });
  it('takes the service of the row it is put after', async () => {
    const { id, c, o } = await make();
    const [first] = await rowsOf(id);
    expect((await addRow(id, { afterId: first.id })).cells[c.service.id]).toBe(o.both.id);
    expect((await addRow(id, { afterId: null })).cells[c.service.id]).toBeUndefined();
  });
  it('is off in other tables until switched on, and can be switched off in a log', async () => {
    const other = await make('Budget');
    expect((await addRow(other.id)).cells[other.c.day.id]).toBeUndefined();
    await setFillRows(other.id, true);
    expect((await addRow(other.id)).cells[other.c.day.id]).toBe(today);
    expect(['Logs', 'Task log', 'Logbook'].every((title) => fillsRows({ title }))).toBe(true);
    expect(['Login list', 'Catalog', 'Logistics'].some((title) => fillsRows({ title }))).toBe(false);
    expect(fillsRows({ title: 'Logbook', fillRows: false })).toBe(false);
  });
});

describe('today and the update text', () => {
  it("counts and shows today's rows, also together with a status", () => {
    const { table, c, o } = logTable();
    const day = { column: c.day.id, value: today };
    expect(rowsOfDay(table, today)).toBe(1);
    expect(viewRows(table, { day }).map((r) => r.cells[c.no.id])).toEqual(['2']);
    expect(viewRows(table, { day, status: o.done.id })).toEqual([]);
  });
  it('knows the numbers from the task', () => {
    const { table, c } = logTable('text');
    expect(numberColumn(table).id).toBe(c.no.id);
    expect(subjectColumn(table).id).toBe(c.task.id);
  });
  it('leaves out a row nothing was written in yet', () => {
    const { table, c, o } = logTable();
    const empty = { id: 'e', order: 9, cells: { [c.no.id]: '3', [c.day.id]: today, [c.status.id]: o.pending.id } };
    expect(updateText({ title: 'Logbook', table, rows: [empty] })).toEqual({ text: 'Logbook', count: 0 });
    expect(updateText({ title: 'Logbook', table, rows: [...table.rows, empty] }).count).toBe(2);
  });
  it('writes the rows as a list, without empty cells', () => {
    const { table, c } = logTable();
    expect(updateText({ title: 'Logbook', day: '30 Dec 2026', table, rows: table.rows, skip: [c.day.id] }).text).toBe(
      ['Logbook, 30 Dec 2026', '- First task to do [Completed]', '  Service: Both', '- Second [Pending]', '  with a line', '  Service: One · Waiting: Maya · Remarks: Ask'].join('\n'),
    );
  });
});

describe('status history', () => {
  it('starts with the row and notes each change of the main status only', async () => {
    const { id, c, o } = await make();
    const row = await addRow(id);
    await setCell(id, row.id, c.status.id, o.done.id);
    await setCell(id, row.id, c.service.id, o.both.id);
    await setCell(id, row.id, c.task.id, 'x');
    expect(words((await rowsOf(id)).at(-1))).toEqual([[undefined, 'Pending'], ['Pending', 'Completed']]);
    const [first] = await rowsOf(id);
    expect(first.log).toBeUndefined();
  });
  it('keeps growing through an undo', async () => {
    const { id, c, o } = await make();
    const before = (await db.notes.get(id)).table;
    await setCell(id, before.rows[1].id, c.status.id, o.done.id);
    await editTable(id, (t) => restoreTable(t, before, new Date().toISOString()));
    expect(words((await rowsOf(id))[1])).toEqual([['Pending', 'Completed'], ['Completed', 'Pending']]);
  });
});

describe('reminders of rows', () => {
  const remind = (table, row) => saveReminder(null, { title: 'Look', dueDate: addDaysKey(today, 1), dueTime: '09:00', recurrence: 'none' }, { tableRow: { table, row } });
  const gone = async (id) => !!(await db.tasks.get(id)).deletedAt;
  it('go and come back with the row, but not one you deleted yourself', async () => {
    const { id } = await make();
    const [a] = await rowsOf(id);
    const [r1, r2] = [await remind(id, a.id), await remind(id, a.id)];
    await softDeleteTask(r2.id);
    await removeRow(id, a.id);
    expect(await gone(r1.id)).toBe(true);
    await bringBackRow(id, a.id);
    expect([await gone(r1.id), await gone(r2.id)]).toEqual([false, true]);
  });
  it('go and come back with the table or module', async () => {
    const { id, module } = await make();
    const [a] = await rowsOf(id);
    const r = await remind(id, a.id);
    for (const what of [id, module.id]) {
      await deleteEntry(what);
      expect(await gone(r.id)).toBe(true);
      await restoreEntry(what);
      expect(await gone(r.id)).toBe(false);
    }
  });
});
