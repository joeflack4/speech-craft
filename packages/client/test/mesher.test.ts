import { describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { FACES, meshChunk as mesh } from '../src/mesher';

/** A block at a time: greedy.test.ts covers the joining of faces. */
const meshChunk = (world: World, cx: number, cz: number) => mesh(world, cx, cz, undefined, undefined, false);

describe('mesher', () => {
  it('winds every face outward', () => {
    for (const { n, corners } of FACES) {
      const [a, b, c, d] = corners;
      for (const [p, q, r] of [[a, b, c], [c, b, d]]) {
        const u = q.map((v, i) => v - p[i]);
        const w = r.map((v, i) => v - p[i]);
        const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        expect(Math.sign(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2])).toBe(1);
      }
    }
  });
  it('draws only faces that can be seen: a lone block adds six', () => {
    const world = new World(5);
    const before = meshChunk(world, 0, 0).solid!.indices.length;
    world.setBlock(8, 60, 8, B.stone);
    expect(meshChunk(world, 0, 0).solid!.indices.length - before).toBe(36);
  });
});

describe('light in the mesh', () => {
  /** Sky and block light on the top of the block at (8, 8, 8), at its brightest corner. */
  const top = (world: World) => {
    const { positions, normals, light } = meshChunk(world, 0, 0).solid!;
    const best = [0, 0];
    for (let i = 0; i < positions.length / 3; i++) {
      const [x, y, z] = positions.subarray(i * 3, i * 3 + 3);
      if (normals[i * 3 + 1] !== 1 || x !== 8 || y !== 9 || z !== 8) continue;
      best[0] = Math.max(best[0], light[i * 2]);
      best[1] = Math.max(best[1], light[i * 2 + 1]);
    }
    return best;
  };
  const floor = (roof: boolean) => {
    const world = new World(5);
    // An empty box, then a floor and a roof.
    for (let x = -16; x < 32; x++) for (let z = -16; z < 32; z++) for (let y = 7; y < 64; y++) world.setBlock(x, y, z, B.air);
    for (let x = -16; x < 32; x++) for (let z = -16; z < 32; z++) {
      world.setBlock(x, 8, z, B.stone);
      if (roof) world.setBlock(x, 13, z, B.stone);
    }
    return world;
  };

  it('keeps sky light and block light apart', () => {
    expect(top(floor(false))).toEqual([1, 0]);
    const room = floor(true);
    expect(top(room)).toEqual([0, 0]);
    room.setBlock(9, 9, 8, B.torch);
    const [sky, lamp] = top(room);
    expect(sky).toBe(0);
    expect(lamp).toBeGreaterThan(0.7);
  });

  it('bakes the same shade whatever the light', () => {
    const shades = (world: World) => [...meshChunk(world, 0, 0).solid!.colors];
    const [dark, lit] = [floor(true), floor(true)];
    lit.setBlock(20, 9, 8, B.lamp);
    expect(shades(lit)).toEqual(shades(dark));
  });
});
