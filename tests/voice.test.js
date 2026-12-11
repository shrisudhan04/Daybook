import { describe, expect, it } from 'vitest';
import { describeAdded, describeToday, parseVoiceCommand, spokenToQuickText, voiceTaskDraft } from '../src/utils/voice';

const today = '2026-12-11'; // a Friday
const settings = { categories: [{ name: 'Work', slot: 1 }], defaultReminder: 'none' };

const task = (over = {}) => ({
  id: Math.random().toString(36),
  title: 'Task',
  dueDate: today,
  dueTime: null,
  priority: 'medium',
  status: 'open',
  completedAt: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  subtasks: [],
  reminder: { mode: 'none' },
  ...over,
});

describe('parseVoiceCommand', () => {
  it('ignores speech without the wake phrase', () => {
    expect(parseVoiceCommand('what do I have today')).toBeNull();
    expect(parseVoiceCommand('')).toBeNull();
    expect(parseVoiceCommand('hey siri what is the weather')).toBeNull();
  });

  it('reads today for the bare wake phrase and its misheard spellings', () => {
    for (const heard of ['hey sivi', 'Hey Sivi.', 'hey civi', 'hey seavy', 'hey sevi', 'hey see vee', 'okay sivi', 'hi shivi', 'hey civic']) {
      expect(parseVoiceCommand(heard), heard).toEqual({ action: 'today' });
    }
  });

  it('finds the wake phrase mid-sentence', () => {
    expect(parseVoiceCommand('um hey sivi what is on today')).toEqual({ action: 'today' });
  });

  it('adds a task when asked to', () => {
    expect(parseVoiceCommand('hey sivi add call mom at 5 p.m.')).toEqual({ action: 'add', text: 'call mom at 5 p.m' });
    expect(parseVoiceCommand('Hey Sivi, remind me to water the plants')).toEqual({ action: 'add', text: 'water the plants' });
    expect(parseVoiceCommand('hey sivi new task: buy milk')).toEqual({ action: 'add', text: 'buy milk' });
    expect(parseVoiceCommand('hey sivi add a task pay rent tomorrow')).toEqual({ action: 'add', text: 'pay rent tomorrow' });
  });

  it('does not wake on words that merely contain the name', () => {
    expect(parseVoiceCommand('they severed the cable')).toBeNull();
  });
});

describe('spoken tasks', () => {
  it('turns spoken times and priorities into quick-add shorthand', () => {
    expect(spokenToQuickText('call mom at 5 p.m.')).toBe('call mom at 5pm');
    expect(spokenToQuickText('submit report tomorrow high priority')).toBe('submit report tomorrow !high');
    expect(spokenToQuickText('stretch at 7:30 a.m. priority low')).toBe('stretch at 7:30am !low');
  });

  it('puts a task on today unless a day is spoken', () => {
    const plain = voiceTaskDraft('call mom at 5 p.m.', { todayKey: today, settings });
    expect(plain).toMatchObject({ title: 'call mom', dueDate: today, dueTime: '17:00', priority: 'medium' });

    const later = voiceTaskDraft('submit report tomorrow high priority #work', { todayKey: today, settings });
    expect(later).toMatchObject({ title: 'submit report', dueDate: '2026-12-12', priority: 'high', category: 'Work' });
  });

  it('confirms what was added', () => {
    expect(describeAdded({ title: 'call mom', dueDate: today, dueTime: '17:00' }, today)).toBe('Added call mom for today at 5:00 PM.');
    expect(describeAdded({ title: 'pay rent', dueDate: '2026-12-12', dueTime: null }, today)).toBe('Added pay rent for tomorrow.');
  });
});

describe('describeToday', () => {
  const now = new Date(2026, 11, 11, 12, 0);

  it('says when nothing is planned', () => {
    expect(describeToday([], today, { now })).toBe('You have nothing planned for today.');
    expect(describeToday([task({ dueDate: '2026-12-12' })], today, { now })).toBe('You have nothing planned for today.');
  });

  it('says when everything is done', () => {
    const done = task({ status: 'done', completedAt: '2026-12-11T09:00:00.000Z' });
    expect(describeToday([done], today, { now, name: 'Sudhan' })).toBe('Hi Sudhan. All one task for today is done. Nice work.');
  });

  it('reads open tasks in time order and calls out overdue ones', () => {
    const tasks = [
      task({ title: 'Gym', dueTime: '18:00' }),
      task({ title: 'Standup', dueTime: '09:30', priority: 'high' }),
      task({ title: 'Buy milk', subtasks: [{ id: 'a', title: 'x', done: false }] }),
      task({ title: 'Done one', status: 'done', completedAt: '2026-12-11T08:00:00.000Z' }),
      task({ title: 'Later', dueDate: '2026-12-20' }),
    ];
    expect(describeToday(tasks, today, { now })).toBe(
      'You have 3 tasks left today, one of them overdue. Standup, overdue, high priority. Gym, at 6:00 PM. Buy milk, 1 subtask left. One task already done.',
    );
  });

  it('carries unfinished tasks from earlier days', () => {
    const tasks = [task({ title: 'Old report', dueDate: '2026-12-09' })];
    expect(describeToday(tasks, today, { now })).toBe("You have one task left today, and it's overdue. Old report, overdue.");
  });

  it('stops reading after eight tasks', () => {
    const tasks = Array.from({ length: 10 }, (_, i) => task({ title: `T${i}`, dueTime: `1${i}:00`.slice(-5) }));
    const speech = describeToday(tasks, today, { now: new Date(2026, 11, 11, 6, 0) });
    expect(speech).toMatch(/^You have 10 tasks left today\./);
    expect(speech).toMatch(/And 2 more tasks\.$/);
  });
});
