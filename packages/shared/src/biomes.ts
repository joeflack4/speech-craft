/**
 * The land of generator 3: more kinds of it, rivers, and each kind's own ground, plants and trees. Everything comes from
 * slow noise fields, so heights blend from one kind to the next and any chunk can be worked out on its own.
 */
import { B } from './blocks';
import { hash, noise2 } from './noise';
import type { Biome, TreeBlock } from './terrain';

/** Heights here are counted as in generator 1, whose sea is at 20, and then raised. */
const SEA = 20;
const LIFT = 12;

/** 0 before `a`, 1 past `b`, smooth between. `a` may be the larger. */
const ramp = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The same value as `noise2(seed + salt, x / scale, z / scale)`, but it remembers the corners of the last cell, which
 * neighbouring columns share: a chunk asks for hundreds of columns at once.
 */
function field(salt: number, scale: number): (seed: number, x: number, z: number) => number {
  let s = NaN, i = 0, k = 0, a = 0, b = 0, c = 0, d = 0;
  return (seed, x, z) => {
    const u = x / scale;
    const v = z / scale;
    const xi = Math.floor(u);
    const zi = Math.floor(v);
    if (xi !== i || zi !== k || seed !== s) {
      s = seed; i = xi; k = zi;
      a = hash(seed + salt, xi, zi); b = hash(seed + salt, xi + 1, zi);
      c = hash(seed + salt, xi, zi + 1); d = hash(seed + salt, xi + 1, zi + 1);
    }
    const tx = (u - xi) * (u - xi) * (3 - 2 * (u - xi));
    const tz = (v - zi) * (v - zi) * (3 - 2 * (v - zi));
    const low = a + (b - a) * tx;
    return low + (c + (d - c) * tx - low) * tz;
  };
}

/** `fbm2`, the same way. */
function layered(salt: number, scale: number, octaves: number): (seed: number, x: number, z: number) => number {
  const fields = Array.from({ length: octaves }, (_, i) => field(salt + i * 101, scale / 2 ** i));
  const total = 2 - 2 ** (1 - octaves);
  return (seed, x, z) => {
    let sum = 0;
    for (let i = 0, amp = 1; i < octaves; i++, amp /= 2) sum += fields[i](seed, x, z) * amp;
    return sum / total;
  };
}

const rolling = layered(0, 90, 4);
const bumps = layered(7, 40, 3);
const temperature = field(33, 180);
const woods = field(55, 70);
const wobbleX = field(90, 11);
const wobbleZ = field(91, 11);
const dampness = field(410, 140);
const wide = field(420, 230);
const coves = field(421, 60);
const rugged = field(430, 190);
const variety = field(440, 120);
const pools = field(450, 11);
const ridges = field(460, 46);
const dunes = field(470, 9);
const seabed = field(480, 26);
const riverline = field(490, 170);
const meander = field(491, 31);

const oceanAt = (s: number, x: number, z: number) => ramp(0.32, 0.19, wide(s, x, z) * 0.8 + coves(s, x, z) * 0.2);
const mountainAt = (s: number, x: number, z: number) => ramp(0.68, 0.84, rugged(s, x, z));
const swampAt = (s: number, x: number, z: number, temp: number) => {
  const warm = ramp(0.32, 0.4, temp) * ramp(0.66, 0.58, temp);
  return warm && warm * ramp(0.63, 0.73, dampness(s, x, z));
};
const valleyAt = (s: number, x: number, z: number, temp: number) => {
  const mild = ramp(0.3, 0.38, temp) * ramp(0.68, 0.6, temp);
  return mild && mild * ramp(0.6, 0.7, variety(s, x, z));
};

export function height3(seed: number, x: number, z: number): number {
  const base = 8 + rolling(seed, x, z) * 28;
  let h = base + Math.max(0, bumps(seed, x, z) - 0.55) * 30;
  const temp = temperature(seed, x, z);
  const ocean = oceanAt(seed, x, z);
  const mountain = mountainAt(seed, x, z) * (1 - ocean);
  // Valleys lie low and gentle, swamps right at the water.
  const valley = valleyAt(seed, x, z, temp) * (1 - mountain);
  if (valley) h = mix(h, 23 + (base - 22) * 0.35, valley);
  const swamp = swampAt(seed, x, z, temp) * (1 - mountain);
  if (swamp) h = mix(h, 20.7 + (pools(seed, x, z) - 0.5) * 4.5, swamp);
  if (mountain) {
    const ridge = 1 - Math.abs(ridges(seed, x, z) * 2 - 1);
    h += mountain * (8 + 20 * ridge * ridge);
  }
  if (temp > 0.68) h += ramp(0.68, 0.76, temp) * (dunes(seed, x, z * 9 / 22) - 0.4) * 4;
  if (ocean) h = mix(h, 11 + seabed(seed, x, z) * 5, ocean);
  // Rivers follow the middle of a field of their own, with wider valleys through higher land.
  const river = Math.abs(riverline(seed, x, z) - 0.5 + (meander(seed, x, z) - 0.5) * 0.03);
  const bank = 0.027 + Math.max(0, h - SEA - 1) * 0.004;
  if (river < bank) h = Math.min(h, mix(h, 17, ramp(bank, 0.01, river)));
  if (h > 38) h = 38 + (h - 38) * 0.65;
  return Math.max(4, Math.min(45, Math.floor(h))) + LIFT;
}

/** The kind of land in a column whose height is `h`. */
export function biome3(seed: number, x: number, z: number, h: number): Biome {
  const above = h - SEA - LIFT;
  // Ragged edges, so that one kind of ground runs into the next.
  const u = x + (wobbleX(seed, x, z) - 0.5) * 16;
  const v = z + (wobbleZ(seed, x, z) - 0.5) * 16;
  const temp = temperature(seed, u, v);
  const ocean = oceanAt(seed, u, v);
  if (ocean > (above < 0 ? 0.4 : 0.06) && above <= 2) return 'coast';
  const swamp = swampAt(seed, u, v, temp) > 0.5;
  if (above < 0) return swamp ? 'swamp' : 'lake';
  if (above >= 6 && mountainAt(seed, u, v) > 0.35) return 'mountains';
  if (temp > 0.72) return 'desert';
  if (temp < 0.25) return 'snowfield';
  if (swamp) return 'swamp';
  if (temp > 0.53 && dampness(seed, u, v) > 0.56) return 'jungle';
  if (valleyAt(seed, u, v, temp) > 0.5) return 'valley';
  if (temp < 0.55 && variety(seed, u, v) < 0.36) return 'autumn';
  return woods(seed, u, v) > 0.55 ? 'forest' : 'meadow';
}

/** The top block of a column and what lies just under it. */
export function ground3(seed: number, x: number, z: number, h: number, biome: Biome): [number, number] {
  const above = h - SEA - LIFT;
  if (above <= 0) {
    const muddy = biome === 'swamp' || (above < -5 && noise2(seed + 58, x / 13, z / 13) > 0.62);
    return muddy ? [B.mud, B.mud] : [B.sand, B.sand];
  }
  if (biome === 'desert' || (biome === 'coast' && above <= 2)) return [B.sand, B.sand];
  if (biome === 'mountains') {
    const line = hash(seed + 59, x, z) * 2;
    if (above + line > 21) return [B.snow, B.stone];
    if (above + line > 14 || noise2(seed + 60, x / 7, z / 7) > 0.74) return [B.stone, B.stone];
    return [B.grass, B.dirt];
  }
  if (biome === 'snowfield' || above > 16) return [B.snow, B.dirt];
  if (biome === 'jungle') return [B.moss_grass, B.dirt];
  if (biome === 'autumn') return [noise2(seed + 56, x / 8, z / 8) > 0.7 ? B.grass : B.litter, B.dirt];
  if (biome === 'swamp' && noise2(seed + 56, x / 8, z / 8) > 0.56) return [B.mud, B.mud];
  return [B.grass, B.dirt];
}

/** The small plant on top of a column, or air. */
export function plant3(seed: number, x: number, z: number, h: number, biome: Biome, top: number): number {
  const above = h - SEA - LIFT;
  if (above < 0 || top === B.stone || top === B.snow) return B.air;
  const roll = hash(seed + 9, x, z);
  // The water's edge.
  if (above === 0) return biome !== 'coast' && biome !== 'desert' && roll < (biome === 'swamp' ? 0.25 : 0.07) ? B.reeds : B.air;
  switch (biome) {
    case 'meadow': return roll < 0.02 ? B.flower : B.air;
    case 'forest': return roll < 0.01 ? B.flower : roll < 0.035 ? B.fern : B.air;
    case 'jungle': return roll < 0.13 ? B.fern : roll < 0.14 ? B.flower : B.air;
    case 'swamp': return above <= 1 && roll < 0.14 ? B.reeds : roll < 0.165 && roll >= 0.14 ? B.toadstool : B.air;
    case 'autumn': return roll < 0.035 ? B.toadstool : roll < 0.048 ? B.fern : B.air;
    case 'mountains': return roll < 0.025 ? B.bluebell : B.air;
    case 'coast': return top === B.sand && roll < 0.025 ? B.seashell : B.air;
    case 'valley': {
      // Drifts of one colour.
      const patch = noise2(seed + 57, x / 9, z / 9);
      return roll >= 0.28 ? B.air : patch > 0.58 ? B.tulip : patch < 0.42 ? B.bluebell : roll < 0.08 ? B.flower : B.air;
    }
    default: return B.air;
  }
}

export type TreeKind = 'oak' | 'pine' | 'jungle' | 'bush' | 'willow' | 'amber' | 'gold' | 'palm';
export interface Tree { x: number; z: number; trunk: number; kind: TreeKind }
export const TREE_CELL = 6;

const CHANCE: Partial<Record<Biome, number>> = { meadow: 0.07, forest: 0.55, snowfield: 0.09, mountains: 0.22, autumn: 0.55, jungle: 0.85, swamp: 0.28, valley: 0.05, coast: 0.16 };
/** Lowest trunk and how much taller some are. */
const TRUNKS: Record<TreeKind, [number, number]> = { oak: [4, 3], pine: [5, 3], jungle: [7, 3], bush: [2, 1], willow: [4, 2], amber: [4, 3], gold: [3, 2], palm: [5, 2] };

/** The tree of one cell of the land, if it has one. */
export function tree3(seed: number, cx: number, cz: number): Tree | null {
  const x = cx * TREE_CELL + 1 + Math.floor(hash(seed + 1, cx, cz) * (TREE_CELL - 2));
  const z = cz * TREE_CELL + 1 + Math.floor(hash(seed + 2, cx, cz) * (TREE_CELL - 2));
  const chance = hash(seed + 3, cx, cz);
  if (chance >= 0.85) return null;
  const h = height3(seed, x, z);
  const above = h - SEA - LIFT;
  const biome = biome3(seed, x, z, h);
  // Willows may stand in shallow water.
  if (chance >= (CHANCE[biome] ?? 0) || above < (biome === 'swamp' ? -1 : 1) || above > 17) return null;
  const pick = hash(seed + 5, cx, cz);
  const kind: TreeKind = biome === 'snowfield' || biome === 'mountains' ? 'pine' : biome === 'jungle' ? (pick < 0.72 ? 'jungle' : 'bush')
    : biome === 'autumn' ? (pick < 0.62 ? 'amber' : 'gold') : biome === 'swamp' ? 'willow' : biome === 'valley' ? 'gold' : biome === 'coast' ? 'palm' : 'oak';
  const [low, more] = TRUNKS[kind];
  return { x, z, kind, trunk: low + Math.floor(hash(seed + 4, cx, cz) * more) };
}

/** The wood and leaves of each kind of tree. */
const PARTS: Record<TreeKind, () => [number, number]> = {
  oak: () => [B.log, B.leaves], pine: () => [B.log, B.pine_needles], jungle: () => [B.jungle_log, B.jungle_leaves], bush: () => [B.jungle_log, B.jungle_leaves],
  willow: () => [B.log, B.willow_leaves], amber: () => [B.amber_log, B.amber_leaves], gold: () => [B.amber_log, B.gold_leaves], palm: () => [B.jungle_log, B.jungle_leaves],
};
/** Width of the crown from two below the trunk's top to one above. */
const ROUND: Partial<Record<TreeKind, number[]>> = { oak: [2, 2, 1, 1], amber: [2, 2, 2, 1], gold: [1, 2, 2, 1], jungle: [2, 3, 3, 2], bush: [2, 1, 0] };

/** A tree rooted on the block at (x, groundY, z). Leaves first, so that the wood is never hidden by them. */
export function shape3(tree: Tree, groundY: number): TreeBlock[] {
  const { x, z, trunk, kind } = tree;
  const [log, leaf] = PARTS[kind]();
  const top = groundY + trunk;
  const out: TreeBlock[] = [];
  const put = (dx: number, y: number, dz: number) => out.push({ x: x + dx, y, z: z + dz, b: leaf });
  /** A rounded square: corners are left out, or now and then kept low down. */
  const disc = (y: number, r: number, ragged: boolean) => {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const corner = r > 0 && Math.abs(dx) === r && Math.abs(dz) === r;
        if (!(corner && (!ragged || hash(x * 31 + z, dx, y, dz) < 0.5)) && !(r > 2 && Math.abs(dx) + Math.abs(dz) > 4)) put(dx, y, dz);
      }
    }
  };
  const rings = ROUND[kind];
  if (rings) {
    for (let i = 0; i < rings.length; i++) disc(top - 2 + i, rings[i], i < 2);
  } else if (kind === 'pine') {
    disc(top + 1, 0, false);
    for (let y = top, i = 1; y > groundY + 1; y--, i++) disc(y, i < 3 ? 1 : i % 2 ? 2 : 1, false);
  } else if (kind === 'willow') {
    disc(top + 1, 1, false);
    disc(top, 2, true);
    disc(top - 1, 3, false);
    // Long strands hanging round the edge.
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== 3 || Math.abs(dx) + Math.abs(dz) > 4 || hash(x * 17 + z, dx, 3, dz) < 0.3) continue;
        const long = 1 + Math.floor(hash(x * 13 + z, dx, 7, dz) * 3);
        for (let y = top - 2; y > top - 2 - long && y > groundY; y--) put(dx, y, dz);
      }
    }
  } else {
    // A palm: a small heart and long drooping fronds.
    disc(top, 1, false);
    put(0, top + 1, 0);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      put(dx * 2, top, dz * 2);
      put(dx * 3, top, dz * 3);
      put(dx * 3, top - 1, dz * 3);
    }
    // Shorter ones between, so that it is full from every side.
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      put(dx, top, dz);
      put(dx * 2, top, dz);
      put(dx * 2, top, dz * 2);
      put(dx * 2, top - 1, dz * 2);
    }
  }
  const stem = kind === 'palm' || kind === 'willow' ? trunk : trunk - 1;
  for (let i = 1; i <= stem; i++) out.push({ x, y: groundY + i, z, b: log });
  return out;
}

/**
 * Whether someone born at (x, z) can walk to wood and has room to roam: steps of one block up or down, never into water.
 */
export function canSettle(seed: number, x: number, z: number): boolean {
  const R = 32;
  const WIDE = R * 2 + 1;
  const heights = new Int16Array(WIDE * WIDE);
  const at = (i: number) => (heights[i] ||= height3(seed, x - R + (i % WIDE), z - R + Math.floor(i / WIDE)));
  const seen = new Uint8Array(WIDE * WIDE);
  const open = [R * WIDE + R];
  seen[open[0]] = 1;
  for (let n = 0; n < open.length; n++) {
    const i = open[n];
    const h = at(i);
    for (const j of [i % WIDE ? i - 1 : -1, i % WIDE < WIDE - 1 ? i + 1 : -1, i - WIDE, i + WIDE]) {
      if (j < 0 || j >= seen.length || seen[j] || at(j) < SEA + LIFT || Math.abs(at(j) - h) > 1) continue;
      seen[j] = 1;
      open.push(j);
    }
  }
  if (open.length < 1500) return false;
  for (let cx = Math.floor((x - R) / TREE_CELL); cx <= Math.floor((x + R) / TREE_CELL); cx++) {
    for (let cz = Math.floor((z - R) / TREE_CELL); cz <= Math.floor((z + R) / TREE_CELL); cz++) {
      const tree = tree3(seed, cx, cz);
      if (tree && Math.abs(tree.x - x) < R && Math.abs(tree.z - z) < R && seen[(tree.z - z + R) * WIDE + tree.x - x + R - 1]) return true;
    }
  }
  return false;
}
