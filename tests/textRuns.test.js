import { describe, expect, it } from 'vitest';
import { allRun, applyRun, pieces, rebaseRuns, runsOf, toggleRun, withRuns } from '../src/utils/textRuns';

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
