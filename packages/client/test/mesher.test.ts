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
