import { describe, expect, it } from 'vitest';
import { AWAY_MS, KEEP_UP_MS, looksAgain } from '../src/online';

describe('the list of online worlds', () => {
  it('looks again by itself only for a while, and only with somebody at the title screen', () => {
    expect(looksAgain(30_000, 0, 0)).toBe(true);
    // Somebody is still there, but it has been long enough.
    expect(looksAgain(KEEP_UP_MS, 0, KEEP_UP_MS)).toBe(false);
    // Nobody has touched anything.
    expect(looksAgain(AWAY_MS, 0, 0)).toBe(false);
    // "Refresh" begins the while again.
    expect(looksAgain(KEEP_UP_MS + 30_000, KEEP_UP_MS, KEEP_UP_MS)).toBe(true);
  });
});
