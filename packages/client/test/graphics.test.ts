import { describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { drift, look, move, sway } from '../src/look';
import { meshChunk } from '../src/mesher';
import { Particles } from '../src/particles';

describe('small bits that fly', () => {
  it('never fly more than the limit, and none at all at 0', () => {
    const bits = new Particles(() => 0.5);
    bits.limit = 30;
    for (let i = 0; i < 5; i++) bits.burst(0, 0, 0, { colour: 0xffffff, count: 20 });
    expect(bits.flying).toBe(30);
    bits.update(10);
    expect(bits.flying).toBe(0);
    bits.limit = 0;
    bits.burst(0, 0, 0, { colour: 0xffffff, count: 20 });
    expect(bits.flying).toBe(0);
  });
});

describe('less movement', () => {
  it('stops the clock of everything that sways or drifts', () => {
    move(1);
    const before = drift.value;
    look.calm = true;
    move(1);
    expect([drift.value, sway.value]).toEqual([before, 0]);
    look.calm = false;
    move(1);
    expect([drift.value, sway.value]).toEqual([before + 1, 1]);
  });
});

describe('what the shaders are told', () => {
  /** A chunk that is empty but for what is put in it. */
  const meshOf = (edits: [number, number, number, number][]) => {
    const world = new World(1);
    for (let y = 0; y < 64; y++) for (let x = -1; x <= 16; x++) for (let z = -1; z <= 16; z++) world.apply([[x, y, z, B.air]]);
    world.apply(edits);
    return meshChunk(world, 0, 0);
  };

  it('which corners of a plant may sway: the top two of each of its two faces', () => {
    const { cutout } = meshOf([[5, 10, 5, B.flower]]);
    expect([...cutout!.normals].filter((_, i) => i % 3 === 1)).toEqual([1, 1, 2, 2, 1, 1, 2, 2]);
  });
  it('how deep water is: darker over a deep pool than a shallow one', () => {
    const darkest = (depth: number) => Math.min(...meshOf(Array.from({ length: depth }, (_, i) => [5, 10 - i, 5, B.water] as [number, number, number, number])).water!.colors);
    expect(darkest(1)).toBeCloseTo(1);
    expect(darkest(4)).toBeLessThan(darkest(2));
    expect(darkest(9)).toBeCloseTo(0.5);
  });
});
