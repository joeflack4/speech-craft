/** How long chunks take to build, and how big they come out, without a browser: npx tsx packages/client/bench/mesh.ts */
import { CHUNK_SIZE, chunkLight } from '@speech-craft/shared';
import { aroundChunk, meshChunk } from '../src/mesher';
import { SCENES, setup, worldOf } from './scenes';

for (const scene of SCENES) {
  const s = setup(scene);
  const world = worldOf(s);
  const [px, , pz] = s.path(0).pos;
  const [cx, cz] = [Math.floor(px / CHUNK_SIZE), Math.floor(pz / CHUNK_SIZE)];
  const light: number[] = [];
  const build: number[] = [];
  let triangles = 0;
  let bytes = 0;
  for (let pass = 0; pass < 4; pass++) for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    const around = aroundChunk(world, cx + dx, cz + dz);
    const t0 = performance.now();
    const grid = chunkLight(around);
    const t1 = performance.now();
    const mesh = meshChunk(world, cx + dx, cz + dz, around, grid);
    const t2 = performance.now();
    if (!pass) continue;
    light.push(t1 - t0);
    build.push(t2 - t1);
    if (pass === 1) for (const m of Object.values(mesh)) {
      triangles += m.indices.length / 3;
      bytes += Object.values(m).reduce((sum, a) => sum + (a as Float32Array).byteLength, 0);
    }
  }
  const median = (list: number[]) => +list.sort((a, b) => a - b)[list.length >> 1].toFixed(2);
  console.log(JSON.stringify({ scene, lightMs: median(light), meshMs: median(build), trianglesPerChunk: Math.round(triangles / 49), kBPerChunk: Math.round(bytes / 49 / 1000) }));
}
