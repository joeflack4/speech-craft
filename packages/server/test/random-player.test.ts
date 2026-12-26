/** Players that do anything a player can, at random, on the real server with pretend time (packages/bot/src/random-player.ts). */
import { describe, expect, it } from 'vitest';
import { RandomFailure, randomPlay, story } from '../../bot/src/random-player';

const PLAYERS = 3;
/** The same worlds each time, so that a push fails only for what it changed. The nightly run plays new ones. */
const SEEDS = [1, 3, 4, 7, 14, 42, 212, 1056];

describe('random players', () => {
  for (const seed of SEEDS) {
    it(`keep every rule in world ${seed}`, async () => {
      try {
        const report = await randomPlay({ seed, minutes: 1, players: PLAYERS });
        // It did play.
        expect(Object.values(report.acts).reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
      } catch (err) {
        throw err instanceof RandomFailure ? new Error(story(err, 1, PLAYERS)) : err;
      }
    }, 60_000);
  }

  it('do the same again from the same seed', async () => {
    const acts: string[][] = [[], []];
    for (const list of acts) await randomPlay({ seed: 5, minutes: 0.5, players: PLAYERS, onAct: (line) => list.push(line) });
    expect(acts[1]).toEqual(acts[0]);
  }, 60_000);
});
