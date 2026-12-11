import { describe, expect, it } from 'vitest';
import { noteTextFromShared, taskFromShared, widgetTasks } from '../src/utils/homeScreen';

const today = '2030-03-04';
const task = (over = {}) => ({
  id: 't1',
  title: 'Send invoice',
  dueDate: today,
  dueTime: '15:00',
  priority: 'high',
  status: 'open',
  completedAt: null,
  deletedAt: null,
  ...over,
});

describe('widgetTasks', () => {
  it('gives the widget open tasks for the coming week and what was finished today', () => {
    const list = widgetTasks(
      [
        task(),
        task({ id: 'late', dueDate: '2030-03-01', dueTime: null, priority: 'low' }),
        task({ id: 'later', dueDate: '2030-03-20' }),
        task({ id: 'nodate', dueDate: null }),
        task({ id: 'gone', deletedAt: '2030-03-03T10:00:00Z' }),
        task({ id: 'doneToday', status: 'done', completedAt: new Date(2030, 2, 4, 9).toISOString() }),
        task({ id: 'doneBefore', dueDate: '2030-03-02', status: 'done', completedAt: new Date(2030, 2, 2, 9).toISOString() }),
      ],
      today,
      [{ id: 42, taskId: 't1' }, { id: 43, taskId: 't1' }],
    );
    expect(list.map((t) => t.id)).toEqual(['late', 't1', 'doneToday']);
    expect(list[1]).toMatchObject({ title: 'Send invoice', time: '3:00 PM', rank: 0, done: false, alertIds: [42, 43] });
    expect(list[1].dueAt).toBe(new Date(2030, 2, 4, 15, 0).getTime());
    expect(list[2]).toMatchObject({ done: true, completedDay: today, alertIds: [] });
  });
});

describe('shared text', () => {
  it('uses the subject as the title and keeps a shared link in the description', () => {
    expect(taskFromShared({ subject: 'Flight deals to Kochi', text: 'https://example.com/deals' })).toEqual({
      title: 'Flight deals to Kochi',
      description: 'https://example.com/deals',
    });
  });

  it('uses the first line of a message, and keeps the rest', () => {
    expect(taskFromShared({ text: 'Pick up the cake\nfrom Bakers at 5' })).toEqual({
      title: 'Pick up the cake',
      description: 'Pick up the cake\nfrom Bakers at 5',
    });
    expect(taskFromShared({ text: '  Call the bank  ' })).toEqual({ title: 'Call the bank', description: '' });
  });

  it('shortens a long first line at a word', () => {
    const long = 'word '.repeat(60).trim();
    const { title, description } = taskFromShared({ text: long });
    expect(title.length).toBeLessThanOrEqual(120);
    expect(title.endsWith('word…')).toBe(true);
    expect(description).toBe(long);
  });

  it('puts the subject above the text for a note', () => {
    expect(noteTextFromShared({ subject: 'Recipe', text: 'https://example.com/dal' })).toBe('Recipe\nhttps://example.com/dal');
    expect(noteTextFromShared({ text: 'Just text' })).toBe('Just text');
  });
});
