import { describe, expect, it } from 'vitest';
import { allRun, applyRun, pieces, rebaseRuns, runsOf, toggleRun, withRuns, lookOf } from '../src/utils/textRuns';

const text = 'Done by krishna priya\n\nIf date available';

describe('styles on part of a cell', () => {
  it('styles one line, and Bold again takes it off', () => {
    const line = text.indexOf('\n');
    let spans = toggleRun([], text.length, 0, line, 'b');
    expect(spans).toEqual([{ from: 0, to: line, b: true }]);
    expect(allRun(spans, text.length, 0, line, 'b')).toBe(true);
    spans = applyRun(spans, text.length, 0, 4, { color: 'red' });
    expect(spans).toEqual([
      { from: 0, to: 4, b: true, color: 'red' },
      { from: 4, to: line, b: true },
    ]);
    spans = toggleRun(spans, text.length, 0, line, 'b');
    expect(spans).toEqual([{ from: 0, to: 4, color: 'red' }]);
  });

  it('cuts the text into styled pieces', () => {
    const spans = applyRun([], 11, 5, 11, { fill: 'yellow' });
    expect(pieces('Hello world', spans)).toEqual([
      { text: 'Hello', style: {} },
      { text: ' world', style: { fill: 'yellow' } },
    ]);
  });

  it('keeps styles on their words while typing elsewhere', () => {
    const spans = [{ from: 8, to: 15, b: true }]; // "krishna"
    const after = 'Done by Krishnapriya';
    expect(rebaseRuns(spans, 'Done by krishna priya', 'Done by krishna priya!')).toEqual(spans);
    const moved = rebaseRuns(spans, 'Done by krishna priya', `Note: Done by krishna priya`);
    expect(moved).toEqual([{ from: 14, to: 21, b: true }]);
    // Typed inside the bold word: bold too.
    expect(rebaseRuns(spans, 'Done by krishna', 'Done by krishnaa')).toEqual([{ from: 8, to: 16, b: true }]);
    expect(after).toBeTruthy();
  });

  it('applies only while the cell holds the same text', () => {
    const row = withRuns({ id: 'r', cells: { c: 'abc' } }, 'c', 'abc', [{ from: 0, to: 1, b: true }]);
    expect(runsOf(row, 'c', 'abc')).toEqual([{ from: 0, to: 1, b: true }]);
    expect(runsOf(row, 'c', 'abcd')).toBeNull();
    expect(withRuns(row, 'c', 'abc', []).runs).toBeUndefined();
  });
});

describe('what the selected words look like', () => {
  const red = [{ from: 4, to: 10, color: 'red', b: true }];
  it('gives a colour only when all the selected words have it', () => {
    expect(lookOf(red, 12, 5, 9)).toEqual({ color: 'red', b: true });
    expect(lookOf(red, 12, 2, 9)).toEqual({});
    expect(lookOf(red, 12, 0, 3)).toEqual({});
  });
  it('goes by the character before the caret, and by the cell for the rest', () => {
    expect(lookOf(red, 12, 6, 6).color).toBe('red');
    expect(lookOf(red, 12, 4, 4)).toEqual({});
    expect(lookOf(red, 12, 1, 2, { color: 'blue' })).toEqual({ color: 'blue' });
    expect(lookOf([], 0, 0, 0, { fill: 'yellow' })).toEqual({ fill: 'yellow' });
  });
});
