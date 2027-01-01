/**
 * The cat village of the villager test room (docs/villager-room.md): what is built, and where one can walk in it.
 * Places are in blocks east (x) and south (z) of the cell where the visitor appears, who looks north.
 */
import { B, BLOCKS, shapeId } from '@speech-craft/shared';
import type { Game } from '../game';

/** Everything the village, and the courtyards before it, may have built in. */
export const GROUND = { west: -18, east: 18, north: -33, south: 7 };

export type XZ = readonly [number, number];
export const FIRE: XZ = [-1, -13];
export const SEATS: readonly XZ[] = [[-4, -13], [2, -13], [-1, -16], [-3, -11]];
export const STORE_SLOTS: readonly XZ[] = [[-7, -14], [-7, -15], [-7, -16]];
export const FIRE_SLOTS: readonly XZ[] = [[1, -10], [2, -10], [3, -10]];
export const MEADOW: XZ = [3, -4];
/** The sunny rock: flat slabs, 0.5 high. */
export const ROCK: XZ = [-7, -4];
const POND = { x: 9.5, z: -17, rx: 4.4, rz: 5.4 };

const LAMPS: readonly XZ[] = [[-5, -7], [4, -13], [-5, -20], [4, -22], [12, -8], [-13, -17], [4, -1]];
const FLOWERS: readonly XZ[] = [[1, -4], [2, -6], [5, -3], [6, -5], [4, -2], [-3, -3], [-4, -18], [-12, -14], [12, -24], [-6, -27], [6, -26], [-13, -2], [12, -2], [7, -10], [-10, -20]];

/** Clears the ground to a flat lawn: before anything is built, so that nothing of another set is left. */
export function level(game: Game, floor: number, sx: number, sz: number): void {
  for (let dx = GROUND.west; dx <= GROUND.east; dx++) {
    for (let dz = GROUND.north; dz <= GROUND.south; dz++) {
      const [x, z] = [sx + dx, sz + dz];
      for (let y = floor + 1; y < floor + 30; y++) game.setBlock(x, y, z, B.air);
      for (let y = floor - 3; y < floor; y++) game.setBlock(x, y, z, B.stone);
      game.setBlock(x, floor, z, B.grass);
    }
  }
}

export function buildVillage(game: Game): void {
  const [sx, sy, sz] = game.spawnPoint.map(Math.floor) as [number, number, number];
  const floor = sy - 1;
  level(game, floor, sx, sz);
  const put = (x: number, up: number, z: number, block: number) => game.setBlock(sx + x, floor + up, sz + z, block);
  const box = (x0: number, x1: number, up: number, z0: number, z1: number, block: number) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) put(x, up, z, block); };

  // The pond, a stream into it from the north, and reeds at the edge.
  const wet = (x: number, z: number) => ((x - POND.x) / POND.rx) ** 2 + ((z - POND.z) / POND.rz) ** 2 <= 1 || ((x === 9 || x === 10) && z >= GROUND.north + 3 && z < POND.z);
  for (let x = GROUND.west; x <= GROUND.east; x++) {
    for (let z = GROUND.north; z <= GROUND.south; z++) {
      if (wet(x, z)) { put(x, -1, z, B.sand); put(x, 0, z, B.water); }
      else if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => wet(x + a!, z + b!))) { put(x, 0, z, B.sand); if ((x * 7 + z * 3 + 700) % 4 === 0) put(x, 1, z, B.reeds); }
    }
  }
  // The jetty, and a little bridge over the stream.
  box(4, 8, 0, -17, -16, B.planks);
  for (const z of [-18, -15]) put(8, 1, z, B.fence);
  box(8, 11, 0, -27, -26, B.planks);

  // Paths of sand from where the visitor appears to the fire, the store and the jetty.
  for (let z = 2; z >= -10; z--) put(0, 0, z, B.sand);
  box(-6, 3, 0, -9, -9, B.sand);
  box(3, 4, 0, -15, -9, B.sand);

  // The fire: a lantern on a hearth, a ring of stone, and seats round it.
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (Math.abs(x) + Math.abs(z) <= 3) put(FIRE[0] + x, 0, FIRE[1] + z, B.cobble);
  put(FIRE[0], 1, FIRE[1], B.lamp);
  for (const [x, z] of SEATS) put(x, 1, z, shapeId('wood_slab'));

  // The store: a roof on posts, chests and a bench.
  for (const x of [-11, -8]) for (const z of [-17, -13]) for (let up = 1; up <= 2; up++) put(x, up, z, B.log);
  box(-11, -8, 3, -17, -13, shapeId('wood_slab'));
  box(-10, -8, 0, -16, -14, B.planks);
  put(-9, 1, -14, B.chest);
  put(-9, 1, -16, B.chest);
  put(-10, 1, -15, B.workbench);

  // Houses, round ones with pointed roofs.
  const round = (cx: number, cz: number, wall: number, roof: number, door: XZ) => {
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
      if (Math.abs(x) === 2 && Math.abs(z) === 2) continue;
      put(cx + x, 0, cz + z, B.planks);
      const edge = Math.abs(x) === 2 || Math.abs(z) === 2;
      const open = x === door[0] && z === door[1];
      for (let up = 1; up <= 2; up++) if (edge && !open) put(cx + x, up, cz + z, up === 2 && (x === 0 || z === 0) ? B.glass : wall);
      put(cx + x, 3, cz + z, roof);
      if (Math.abs(x) <= 1 && Math.abs(z) <= 1) put(cx + x, 4, cz + z, roof);
    }
    put(cx, 5, cz, roof);
    put(cx, 2, cz, B.lamp);
  };
  round(-9, -23, B.planks, B.wool_red, [0, 2]);
  round(-12, -9, B.log, B.wool_yellow, [2, 0]);
  // The third stands on stilts at the north end.
  for (const x of [-1, 3]) for (const z of [-27, -23]) for (let up = 1; up <= 2; up++) put(x, up, z, B.log);
  box(-1, 3, 3, -27, -23, B.planks);
  for (let x = -1; x <= 3; x++) for (let z = -27; z <= -23; z++) {
    if ((x === -1 || x === 3 || z === -27 || z === -23) && !(x === 1 && z === -23)) for (let up = 4; up <= 5; up++) put(x, up, z, up === 5 && (x === 1 || z === -25) ? B.glass : B.planks);
  }
  box(-2, 4, 6, -28, -22, B.wool_blue);
  box(0, 2, 7, -26, -24, B.wool_blue);
  put(1, 5, -25, B.lamp);
  for (let up = 1; up <= 3; up++) put(1, up, -22, shapeId('ladder', 0));

  // A rack for drying nets, and a tree.
  for (const x of [4, 7]) for (let up = 1; up <= 2; up++) put(x, up, -7, B.fence);
  put(5, 2, -7, B.wool_white);
  put(6, 2, -7, B.wool_blue);
  for (let up = 1; up <= 4; up++) put(11, up, -5, B.log);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let up = 4; up <= 6; up++) {
    if (Math.abs(x) + Math.abs(z) + Math.abs(up - 5) <= 3 && !(x === 0 && z === 0 && up === 4)) put(11 + x, up, -5 + z, B.leaves_free);
  }

  // The sunny rock: flat slabs to lie on, with stones behind.
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) put(ROCK[0] + x, 1, ROCK[1] + z, shapeId('stone_slab'));
  for (const [x, z] of [[-2, -1], [-2, 0], [-1, -2]] as const) put(ROCK[0] + x, 1, ROCK[1] + z, B.stone);
  put(ROCK[0] - 2, 2, ROCK[1] - 1, shapeId('stone_slab'));

  for (const [x, z] of LAMPS) { put(x, 1, z, B.fence); put(x, 2, z, B.fence); put(x, 3, z, B.lamp); }
  FLOWERS.forEach(([x, z], i) => put(x, 1, z, [B.flower, B.bluebell, B.tulip][i % 3]!));

  // A hollow: banks all round, high enough that little of the wide world is seen.
  for (let x = GROUND.west; x <= GROUND.east; x++) {
    for (let z = GROUND.north; z <= GROUND.south; z++) {
      const inward = Math.min(x - GROUND.west, GROUND.east - x, z - GROUND.north, GROUND.south - z);
      const high = inward === 0 ? 5 : inward === 1 ? 4 : inward === 2 ? 2 : 0;
      if (!high) continue;
      for (let up = 0; up <= high; up++) put(x, up, z, up === high ? B.grass : B.dirt);
      if (inward === 1 && (x * 5 + z * 3 + 200) % 9 === 0) put(x, high + 1, z, B.leaves_free);
    }
  }
}

// ---------- where one can walk ----------

export interface Ground {
  /** How high one stands in the cell above the floor: 0, or 0.5 on a slab; undefined where one can't stand. */
  height(x: number, z: number): number | undefined;
  /** The cell where the visitor appears, with y where feet are on the floor. */
  base: readonly [number, number, number];
}

/** Read from the blocks that are there now, so that anything placed or taken away is walked round. */
export function groundOf(game: Game): Ground {
  const [sx, sy, sz] = game.spawnPoint.map(Math.floor) as [number, number, number];
  const slabs = new Set([shapeId('stone_slab'), shapeId('wood_slab')]);
  const soft = new Set([B.air, B.flower, B.bluebell, B.tulip, B.reeds]);
  const taken = new Set([...STORE_SLOTS, ...FIRE_SLOTS, ...SEATS].map(([x, z]) => `${x} ${z}`));
  return {
    base: [sx, sy, sz],
    height(x, z) {
      if (x <= GROUND.west + 2 || x >= GROUND.east - 2 || z <= GROUND.north + 2 || z >= GROUND.south - 2 || taken.has(`${x} ${z}`)) return undefined;
      const under = game.getBlock(sx + x, sy - 1, sz + z);
      if (under === B.air || BLOCKS[under]?.kind === 'liquid') return undefined;
      const feet = game.getBlock(sx + x, sy, sz + z);
      if (!soft.has(game.getBlock(sx + x, sy + 1, sz + z))) return undefined;
      return slabs.has(feet) ? 0.5 : soft.has(feet) ? 0 : undefined;
    },
  };
}

const cellOf = (v: number) => Math.floor(v + 0.5);

/** The nearest cell one can stand in, for somebody who has ended up where nobody can. */
function nearestOpen(ground: Ground, [x, z]: XZ): XZ {
  for (let r = 0; r < 8; r++) {
    let best: XZ | undefined;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const c: XZ = [cellOf(x) + a, cellOf(z) + b];
      if (ground.height(...c) !== undefined && (!best || Math.hypot(c[0] - x, c[1] - z) < Math.hypot(best[0] - x, best[1] - z))) best = c;
    }
    if (best) return best;
  }
  return [cellOf(x), cellOf(z)];
}

/** Can somebody walk straight from one to the other without brushing anything? */
function clear(ground: Ground, from: XZ, to: XZ): boolean {
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) * 5);
  for (let i = 0; i <= steps; i++) {
    const k = i / Math.max(1, steps);
    const [x, z] = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
    for (const a of [-0.28, 0.28]) for (const b of [-0.28, 0.28]) if (ground.height(cellOf(x + a), cellOf(z + b)) === undefined) return false;
  }
  return true;
}

/**
 * The corners to walk through to get from one place to another, round things and never into water (A*). Whole numbers are
 * middles of cells. The last corner is `to` itself, which may be a seat.
 */
export function pathTo(ground: Ground, from: XZ, to: XZ): XZ[] {
  const start = nearestOpen(ground, from);
  const goal = nearestOpen(ground, to);
  const key = ([x, z]: XZ) => (x + 64) * 128 + (z + 64);
  const came = new Map<number, XZ | undefined>([[key(start), undefined]]);
  const cost = new Map<number, number>([[key(start), 0]]);
  const todo: { at: XZ; guess: number }[] = [{ at: start, guess: 0 }];
  while (todo.length) {
    let first = 0;
    for (let i = 1; i < todo.length; i++) if (todo[i]!.guess < todo[first]!.guess) first = i;
    const { at } = todo.splice(first, 1)[0]!;
    if (key(at) === key(goal)) break;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const next: XZ = [at[0] + a, at[1] + b];
      if ((!a && !b) || ground.height(...next) === undefined) continue;
      // No cutting corners.
      if (a && b && (ground.height(at[0] + a, at[1]) === undefined || ground.height(at[0], at[1] + b) === undefined)) continue;
      const so = cost.get(key(at))! + Math.hypot(a, b);
      if (so >= (cost.get(key(next)) ?? Infinity)) continue;
      cost.set(key(next), so);
      came.set(key(next), at);
      todo.push({ at: next, guess: so + Math.hypot(goal[0] - next[0], goal[1] - next[1]) });
    }
  }
  const cells: XZ[] = [];
  for (let c: XZ | undefined = came.has(key(goal)) ? goal : start; c; c = came.get(key(c))) cells.unshift(c);
  // Straight where it can be.
  const corners: XZ[] = [];
  let here: XZ = from;
  for (let i = 0; i < cells.length; i++) {
    if (i + 1 < cells.length && clear(ground, here, cells[i + 1]!)) continue;
    corners.push(cells[i]!);
    here = cells[i]!;
  }
  if (Math.hypot(to[0] - here[0], to[1] - here[1]) > 0.01) corners.push(to);
  return corners;
}
