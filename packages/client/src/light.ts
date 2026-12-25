/**
 * A simple darkening under the ground, until there is real light: a cell is dimmer the more blocks lie between it and the sky,
 * so one roof barely shows and a cave is dark. Lamps and lanternstone brighten what is near them.
 */
import { B, CHUNK_SIZE, HEIGHT, isOpaque } from '@speech-craft/shared';

/** Brightness by the number of blocks overhead. */
const COVERED = [1, 0.91, 0.8, 0.68, 0.58, 0.5, 0.45, 0.42, 0.4];
const WIDE = CHUNK_SIZE + 2;

/** The light a glowing block gives around it, worked out once. */
function glow(block: number, strength: number, reach: number) {
  const around: [number, number, number, number][] = [];
  for (let y = -reach; y <= reach; y++) {
    for (let z = -reach; z <= reach; z++) {
      for (let x = -reach; x <= reach; x++) {
        const lit = Math.min(1, strength - Math.hypot(x, y, z) / (reach + 2));
        if (lit > COVERED[COVERED.length - 1]) around.push([x, y, z, lit]);
      }
    }
  }
  return { block, reach, around };
}
const GLOWS = [glow(B.lamp, 1.1, 5), glow(B.floor_lamp, 1, 4), glow(B.lanternstone_block, 1, 5), glow(B.lanternstone_ore, 0.8, 3), glow(B.furnace_lit, 0.8, 3)];

/** Which blocks keep the sky out. Trees don't count, or every wood would be gloomy. */
const COVERS = Uint8Array.from({ length: 256 }, (_, b) => (b !== B.leaves && b !== B.log && isOpaque(b) ? 1 : 0));

/** `around` is the 3x3 chunks, centre fifth. The result takes chunk-local coordinates from one outside the chunk. */
export function daylight(around: Uint8Array[]): (x: number, y: number, z: number) => number {
  const level = new Float32Array(WIDE * WIDE * HEIGHT).fill(1);
  const index = (x: number, y: number, z: number) => (y * WIDE + z + 1) * WIDE + x + 1;
  let dim = false;
  for (let z = -1; z <= CHUNK_SIZE; z++) {
    for (let x = -1; x <= CHUNK_SIZE; x++) {
      const data = around[(Math.floor(z / CHUNK_SIZE) + 1) * 3 + Math.floor(x / CHUNK_SIZE) + 1];
      const column = ((z + CHUNK_SIZE) % CHUNK_SIZE) * CHUNK_SIZE + ((x + CHUNK_SIZE) % CHUNK_SIZE);
      // Down to the first roof everything is in daylight already.
      let y = HEIGHT - 1;
      while (y >= 0 && !COVERS[data[y * CHUNK_SIZE * CHUNK_SIZE + column]]) y--;
      let cover = 0;
      for (; y >= 0; y--) {
        const covers = COVERS[data[y * CHUNK_SIZE * CHUNK_SIZE + column]];
        if (cover) level[index(x, y, z)] = COVERED[Math.min(cover, COVERED.length - 1)];
        cover += covers;
        // Under the top of the ground there is only shade if something here is hollow or clear.
        if (cover && !covers) dim = true;
      }
    }
  }

  if (dim) {
    around.forEach((data, chunk) => {
      for (const { block, reach, around: cells } of GLOWS) {
        for (let i = data.indexOf(block); i >= 0; i = data.indexOf(block, i + 1)) {
          const lx = (i % CHUNK_SIZE) + ((chunk % 3) - 1) * CHUNK_SIZE;
          const lz = (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE) + (Math.floor(chunk / 3) - 1) * CHUNK_SIZE;
          const ly = Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE));
          if (lx < -1 - reach || lx > CHUNK_SIZE + reach || lz < -1 - reach || lz > CHUNK_SIZE + reach) continue;
          for (const [dx, dy, dz, lit] of cells) {
            const x = lx + dx;
            const y = ly + dy;
            const z = lz + dz;
            if (x < -1 || x > CHUNK_SIZE || z < -1 || z > CHUNK_SIZE || y < 0 || y >= HEIGHT) continue;
            const at = index(x, y, z);
            if (lit > level[at]) level[at] = lit;
          }
        }
      }
    });
  }

  return (x, y, z) => (y < 0 || y >= HEIGHT ? 1 : level[index(x, y, z)]);
}
