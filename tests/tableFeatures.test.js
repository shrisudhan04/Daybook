// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildTable, liveRows, newColumn } from '../src/utils/tables';
import { chartGroups, chartMeasures, chartOf } from '../src/utils/tableChart';
import { clock, hoursColumn, running, stopTimer, toHours, withTimer } from '../src/utils/timeSpent';
import { newsLine, rowsChanged, withNews } from '../src/utils/excelNews';
import { arrowHead, blurBlocks, meant, scaleOf } from '../src/utils/drawing';

const T0 = '2026-12-30T09:00:00.000Z';
const T1 = '2026-12-30T10:30:00.000Z';
const [no, date, service, status, task] = [newColumn('S No', 'number'), newColumn('Date', 'date'), newColumn('Service', 'status'), newColumn('Status', 'status'), newColumn('Task')];
service.options = [{ id: 'a', label: 'Garden', color: 'blue', done: false }, { id: 'b', label: 'House', color: 'teal', done: false }];
const [pending, , done] = status.options;
const row = (n, day, s, st, text, more = {}) => ({ cells: { [no.id]: String(n), [date.id]: day, [service.id]: s, [status.id]: st, [task.id]: text, ...more } });
const make = (rows = [], extra = []) => buildTable([no, date, service, status, task, ...extra], rows, status.id);

describe('time spent', () => {
  it('reads hours however they are written', () => {
    expect(['1.5', '1,5', '2 h', '', 'soon'].map(toHours)).toEqual([1.5, 1.5, 2, 0, null]);
    expect(clock(4_521_000)).toBe('1:15:21');
  });
  it('adds the time to a new Hours column, then on top of what is there', () => {
    const t = make([row(1, '2026-12-30', 'a', pending.id, 'Dig')]);
    const id = t.rows[0].id;
    const one = stopTimer(withTimer(t, id, T0), id, T1);
    expect(one.hours).toBe(1.5);
    const column = hoursColumn(one.table);
    expect(column.name).toBe('Hours');
    expect(one.table.rows[0].cells[column.id]).toBe('1.5');
    expect(running(one.table)).toEqual([]);
    const two = stopTimer(withTimer(one.table, id, T0), id, T1);
    expect(two.table.columns.length).toBe(6);
    expect(two.table.rows[0].cells[column.id]).toBe('3');
  });
  it('counts time on the day it was spent, and typed hours on the date of the row', () => {
    const t = make([row(1, '2026-12-08', 'a', pending.id, 'Dig')]);
    const id = t.rows[0].id;
    let { table } = stopTimer(withTimer(t, id, T0), id, T1);
    const hours = hoursColumn(table);
    table = { ...table, rows: table.rows.map((r) => ({ ...r, cells: { ...r.cells, [hours.id]: '4' } })) };
    const chart = chartOf(table, liveRows(table), { measure: hours.id, by: 'week', today: '2026-12-30' });
    expect(chart.data.filter((d) => d.s0).map((d) => [d.startKey, d.s0])).toEqual([['2026-12-07', 2.5], ['2026-12-28', 1.5]]);
    expect(chart.left).toBe(0);
  });
  it('keeps nothing when discarded, and says so when the cell holds words or a formula', () => {
    const hours = newColumn('Hours', 'number');
    const t = make([row(1, '2026-12-30', 'a', pending.id, 'Dig', { [hours.id]: '=1+1' })], [hours]);
    const id = t.rows[0].id;
    expect(() => stopTimer(withTimer(t, id, T0), id, T1)).toThrow('plain number');
    const dropped = stopTimer(withTimer(t, id, T0), id, T1, { drop: true }).table;
    expect(dropped.rows[0].timer).toBeUndefined();
    expect(dropped.rows[0].cells[hours.id]).toBe('=1+1');
  });
});

describe('charts of a table', () => {
  const hours = newColumn('Hours', 'number');
  const t = make(
    [row(1, '2026-12-30', 'a', done.id, 'Dig', { [hours.id]: '2' }), row(2, '2026-12-30', 'b', pending.id, 'Paint', { [hours.id]: '1.25' }), row(3, '2026-12-22', 'a', done.id, 'Water', { [hours.id]: '0.5' }), row(4, undefined, 'a', undefined, 'Someday')],
    [hours],
  );
  const chart = (options) => chartOf(t, liveRows(t), { today: '2026-12-30', weekStartsOn: 1, ...options });
  it('offers rows and hours, by status, service and time', () => {
    expect(chartMeasures(t).map((m) => m.label)).toEqual(['Number of rows', 'Hours']);
    expect(chartGroups(t).map((g) => g.label)).toEqual(['Status', 'Service', 'Day', 'Week', 'Month']);
  });
  it('counts by status and adds hours up by service', () => {
    expect(chart({ by: status.id }).items.map((i) => [i.name, i.count])).toEqual([['Pending', 1], ['Completed', 2], ['Not set', 1]]);
    expect(chart({ by: service.id, measure: hours.id }).items.map((i) => [i.name, i.count])).toEqual([['Garden', 2.5], ['House', 1.25]]);
  });
  it('puts days and weeks in their place, and says what is left out', () => {
    const days = chart({ by: 'day', measure: hours.id });
    expect(days.data).toHaveLength(14);
    expect(days.data.at(-1).startKey).toBe('2026-12-30');
    expect(days.total).toBe(3.75);
    expect(days.left).toBe(1);
    const weeks = chart({ by: 'week' });
    expect(weeks.data.slice(-2).map((d) => weeks.series.reduce((n, s) => n + d[s.key], 0))).toEqual([1, 2]);
  });
});

describe('what changed in Excel', () => {
  const t = make([row(1, '2026-12-30', 'a', pending.id, 'Dig'), row(2, '2026-12-30', 'b', pending.id, 'Paint')]);
  const edit = (table, i, changes, more = {}) => ({ ...table, rows: table.rows.map((r, k) => (k === i ? { ...r, cells: { ...r.cells, ...changes }, ...more } : r)) });
  it('lists changed, added and deleted rows with old and new values', () => {
    let next = edit(t, 0, { [status.id]: done.id });
    next = edit(next, 1, {}, { deletedAt: T1 });
    next = { ...next, rows: [...next.rows, { ...row(3, '2026-12-30', 'a', pending.id, 'Sow'), id: 'new', order: 3 }] };
    const news = withNews([], t, next, T1);
    expect(news[0].rows.map((r) => [r.kind, r.about])).toEqual([['changed', 'Dig'], ['removed', 'Paint'], ['added', 'Sow']]);
    expect(news[0].rows[0].cells).toEqual([{ name: 'Status', from: 'Pending', to: 'Completed' }]);
    expect(newsLine(news)).toBe('1 row changed, 1 added, 1 deleted');
  });
  it('says nothing when only the order moved, joins quick rounds, and drops what went back', () => {
    expect(rowsChanged(t, { ...t, rows: t.rows.map((r) => ({ ...r, order: r.order + 5 })) })).toEqual([]);
    const a = edit(t, 0, { [task.id]: 'Dig more' });
    const b = edit(a, 0, { [task.id]: 'Dig deeper' });
    const one = withNews([], t, a, T0);
    const two = withNews(one, a, b, '2026-12-30T09:05:00.000Z');
    expect(two).toHaveLength(1);
    expect(two[0].rows[0].cells).toEqual([{ name: 'Task', from: 'Dig', to: 'Dig deeper' }]);
    expect(withNews(two, b, t, '2026-12-30T09:06:00.000Z')).toEqual([]);
    expect(withNews(one, a, b, T1)).toHaveLength(2);
  });
});

describe('drawing on a picture', () => {
  it('ignores slips, and blurs so coarsely that text is gone', () => {
    const size = scaleOf(1900, 1000);
    expect(meant({ tool: 'box', from: { x: 5, y: 5 }, to: { x: 7, y: 6 } }, size)).toBe(false);
    expect(meant({ tool: 'arrow', from: { x: 5, y: 5 }, to: { x: 200, y: 5 } }, size)).toBe(true);
    expect(blurBlocks({ w: 300, h: 40 }, size)).toEqual({ cols: 7, rows: 1 });
    const [a, b] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 20);
    expect(a.x).toBeLessThan(100);
    expect(a.y).toBeCloseTo(-b.y);
  });
});

describe('the services', () => {
  let db;
  let modules;
  let log;
  beforeAll(async () => {
    const kept = new Map();
    globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
    ({ db } = await import('../src/db/database'));
    modules = await import('../src/services/moduleService');
    log = await import('../src/services/logService');
  }, 60000);

  it('adds a finished task to the log once, done and dated, under its category', async () => {
    const { module } = await modules.createModule({ title: 'Work' });
    const [book] = await modules.addTables(module.id, [{ title: 'Logbook', table: make([row(4, '2026-12-01', 'a', pending.id, 'Old')]) }, { title: 'Prices', table: make() }]);
    expect(await log.logTables()).toEqual([]); // only with Work view on
    await modules.setWorkView(book.id, true);
    expect((await log.logTables()).map((t) => t.title)).toEqual(['Logbook']);
    const added = await log.logTask({ id: 'task-1', title: 'Fix the gate', category: 'House' }, book.id);
    const saved = (await db.notes.get(book.id)).table;
    const made = saved.rows.find((r) => r.id === added.id);
    expect(made.cells).toMatchObject({ [no.id]: '5', [service.id]: 'b', [status.id]: done.id, [task.id]: 'Fix the gate' });
    expect(made.cells[date.id]).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(log.isLogged(saved, 'task-1')).toBe(true);
    await log.unlogTask(book.id, added.id);
    expect(log.isLogged((await db.notes.get(book.id)).table, 'task-1')).toBe(false);
  });

  it('runs one timer at a time, and Undo lets it go on', async () => {
    const { module } = await modules.createModule({ title: 'Timed' });
    const [a, b] = await modules.addTables(module.id, [{ title: 'A', table: make([row(1, '2026-12-30', 'a', pending.id, 'One')]) }, { title: 'B', table: make([row(1, '2026-12-30', 'a', pending.id, 'Two')]) }]);
    const table = async (e) => (await db.notes.get(e.id)).table;
    await log.startRowTimer(a.id, a.table.rows[0].id);
    const stopped = await log.startRowTimer(b.id, b.table.rows[0].id);
    expect(stopped).toEqual([{ id: a.id, title: 'A', hours: 0.01 }]);
    expect(running(await table(a))).toHaveLength(0);
    const out = await log.stopRowTimer(b.id, b.table.rows[0].id);
    await log.undoStop(b.id, out);
    const back = (await table(b)).rows[0];
    expect(back.timer).toBe(out.before.timer);
    expect(back.cells[out.column.id]).toBeUndefined();
  });
});
