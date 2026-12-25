import { describe, expect, it, vi } from 'vitest';
import { B, World, type Vec3 } from '@speech-craft/shared';
import { LANTERN_REACH, PERIOD, RareSearch, closeness, lanternLight } from '../src/lantern';

const SLICES = LANTERN_REACH * 2 + 1;
const at: Vec3 = [0.5, 10, 0.5];

/** Stone all round, with ore where given. `placed` ore is a player's. */
function land(natural: Vec3[], placed: Vec3[] = [], block: number = B.diamond_ore) {
  const has = (list: Vec3[], x: number, y: number, z: number) => list.some((p) => p[0] === x && p[1] === y && p[2] === z);
  return {
    getBlock: vi.fn((x: number, y: number, z: number) => (has(natural, x, y, z) || has(placed, x, y, z) ? block : B.stone)),
    placed: (x: number, y: number, z: number) => has(placed, x, y, z),
  };
}
function look(world: ReturnType<typeof land>, pos = at, search = new RareSearch()) {
  for (let i = 0; i < SLICES; i++) search.step(world, pos);
  return search.nearest;
}

describe("Pip's lantern", () => {
  it('finds natural diamond through rock, stronger when closer', () => {
    expect(look(land([[2, 11, 0]]))).toBeCloseTo(2, 0);
    const strengths = [2, 5, 7, 12].map((x) => closeness(look(land([[x, 11, 0]]))));
    expect(strengths).toEqual([1, 0.65, 0.35, 0]);
    for (const far of [[0, 20, 0], [-10, 11, 0], [6, 17, 6]] as Vec3[]) expect(look(land([far]))).toBe(Infinity);
  });

  it('takes the nearest of several, in any direction', () => {
    expect(look(land([[7, 11, 0], [0, 11, -3], [-5, 11, 0]]))).toBeCloseTo(3, 0);
    expect(look(land([[0, 4, 0]]))).toBeCloseTo(6.5, 0);
  });

  it('ignores ore somebody placed, and ores that are not rare', () => {
    expect(look(land([], [[1, 11, 0]]))).toBe(Infinity);
    expect(look(land([[6, 11, 0]], [[1, 11, 0]]))).toBeCloseTo(6, 0);
    for (const ore of [B.coal_ore, B.iron_ore, B.lanternstone_ore, B.breezestone_ore, B.diamond_block]) expect(look(land([[1, 11, 0]], [], ore))).toBe(Infinity);
  });

  it('knows placed from natural in a real world', () => {
    const world = new World(1, 2);
    // Any diamond the land has here is taken out first, so only the placed one is left.
    for (let x = -9; x <= 9; x++) for (let y = 1; y <= 21; y++) for (let z = -9; z <= 9; z++) if (world.getBlock(x, y, z) === B.diamond_ore) world.setBlock(x, y, z, B.stone);
    world.setBlock(1, 11, 0, B.diamond_ore);
    const search = new RareSearch();
    for (let i = 0; i < SLICES; i++) search.step(world, at);
    expect(search.nearest).toBe(Infinity);
  });

  it('spreads the look over many steps, and forgets ore that has gone', () => {
    const world = land([[2, 11, 0]]);
    const search = new RareSearch();
    search.step(world, at);
    expect(world.getBlock.mock.calls.length).toBeLessThanOrEqual(SLICES * SLICES);
    for (let i = 1; i < SLICES - 1; i++) search.step(world, at);
    expect(search.nearest).toBe(Infinity);
    search.step(world, at);
    expect(search.nearest).toBeCloseTo(2, 0);
    expect(world.getBlock.mock.calls.length).toBeLessThan(2500);
    expect(look(land([]), at, search)).toBe(Infinity);
  });

  it('flickers slowly and softly, and not at all without ore', () => {
    for (let t = 0; t < 10; t += 0.05) {
      expect(lanternLight(0, t)).toBe(1);
      const light = lanternLight(1, t);
      expect(light).toBeGreaterThanOrEqual(0.45 - 1e-9);
      expect(light).toBeLessThanOrEqual(1);
      expect(Math.abs(lanternLight(1, t + 1 / 60) - light)).toBeLessThan(0.015);
    }
    // One dim and one brighten in each period: under one change a second.
    expect(2 / PERIOD).toBeLessThan(1);
    expect(lanternLight(1, PERIOD / 2)).toBeLessThan(lanternLight(0.35, PERIOD / 2));
  });
});
