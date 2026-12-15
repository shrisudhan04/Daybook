import { describe, expect, it } from 'vitest';
import { oneLine, TAB, textChange } from '../src/utils/docxEdit';

describe('textChange', () => {
  it('is null when nothing changed', () => {
    expect(textChange('Made-up words', 'Made-up words')).toBeNull();
  });

  it('finds a word typed in the middle', () => {
    expect(textChange('A made-up line', 'A short made-up line')).toEqual({ start: 2, end: 2, insert: 'short ' });
  });

  it('finds words taken out', () => {
    const before = 'One two three';
    const change = textChange(before, 'One three');
    expect(change.insert).toBe('');
    expect(before.slice(0, change.start) + before.slice(change.end)).toBe('One three');
  });

  it('finds a word typed over another', () => {
    expect(textChange('The red box', 'The blue box')).toEqual({ start: 4, end: 7, insert: 'blue' });
  });

  it('handles repeated letters at the edges', () => {
    const change = textChange('aaa', 'aaaa');
    expect(change.end - change.start).toBe(0);
    expect(change.insert).toBe('a');
  });
});

describe('oneLine', () => {
  it('keeps pasted lines on one line and tabs as tabs', () => {
    expect(oneLine('first\r\nsecond\tthird')).toBe(`first second${TAB}third`);
  });
});
