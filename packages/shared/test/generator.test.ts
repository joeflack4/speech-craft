import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  B, GIVE_BLOCKS, MATERIALS, World, blockDrops, chunkIndex, craftRecipe, findSpawn, generateChunk, heightAt, itemDef, registerItem, seaLevel,
} from '@speech-craft/shared';
import { isCave } from '../src/caves';

const CHUNKS = [[0, 0], [3, -2], [-5, 7], [20, 20], [-31, -14]];
const ORES = [B.coal_ore, B.iron_ore, B.diamond_ore, B.lanternstone_ore, B.breezestone_ore];

describe('generator 1, the one worlds were saved with', () => {
  // Taken from the code before there were versions. If one of these changes, the ground moves under people's builds.
  const stored: [number, string, number[]][] = [
    [1337, '92886c3c05824d7973b71cd9a05386ac6029e3903fef14312598cfc7bcd9ed5a', [30.5, 26, 30.5]],
    [42, '75d9a52dc21b596ed0332c22af15bdadd137b0adad315681549b2bd2a556ab30', [0.5, 24, 0.5]],
    [987654, 'edb8aecc492e9c8236504a6bda335c522d41ef7f1188cd58dcd67e23a874e269', [-12.5, 27, -12.5]],
  ];
  it('makes the same ground, block for block', () => {
    for (const [seed, hash, spawn] of stored) {
      const all = createHash('sha256');
      for (const [x, z] of CHUNKS) all.update(generateChunk(seed, x, z, 1));
      expect(all.digest('hex')).toBe(hash);
      expect(findSpawn(seed, 1)).toEqual(spawn);
    }
  });
});

describe('generator 2, as worlds were saved with it', () => {
  // Taken before there was a generator 3: many chunks near and far of each seed, and where a player starts.
  const stored: [number, string, number[]][] = [
    [1, '4794733814b02b45a88fa01e19edd6a23b1c70552ab5fd856143d04c2a35595a', [34.5, 38, 34.5]],
    [42, 'cb8728b7112f980ac5d9413e777b0ce0f2999dc734a65736d880e30687fc0fe6', [0.5, 36, 0.5]],
    [1337, '4e6fca137925e49a9f1e236beeec766984bb2d95544b5dfd399671af62af7559', [30.5, 37, -29.5]],
    [987654, '5d0ca0873a1232eae525cea441ea7c44161e9cf84f8768cceec42e3500437ccd', [22.5, 37, 9.5]],
    [2024, '9d59c7836bd2fd56cc478acd2baeb16da09fadd66baff3afa245685b81ee9bca', [59.5, 35, 59.5]],
  ];
  it('makes the same ground, block for block', () => {
    for (const [seed, hash, spawn] of stored) {
      const all = createHash('sha256');
      for (let x = -40; x <= 40; x += 8) for (let z = -40; z <= 40; z += 8) all.update(generateChunk(seed, x, z, 2));
      for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) all.update(generateChunk(seed, x, z, 2));
      expect(all.digest('hex')).toBe(hash);
      expect(findSpawn(seed, 2)).toEqual(spawn);
    }
  });
});

describe('generator 2', () => {
  const SEEDS = [1, 42, 1337];
  /** A square of chunks, with a way to look at any block in it. */
  const area = (seed: number, size = 6) => {
    const world = new World(seed, 2);
    const chunks = [];
    for (let cx = -size / 2; cx < size / 2; cx++) for (let cz = -size / 2; cz < size / 2; cz++) chunks.push({ cx, cz, data: world.chunk(cx, cz) });
    return { world, chunks };
  };
  const columns = (seed: number, run: (data: Uint8Array, lx: number, lz: number, x: number, z: number, h: number) => void) => {
    for (const { cx, cz, data } of area(seed).chunks) {
      for (let lx = 0; lx < 16; lx++) for (let lz = 0; lz < 16; lz++) run(data, lx, lz, cx * 16 + lx, cz * 16 + lz, heightAt(seed, cx * 16 + lx, cz * 16 + lz, 2));
    }
  };

  it('is the same every time, whatever was made before', () => {
    const first = generateChunk(42, 3, -2, 2);
    generateChunk(42, 4, -2, 2);
    generateChunk(43, 3, -2, 2);
    expect(generateChunk(42, 3, -2, 2)).toEqual(first);
    expect(generateChunk(43, 3, -2, 2)).not.toEqual(first);
  });

  it('keeps the old landscape, only higher', () => {
    for (let x = -200; x < 200; x += 7) expect(heightAt(42, x, x * 3, 2)).toBe(heightAt(42, x, x * 3, 1) + seaLevel(2) - seaLevel(1));
  });

  it('carves caves that carry on across chunk borders', () => {
    // Each block agrees with a rule that knows nothing about chunks.
    const height = (x: number, z: number) => heightAt(7, x, z, 2);
    let caves = 0;
    let wrong = 0;
    for (const [cx, cz] of [[0, 0], [1, 0], [0, 1], [-1, -1]]) {
      const data = generateChunk(7, cx, cz, 2);
      for (let lx = 0; lx < 16; lx++) for (let lz = 0; lz < 16; lz++) {
        const [x, z] = [cx * 16 + lx, cz * 16 + lz];
        for (let y = 0; y <= height(x, z); y++) {
          const cave = isCave(7, x, y, z, height, seaLevel(2));
          if (cave) caves++;
          if (cave !== (data[chunkIndex(lx, y, lz)] === B.air)) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
    expect(caves).toBeGreaterThan(500);
  });

  it('leaves the bottom solid, water held and nothing that grows in the air', () => {
    for (const seed of SEEDS) {
      const { world } = area(seed);
      const bad = { bottom: 0, water: 0, flower: 0, trunk: 0 };
      for (let x = -47; x < 47; x++) {
        for (let z = -47; z < 47; z++) {
          for (let y = 0; y < 64; y++) {
            const b = world.getBlock(x, y, z);
            if (y < 2 && b === B.air) bad.bottom++;
            if (b === B.water && [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => world.getBlock(x + dx, y + dy, z + dz) === B.air)) bad.water++;
            if (b === B.flower && world.getBlock(x, y - 1, z) === B.air) bad.flower++;
            if (b === B.log && world.getBlock(x, y - 1, z) === B.air) bad.trunk++;
          }
        }
      }
      expect(bad).toEqual({ bottom: 0, water: 0, flower: 0, trunk: 0 });
    }
  });

  it('hollows out between a tenth and a fifth of the underground, with openings', () => {
    const shares: number[] = [];
    for (const seed of SEEDS) {
      let under = 0;
      let air = 0;
      let mouths = 0;
      columns(seed, (data, lx, lz, _x, _z, h) => {
        for (let y = 2; y < h - 3; y++) { under++; if (data[chunkIndex(lx, y, lz)] === B.air) air++; }
        if (data[chunkIndex(lx, h, lz)] === B.air) mouths++;
      });
      shares.push(air / under);
      expect(air / under).toBeGreaterThan(0.05);
      expect(mouths).toBeGreaterThan(0);
    }
    const mean = shares.reduce((a, b) => a + b) / shares.length;
    expect(mean).toBeGreaterThan(0.1);
    expect(mean).toBeLessThan(0.2);
  });

  it('puts ores at their depths, coal the commonest and diamond the rarest', () => {
    const count: Record<number, number> = {};
    const range: Record<number, [number, number]> = {};
    let notOnHills = 0;
    let buried = 0;
    for (const seed of [...SEEDS, 5, 99]) {
      columns(seed, (data, lx, lz, _x, _z, h) => {
        for (let y = 0; y < 64; y++) {
          const b = data[chunkIndex(lx, y, lz)];
          if (!ORES.includes(b)) continue;
          count[b] = (count[b] ?? 0) + 1;
          range[b] = [Math.min(y, range[b]?.[0] ?? y), Math.max(y, range[b]?.[1] ?? y)];
          if (b === B.breezestone_ore && h < seaLevel(2) + 8) notOnHills++;
          if (y > h - 4) buried++;
        }
      });
    }
    expect(buried).toBe(0);
    expect(notOnHills).toBe(0);
    for (const ore of ORES) expect(count[ore], `ore ${ore}`).toBeGreaterThan(50);
    expect(count[B.coal_ore]).toBeGreaterThan(count[B.iron_ore]);
    expect(count[B.iron_ore]).toBeGreaterThan(count[B.diamond_ore] * 4);
    expect(range[B.diamond_ore][1]).toBeLessThanOrEqual(14);
    expect(range[B.iron_ore][1]).toBeLessThanOrEqual(31);
    expect(range[B.coal_ore][0]).toBeGreaterThanOrEqual(17);
    expect(range[B.breezestone_ore][0]).toBeGreaterThanOrEqual(35);
  });

  it('never starts a player in or over a cave, for many seeds', () => {
    for (let seed = 0; seed < 60; seed++) {
      const world = new World(seed * 7919, 2);
      const [x, y, z] = findSpawn(seed * 7919, 2).map(Math.floor);
      expect(heightAt(seed * 7919, x, z, 2), `seed ${seed}`).toBe(y - 1);
      let holes = 0;
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
        const h = heightAt(seed * 7919, x + dx, z + dz, 2);
        for (let dy = 0; dy <= 5; dy++) if (world.getBlock(x + dx, h - dy, z + dz) === B.air) holes++;
      }
      expect(holes, `seed ${seed}`).toBe(0);
    }
  });

  it('counts the hillside, not the cave floor, as the ground at an opening', () => {
    const seed = 1337;
    let mouth: [number, number, number] | undefined;
    columns(seed, (data, lx, lz, x, z, h) => { if (!mouth && data[chunkIndex(lx, h, lz)] === B.air) mouth = [x, h, z]; });
    const [x, h, z] = mouth!;
    const world = new World(seed, 2);
    expect(world.getBlock(x, h, z)).toBe(B.air);
    expect(world.groundY(x, z)).toBe(h);
    // Once somebody has dug or built there, what is really there counts.
    world.setBlock(x, h, z, B.air);
    expect(world.groundY(x, z)).toBeLessThan(h);
  });
});

describe('materials', () => {
  it('need a good enough pickaxe', () => {
    const picks = ([1, 2, 3] as const).map((tier) => registerItem({ id: `test_pick_${tier}`, name: 'Pick', tool: { kind: 'pickaxe', tier, speed: 2, damage: 2, uses: 9 } }));
    const needs = [[B.coal_ore, 1, 'coal'], [B.breezestone_ore, 1, 'breezestone'], [B.iron_ore, 2, 'raw_iron'], [B.lanternstone_ore, 2, 'lanternstone'], [B.diamond_ore, 3, 'diamond']] as const;
    for (const [block, tier, item] of needs) {
      expect(blockDrops(block)).toEqual([]);
      if (tier > 1) expect(blockDrops(block, picks[tier - 2])).toEqual([]);
      expect(blockDrops(block, picks[tier - 1])).toEqual([{ item, count: 1 }]);
      expect(itemDef(item)).toBeDefined();
    }
  });

  it('pack into storage blocks and back', () => {
    for (const id of ['coal', 'iron', 'diamond', 'lanternstone', 'breezestone']) {
      expect(craftRecipe(`${id}_block`)).toMatchObject({ inputs: { [id]: 9 }, output: { item: `${id}_block`, count: 1 } });
      expect(craftRecipe(`${id}_from_block`)).toMatchObject({ inputs: { [`${id}_block`]: 1 }, output: { item: id, count: 9 } });
      expect(GIVE_BLOCKS).toContain(`${id}_block`);
      expect(MATERIALS).toContain(`${id}_block`);
    }
  });
});
