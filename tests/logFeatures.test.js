import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { removeRepeat, runDay, runTableDay, saveRepeat, setWaitDays } from '../src/services/dailyRows';
import { addRow, createModule, editTable, removeRow, setCell } from '../src/services/moduleService';
import { reportPdf, reportWord } from '../src/services/weekReportFile';
import { addDaysKey, toDayKey } from '../src/utils/date';
import { repeatCells, waitingDays, waitingTooLong, withRepeats } from '../src/utils/logRules';
import { groupRows, weekName } from '../src/utils/rowGroups';
import { fillsRows } from '../src/utils/rowTools';
import { buildTable, isSection, liveRows, mergeTable } from '../src/utils/tables';
import { weekReport } from '../src/utils/weekReport';

const status = (id, name, labels) => ({ id, name, type: 'status', options: labels.map((l) => ({ id: l.toLowerCase().replace(' ', '-'), label: l, color: 'grey', done: l === 'Completed' })) });
const columns = () => [
  { id: 'no', name: 'S No', type: 'number' },
  { id: 'date', name: 'Date', type: 'date' },
  status('service', 'Service', ['Garden', 'House']),
  status('st', 'Status', ['Pending', 'In progress', 'Waiting', 'Completed']),
  { id: 'task', name: 'Task', type: 'text' },
  { id: 'h', name: 'Hours', type: 'number' },
];
const row = (no, date, service, st, task, h = '') => ({ cells: { no: String(no), date, service, st, task, h } });
const table = () =>
  buildTable(columns(), [
    { section: 'A heading' },
    row(1, '2026-12-21', 'garden', 'completed', 'Water the plants', '2'),
    row(2, '2026-12-23', 'house', 'waiting', 'Paint the fence', '1.5'),
    row(3, '2026-12-28', 'garden', 'in-progress', 'Sweep the path'),
    row(4, '', '', '', 'Buy tiles'),
  ], 'st');
const heads = (rows) => rows.filter((r) => r.group).map((r) => `${r.section}: ${r.group.count}, ${r.group.hours} h`);

describe('rows in groups', () => {
  it('puts statuses in their own order, with counts and hours, and what is not set last', () => {
    const t = table();
    expect(heads(groupRows(t, liveRows(t), 'st'))).toEqual(['In progress: 1, 0 h', 'Waiting: 1, 1.5 h', 'Completed: 1, 2 h', 'Not set: 1, 0 h']);
    expect(groupRows(t, liveRows(t), 'st').filter((r) => isSection(r) && !r.group)).toEqual([]);
  });
  it('has the newest week first, and closes a folded group', () => {
    const t = table();
    const rows = groupRows(t, liveRows(t), 'week', { today: '2026-12-30', folded: { '2026-12-21': true } });
    expect(heads(rows)).toEqual(['28 Dec 2026 – 3 Jan 2027 (this week): 1, 0 h', '21 – 27 Dec 2026: 2, 3.5 h', 'No date: 1, 0 h']);
    expect(rows).toHaveLength(5);
  });
  it('leaves the rows alone when the column is gone', () => {
    const t = table();
    expect(groupRows(t, liveRows(t), 'gone')).toEqual(liveRows(t));
    expect(weekName('2026-11-30')).toBe('30 Nov – 6 Dec 2026');
  });
});

describe('waiting too long', () => {
  it('counts from the last time it started waiting, else from the date', () => {
    const t = table();
    const [, , fence] = liveRows(t);
    expect(waitingDays(t, fence, '2026-12-30')).toBe(7);
    const log = [{ at: '2026-12-24T08:00:00.000Z', to: 'In progress' }, { at: '2026-12-26T08:00:00.000Z', from: 'In progress', to: 'Pending' }, { at: '2026-12-29T08:00:00.000Z', from: 'Pending', to: 'Waiting' }];
    expect(waitingDays(t, { ...fence, log }, '2026-12-30')).toBe(4);
    expect([...waitingTooLong(t, 7, '2026-12-30').values()]).toEqual([7]);
    expect(waitingTooLong(t, 8, '2026-12-30').size).toBe(0);
    expect(waitingTooLong(t, 0, '2026-12-30').size).toBe(0);
  });
});

describe('repeating rows', () => {
  const now = '2026-12-30T06:00:00.000Z';
  const call = { id: 'r1', cells: { task: 'Daily call', service: 'house' }, days: [3] }; // a Wednesday
  it('adds the row once on its days, with the next number, the day and Pending', () => {
    const t = withRepeats(table(), [call], '2026-12-30', now);
    const added = t.rows.at(-1);
    expect(added.cells).toEqual({ no: '5', date: '2026-12-30', st: 'pending', service: 'house', task: 'Daily call' });
    expect(withRepeats(t, [call], '2026-12-30', now)).toBe(t);
    expect(withRepeats(t, [call], '2026-12-31', now)).toBe(t);
  });
  it('gives one row when two devices add it, and keeps what one of them already did', () => {
    const base = table();
    const phone = withRepeats(base, [call], '2026-12-30', now);
    const edited = { ...phone, rows: phone.rows.map((r) => (r.id.startsWith('repeat-') ? { ...r, cells: { ...r.cells, st: 'completed' }, updatedAt: '2026-12-30T05:00:00.000Z' } : r)) };
    const merged = mergeTable({ table: withRepeats(base, [call], '2026-12-30', now) }, { table: edited }).table;
    const mine = merged.rows.filter((r) => r.id.startsWith('repeat-'));
    expect(mine).toHaveLength(1);
    expect(mine[0].cells.st).toBe('completed');
  });
  it('takes the text and the choices of a row, not what each day fills in', () => {
    const t = table();
    expect(repeatCells(t, liveRows(t)[1])).toEqual({ task: 'Water the plants', service: 'garden' });
  });
});

describe('new rows filling themselves in', () => {
  it('works in a table used as a log, unless switched off', () => {
    expect(fillsRows({ title: 'My work', workView: true })).toBe(true);
    expect(fillsRows({ title: 'My work', repeats: [{ id: 'r' }] })).toBe(true);
    expect(fillsRows({ title: 'My work', workView: true, fillRows: false })).toBe(false);
    expect(fillsRows({ title: 'My work', repeats: [] })).toBe(false);
  });
});

describe('the weekly report', () => {
  it('has the rows of the week by how far they are, with the hours', () => {
    const r = weekReport(table(), '2026-12-21');
    expect(r.groups.map((g) => [g.name, g.count, g.hours])).toEqual([['Finished', 1, 2], ['Waiting', 1, 1.5]]);
    expect([r.count, r.hours]).toEqual([2, 3.5]);
    expect(r.groups[0].rows[0]).toMatchObject({ about: 'Water the plants', facts: [['Service', 'Garden']], hours: 2 });
    expect(r.groups.map((g) => g.tone)).toEqual(['green', 'amber']);
  });
  it('counts hours a timer ran in the week, on a row of another week', () => {
    const t = table();
    t.rows[3] = { ...t.rows[3], cells: { ...t.rows[3].cells, h: '1' }, spent: { '2026-12-27': 1 } };
    expect(weekReport(t, '2026-12-21').hours).toBe(4.5);
  });
});

describe('each day', () => {
  let id;
  beforeEach(async () => {
    await Promise.all([db.notes.clear(), db.tasks.clear(), db.activity.clear()]);
    id = (await createModule({ title: 'Work', tables: [{ title: 'My days', table: table() }] })).tables[0].id;
  });
  const repeated = async () => liveRows((await db.notes.get(id)).table).filter((r) => r.repeat || r.id.startsWith('repeat-'));

  it("adds today's row when saved, not again when deleted, and stops when removed", async () => {
    expect((await saveRepeat(id, { cells: { task: 'Daily call' }, days: [0, 1, 2, 3, 4, 5, 6] })).added).toBe(1);
    expect(await runDay()).toEqual([]);
    await removeRow(id, (await repeated())[0].id);
    await runDay();
    expect(await repeated()).toHaveLength(0);
    const tomorrow = new Date(Date.now() + 86400000);
    expect((await runTableDay(id, tomorrow)).added).toBe(1);
    await removeRepeat(id, (await db.notes.get(id)).repeats[0].id);
    expect((await runTableDay(id, new Date(Date.now() + 2 * 86400000))).added).toBe(0);
    await expect(saveRepeat(id, { cells: {}, days: [1] })).rejects.toThrow('Write what');
  });

  it('sets one reminder for rows waiting too long, and another only once a new one joins', async () => {
    const old = addDaysKey(toDayKey(), -5);
    const a = await addRow(id, { cells: { date: old, st: 'waiting', task: 'Ask the plumber' } });
    await editTable(id, (t) => ({ ...t, rows: t.rows.filter((r) => r.id === a.id) }));
    expect((await setWaitDays(id, 3)).told).toBe(1);
    const reminders = () => db.tasks.toArray();
    expect((await reminders()).map((r) => r.title)).toEqual(['1 row waiting too long in My days: Ask the plumber']);
    expect(await runDay()).toEqual([]);
    expect(await runDay(new Date(Date.now() + 86400000))).toEqual([]);
    await setCell(id, a.id, 'st', 'completed');
    expect((await runTableDay(id)).told).toBe(0);
    expect(await reminders()).toHaveLength(1);
  });
});

describe('the report as a file', () => {
  it('makes a Word document and a PDF', { timeout: 20000 }, async () => {
    const r = weekReport(table(), '2026-12-21');
    const { readFileSync } = await import('node:fs');
    const fonts = async () => Object.fromEntries([['text', 'onest'], ['strong', 'onest-semibold'], ['title', 'fraunces-semibold']].map(([k, f]) => [k, readFileSync(`src/assets/report/${f}.ttf`)]));
    const word = await reportWord('Logbook', r, fonts);
    expect(new Uint8Array(await word.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]));
    globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: (t) => ({ width: t.length * 5 }) }) }) }; // only for letters outside the app's fonts
    const pdf = await reportPdf('Logbook', { ...r, groups: r.groups.map((g) => ({ ...g, rows: Array.from({ length: 60 }, () => ({ ...g.rows[0], about: 'A long text that goes on and on over several lines '.repeat(4).trim() })) })) }, fonts);
    delete globalThis.document;
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });
});
