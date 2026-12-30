import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/services/settingsService';
import { widgetLists, widgetLog } from '../src/utils/homeScreen';
import { smallWindowData } from '../src/utils/smallWindow';

// What is seen without opening Onedesk: the small window on Windows and the phone's widgets.
const now = new Date(2030, 2, 4, 8, 0);
const today = '2030-03-04';
const task = (id, over) => ({
  id, title: id, status: 'open', priority: 'medium', subtasks: [], dueDate: today, dueTime: null, recurrence: 'none', reminder: { mode: 'none' }, createdAt: '2030-03-01T00:00:00.000Z', ...over,
});
const reminder = (id, dueDate, dueTime, over) => task(id, { kind: 'reminder', dueDate, dueTime, repeatDays: [], repeatFrom: dueDate, reminder: { mode: 'offset', offsetMin: 0 }, ...over });

describe('the small window', () => {
  it('shows what is late first, then by time, and what is done last', () => {
    const tasks = [
      task('done', { status: 'done', completedAt: now.toISOString() }),
      task('evening', { dueTime: '19:00' }),
      task('late', { dueDate: '2030-03-03' }),
      task('morning', { dueTime: '07:00' }),
      task('tomorrow', { dueDate: '2030-03-05' }),
    ];
    const data = smallWindowData(tasks, [], today, now);
    expect(data.tasks.map((t) => [t.id, t.when, t.late, t.done])).toEqual([
      ['late', 'Yesterday', true, false],
      ['morning', '7:00 AM', true, false],
      ['evening', '7:00 PM', false, false],
      ['done', '', false, true],
    ]);
    expect(data.next).toBeNull();
  });

  it('names the next reminder to come, of a task or of its own', () => {
    const own = [reminder('past', today, '07:00'), reminder('later', today, '12:00'), reminder('answered', today, '08:30', { status: 'done' })];
    const tasks = [task('call', { dueTime: '10:00', reminder: { mode: 'offset', offsetMin: 15 } })];
    expect(smallWindowData([], own, today, now).next).toMatchObject({ id: 'later' });
    expect(smallWindowData(tasks, own, today, now).next).toEqual({ id: 'call', title: 'call', at: new Date(2030, 2, 4, 9, 45).toISOString() });
  });
});

describe("the phone's widgets", () => {
  const options = [{ id: 'p', label: 'Pending', color: 'amber' }, { id: 'c', label: 'Completed', color: 'green', done: true }];
  const log = (id, over) => ({
    id, title: 'Logbook', moduleId: 'm', updatedAt: '2030-03-01',
    table: {
      main: 's',
      columns: [{ id: 'd', name: 'Date', type: 'date' }, { id: 'w', name: 'What', type: 'text' }, { id: 's', name: 'Status', type: 'status', options }],
      rows: [
        { id: '1', order: 1, cells: { d: '2030-03-03', w: 'Yesterday', s: 'c' } },
        { id: '2', order: 2, cells: { d: today, w: 'Checked the results', s: 'c' } },
        { id: '3', order: 3, cells: { d: today, w: '' } },
        { id: '4', order: 4, deletedAt: 'x', cells: { d: today, w: 'Deleted' } },
      ],
    },
    ...over,
  });

  it('gets the reminders to come, the renewals by date and the rows of today', () => {
    const lists = widgetLists({
      rows: [reminder('b', '2030-03-20', '09:00'), reminder('a', today, '09:00'), reminder('gone', today, '07:00')],
      settings: DEFAULT_SETTINGS,
      renewals: [
        { renewal: { kind: 'visa', name: '', date: '2030-06-01' } },
        { renewal: { kind: 'other', name: 'Library card', date: '2030-03-01' } },
      ],
      log: log('t'),
      todayKey: today,
      now,
    });
    expect(lists.reminders).toEqual([
      { at: +new Date(2030, 2, 4, 9), title: 'a', taskId: 'a' },
      { at: +new Date(2030, 2, 20, 9), title: 'b', taskId: 'b' },
    ]);
    expect(lists.renewals).toEqual([{ title: 'Library card', date: '2030-03-01' }, { title: 'Visa', date: '2030-06-01' }]);
    expect(lists.log).toEqual([{ title: 'Logbook' }]);
    expect(lists.logRows).toEqual([
      { day: today, text: 'Checked the results', status: 'Completed', tone: 'green' },
      { day: today, text: 'Empty row', status: '', tone: 'grey' },
    ]);
  });

  it('takes the log written in last, and has nothing without one', () => {
    const modules = [{ id: 'm' }];
    const tables = [log('old'), log('new', { updatedAt: '2030-03-04' }), log('list', { title: 'Shopping', updatedAt: '2030-03-05' }), log('orphan', { moduleId: 'x', updatedAt: '2030-03-06' })];
    expect(widgetLog(tables, modules, null).id).toBe('new');
    expect(widgetLog(tables, modules, 'old').id).toBe('old');
    expect(widgetLog([], modules, 'old')).toBeUndefined();
    expect(widgetLists({ rows: [], settings: DEFAULT_SETTINGS, renewals: [], log: undefined, todayKey: today, now })).toEqual({ reminders: [], renewals: [], log: [], logRows: [] });
  });
});
