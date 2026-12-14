import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterAnimation, justCompletedTable, justFinishedAll, rowChanges } from '../src/utils/motion';

describe('justFinishedAll', () => {
  const before = { day: '2026-12-14', pending: 1, completed: 2 };

  it('is true when the last open task was finished', () => {
    expect(justFinishedAll(before, { day: '2026-12-14', pending: 0, completed: 3 })).toBe(true);
  });

  it('is false when the last open task was deleted or moved, or tasks are left', () => {
    expect(justFinishedAll(before, { day: '2026-12-14', pending: 0, completed: 2 })).toBe(false);
    expect(justFinishedAll({ ...before, pending: 2 }, { day: '2026-12-14', pending: 1, completed: 3 })).toBe(false);
  });

  it('is false when the page opens on a finished day or a new day starts', () => {
    expect(justFinishedAll({ day: '2026-12-14', pending: 0, completed: 0 }, { day: '2026-12-14', pending: 0, completed: 3 })).toBe(false);
    expect(justFinishedAll(before, { day: '2026-12-15', pending: 0, completed: 3 })).toBe(false);
  });
});

describe('rowChanges', () => {
  const rows = (...ids) => new Map(ids.map((id, i) => [id, i * 40]));

  it('is null until the rows or their order change', () => {
    expect(rowChanges(rows('a', 'b'), new Map([['a', 0], ['b', 55]]))).toBe(null);
  });

  it('lets rows glide when one is moved, added or deleted', () => {
    expect(rowChanges(rows('a', 'b', 'c'), rows('b', 'a', 'c'))).toEqual({ added: new Set(), glide: true });
    expect(rowChanges(rows('a', 'b'), rows('a', 'x', 'b'))).toEqual({ added: new Set(['x']), glide: true });
    expect(rowChanges(rows('a', 'b'), rows('b'))).toEqual({ added: new Set(), glide: true });
  });

  it('does not glide when many rows change at once', () => {
    expect(rowChanges(rows('a'), rows('a', 'b', 'c'))).toEqual({ added: new Set(['b', 'c']), glide: false });
  });
});

describe('justCompletedTable', () => {
  it('is true only when the last open row was completed', () => {
    expect(justCompletedTable({ total: 3, done: 2 }, { total: 3, done: 3 })).toBe(true);
    expect(justCompletedTable({ total: 3, done: 1 }, { total: 3, done: 2 })).toBe(false);
    expect(justCompletedTable({ total: 3, done: 2 }, { total: 2, done: 2 })).toBe(false);
    expect(justCompletedTable({ total: 0, done: 0 }, { total: 0, done: 0 })).toBe(false);
  });
});

describe('afterAnimation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits, then runs once', () => {
    const fn = vi.fn();
    afterAnimation(650, fn);
    vi.advanceTimersByTime(600);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event('pagehide'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('runs at once when the app is put away, so the tick is not lost', () => {
    const fn = vi.fn();
    afterAnimation(650, fn);
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('can be called off', () => {
    const fn = vi.fn();
    afterAnimation(650, fn)();
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });
});
