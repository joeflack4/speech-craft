/** Getting out of water onto the shore (issue 91), over every case in one table. */
import { describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { Player } from '../src/player';

/** The pool is the cells -3..3; its banks start at -3 and 4. Its stone floor's top is y=51. */
const LOW = -3;
const HIGH = 4;
/** The first two cells of flowing water out from a source (blocks.ts). */
const FLOW_1 = 231;
const HALF = 0.3;
const FLOOR = 51;

const DIRS = {
  east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1],
  southeast: [1, 1], southwest: [-1, 1], northeast: [1, -1], northwest: [-1, -1],
} as const;
type Dir = keyof typeof DIRS;
type Water = 'still' | 'flowing';

/**
 * A pool `depth` blocks deep in a stone shore whose top is `rise` blocks above the top water cell's ceiling
 * (0: level with the water, 1: one above, 2: too high). Flowing water has a current on top that runs away from the bank.
 */
function pool(depth: number, rise: number, water: Water, dir: Dir) {
  const world = new World(1);
  const top = FLOOR + depth - 1;
  const shore = top + 1 + rise;
  const [dx, dz] = DIRS[dir];
  for (let x = -7; x <= 7; x++) {
    for (let z = -7; z <= 7; z++) {
      const inside = x >= LOW && x < HIGH && z >= LOW && z < HIGH;
      for (let y = FLOOR - 1; y <= shore + 4; y++) {
        let id: number = !inside ? (y < shore ? B.stone : B.air) : y < FLOOR ? B.stone : y <= top ? B.water : B.air;
        if (inside && y === top && water === 'flowing') {
          // The two cells by the bank are one step higher than the rest, so the current runs from them into the pool.
          const byBank = (dx !== 0 && x === (dx > 0 ? HIGH - 1 : LOW)) || (dz !== 0 && z === (dz > 0 ? HIGH - 1 : LOW));
          id = byBank ? FLOW_1 : FLOW_1 + 1;
        }
        world.setBlock(x, y, z, id);
      }
    }
  }
  return { world, top, shore };
}

interface Case { depth: number; dir: Dir; rise: number; water: Water; fps: number; from: 'surface' | 'bottom'; keys: 'walk' | 'space' }

/** Seconds until the player stands on the shore, or undefined. */
function escape({ depth, dir, rise, water, fps, from, keys }: Case, limit: number): number | undefined {
  const { world, top, shore } = pool(depth, rise, water, dir);
  const player = new Player(world);
  const [dx, dz] = DIRS[dir];
  const at = (d: number) => (d > 0 ? HIGH - HALF - 0.001 : d < 0 ? LOW + HALF + 0.001 : 0.5);
  player.pos = [at(dx), from === 'bottom' ? FLOOR : top + 0.4, at(dz)];
  player.yaw = Math.atan2(-dx, -dz);
  const held = new Set(keys === 'walk' ? ['KeyW', 'Space'] : ['Space']);
  for (let i = 1; i <= limit * fps; i++) {
    player.update(1 / fps, held);
    const [x, y, z] = player.pos;
    if (player.onGround && y > shore - 0.01 && (x < LOW || x > HIGH || z < LOW || z > HIGH)) return i / fps;
  }
  return undefined;
}

const table = (rise: number): Case[] => {
  const cases: Case[] = [];
  for (const depth of [1, 2, 3, 5])
    for (const dir of Object.keys(DIRS) as Dir[])
      for (const water of ['still', 'flowing'] as const)
        for (const fps of [20, 60, 144])
          for (const from of ['surface', 'bottom'] as const)
            for (const keys of ['walk', 'space'] as const) cases.push({ depth, dir, rise, water, fps, from, keys });
  return cases;
};
/** 1.5 s from the surface; from the bottom, the swim up as well. */
const limit = (c: Case) => 1.5 + (c.from === 'bottom' ? c.depth / 3 : 0);
const name = (c: Case) => `depth ${c.depth}, ${c.dir}, bank +${c.rise}, ${c.water}, ${c.fps} fps, from ${c.from}, ${c.keys}`;

describe('getting out of water', () => {
  for (const [rise, title] of [[0, 'level with the water'], [1, 'one block above the water']] as const) {
    it(`gets onto a shore ${title}`, () => {
      const cases = table(rise);
      const failed = cases.filter((c) => escape(c, limit(c)) === undefined).map(name);
      expect(failed, `${failed.length} of ${cases.length} cases stayed in the water`).toEqual([]);
    });
  }

  it('does not climb a wall two blocks above the water', () => {
    const cases = table(2);
    const climbed = cases.filter((c) => escape(c, 6) !== undefined).map(name);
    expect(climbed, `${climbed.length} of ${cases.length} cases climbed it`).toEqual([]);
  }, 60_000);

  it('gets out when swimming up to the bank from the middle of the pool', () => {
    const failed: string[] = [];
    for (const depth of [1, 2, 3, 5])
      for (const rise of [0, 1])
        for (const water of ['still', 'flowing'] as const)
          for (const fps of [20, 60, 144]) {
            const { world, top, shore } = pool(depth, rise, water, 'east');
            const player = new Player(world);
            player.pos = [0.5, top + 0.4, 0.5];
            player.yaw = -Math.PI / 2;
            let out = false;
            for (let i = 0; i < 2.5 * fps && !out; i++) {
              player.update(1 / fps, new Set(['KeyW', 'Space']));
              out = player.onGround && player.pos[0] > HIGH && player.pos[1] > shore - 0.01;
            }
            if (!out) failed.push(`depth ${depth}, bank +${rise}, ${water}, ${fps} fps: ${player.pos}`);
          }
    expect(failed).toEqual([]);
  });

  it('gets out holding only Space while looking away from the bank', () => {
    const { world, top, shore } = pool(3, 1, 'still', 'east');
    const player = new Player(world);
    player.pos = [HIGH - HALF - 0.001, top + 0.4, 0.5];
    player.yaw = Math.PI / 2;
    for (let i = 0; i < 90; i++) player.update(1 / 60, new Set(['Space']));
    expect(player.pos[0]).toBeGreaterThan(HIGH);
    expect(player.pos[1]).toBeGreaterThan(shore - 0.5);
  });

  it('stays in the water without Space, or when heading away from the bank', () => {
    for (const keys of [['KeyW'], ['KeyS', 'Space'], ['KeyA', 'Space']]) {
      const { world, top } = pool(3, 0, 'still', 'east');
      const player = new Player(world);
      player.pos = [HIGH - HALF - 0.001, top + 0.4, 0.5];
      player.yaw = -Math.PI / 2;
      // Half a second: not long enough to reach another bank across the pool.
      for (let i = 0; i < 30; i++) player.update(1 / 60, new Set(keys));
      expect(player.pos[0], keys.join()).toBeLessThan(HIGH);
      expect(player.pos[1], keys.join()).toBeLessThan(top + 1);
    }
  });
});
