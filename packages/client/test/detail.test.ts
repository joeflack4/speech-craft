import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlowWatch, levelOf, pixelRatio, viewDistance } from '../src/detail';
import { loadSettings } from '../src/settings';

/** Feeds frames of one length for so many seconds, and says how often the watch spoke up. */
function play(watch: SlowWatch, clock: { now: number }, seconds: number, ms: number, counts = true): number {
  let said = 0;
  for (const end = clock.now + seconds * 1000; clock.now < end; clock.now += ms) if (watch.frame(clock.now, counts)) said++;
  return said;
}

describe('automatic detail', () => {
  it('stays put while frames are quick, or held to 30 a second', () => {
    const [watch, clock] = [new SlowWatch(), { now: 0 }];
    expect(play(watch, clock, 60, 16) + play(watch, clock, 60, 34)).toBe(0);
  });
  it('speaks up once, after some slow seconds', () => {
    const [watch, clock] = [new SlowWatch(), { now: 0 }];
    expect(play(watch, clock, 6, 80)).toBe(0);
    expect(play(watch, clock, 6, 80)).toBe(1);
    expect(play(watch, clock, 60, 80)).toBe(0);
  });
  it('forgets a slow spell that ends, a pause, and time that does not count', () => {
    const [watch, clock] = [new SlowWatch(), { now: 0 }];
    let said = 0;
    for (let i = 0; i < 4; i++) said += play(watch, clock, 6, 80) + play(watch, clock, 3, 16);
    said += play(watch, clock, 6, 80);
    clock.now += 60_000;
    said += play(watch, clock, 6, 80) + play(watch, clock, 30, 80, false) + play(watch, clock, 6, 80);
    expect(said).toBe(0);
  });
});

describe('low detail', () => {
  it("draws less far only if the player hasn't picked how far", () => {
    expect(viewDistance(true, 6, false)).toBe(4);
    expect(viewDistance(true, 9, true)).toBe(9);
    expect(viewDistance(false, 6, false)).toBe(6);
  });
  it('draws fewer dots', () => {
    expect(pixelRatio('normal', 2)).toBe(1.5);
    expect(pixelRatio('low', 2)).toBe(0.75);
    expect(pixelRatio('high', 3)).toBe(2);
  });
  it('never goes up to High by itself', () => {
    expect([levelOf('auto', false), levelOf('auto', true), levelOf('high', true), levelOf('low', false)]).toEqual(['normal', 'low', 'high', 'low']);
  });
});

describe('detail settings', () => {
  afterEach(() => vi.unstubAllGlobals());
  const saved = (text: string | null) => { vi.stubGlobal('localStorage', { getItem: () => text }); return loadSettings(); };

  it('is automatic to begin with, and remembers a choice', () => {
    expect(saved(null)).toMatchObject({ detail: 'auto', distancePicked: false });
    expect(saved('{"detail":"low"}').detail).toBe('low');
  });
  it('takes an older saved view distance as picked only if it was changed', () => {
    expect(saved('{"renderDistance":6}').distancePicked).toBe(false);
    expect(saved('{"renderDistance":9}').distancePicked).toBe(true);
  });
});
