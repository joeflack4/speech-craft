// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('document', { createElement: () => ({ setAttribute() {}, hidden: false }) });
const { FrameCount } = await import('../src/fps-meter');

/** What it says over `seconds` with a frame every `gap` milliseconds. */
function play(gap: number, seconds: number): number[] {
  const count = new FrameCount();
  const said: number[] = [];
  for (let now = 1000; now <= 1000 + seconds * 1000; now += gap) {
    const rate = count.add(now);
    if (rate !== undefined) said.push(rate);
  }
  return said;
}

describe('the FPS meter', () => {
  it.each([[1000 / 60, 60], [1000 / 144, 144], [50, 20], [2000, 1]])('a frame every %d ms is %d a second', (gap, rate) => {
    const said = play(gap, 6);
    expect(said.length).toBeGreaterThan(1);
    for (const n of said) expect(Math.abs(n - rate)).toBeLessThanOrEqual(1);
  });

  it('changes about twice a second, so that it can be read', () => {
    expect(play(1000 / 60, 10).length).toBeLessThanOrEqual(20);
  });

  it('forgets the time it was switched off', () => {
    const count = new FrameCount();
    count.add(0);
    count.restart();
    expect(count.add(60_000)).toBeUndefined();
    for (let t = 10; t < 500; t += 10) count.add(60_000 + t);
    expect(count.add(60_500)).toBe(100);
  });
});
