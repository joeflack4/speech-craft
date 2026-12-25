import { describe, expect, it } from 'vitest';
import { B, World, hash } from '@speech-craft/shared';
import { ATLAS_COLS, FACES, INSET, meshChunk, type ChunkMesh } from '../src/mesher';

const round = (list: ArrayLike<number>) => Array.from(list, (v) => Math.round(v * 1e4) / 1e4).join(' ');

/**
 * Every face a block at a time, with the picture, shade and light that reach the screen. A joined face is cut back into
 * its blocks and given what tiled.ts would give each, so it must come out as if it had never been joined.
 */
function faces(mesh: ChunkMesh): [string, number[]][] {
  const out: [string, number[]][] = [];
  for (const [layer, m] of Object.entries(mesh)) {
    for (let q = 0; q < m.positions.length / 12; q++) {
      const part = (a: Float32Array, size: number) => Array.from({ length: 4 }, (_, k) => [...a.subarray((q * 4 + k) * size, (q * 4 + k + 1) * size)]);
      const [pos, uv, colour, light, normal] = [part(m.positions, 3), part(m.uvs, 2), part(m.colors, 3), part(m.light, 2), [...m.normals.subarray(q * 12, q * 12 + 3)]];
      // Where it is and what picture is on it, then its shade and light.
      const face = (p: number[][], t: number[][], c: number[][]) => out.push([`${layer} ${round(normal)} ${round(p.flat())} ${round(t.flat())}`, [...c.flat(), ...light.flat()]]);
      if (uv[0][0] >= 0) { face(pos, uv, colour); continue; }
      const corners = FACES.find((f) => f.n.every((v, i) => v === normal[i]))!.corners;
      const low = [0, 1, 2].map((i) => Math.min(...pos.map((p) => p[i])));
      const span = [0, 1, 2].map((i) => Math.max(...pos.map((p) => p[i])) - low[i]);
      // Along the normal there is nothing to cut.
      const count = span.map((s) => Math.max(1, Math.round(s)));
      const tile = -uv[0][0] - 1;
      for (let x = 0; x < count[0]; x++) for (let y = 0; y < count[1]; y++) for (let z = 0; z < count[2]; z++) {
        const p = corners.map((c) => [x, y, z].map((v, i) => low[i] + (span[i] ? v + c[i] : 0)));
        const t = corners.map((c) => {
          const [u, v] = (normal[1] ? [c[0], c[2]] : [normal[0] ? c[2] : c[0], c[1]]).map((w) => Math.min(1 - INSET, Math.max(INSET, w)));
          return [(tile % ATLAS_COLS + u) / ATLAS_COLS, 1 - (Math.floor(tile / ATLAS_COLS) + 1 - v) / ATLAS_COLS].map(Math.fround);
        });
        const cell = [0, 1, 2].map((i) => Math.floor(p.reduce((sum, at) => sum + at[i], 0) / 4 - normal[i] * 0.5));
        const jitter = uv[0][1] % 2 ? 0.94 + hash(5, cell[0], cell[1], cell[2]) * 0.1 : 1;
        face(p, t, colour.map((c) => c.map((v) => v * jitter)));
      }
    }
  }
  return out.sort(([a, x], [b, y]) => a.localeCompare(b) || x[0] - y[0]);
}

/** The same faces, give or take the last digit of a 32-bit number. */
function same(joined: ChunkMesh, single: ChunkMesh): void {
  const [a, b] = [faces(joined), faces(single)];
  expect(a.map(([at]) => at)).toEqual(b.map(([at]) => at));
  expect(Math.max(...a.map(([, values], i) => Math.max(...values.map((v, k) => Math.abs(v - b[i][1][k])))))).toBeLessThan(1e-5);
}

/** A jumble over chunk (0, 0) and past its edges, with flat floors and walls for faces to be joined on. */
function jumble(seed: number): World {
  const world = new World(seed);
  const blocks = [B.stone, B.stone, B.dirt, B.grass, B.log, B.glass, B.water, B.leaves, B.lamp, B.wood_slab, B.stone_stairs, B.fence, B.torch, B.flower];
  for (let x = -6; x < 22; x++) for (let z = -6; z < 22; z++) {
    for (let y = 28; y < 46; y++) world.setBlock(x, y, z, hash(seed, x, y, z) < 0.12 ? blocks[Math.floor(hash(seed + 1, x, y, z) * blocks.length)] : B.air);
    world.setBlock(x, 30, z, x < 6 ? B.water : B.grass);
    if (x > 3 && z > 9) world.setBlock(x, 38, z, B.stone);
    if (z === 7) for (let y = 31; y < 35; y++) world.setBlock(x, y, z, y > 32 ? B.glass : B.brick);
  }
  return world;
}

describe('joined faces', () => {
  it.each([1, 2, 3, 4])('show the same surface, picture, shade and light (jumble %i)', (seed) => {
    const world = jumble(seed);
    for (const [cx, cz] of [[0, 0], [-1, 0], [1, 1]]) {
      const [joined, single] = [meshChunk(world, cx, cz), meshChunk(world, cx, cz, undefined, undefined, false)];
      same(joined, single);
    }
  });
  it('do the same on untouched land, with far fewer of them', () => {
    const world = new World(9);
    let [joined, single] = [0, 0];
    for (let cx = -2; cx < 2; cx++) {
      const [a, b] = [meshChunk(world, cx, 0), meshChunk(world, cx, 0, undefined, undefined, false)];
      same(a, b);
      joined += a.solid!.indices.length;
      single += b.solid!.indices.length;
    }
    expect(joined).toBeLessThan(single * 0.9);
  });
});
