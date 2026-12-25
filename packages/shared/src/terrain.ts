import { biome3, canSettle, ground3, height3, plant3, shape3, tree3, TREE_CELL as CELL3 } from './biomes';
import { B, isFlower, isLeaves, isLog } from './blocks';
import { CAVE_PAD, carveCaves, isCave } from './caves';
import { fbm2, hash, noise2 } from './noise';
import { placeOres } from './ores';
import { PLACE_GEN, keptOpen, stampPlaces } from './places';

export const CHUNK_SIZE = 16;
export const HEIGHT = 64;
/**
 * Which generator made a world. A saved world keeps its own, so its ground never changes under what was built.
 * 1: the first one. 2: the same landscape raised, with caves and ores underneath. 3: more kinds of land, and rivers.
 * 4: the same, with places to find (places.ts).
 */
export const GENERATOR = 4;
/** How much higher than in generator 1 the land and sea are, to leave room underground. */
const lift = (gen: number): number => (gen >= 2 ? 12 : 0);
export const seaLevel = (gen = GENERATOR): number => 20 + lift(gen);

/** Those after 'lake' are only found from generator 3 on. */
export type Biome = 'meadow' | 'forest' | 'desert' | 'snowfield' | 'lake' | 'coast' | 'swamp' | 'jungle' | 'mountains' | 'autumn' | 'valley';

export const chunkIndex = (lx: number, y: number, lz: number): number => (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;

export function heightAt(seed: number, x: number, z: number, gen = GENERATOR): number {
  if (gen >= 3) return height3(seed, x, z);
  const base = fbm2(seed, x / 90, z / 90, 4);
  const hills = fbm2(seed + 7, x / 40, z / 40, 3);
  const h = 8 + base * 28 + Math.max(0, hills - 0.55) * 30;
  return Math.max(4, Math.min(44, Math.floor(h))) + lift(gen);
}

export function biomeAt(seed: number, x: number, z: number, gen = GENERATOR): Biome {
  const h = heightAt(seed, x, z, gen);
  return gen >= 3 ? biome3(seed, x, z, h) : biomeFor(seed, x, z, h, seaLevel(gen));
}

function biomeFor(seed: number, x: number, z: number, h: number, sea: number): Biome {
  if (h < sea) return 'lake';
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

function cellTree(seed: number, cx: number, cz: number, gen: number): { x: number; z: number; trunk: number } | null {
  const x = cx * TREE_CELL + 1 + Math.floor(hash(seed + 1, cx, cz) * (TREE_CELL - 2));
  const z = cz * TREE_CELL + 1 + Math.floor(hash(seed + 2, cx, cz) * (TREE_CELL - 2));
  const biome = biomeAt(seed, x, z, gen);
  const chance = biome === 'forest' ? 0.75 : biome === 'meadow' ? 0.14 : biome === 'snowfield' ? 0.1 : 0;
  if (hash(seed + 3, cx, cz) >= chance || heightAt(seed, x, z, gen) <= seaLevel(gen)) return null;
  return { x, z, trunk: 4 + Math.floor(hash(seed + 4, cx, cz) * 3) };
}

export function generateChunk(seed: number, cx: number, cz: number, gen = GENERATOR): Uint8Array {
  const data = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * HEIGHT);
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const sea = seaLevel(gen);
  // Heights of this chunk's columns and, for caves, a few around it.
  const pad = gen >= 2 ? CAVE_PAD : 0;
  const wide = CHUNK_SIZE + pad * 2;
  const heights = new Int16Array(wide * wide);
  for (let i = 0; i < heights.length; i++) heights[i] = heightAt(seed, x0 - pad + (i % wide), z0 - pad + Math.floor(i / wide), gen);
  const height = (lx: number, lz: number): number => heights[(lz + pad) * wide + lx + pad];

  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const x = x0 + lx;
      const z = z0 + lz;
      const h = height(lx, lz);
      if (gen >= 3) {
        const biome = biome3(seed, x, z, h);
        const [top, under] = ground3(seed, x, z, h, biome);
        for (let y = 0; y <= Math.max(h, sea); y++) data[chunkIndex(lx, y, lz)] = y > h ? B.water : y < h - 3 ? B.stone : y < h ? under : top;
        const plant = plant3(seed, x, z, h, biome, top);
        if (plant !== B.air) data[chunkIndex(lx, h + 1, lz)] = plant;
        continue;
      }
      const biome = biomeFor(seed, x, z, h, sea);
      const beach = h <= sea;
      const snowLine = sea + 16;
      for (let y = 0; y <= Math.max(h, sea); y++) {
        let b: number = B.air;
        if (y > h) b = B.water;
        else if (y < h - 3) b = B.stone;
        else if (beach || biome === 'desert') b = B.sand;
        else if (y < h) b = B.dirt;
        else b = biome === 'snowfield' || h > snowLine ? B.snow : B.grass;
        data[chunkIndex(lx, y, lz)] = b;
      }
      if ((biome === 'meadow' || biome === 'forest') && h > sea && h <= snowLine && hash(seed + 9, x, z) < 0.02) {
        data[chunkIndex(lx, h + 1, lz)] = B.flower;
      }
    }
  }

  if (gen >= 2) {
    carveCaves(data, seed, cx, cz, height, sea);
    placeOres(data, seed, cx, cz, height, sea);
    // No flower over a cave mouth.
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const h = height(lx, lz);
        if (data[chunkIndex(lx, h, lz)] === B.air) data[chunkIndex(lx, h + 1, lz)] = B.air;
      }
    }
  }

  // Trees may spill over chunk borders, so consider every tree cell near this chunk.
  const reach = 3;
  const size = gen >= 3 ? CELL3 : TREE_CELL;
  for (let tx = Math.floor((x0 - reach) / size); tx <= Math.floor((x0 + CHUNK_SIZE + reach) / size); tx++) {
    for (let tz = Math.floor((z0 - reach) / size); tz <= Math.floor((z0 + CHUNK_SIZE + reach) / size); tz++) {
      const newer = gen >= 3 ? tree3(seed, tx, tz) : null;
      const tree = gen >= 3 ? newer : cellTree(seed, tx, tz, gen);
      if (!tree || (gen >= PLACE_GEN && keptOpen(seed, tree.x, tree.z))) continue;
      const ground = heightAt(seed, tree.x, tree.z, gen);
      if (gen >= 2 && isCave(seed, tree.x, ground, tree.z, (x, z) => heightAt(seed, x, z, gen), sea)) continue;
      for (const t of newer ? shape3(newer, ground) : treeShape(tree.x, ground, tree.z, tree.trunk, 2)) {
        const lx = t.x - x0;
        const lz = t.z - z0;
        if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || t.y >= HEIGHT) continue;
        const i = chunkIndex(lx, t.y, lz);
        if (isLog(t.b) || data[i] === B.air || isFlower(data[i])) data[i] = t.b;
      }
    }
  }
  if (gen >= PLACE_GEN) stampPlaces(data, seed, cx, cz);
  return data;
}

/** No trees within a few blocks, so a new player is not born inside a bush. */
function isOpen(seed: number, x: number, z: number, h: number, gen: number): boolean {
  const chunks = new Map<string, Uint8Array>();
  for (let dx = -5; dx <= 5; dx++) {
    for (let dz = -10; dz <= 3; dz++) {
      const cx = Math.floor((x + dx) / CHUNK_SIZE);
      const cz = Math.floor((z + dz) / CHUNK_SIZE);
      let data = chunks.get(`${cx},${cz}`);
      if (!data) chunks.set(`${cx},${cz}`, (data = generateChunk(seed, cx, cz, gen)));
      for (let y = h + 1; y < h + 8; y++) {
        const b = data[chunkIndex(x + dx - cx * CHUNK_SIZE, y, z + dz - cz * CHUNK_SIZE)];
        if (isLog(b) || isLeaves(b)) return false;
      }
      const near = heightAt(seed, x + dx, z + dz, gen);
      if (Math.abs(near - h) > 3) return false;
      // Solid ground for a few blocks around the feet, not the roof of a cave.
      if (gen >= 2 && Math.abs(dx) <= 3 && Math.abs(dz) <= 3) {
        for (let y = near - 5; y <= near; y++) if (data[chunkIndex(x + dx - cx * CHUNK_SIZE, y, z + dz - cz * CHUNK_SIZE)] === B.air) return false;
      }
    }
  }
  return true;
}

/** A dry, open, fairly flat spot near the origin, with room in front (north). Deterministic. */
export function findSpawn(seed: number, gen = GENERATOR): [number, number, number] {
  // Places are kept clear of the start, so it is found on the land alone.
  if (gen >= PLACE_GEN) return findSpawn(seed, PLACE_GEN - 1);
  const sea = seaLevel(gen);
  for (let r = 0; r < (gen >= 3 ? 1500 : 600); r += 6) {
    for (let a = 0; a < 16; a++) {
      const x = Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
      const z = Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
      const h = heightAt(seed, x, z, gen);
      if (h > sea + 1 && h < sea + 14 && biomeAt(seed, x, z, gen) === 'meadow' && isOpen(seed, x, z, h, gen) && (gen < 3 || canSettle(seed, x, z))) return [x + 0.5, h + 1, z + 0.5];
    }
  }
  return [0.5, heightAt(seed, 0, 0, gen) + 1, 0.5];
}
