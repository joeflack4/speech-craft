import { B } from './blocks';
import { fbm2, hash, noise2 } from './noise';

export const CHUNK_SIZE = 16;
export const HEIGHT = 64;
export const SEA_LEVEL = 20;

export type Biome = 'meadow' | 'forest' | 'desert' | 'snowfield' | 'lake';

export const chunkIndex = (lx: number, y: number, lz: number): number => (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;

export function heightAt(seed: number, x: number, z: number): number {
  const base = fbm2(seed, x / 90, z / 90, 4);
  const hills = fbm2(seed + 7, x / 40, z / 40, 3);
  const h = 8 + base * 28 + Math.max(0, hills - 0.55) * 30;
  return Math.max(4, Math.min(44, Math.floor(h)));
}

export function biomeAt(seed: number, x: number, z: number): Biome {
  if (heightAt(seed, x, z) < SEA_LEVEL) return 'lake';
  const temp = noise2(seed + 33, x / 180, z / 180);
  if (temp > 0.72) return 'desert';
  if (temp < 0.24) return 'snowfield';
  return noise2(seed + 55, x / 70, z / 70) > 0.55 ? 'forest' : 'meadow';
}

export interface TreeBlock { x: number; y: number; z: number; b: number }

/** A tree rooted on the block at (x, groundY, z). */
export function treeShape(x: number, groundY: number, z: number, trunk: number, radius: number): TreeBlock[] {
  const out: TreeBlock[] = [];
  const top = groundY + trunk;
  for (let dy = -2; dy <= 1; dy++) {
    const r = dy <= -1 ? radius : Math.max(1, radius - 1);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const corner = Math.abs(dx) === r && Math.abs(dz) === r;
        if (corner && (dy >= 0 || hash(x * 31 + z, dx, dy, dz) < 0.5)) continue;
        out.push({ x: x + dx, y: top + dy, z: z + dz, b: B.leaves });
      }
    }
  }
  for (let i = 1; i < trunk; i++) out.push({ x, y: groundY + i, z, b: B.log });
  return out;
}

const TREE_CELL = 7;

function cellTree(seed: number, cx: number, cz: number): { x: number; z: number; trunk: number } | null {
  const x = cx * TREE_CELL + 1 + Math.floor(hash(seed + 1, cx, cz) * (TREE_CELL - 2));
  const z = cz * TREE_CELL + 1 + Math.floor(hash(seed + 2, cx, cz) * (TREE_CELL - 2));
  const biome = biomeAt(seed, x, z);
  const chance = biome === 'forest' ? 0.75 : biome === 'meadow' ? 0.14 : biome === 'snowfield' ? 0.1 : 0;
  if (hash(seed + 3, cx, cz) >= chance || heightAt(seed, x, z) <= SEA_LEVEL) return null;
  return { x, z, trunk: 4 + Math.floor(hash(seed + 4, cx, cz) * 3) };
}

export function generateChunk(seed: number, cx: number, cz: number): Uint8Array {
  const data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * HEIGHT);
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;

  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const x = x0 + lx;
      const z = z0 + lz;
      const h = heightAt(seed, x, z);
      const biome = biomeAt(seed, x, z);
      const beach = h <= SEA_LEVEL;
      for (let y = 0; y <= Math.max(h, SEA_LEVEL); y++) {
        let b: number = B.air;
        if (y > h) b = B.water;
        else if (y < h - 3) b = B.stone;
        else if (beach || biome === 'desert') b = B.sand;
        else if (y < h) b = B.dirt;
        else b = biome === 'snowfield' || h > 36 ? B.snow : B.grass;
        data[chunkIndex(lx, y, lz)] = b;
      }
      if ((biome === 'meadow' || biome === 'forest') && h > SEA_LEVEL && h <= 36 && hash(seed + 9, x, z) < 0.02) {
        data[chunkIndex(lx, h + 1, lz)] = B.flower;
      }
    }
  }

  // Trees may spill over chunk borders, so consider every tree cell near this chunk.
  const pad = 3;
  for (let tx = Math.floor((x0 - pad) / TREE_CELL); tx <= Math.floor((x0 + CHUNK_SIZE + pad) / TREE_CELL); tx++) {
    for (let tz = Math.floor((z0 - pad) / TREE_CELL); tz <= Math.floor((z0 + CHUNK_SIZE + pad) / TREE_CELL); tz++) {
      const tree = cellTree(seed, tx, tz);
      if (!tree) continue;
      for (const t of treeShape(tree.x, heightAt(seed, tree.x, tree.z), tree.z, tree.trunk, 2)) {
        const lx = t.x - x0;
        const lz = t.z - z0;
        if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || t.y >= HEIGHT) continue;
        const i = chunkIndex(lx, t.y, lz);
        if (t.b === B.log || data[i] === B.air || data[i] === B.flower) data[i] = t.b;
      }
    }
  }
  return data;
}

/** No trees within a few blocks, so a new player is not born inside a bush. */
function isOpen(seed: number, x: number, z: number, h: number): boolean {
  const chunks = new Map<string, Uint8Array>();
  for (let dx = -5; dx <= 5; dx++) {
    for (let dz = -10; dz <= 3; dz++) {
      const cx = Math.floor((x + dx) / CHUNK_SIZE);
      const cz = Math.floor((z + dz) / CHUNK_SIZE);
      let data = chunks.get(`${cx},${cz}`);
      if (!data) chunks.set(`${cx},${cz}`, (data = generateChunk(seed, cx, cz)));
      for (let y = h + 1; y < h + 8; y++) {
        const b = data[chunkIndex(x + dx - cx * CHUNK_SIZE, y, z + dz - cz * CHUNK_SIZE)];
        if (b === B.log || b === B.leaves) return false;
      }
      if (Math.abs(heightAt(seed, x + dx, z + dz) - h) > 3) return false;
    }
  }
  return true;
}

/** A dry, open, fairly flat spot near the origin, with room in front (north). Deterministic. */
export function findSpawn(seed: number): [number, number, number] {
  for (let r = 0; r < 600; r += 6) {
    for (let a = 0; a < 16; a++) {
      const x = Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
      const z = Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
      const h = heightAt(seed, x, z);
      if (h > SEA_LEVEL + 1 && h < 34 && biomeAt(seed, x, z) === 'meadow' && isOpen(seed, x, z, h)) return [x + 0.5, h + 1, z + 0.5];
    }
  }
  return [0.5, heightAt(seed, 0, 0) + 1, 0.5];
}
