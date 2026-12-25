/**
 * Light, for the client and the server: two levels from 0 to 15 in every cell, from the sky and from blocks that shine.
 * It is worked out from the blocks and never saved.
 *
 * - Sky light is 15 under the open sky and falls straight down without fading. From there it spreads, losing 1 a block.
 * - Block light starts at the level of what shines and loses 1 a block.
 * - Whole blocks stop both, except glass. So do slabs, stairs and shut doors and trapdoors: what would keep the rain out.
 * - Air, glass, flowers, plants, torches, ladders, fences, gates and open doors and trapdoors let light through.
 * - Water and leaves dim it: getting into one costs 2, and sky light falling through loses 1 in each.
 */
import { isWet, B, BLOCKS, turnedTo, isLeaves } from './blocks';
import { shapeId } from './shape-table';
import { CHUNK_SIZE, HEIGHT } from './terrain';

export const MAX_LIGHT = 15;

/** How strongly each block shines. Nothing over 14, so that a chunk's light depends only on the 3x3 chunks round it. */
export const LIGHT_SOURCES: Readonly<Record<number, number>> = {
  [B.lamp]: 14,
  [B.lanternstone_block]: 14,
  [B.lanternstone_ore]: 9,
  ...Object.fromEntries([0, 1, 2, 3].map((front) => [turnedTo(B.furnace_lit, front), 12])),
  [B.floor_lamp]: 13,
  ...Object.fromEntries([0, 1, 2, 3, 4].map((facing) => [shapeId('torch', facing), 13])),
};

const SHINES = Uint8Array.from({ length: 256 }, (_, b) => LIGHT_SOURCES[b] ?? 0);

/** What light loses on its way into a block. 0 means it stops there. */
const COST = Uint8Array.from({ length: 256 }, (_, id) => {
  const block = BLOCKS[id];
  if (!block) return 1;
  if (isWet(id) || isLeaves(id)) return 2;
  if (block.kind === 'cube') return id === B.glass ? 1 : 0;
  const s = block.shape;
  if (!s) return 1;
  if (/_(slab|stairs)$/.test(s.family)) return 0;
  return (s.family === 'door' || s.family === 'trapdoor') && !s.open ? 0 : 1;
});

export const lightCost = (block: number): number => COST[block];
export const lightFrom = (block: number): number => SHINES[block];

// ---------- a whole chunk at once ----------

/** The 3x3 chunks, with a shell of walls so that spreading needs no bounds checks. */
const WIDE = CHUNK_SIZE * 3;
const LAYER = WIDE * WIDE;
const SIZE = LAYER * (HEIGHT + 2);
const STEPS = [1, -1, WIDE, -WIDE, LAYER, -LAYER];
/** The cells asked for: the chunk and one block round it. */
const OUT = CHUNK_SIZE + 2;
const FROM = CHUNK_SIZE - 1;
/** How far each column is from those, which light has to be stronger than to matter. */
const AWAY = Uint8Array.from({ length: LAYER }, (_, i) => {
  const off = (v: number) => Math.max(0, FROM - v, v - (FROM + OUT - 1));
  return off(i % WIDE) + off(Math.floor(i / WIDE));
});

const cost = new Uint8Array(SIZE);
const sky = new Uint8Array(SIZE);
const lamp = new Uint8Array(SIZE);
/** For each column; 0 for the shell. */
const open = new Uint8Array(LAYER);
const buckets: number[][] = Array.from({ length: MAX_LIGHT + 1 }, () => []);

function spread(level: Uint8Array): void {
  for (let l = MAX_LIGHT; l > 1; l--) {
    const list = buckets[l];
    for (let n = 0; n < list.length; n++) {
      const i = list[n];
      if (level[i] !== l) continue;
      for (const step of STEPS) {
        const j = i + step;
        const next = l - cost[j];
        if (cost[j] === 0 || next <= level[j] || next <= AWAY[j % LAYER]) continue;
        level[j] = next;
        buckets[next].push(j);
      }
    }
  }
  for (const list of buckets) list.length = 0;
}

/**
 * The light of a chunk and one block round it. `around` is the 3x3 chunks, centre fifth. Look it up with `lightIndex`;
 * a value is sky light times 16 plus block light.
 */
export function chunkLight(around: readonly Uint8Array[]): Uint8Array {
  // Above the highest block there is only open sky.
  let top = HEIGHT - 1;
  const bare = (y: number) => around.every((data) => {
    for (let i = y * CHUNK_SIZE * CHUNK_SIZE, end = i + CHUNK_SIZE * CHUNK_SIZE; i < end; i++) if (data[i] !== B.air) return false;
    return true;
  });
  while (top >= 0 && bare(top)) top--;

  cost.fill(0);
  sky.fill(0);
  lamp.fill(0);
  let shining = false;
  for (let y = 0; y < HEIGHT; y++) {
    for (let z = 1; z < WIDE - 1; z++) {
      const row = (y + 1) * LAYER + z * WIDE;
      if (y > top) { cost.fill(1, row + 1, row + WIDE - 1); continue; }
      // A row of the region runs through three chunks.
      for (let part = 0; part < 3; part++) {
        const data = around[Math.floor(z / CHUNK_SIZE) * 3 + part];
        const from = (y * CHUNK_SIZE + (z % CHUNK_SIZE)) * CHUNK_SIZE;
        for (let lx = part === 0 ? 1 : 0, end = part === 2 ? CHUNK_SIZE - 1 : CHUNK_SIZE; lx < end; lx++) {
          const b = data[from + lx];
          const i = row + part * CHUNK_SIZE + lx;
          cost[i] = COST[b];
          const shine = SHINES[b];
          if (shine !== 0 && shine > AWAY[i % LAYER]) {
            lamp[i] = shine;
            buckets[shine].push(i);
            shining = true;
          }
        }
      }
    }
  }
  if (shining) spread(lamp);

  // Straight down from the sky.
  for (let z = 1; z < WIDE - 1; z++) {
    for (let x = 1; x < WIDE - 1; x++) {
      const column = z * WIDE + x;
      let y = top;
      for (let level = MAX_LIGHT; y >= 0 && level > 0; y--) {
        const i = (y + 1) * LAYER + column;
        if (cost[i] === 0) break;
        if (cost[i] === 2) level--;
        sky[i] = level;
      }
      // The lowest block still in full daylight.
      let full = y + 1;
      while (full <= top && sky[(full + 1) * LAYER + column] < MAX_LIGHT) full++;
      open[column] = full;
    }
  }
  // And from there sideways, into whatever got less. Only below where a neighbour stops being in daylight can any have.
  let shaded = false;
  for (let z = 1; z < WIDE - 1; z++) {
    for (let x = 1; x < WIDE - 1; x++) {
      const column = z * WIDE + x;
      const under = Math.max(open[column - 1], open[column + 1], open[column - WIDE], open[column + WIDE]);
      for (let y = 0; y < under && y <= top; y++) {
        const i = (y + 1) * LAYER + column;
        const level = sky[i];
        if (level < 2) continue;
        for (let s = 0; s < 4; s++) {
          const j = i + STEPS[s];
          const next = level - cost[j];
          if (cost[j] === 0 || sky[j] >= next || next <= AWAY[j % LAYER]) continue;
          buckets[level].push(i);
          shaded = true;
          break;
        }
      }
    }
  }
  if (shaded) spread(sky);

  const out = new Uint8Array(OUT * OUT * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let z = 0; z < OUT; z++) {
      for (let x = 0; x < OUT; x++) {
        const i = (y + 1) * LAYER + (z + FROM) * WIDE + x + FROM;
        out[(y * OUT + z) * OUT + x] = ((y > top ? MAX_LIGHT : sky[i]) << 4) | lamp[i];
      }
    }
  }
  return out;
}

/** Where a cell is in what `chunkLight` gives, by chunk-local coordinates from -1 to 16. */
export const lightIndex = (x: number, y: number, z: number): number => (y * OUT + z + 1) * OUT + x + 1;

// ---------- one cell, when asked ----------

type Get = (x: number, y: number, z: number) => number;

/**
 * Searches outward from one cell for the light that reaches it, going no further than needed: `value` is what a cell
 * gives of its own, never more than `most`. Gives the level if it is at least `least`, and otherwise something lower.
 */
function search(get: Get, x: number, y: number, z: number, most: number, least: number, value: (x: number, y: number, z: number, block: number) => number): number {
  let best = 0;
  const seen = new Set<number>();
  const rings: number[][] = [[x, y, z]];
  for (let d = 0; d <= most - Math.max(1, least) && most - d > best; d++) {
    const ring = rings[d] ?? [];
    for (let n = 0; n < ring.length; n += 3) {
      const [cx, cy, cz] = [ring[n], ring[n + 1], ring[n + 2]];
      // Relative to the start, which the search never leaves by more than 15.
      const key = ((cy + 16) * 64 + (cz - z + 32)) * 64 + (cx - x + 32);
      if (seen.has(key)) continue;
      seen.add(key);
      const block = cy < 0 ? B.stone : cy >= HEIGHT ? B.air : get(cx, cy, cz);
      best = Math.max(best, value(cx, cy, cz, block) - d);
      const step = COST[block];
      if (!step || cy < 0) continue;
      (rings[d + step] ??= []).push(cx + 1, cy, cz, cx - 1, cy, cz, cx, cy + 1, cz, cx, cy - 1, cz, cx, cy, cz + 1, cx, cy, cz - 1);
    }
  }
  return best;
}

/** Block light in one cell, the same as `chunkLight` gives. Exact if it is `least` or more. */
export const blockLight = (get: Get, x: number, y: number, z: number, least = 1): number =>
  search(get, x, y, z, 14, least, (_x, _y, _z, block) => SHINES[block]);

/** Sky light in one cell, the same as `chunkLight` gives. Exact if it is `least` or more. */
export function skyLight(get: Get, x: number, y: number, z: number, least = 1): number {
  // What falls straight down each column, worked out as far as the search gets.
  const columns = new Map<number, Uint8Array>();
  const column = (cx: number, cz: number): Uint8Array => {
    const key = (cz - z + 32) * 64 + (cx - x + 32);
    let levels = columns.get(key);
    if (!levels) {
      columns.set(key, (levels = new Uint8Array(HEIGHT)));
      for (let cy = HEIGHT - 1, level = MAX_LIGHT; cy >= 0 && level > 0; cy--) {
        const step = COST[get(cx, cy, cz)];
        if (step === 0) break;
        if (step === 2) level--;
        levels[cy] = level;
      }
    }
    return levels;
  };
  return search(get, x, y, z, MAX_LIGHT, least, (cx, cy, cz) => (cy < 0 ? 0 : cy >= HEIGHT ? MAX_LIGHT : column(cx, cz)[cy]));
}

/** The cell to ask about for someone with their feet or middle at `y`: inside a slab or a stair, the one above. */
export const lightCell = (get: Get, x: number, y: number, z: number): [number, number, number] => {
  const at: [number, number, number] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  if (at[1] >= 0 && at[1] < HEIGHT) {
    const block = get(...at);
    if (!COST[block] && !SHINES[block]) at[1]++;
  }
  return at;
};
