import { describe, expect, it } from 'vitest';
import { paintTime } from '../src/features/map-pace';

describe('painting the map', () => {
  it('takes 8 ms of a frame on a quick computer, and a quarter of the time on a slow one, up to a limit', () => {
    for (const gap of [0, 7, 1000 / 60, 32]) expect(paintTime(gap)).toBe(8);
    expect(paintTime(120)).toBe(30);
    expect(paintTime(5000)).toBe(60);
  });
});
