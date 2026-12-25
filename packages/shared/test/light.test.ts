import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, BLOCK_LIST, CHUNK_SIZE, HEIGHT, LIGHT_SOURCES, MAX_LIGHT, World, blockLight, chunkIndex, chunkLight, lightCost, lightIndex, lightFrom,
  shapeId, skyLight, toggled,
} from '../src';

const around = (world: World, cx: number, cz: number): Uint8Array[] => {
  const out: Uint8Array[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push(world.chunk(cx + dx, cz + dz));
  return out;
};
/** [sky, block] as the chunk calculation has it. */
const grid = (world: World, cx = 0, cz = 0) => {
  const light = chunkLight(around(world, cx, cz));
  return (x: number, y: number, z: number): [number, number] => {
    const v = light[lightIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)];
    return [v >> 4, v & 15];
  };
};
/** The same, one cell at a time, as the server asks for it. */
const asked = (world: World) => (x: number, y: number, z: number): [number, number] => {
  const get = (a: number, b: number, c: number) => world.getBlock(a, b, c);
  return [skyLight(get, x, y, z), blockLight(get, x, y, z)];
};

/** A flat stone floor at height 20 with nothing above it, three chunks each way and more. */
function flat() {
  const world = new World(5, 1);
  for (let x = -32; x < 48; x++) for (let z = -32; z < 48; z++) for (let y = 1; y < HEIGHT; y++) world.setBlock(x, y, z, y <= 20 ? B.stone : B.air);
  return world;
}
const fill = (world: World, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b: number) => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) world.setBlock(x, y, z, b);
};
const both = (world: World, x: number, y: number, z: number) => {
  const a = grid(world, Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE))(x, y, z);
  expect(asked(world)(x, y, z)).toEqual(a);
  return a;
};

describe('light rules', () => {
  it('lets through what would let the rain in, and water and leaves cost more', () => {
    for (const id of [B.air, B.glass, B.flower, B.torch, B.ladder, B.fence, B.gate, toggled(B.door), toggled(B.trapdoor), B.dewcup, B.sapling, B.goldtuft_3]) expect(lightCost(id), BLOCKS[id].key).toBe(1);
    for (const id of [B.stone, B.log, B.planks, B.lamp, B.wool_red, B.wood_slab, B.stone_stairs, B.door, B.trapdoor, B.soil, shapeId('wood_slab', 0, 1)]) expect(lightCost(id), BLOCKS[id].key).toBe(0);
    expect([lightCost(B.water), lightCost(B.leaves)]).toEqual([2, 2]);
  });
  it('has nothing brighter than 14', () => {
    for (const level of Object.values(LIGHT_SOURCES)) expect(level).toBeLessThanOrEqual(14);
    expect([B.lamp, B.lanternstone_block, B.lanternstone_ore, B.furnace_lit, B.torch, shapeId('torch', 3)].map(lightFrom)).toEqual([14, 14, 9, 12, 13, 13]);
    // Three of them are a lit furnace facing another way.
    expect(BLOCK_LIST.filter((b) => lightFrom(b.id)).length).toBe(13);
  });
});

describe('spreading', () => {
  it('fills the open air with sky light and falls straight down a shaft', () => {
    const world = flat();
    fill(world, 8, 8, 5, 20, 8, 8, B.air);
    expect(both(world, 8, 30, 8)).toEqual([15, 0]);
    expect(both(world, 8, 5, 8)).toEqual([15, 0]);
    expect(both(world, 9, 5, 8)).toEqual([0, 0]);
  });
  it('loses 1 a block from a lamp, round corners and over chunk borders', () => {
    const world = flat();
    world.setBlock(8, 21, 8, B.lamp);
    for (let d = 1; d <= 14; d++) expect(both(world, 8 + d, 21, 8)[1]).toBe(14 - d);
    expect(both(world, 9, 22, 9)[1]).toBe(11);
    // Into the next chunk, worked out from there.
    expect(grid(world, 1, 0)(17, 21, 8)).toEqual([15, 5]);
  });
  it('is stopped by whole blocks, and goes round them', () => {
    const world = flat();
    world.setBlock(8, 21, 8, B.lamp);
    fill(world, 10, 10, 21, 30, -10, 26, B.stone);
    // The long way, over the wall's end, is too far.
    expect(both(world, 11, 21, 8)[1]).toBe(0);
    world.setBlock(10, 21, 8, B.glass);
    expect(both(world, 11, 21, 8)[1]).toBe(11);
  });
  it('dims a little under leaves and in water', () => {
    const world = flat();
    fill(world, -20, 36, 25, 25, -20, 36, B.leaves);
    expect(both(world, 8, 21, 8)).toEqual([14, 0]);
    fill(world, -20, 36, 26, 26, -20, 36, B.leaves);
    expect(both(world, 8, 21, 8)).toEqual([13, 0]);
    const sea = flat();
    fill(sea, -20, 36, 21, 26, -20, 36, B.water);
    expect(both(sea, 8, 21, 8)).toEqual([9, 0]);
  });
});

describe('adding and taking away', () => {
  const same = (a: World, b: World) => expect(chunkLight(around(a, 0, 0))).toEqual(chunkLight(around(b, 0, 0)));

  it('a lamp', () => {
    const world = flat();
    const before = chunkLight(around(world, 0, 0));
    world.setBlock(3, 21, 3, B.lamp);
    expect(both(world, 4, 21, 3)[1]).toBe(13);
    world.setBlock(3, 21, 3, B.air);
    expect(chunkLight(around(world, 0, 0))).toEqual(before);
    same(world, flat());
  });
  it('a roof', () => {
    const world = flat();
    // A roof wider than the light can creep under, then a hole in it.
    fill(world, -30, 45, 30, 30, -30, 45, B.stone);
    expect(both(world, 8, 21, 8)).toEqual([0, 0]);
    world.setBlock(8, 30, 8, B.air);
    expect(both(world, 8, 21, 8)).toEqual([15, 0]);
    expect(both(world, 11, 21, 8)).toEqual([12, 0]);
    expect(grid(world, -1, 0)(-1, 21, 8)).toEqual([6, 0]);
    world.setBlock(8, 30, 8, B.stone);
    expect(both(world, 11, 21, 8)).toEqual([0, 0]);
  });
});

describe('borders and agreement', () => {
  /** A generator 2 world with caves, and lights scattered through them. */
  function caves() {
    const world = new World(1337, 2);
    const lights = [B.torch, B.lamp, B.furnace_lit, B.lanternstone_ore, B.water, B.leaves, B.wood_slab, B.door, B.glass];
    let n = 0;
    for (let x = -30; x < 46; x += 5) for (let z = -30; z < 46; z += 7) for (let y = 4; y < 44; y += 3) {
      if (world.getBlock(x, y, z) === B.air) world.setBlock(x, y, z, lights[n++ % lights.length]);
    }
    return world;
  }
  const world = caves();

  it('gives the same level for a cell from both chunks that hold it', () => {
    for (const [cx, cz, dx, dz] of [[0, 0, 1, 0], [0, 0, 0, 1], [-1, -1, 1, 1]]) {
      const [a, b] = [grid(world, cx, cz), grid(world, cx + dx, cz + dz)];
      // The last row of one and the margin of the other.
      const x = dx ? (cx + 1) * CHUNK_SIZE - 1 : cx * CHUNK_SIZE + 4;
      const z = dz ? (cz + 1) * CHUNK_SIZE - 1 : cz * CHUNK_SIZE + 4;
      for (let y = 0; y < HEIGHT; y++) {
        expect(b(x, y, z)).toEqual(a(x, y, z));
        expect(b(x + dx, y, z + dz)).toEqual(a(x + dx, y, z + dz));
      }
    }
  });
  it('gives the server, cell by cell, what the client bakes', () => {
    const level = grid(world);
    const ask = asked(world);
    let some = 0;
    for (let y = 1; y < 48; y += 2) for (let z = -1; z <= CHUNK_SIZE; z += 3) for (let x = -1; x <= CHUNK_SIZE; x += 3) {
      const a = level(x, y, z);
      expect(ask(x, y, z), `${x},${y},${z}`).toEqual(a);
      if (a[0] > 0 && a[0] < MAX_LIGHT || a[1]) some++;
    }
    expect(some).toBeGreaterThan(100);
  });
  it('only reads the world, old or new', () => {
    for (const gen of [1, 2]) {
      const built = new World(1337, gen);
      built.setBlock(2, 40, 2, B.torch);
      const [data, edits] = [built.chunk(0, 0).slice(), built.serializeEdits()];
      chunkLight(around(built, 0, 0));
      asked(built)(3, 40, 2);
      expect(built.chunk(0, 0)).toEqual(data);
      expect(built.serializeEdits()).toEqual(edits);
      expect(data[chunkIndex(2, 40, 2)]).toBe(B.torch);
    }
  });
});
