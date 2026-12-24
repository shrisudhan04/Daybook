import { describe, expect, it } from 'vitest';
import { pastEdge, scrollSpeed } from '../src/utils/dragScroll';

describe('dragging past the edge of a table', () => {
  const view = { left: 40, right: 900, top: 75, bottom: 845 };
  it('knows which way, and how far past', () => {
    expect(pastEdge(500, 400, view)).toEqual([0, 0]);
    expect(pastEdge(500, 865, view)).toEqual([0, 20]);
    expect(pastEdge(500, 60, view)).toEqual([0, -15]);
    expect(pastEdge(30, 900, view)).toEqual([-10, 55]);
  });
  it('is slow just past the edge, faster further away, and never wild', () => {
    expect(scrollSpeed(0)).toBe(0);
    expect(scrollSpeed(5)).toBeLessThan(100);
    expect(scrollSpeed(50)).toBeGreaterThan(scrollSpeed(5));
    expect(scrollSpeed(5000)).toBe(600);
  });
});
