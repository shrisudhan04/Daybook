import { describe, expect, it } from 'vitest';
import { hasWords } from '../src/utils/findText';

// findRanges works on the page itself; it is checked in the browser.
describe('findText', () => {
  it('tells whether text holds the words, in any case', () => {
    expect(hasWords('First Point', 'point')).toBe(true);
    expect(hasWords('First Point', 'nope')).toBe(false);
    expect(hasWords('First Point', ' ')).toBe(false);
  });
});
