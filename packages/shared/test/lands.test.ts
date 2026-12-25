import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, CHUNK_SIZE, GENERATOR, HEIGHT, World, biomeAt, blockDrops, chunkIndex, craftRecipes, detectTree, findSpawn, generateChunk, heightAt,
  isFlower, isLeaves, isLog, itemDef, lightCost, seaLevel, type Biome, type Vec3,
} from '../src';

const SEA = seaLevel();
const NEW = ['willow_leaves', 'jungle_log', 'jungle_leaves', 'amber_log', 'amber_leaves', 'gold_leaves', 'pine_needles', 'mud', 'moss_grass', 'litter', 'fern', 'toadstool', 'reeds', 'bluebell', 'tulip', 'seashell'] as const;

/** A column of each kind of land, looked for outward from the middle. */
function find(seed: number, biome: Biome): [number, number] {
  for (let r = 0; r < 4000; r += 16) {
    for (let a = 0; a < 48; a++) {
      const [x, z] = [Math.round(Math.cos(a / 48 * 7) * r), Math.round(Math.sin(a / 48 * 7) * r)];
      // The same well inside it, not at a ragged edge.
      if ([[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]].every(([dx, dz]) => biomeAt(seed, x + dx, z + dz) === biome)) return [x, z];
    }
  }
  throw new Error(`no ${biome} for seed ${seed}`);
}

/** Every block of the chunks round a spot, counted. */
function count(seed: number, [x, z]: [number, number]): Map<number, number> {
  const all = new Map<number, number>();
  for (let cx = -2; cx <= 2; cx++) {
    for (let cz = -2; cz <= 2; cz++) for (const b of generateChunk(seed, Math.floor(x / CHUNK_SIZE) + cx, Math.floor(z / CHUNK_SIZE) + cz)) all.set(b, (all.get(b) ?? 0) + 1);
  }
  return all;
}

describe('generator 3', () => {
  it('keeps the sea where it was, as the newer ones do', () => {
    expect([GENERATOR, SEA, seaLevel(3)]).toEqual([4, seaLevel(2), seaLevel(2)]);
  });

  it('has each kind of land with its own ground, trees and plants', () => {
    const wanted: [Biome, number[]][] = [
      ['jungle', [B.moss_grass, B.jungle_log, B.jungle_leaves, B.fern]],
      ['autumn', [B.litter, B.amber_log, B.amber_leaves, B.gold_leaves, B.toadstool]],
      ['swamp', [B.mud, B.willow_leaves, B.reeds, B.water]],
      ['mountains', [B.stone, B.snow, B.pine_needles, B.bluebell]],
      ['valley', [B.grass, B.tulip, B.bluebell, B.flower]],
      ['coast', [B.sand, B.water, B.seashell, B.jungle_log]],
      ['forest', [B.grass, B.log, B.leaves, B.fern]],
    ];
    for (const [biome, blocks] of wanted) {
      const all = count(1337, find(1337, biome));
      for (const b of blocks) expect(all.get(b) ?? 0, `${BLOCKS[b].key} in ${biome}`).toBeGreaterThan(0);
    }
  });

  it('has every kind within a long walk, for several seeds', () => {
    for (const seed of [1, 42, 987654]) {
      const seen = new Set<Biome>();
      for (let x = -900; x <= 900; x += 30) for (let z = -900; z <= 900; z += 30) seen.add(biomeAt(seed, x, z));
      expect([...seen].sort(), `seed ${seed}`).toEqual(['autumn', 'coast', 'desert', 'forest', 'jungle', 'lake', 'meadow', 'mountains', 'snowfield', 'swamp', 'valley']);
    }
  });

  it('changes height gently from one kind to the next, with peaks high in the mountains', () => {
    let [worst, peak] = [0, 0];
    for (const seed of [1, 1337]) {
      for (let z = -500; z <= 500; z += 100) {
        for (let x = -600, last = heightAt(seed, x, z); x < 600; x++) {
          const h = heightAt(seed, x + 1, z);
          worst = Math.max(worst, Math.abs(h - last));
          peak = Math.max(peak, h);
          last = h;
        }
      }
    }
    expect(worst).toBeLessThanOrEqual(5);
    expect(peak).toBeGreaterThan(SEA + 16);
    expect(peak).toBeLessThan(HEIGHT - 5);
  });

  it('runs rivers that join other water', () => {
    // Water reached by wading from one spot, within a square.
    const R = 300;
    let longest = 0;
    for (const seed of [1337, 42]) {
      const seen = new Uint8Array((R * 2) ** 2);
      const wet = new Uint8Array((R * 2) ** 2);
      for (let z = 0; z < R * 2; z++) for (let x = 0; x < R * 2; x++) wet[z * R * 2 + x] = heightAt(seed, x - R, z - R) < SEA ? 1 : 0;
      for (let start = 0; start < wet.length; start++) {
        if (!wet[start] || seen[start]) continue;
        const open = [start];
        seen[start] = 1;
        let [low, high] = [R * 2, 0];
        for (let n = 0; n < open.length; n++) {
          const i = open[n];
          low = Math.min(low, i % (R * 2));
          high = Math.max(high, i % (R * 2));
          for (const j of [i % (R * 2) ? i - 1 : -1, i % (R * 2) < R * 2 - 1 ? i + 1 : -1, i - R * 2, i + R * 2]) if (j >= 0 && j < wet.length && wet[j] && !seen[j]) { seen[j] = 1; open.push(j); }
        }
        longest = Math.max(longest, high - low);
      }
    }
    expect(longest).toBeGreaterThan(450);
  });

  it('holds its water, and nothing small floats', () => {
    for (const biome of ['swamp', 'coast', 'mountains', 'jungle'] as const) {
      const world = new World(1337);
      const [mx, mz] = find(1337, biome);
      const bad = { water: 0, plant: 0, trunk: 0 };
      for (let x = mx - 24; x < mx + 24; x++) {
        for (let z = mz - 24; z < mz + 24; z++) {
          for (let y = 2; y < HEIGHT; y++) {
            const b = world.getBlock(x, y, z);
            const under = world.getBlock(x, y - 1, z);
            if (b === B.water && [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => world.getBlock(x + dx, y + dy, z + dz) === B.air)) bad.water++;
            if (isFlower(b) && (under === B.air || under === B.water)) bad.plant++;
            if (isLog(b) && under === B.air) bad.trunk++;
          }
        }
      }
      expect(bad, biome).toEqual({ water: 0, plant: 0, trunk: 0 });
    }
  });

  it('is the same whatever was made before', () => {
    const first = generateChunk(42, 30, -20);
    generateChunk(43, 30, -20);
    generateChunk(42, 31, -20);
    expect(generateChunk(42, 30, -20)).toEqual(first);
  });

  it('starts a player in a friendly spot: meadow, flat, dry, solid, with wood a walk away', () => {
    for (let n = 0; n < 40; n++) {
      const seed = n * 7919 + 5;
      const [x, y, z] = findSpawn(seed).map(Math.floor);
      expect([biomeAt(seed, x, z), heightAt(seed, x, z)], `seed ${seed}`).toEqual(['meadow', y - 1]);
      expect(y - 1, `seed ${seed}`).toBeGreaterThan(SEA);
      const world = new World(seed);
      let holes = 0;
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) for (let dy = 0; dy <= 5; dy++) if (world.getBlock(x + dx, heightAt(seed, x + dx, z + dz) - dy, z + dz) === B.air) holes++;
      expect(holes, `seed ${seed}`).toBe(0);
      // Walking, a block up or down at a time, to beside a trunk.
      const seen = new Set([`${x},${z}`]);
      const open: Vec3[] = [[x, y - 1, z]];
      let wood = false;
      for (let i = 0; i < open.length && !wood; i++) {
        const [ax, h, az] = open[i];
        for (const [bx, bz] of [[ax + 1, az], [ax - 1, az], [ax, az + 1], [ax, az - 1]]) {
          if (isLog(world.getBlock(bx, h + 1, bz)) || isLog(world.getBlock(bx, h + 2, bz))) wood = true;
          const next = heightAt(seed, bx, bz);
          if (seen.has(`${bx},${bz}`) || Math.hypot(bx - x, bz - z) > 40 || next < SEA || Math.abs(next - h) > 1) continue;
          seen.add(`${bx},${bz}`);
          open.push([bx, next, bz]);
        }
      }
      expect(wood, `wood for seed ${seed}`).toBe(true);
    }
  });
});

describe('the new blocks', () => {
  it('can all be dug, held and put to use', () => {
    const used = new Set(craftRecipes().flatMap((r) => Object.keys(r.inputs)));
    for (const key of NEW) {
      const id = B[key];
      expect(BLOCKS[id].dig, key).toBeDefined();
      expect(itemDef(key)?.block, key).toBe(id);
      // Ground with a cover gives the dirt under it, like grass.
      if (key === 'moss_grass' || key === 'litter') expect(blockDrops(id)).toEqual([{ item: 'dirt', count: 1 }]);
      else {
        expect(blockDrops(id), key).toEqual([{ item: key, count: 1 }]);
        expect(used.has(key), `a recipe takes ${key}`).toBe(true);
      }
      expect(lightCost(id), key).toBe(isFlower(id) ? 1 : isLeaves(id) ? 2 : 0);
    }
    for (const log of ['jungle_log', 'amber_log']) expect(craftRecipes().find((r) => r.output.item === 'planks' && r.inputs[log])).toMatchObject({ output: { count: 4 } });
    expect(NEW.map((k) => B[k])).toEqual(NEW.map((_, i) => 200 + i));
  });

  it('make trees that are found whole, of their own wood and leaves', () => {
    for (const [biome, log, leaves] of [['jungle', B.jungle_log, B.jungle_leaves], ['autumn', B.amber_log, B.amber_leaves], ['swamp', B.log, B.willow_leaves]] as const) {
      const world = new World(1337);
      const [mx, mz] = find(1337, biome);
      const get = (x: number, y: number, z: number) => world.getBlock(x, y, z);
      let found: ReturnType<typeof detectTree> = null;
      for (let x = mx - 30; x < mx + 30 && !found; x++) {
        for (let z = mz - 30; z < mz + 30 && !found; z++) {
          for (let y = SEA; y < HEIGHT && !found; y++) {
            const tree = get(x, y, z) === log ? detectTree(get, [x, y, z]) : null;
            if (tree?.cells.some((c) => c[3] === leaves)) found = tree;
          }
        }
      }
      expect(found, biome).not.toBeNull();
      expect(found!.cells.every(([x, y, z, b]) => get(x, y, z) === b)).toBe(true);
      expect(world.groundY(found!.root[0], found!.root[2])).toBeLessThan(found!.root[1]);
    }
  });
});
