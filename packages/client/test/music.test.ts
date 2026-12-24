import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MusicScheduler, type MusicFrequency, type SchedulerOptions } from '../src/music-scheduler';
import { EVENT_TRACKS, GAME_TRACKS, TITLE_TRACKS } from '../src/music-tracks';

const DIR = fileURLToPath(new URL('../public/music/', import.meta.url));

/** Length of an Ogg Opus file: the last page's sample count, at 48 kHz. */
function oggSeconds(id: string): number {
  const file = readFileSync(`${DIR}${id}.ogg`);
  return Number(file.readBigInt64LE(file.lastIndexOf('OggS') + 6)) / 48_000;
}

/** Seeded random numbers, so a failure can be repeated. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(random = seeded(1)) {
  const log: string[] = [];
  const options: SchedulerOptions = {
    tracks: { title: ['t1', 't2', 't3'], game: ['a', 'b', 'c', 'd'] },
    start: (t) => log.push(t), stop: () => log.push('stop'), random,
  };
  return { log, s: new MusicScheduler(options) };
}

/** Runs a fake clock one second at a time and records what played and each silence between tracks. */
function session(hours: number, frequency: MusicFrequency, lengths: Record<string, number>, seed = 7) {
  const played: string[] = [], gaps: number[] = [];
  let endsAt = Infinity, endedAt = 0, music = 0;
  const s: MusicScheduler = new MusicScheduler({
    tracks: { title: [], game: Object.keys(lengths) }, random: seeded(seed), stop: () => {},
    start: (t) => { played.push(t); gaps.push(now - endedAt); endsAt = now + lengths[t]; },
  });
  let now = 0;
  s.setFrequency(frequency, 0);
  s.enter('game', 0);
  for (; now < hours * 3600; now++) {
    if (now >= endsAt) { endsAt = Infinity; endedAt = now; s.ended(now); }
    s.tick(now);
    if (s.playing) music++;
  }
  return { played, gaps, share: music / (hours * 3600) };
}

describe('music scheduler', () => {
  const lengths = Object.fromEntries(GAME_TRACKS.map(({ id }) => [id, oggSeconds(id)]));

  it('plays music for the researched share of a long session, with 10 to 20 minute silences', () => {
    const { played, gaps, share } = session(1000, 'normal', lengths);
    // docs/music.md: Minecraft works out at 16% (its first tracks) to 21% (all its everywhere tracks).
    expect(share).toBeGreaterThan(0.16);
    expect(share).toBeLessThan(0.21);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(600);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1201);
    expect(gaps.reduce((a, b) => a + b) / gaps.length).toBeCloseTo(900, -2);
    // Unpredictable: waits land in every part of the range.
    for (const from of [600, 750, 900, 1050]) expect(gaps.filter((g) => g >= from && g < from + 150).length / gaps.length).toBeGreaterThan(0.18);
    expect(new Set(played).size).toBe(GAME_TRACKS.length);
    expect(played.some((t, i) => t === played[i - 1])).toBe(false);
  });

  it('plays more with the other frequencies', () => {
    const often = session(200, 'often', lengths), constant = session(50, 'constant', lengths);
    expect(often.share).toBeGreaterThan(0.21);
    expect(often.share).toBeLessThan(0.3);
    expect(constant.share).toBeGreaterThan(0.95);
  });

  it('starts the title at once, then waits 1 to 30 seconds before a different track', () => {
    const { s, log } = setup();
    s.enter('title', 0, 't2');
    expect(log).toEqual(['t2']);
    s.ended(100);
    s.tick(100.9);
    expect(log).toHaveLength(1);
    s.tick(130.1);
    expect(log).toHaveLength(2);
    expect(['t1', 't3']).toContain(log[1]);
  });

  it('stops title music on entering the game and stays quiet for at least 10 minutes', () => {
    const { s, log } = setup();
    s.enter('title', 0, 't1');
    s.enter('game', 50);
    s.tick(649);
    expect(log).toEqual(['t1', 'stop']);
    s.tick(1251);
    expect(log[2]).toMatch(/^[abcd]$/);
  });

  it('plays a chosen track at once, then goes back to waiting', () => {
    const { s, log } = setup();
    s.enter('game', 0);
    s.play('c', 5);
    expect(s.playing).toBe('c');
    s.ended(200);
    s.tick(799);
    expect(log).toEqual(['c']);
    s.tick(1401);
    expect(log).toHaveLength(2);
    expect(log[1]).not.toBe('c');
    s.stop(1500);
    expect(s.playing).toBeNull();
    s.tick(2099);
    expect(log).toHaveLength(3);
  });

  it('plays nothing while off', () => {
    const { s, log } = setup();
    s.setOn(false, 0);
    s.enter('title', 0, 't1');
    s.enter('game', 10);
    s.tick(1e6);
    expect(log).toEqual([]);
    s.setOn(true, 1e6);
    s.tick(1e6 + 1201);
    expect(log).toHaveLength(1);
  });

  it('a higher frequency brings the next track nearer, a lower one does not push it away', () => {
    const { s, log } = setup();
    s.enter('game', 0);
    s.setFrequency('constant', 10);
    s.setFrequency('normal', 11);
    s.tick(15);
    expect(log).toHaveLength(1);
  });
});

describe('soundtrack files', () => {
  it('has one file per listed track, each a sensible length', () => {
    const ids = [...TITLE_TRACKS, ...GAME_TRACKS, ...EVENT_TRACKS].map((t) => t.id);
    expect(existsSync(DIR)).toBe(true);
    expect(readdirSync(DIR).filter((f) => f.endsWith('.ogg')).sort()).toEqual(ids.map((id) => `${id}.ogg`).sort());
    for (const id of ids) { expect(oggSeconds(id)).toBeGreaterThan(90); expect(oggSeconds(id)).toBeLessThan(300); }
  });
});
