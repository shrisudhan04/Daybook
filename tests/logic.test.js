import { describe, expect, it } from 'vitest';
import { parseQuickTask } from '../src/utils/quickParse';
import { nextOccurrence } from '../src/utils/recurrence';
import { validateTask } from '../src/utils/validation';
import {
  groupTasks, inView, isOverdue, matchesFilters, nextReminderAt, reminderTarget, summarize, todaysPlan,
  DEFAULT_FILTERS,
} from '../src/utils/taskLogic';
import { productivity, streak } from '../src/utils/stats';
import { noteFromPlainText } from '../src/utils/notes';

const categories = [{ name: 'Work', slot: 1 }, { name: 'Personal', slot: 2 }];
const today = '2026-12-11'; // a Friday

const task = (over = {}) => ({
  id: Math.random().toString(36),
  title: 'Task',
  description: '',
  dueDate: today,
  dueTime: null,
  priority: 'medium',
  category: null,
  status: 'open',
  completedAt: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  subtasks: [],
  recurrence: 'none',
  reminder: { mode: 'none' },
  ...over,
});

describe('parseQuickTask', () => {
  it('reads date, time, priority, category and repeat', () => {
    const r = parseQuickTask('Send invoice tomorrow 3pm !high #work every week', { todayKey: today, categories });
    expect(r).toMatchObject({
      title: 'Send invoice', dueDate: '2026-12-12', dueTime: '15:00', priority: 'high', category: 'Work', recurrence: 'weekly',
    });
  });
  it('handles 24h time with "at" and defaults the date to today', () => {
    expect(parseQuickTask('Standup at 09:30', { todayKey: today, categories })).toMatchObject({
      title: 'Standup', dueDate: today, dueTime: '09:30',
    });
  });
  it('resolves weekday names to the next occurrence, today included', () => {
    expect(parseQuickTask('Review monday', { todayKey: today, categories }).dueDate).toBe('2026-12-14');
    expect(parseQuickTask('Review friday', { todayKey: today, categories }).dueDate).toBe(today);
    expect(parseQuickTask('Gym on tue', { todayKey: today, categories }).dueDate).toBe('2026-12-15');
  });
  it('leaves unknown categories and lone short weekdays in the title', () => {
    const r = parseQuickTask('Buy sun cream #groceries', { todayKey: today, categories });
    expect(r.title).toBe('Buy sun cream #groceries');
    expect(r.dueDate).toBeNull();
  });
  it('handles 12am and 12pm', () => {
    expect(parseQuickTask('a 12am', { todayKey: today, categories }).dueTime).toBe('00:00');
    expect(parseQuickTask('a 12:15pm', { todayKey: today, categories }).dueTime).toBe('12:15');
  });
});

describe('nextOccurrence', () => {
  it('moves one step ahead of the due date', () => {
    expect(nextOccurrence(today, 'daily', today)).toBe('2026-12-12');
    expect(nextOccurrence(today, 'weekly', today)).toBe('2026-12-18');
  });
  it('skips past days for long-overdue tasks', () => {
    expect(nextOccurrence('2026-12-01', 'daily', today)).toBe(today);
  });
  it('keeps month-end dates from drifting', () => {
    expect(nextOccurrence('2027-01-31', 'monthly', '2027-01-31')).toBe('2027-02-28');
    expect(nextOccurrence('2027-01-31', 'monthly', '2027-03-01')).toBe('2027-03-31');
  });
});

describe('validateTask', () => {
  it('requires a title and a valid priority', () => {
    expect(validateTask({ title: '  ', priority: 'x' })).toMatchObject({ title: expect.any(String), priority: expect.any(String) });
  });
  it('needs a date for a time, a repeat or an offset reminder', () => {
    const e = validateTask({ title: 'a', priority: 'low', dueTime: '10:00', recurrence: 'daily', reminder: { mode: 'offset', offsetMin: 10 } });
    expect(Object.keys(e).sort()).toEqual(['dueDate', 'recurrence', 'reminder']);
  });
  it('rejects empty subtasks', () => {
    expect(validateTask({ title: 'a', priority: 'low', subtasks: [{ title: '' }] }).subtasks).toBeTruthy();
  });
});

describe('task logic', () => {
  const now = new Date(2026, 11, 11, 14, 0);
  it('marks timed tasks overdue after their time, untimed ones after the day ends', () => {
    expect(isOverdue(task({ dueTime: '13:00' }), now)).toBe(true);
    expect(isOverdue(task({ dueTime: '15:00' }), now)).toBe(false);
    expect(isOverdue(task(), now)).toBe(false);
    expect(isOverdue(task({ dueDate: '2026-12-10' }), now)).toBe(true);
    expect(isOverdue(task({ dueDate: '2026-12-10', status: 'done' }), now)).toBe(false);
  });
  it("today's plan carries unfinished work forward and keeps today's completions", () => {
    const tasks = [
      task({ title: 'today' }),
      task({ title: 'old open', dueDate: '2026-12-08' }),
      task({ title: 'old done today', dueDate: '2026-12-08', status: 'done', completedAt: new Date(2026, 11, 11, 9).toISOString() }),
      task({ title: 'old done before', dueDate: '2026-12-08', status: 'done', completedAt: new Date(2026, 11, 9).toISOString() }),
      task({ title: 'future', dueDate: '2026-12-12' }),
      task({ title: 'no date', dueDate: null }),
    ];
    const plan = todaysPlan(tasks, today);
    expect(plan.map((t) => t.title)).toEqual(['today', 'old open', 'old done today']);
    expect(summarize(plan, now)).toEqual({ total: 3, completed: 1, pending: 2, overdue: 1, percent: 33 });
  });
  it('puts unfinished earlier tasks in Pending', () => {
    expect(inView(task({ dueDate: '2026-12-01' }), 'pending', today)).toBe(true);
    expect(inView(task(), 'pending', today)).toBe(false);
  });
  it('computes reminders from offsets, snooze and dismissal', () => {
    const t = task({ dueTime: '10:00', reminder: { mode: 'offset', offsetMin: 30 } });
    expect(reminderTarget(t)).toEqual(new Date(2026, 11, 11, 9, 30));
    const snoozed = { ...t, reminder: { ...t.reminder, snoozedUntil: new Date(2026, 11, 11, 9, 45).toISOString() } };
    expect(nextReminderAt(snoozed)).toEqual(new Date(2026, 11, 11, 9, 45));
    expect(nextReminderAt({ ...t, reminder: { ...t.reminder, dismissedAt: 'x' } })).toBeNull();
    expect(nextReminderAt({ ...t, status: 'done' })).toBeNull();
  });
  it('filters by status, priority, category and date', () => {
    const t = task({ priority: 'high', category: 'Work', title: 'Quarterly report' });
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, search: 'quarter' }, today, now)).toBe(true);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, priority: 'low' }, today, now)).toBe(false);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, category: 'none' }, today, now)).toBe(false);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, date: 'range', from: '2026-12-01', to: '2026-12-11' }, today, now)).toBe(true);
    expect(matchesFilters(t, { ...DEFAULT_FILTERS, status: 'done' }, today, now)).toBe(false);
  });
  it('groups the today view into carried-over and today', () => {
    const groups = groupTasks([task(), task({ dueDate: '2026-12-05' })], 'today', today, 'due');
    expect(groups.map((g) => g.label)).toEqual(['Carried over from earlier days', 'Today']);
  });
});

describe('stats', () => {
  it('buckets completed vs pending by planned day and counts a streak', () => {
    const now = new Date(2026, 11, 11, 12);
    const tasks = [
      task({ status: 'done', completedAt: new Date(2026, 11, 11, 9).toISOString() }),
      task({ dueDate: '2026-12-10', status: 'done', completedAt: new Date(2026, 11, 10, 9).toISOString() }),
      task({ dueDate: '2026-12-10' }),
    ];
    const days = productivity(tasks, 'day', now);
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toMatchObject({ startKey: today, completed: 1, pending: 0 });
    expect(days.at(-2)).toMatchObject({ completed: 1, pending: 1 });
    expect(streak(tasks, today)).toBe(2);
  });
});

describe('noteFromPlainText', () => {
  it('turns the first line into a title and lists into rich text', () => {
    const n = noteFromPlainText('Groceries\n- milk\n- eggs\n[ ] call shop\n[x] pay <bill>');
    expect(n.title).toBe('Groceries');
    expect(n.content).toBe(
      '<ul><li><p>milk</p></li><li><p>eggs</p></li></ul><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>call shop</p></li><li data-type="taskItem" data-checked="true"><p>pay &lt;bill&gt;</p></li></ul>',
    );
  });
});
