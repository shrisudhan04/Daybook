import { describe, expect, it } from 'vitest';
import { moduleProgress, progress } from '../src/utils/tables';

// A made-up table with a status column; each row is given its status option id, or null for "not set".
const options = [
  { id: 'p', label: 'Pending', done: false },
  { id: 'i', label: 'In progress', done: false },
  { id: 'c', label: 'Completed', done: true },
];
const table = (...statuses) => ({
  main: 's',
  columns: [{ id: 'n', name: 'Item', type: 'text' }, { id: 's', name: 'Status', type: 'status', options }],
  rows: statuses.map((s, i) => ({ id: `r${i}`, cells: { n: `Made-up ${i}`, ...(s ? { s } : {}) } })),
});

describe('progress only where the status is used', () => {
  it('a table whose rows all sit at the starting status, or have none, shows no progress', () => {
    expect(progress(table('p', 'p', 'p')).used).toBe(false);
    expect(progress(table(null)).used).toBe(false);
  });

  it('a row moved on, or completed, makes it count', () => {
    expect(progress(table('p', 'i')).used).toBe(true);
    expect(progress(table('c', null)).used).toBe(true);
  });

  it("a module's total leaves out the tables that don't use their status", () => {
    const tables = [{ table: table('p', 'p', 'p', 'p') }, { table: table('c', 'p') }];
    expect(moduleProgress(tables)).toEqual({ rows: 6, total: 2, done: 1 });
    expect(moduleProgress([{ table: table('p') }])).toEqual({ rows: 1, total: 0, done: 0 });
  });
});
