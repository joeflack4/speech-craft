import { describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { FACES, meshChunk } from '../src/mesher';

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

describe('light under the ground', () => {
  /** How bright the top of the block at (8, 8, 8) is drawn, at its brightest corner. */
  const top = (world: World) => {
    const { positions, normals, colors } = meshChunk(world, 0, 0).solid!;
    let best = 0;
    for (let i = 0; i < positions.length; i += 3) {
      if (normals[i + 1] === 1 && positions[i] === 8 && positions[i + 1] === 9 && positions[i + 2] === 8) best = Math.max(best, colors[i]);
    }
    return best;
  };
  const floor = (roof: number) => {
    const world = new World(5);
    // An empty box, then a floor and some layers of roof.
    for (let x = -2; x < 18; x++) for (let z = -2; z < 18; z++) for (let y = 7; y < 64; y++) world.setBlock(x, y, z, B.air);
    for (let x = -2; x < 18; x++) for (let z = -2; z < 18; z++) {
      world.setBlock(x, 8, z, B.stone);
      for (let y = 0; y < roof; y++) world.setBlock(x, 13 + y, z, B.stone);
    }
    return world;
  };

  it('barely dims under a roof, is dark deep down, and lamps help', () => {
    const open = top(floor(0));
    expect(top(floor(1)) / open).toBeGreaterThan(0.85);
    const deep = floor(8);
    expect(top(deep) / open).toBeLessThan(0.45);
    deep.setBlock(9, 10, 8, B.lamp);
    expect(top(deep) / open).toBeGreaterThan(0.7);
  });
});
