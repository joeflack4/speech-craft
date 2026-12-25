/** What shaped blocks (doors, ladders, stairs, slabs, fences, gates, trapdoors) look like, bump into and do. */
import { B, BLOCKS, isSolid, isFlower, turnedTo } from './blocks';
import { SHAPE_FAMILIES, shapeId, type Shape, type ShapeFamily } from './shape-table';
import { furnitureBoxes, furniturePartner, furniturePlacement, furnitureTurn, furnitureWhyNot } from './furniture';
import { HEIGHT } from './terrain';
import { FACING_DIR, type Edit, type Facing, type Vec3 } from './types';

export type GetBlock = (x: number, y: number, z: number) => number;
/** x0, y0, z0, x1, y1, z1. */
export type Box = readonly [number, number, number, number, number, number];

export const FACINGS: readonly Facing[] = ['n', 'e', 's', 'w'];
const CUBE: Box = [0, 0, 0, 1, 1, 1];
const CUBES: readonly Box[] = [CUBE];
const NONE: readonly Box[] = [];
/** How high a fence or a closed gate is to anyone walking into it: too high to jump. */
const TALL = 1.5;
const DOOR = 0.125;
const PLATE = 0.1875;

export const isShaped = (id: number): boolean => BLOCKS[id]?.kind === 'shape';
/** Doors, gates and trapdoors. */
export const canOpen = (id: number): boolean => { const s = BLOCKS[id]?.shape; return !!s && SHAPE_FAMILIES[s.family].opens === 2; };
export const toggled = (id: number): number => { const s = BLOCKS[id]!.shape!; return shapeId(s.family, s.facing, s.half, 1 - s.open); };
/** The same block shut, so that an opened door still counts as the one that was built. */
export const closedForm = (id: number): number => (id === B.wet_soil ? B.soil : canOpen(id) && BLOCKS[id].shape!.open ? toggled(id) : id);
/** Where a block can be put without wiping anything out. */
export const isReplaceable = (id: number): boolean => id === B.air || id === B.water || isFlower(id);
/** Something a door or a slab can rest on: a whole block, or one with a full top. */
export const holdsUp = (id: number): boolean => {
  const s = BLOCKS[id]?.shape;
  return isSolid(id) || (!!s && s.half === 1 && /_(slab|stairs)$/.test(s.family));
};

/** The whole block that two slabs of a family make. */
const SLAB_WHOLE: Partial<Record<ShapeFamily, number>> = { wood_slab: B.planks, stone_slab: B.stone };

/** The family of slab, if `block` is what another of the same would make of `previous`. */
export function slabJoined(previous: number, block: number): ShapeFamily | undefined {
  const family = BLOCKS[previous]?.shape?.family;
  return family && SLAB_WHOLE[family] === block ? family : undefined;
}

/**
 * The edit that joins a held slab to one of its kind: the one clicked on its open face (top of a lower one, underside
 * of an upper one), or the one in the cell aimed into.
 */
function slabJoin(get: GetBlock, held: number, { block, adjacent }: { block: Vec3; adjacent: Vec3 }): Edit | undefined {
  const family = BLOCKS[held]?.shape?.family;
  const whole = family && SLAB_WHOLE[family];
  if (!whole) return undefined;
  const clicked = BLOCKS[get(...block)]?.shape;
  if (clicked?.family === family && adjacent[1] - block[1] === (clicked.half ? -1 : 1)) return [...block, whole];
  return BLOCKS[get(...adjacent)]?.shape?.family === family ? [...adjacent, whole] : undefined;
}

/**
 * How stairs turn to meet other stairs that run across them: 1 and 2 are outer corners to the left and right, 3 and 4
 * inner ones. Worked out from the neighbours each time, so nothing about it is saved.
 */
function stairCorner(get: GetBlock, { facing, half }: Shape, x: number, y: number, z: number): number {
  const stairs = (dir: number, sign: number): Shape | undefined => {
    const [dx, dz] = FACING_DIR[FACINGS[dir]];
    const s = BLOCKS[get(x + dx * sign, y, z + dz * sign)]?.shape;
    return s && s.half === half && s.family.endsWith('_stairs') ? s : undefined;
  };
  const across = (s: Shape | undefined): s is Shape => !!s && (s.facing + facing) % 2 === 1;
  /** 0 for a turn to the left, 1 to the right. */
  const way = (s: Shape) => ((s.facing - facing + 4) % 4 === 1 ? 1 : 0);
  // A run of stairs that carries straight on beside it stays straight.
  const ahead = stairs(facing, 1);
  if (across(ahead) && stairs(ahead.facing, -1)?.facing !== facing) return 1 + way(ahead);
  const behind = stairs(facing, -1);
  if (across(behind) && stairs(behind.facing, 1)?.facing !== facing) return 3 + way(behind);
  return 0;
}

/** The raised parts of stairs facing north, by corner, as x0, z0, x1, z1. */
const STEPS: readonly (readonly [number, number, number, number])[][] = [
  [[0, 0, 1, 0.5]],
  [[0, 0, 0.5, 0.5]],
  [[0.5, 0, 1, 0.5]],
  [[0, 0, 1, 0.5], [0, 0.5, 0.5, 1]],
  [[0, 0, 1, 0.5], [0.5, 0.5, 1, 1]],
];

/** The other half of a door: where it is, or undefined if this isn't a door with its other half there. */
export function doorPartner(get: GetBlock, id: number, [x, y, z]: Vec3): Vec3 | undefined {
  const s = BLOCKS[id]?.shape;
  if (s?.family !== 'door') return undefined;
  const at: Vec3 = [x, y + (s.half ? -1 : 1), z];
  const other = BLOCKS[get(...at)]?.shape;
  return other?.family === 'door' && other.half !== s.half && other.facing === s.facing ? at : undefined;
}

/** The other cell of a door, a bed or a wardrobe. */
export const partnerOf = (get: GetBlock, id: number, at: Vec3): Vec3 | undefined => doorPartner(get, id, at) ?? furniturePartner(get, id, at);

/**
 * What the shape of a block takes from its neighbours: the sides a fence reaches out to, as bits for n, e, s, w, the
 * corner stairs make, or how far round furniture is turned by what is beside it. 0 for anything else.
 */
export function fenceJoins(get: GetBlock, id: number, x: number, y: number, z: number): number {
  if (BLOCKS[id]?.furniture) return furnitureTurn(get, id, x, y, z);
  const shape = BLOCKS[id]?.shape;
  if (shape?.family.endsWith('_stairs')) return stairCorner(get, shape, x, y, z);
  if (shape?.family !== 'fence') return 0;
  let joins = 0;
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = FACING_DIR[FACINGS[i]];
    const n = get(x + dx, y, z + dz);
    const s = BLOCKS[n]?.shape;
    if (isSolid(n) || s?.family === 'fence' || (s?.family === 'gate' && (s.facing + i) % 2 === 1)) joins |= 1 << i;
  }
  return joins;
}

/** Turns a box drawn for north to another facing, clockwise seen from above. */
function turn([x0, y0, z0, x1, y1, z1]: Box, quarters: number): Box {
  let box: Box = [x0, y0, z0, x1, y1, z1];
  for (let i = 0; i < quarters; i++) box = [1 - box[5], box[1], box[0], 1 - box[2], box[4], box[3]];
  return box;
}

/** The boxes of a variant facing north, where the far side of the cell is z = 0. `bump` is what you walk into. */
function northBoxes(family: string, half: number, open: number, joins: number, bump: boolean): Box[] {
  switch (family) {
    // `half` is 1 for one on a wall.
    case 'torch': return bump ? [] : [half ? [0.375, 0.1875, 0, 0.625, 0.9375, 0.375] : [0.375, 0, 0.375, 0.625, 0.8125, 0.625]];
    case 'door': return [open ? [0, 0, 0, DOOR, 1, 1] : [0, 0, 1 - DOOR, 1, 1, 1]];
    case 'ladder': return bump ? [] : [[0, 0, 0, 1, 1, DOOR]];
    case 'wood_slab': case 'stone_slab': return [[0, half / 2, 0, 1, half / 2 + 0.5, 1]];
    case 'wood_stairs': case 'stone_stairs': {
      // `joins` is the corner. The flat half is below, or above for upside-down ones.
      const step = half ? 0 : 0.5;
      return [[0, half / 2, 0, 1, half / 2 + 0.5, 1], ...(STEPS[joins] ?? STEPS[0]).map(([x0, z0, x1, z1]): Box => [x0, step, z0, x1, step + 0.5, z1])];
    }
    case 'trapdoor': return [open ? [0, 0, 0, 1, 1, PLATE] : [0, half * (1 - PLATE), 0, 1, half * (1 - PLATE) + PLATE, 1]];
    case 'gate':
      if (bump) return open ? [] : [[0, 0, 0.375, 1, TALL, 0.625]];
      return open
        ? [[0, 0.25, 0, 0.125, 1, 0.5625], [0.875, 0.25, 0, 1, 1, 0.5625]]
        : [[0, 0.25, 0.4375, 0.125, 1, 0.5625], [0.875, 0.25, 0.4375, 1, 1, 0.5625], [0.125, 0.375, 0.4375, 0.875, 0.5625, 0.5625], [0.125, 0.75, 0.4375, 0.875, 0.9375, 0.5625], [0.4375, 0.5625, 0.4375, 0.5625, 0.75, 0.5625]];
    default: {
      const boxes: Box[] = [[0.375, 0, 0.375, 0.625, bump ? TALL : 1, 0.625]];
      // One arm drawn toward the north, turned to each side that is joined.
      for (let i = 0; i < 4; i++) {
        if (!(joins & (1 << i))) continue;
        const rails: Box[] = bump ? [[0.4375, 0, 0, 0.5625, TALL, 0.375]] : [[0.4375, 0.375, 0, 0.5625, 0.5625, 0.375], [0.4375, 0.75, 0, 0.5625, 0.9375, 0.375]];
        for (const r of rails) boxes.push(turn(r, i));
      }
      return boxes;
    }
  }
}

const made = new Map<number, readonly Box[]>();
function boxesOf(id: number, joins: number, bump: boolean): readonly Box[] {
  const block = BLOCKS[id];
  const s = block?.shape;
  if (block?.furniture) {
    const key = id * 32 + joins * 2 + (bump ? 1 : 0);
    let boxes = made.get(key);
    if (!boxes) made.set(key, (boxes = furnitureBoxes(id, joins, bump)));
    return boxes;
  }
  if (!s) return block?.kind === 'cube' || (!bump && block && block.kind !== 'air') ? CUBES : NONE;
  const key = id * 32 + joins * 2 + (bump ? 1 : 0);
  let boxes = made.get(key);
  if (!boxes) {
    const torch = s.family === 'torch';
    boxes = northBoxes(s.family, torch ? Math.min(1, s.facing) : s.half, s.open, joins, bump).map((b) => turn(b, torch ? Math.max(0, s.facing - 1) : s.facing));
    made.set(key, boxes);
  }
  return boxes;
}

/** A block's outline, as boxes inside its cell. `joins` is from fenceJoins. */
export const blockBoxes = (id: number, joins = 0): readonly Box[] => boxesOf(id, joins, false);
/** What walking into it hits. Only fences and gates are taller than their cell. */
export const bumpBoxes = (id: number, joins = 0): readonly Box[] => boxesOf(id, joins, true);

/** Everything solid that the given box overlaps, as one box round it all, or null if the space is free. */
export function bumps(get: GetBlock, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box | null {
  let hit: [number, number, number, number, number, number] | null = null;
  // One row lower, for fences and gates that stick up out of their cell.
  for (let by = Math.floor(y0) - 1; by <= Math.floor(y1); by++) {
    if (by >= HEIGHT) break;
    for (let bx = Math.floor(x0); bx <= Math.floor(x1); bx++) {
      for (let bz = Math.floor(z0); bz <= Math.floor(z1); bz++) {
        const id = get(bx, by, bz);
        if (id === B.air) continue;
        for (const b of bumpBoxes(id, fenceJoins(get, id, bx, by, bz))) {
          if (!(x1 > bx + b[0] && x0 < bx + b[3] && y1 > by + b[1] && y0 < by + b[4] && z1 > bz + b[2] && z0 < bz + b[5])) continue;
          hit ??= [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          for (let i = 0; i < 3; i++) {
            const c = [bx, by, bz][i];
            hit[i] = Math.min(hit[i], c + b[i]);
            hit[i + 3] = Math.max(hit[i + 3], c + b[i + 3]);
          }
        }
      }
    }
  }
  return hit;
}

/** `bumps` for someone standing with their feet at `pos`. */
export const bodyBumps = (get: GetBlock, [x, y, z]: Vec3, width: number, height: number): Box | null =>
  bumps(get, x - width / 2, y, z - width / 2, x + width / 2, y + height, z + width / 2);

/** For someone that something was built (or a door swung) around: step aside if that is enough, else climb out on top. */
export function unstick(get: GetBlock, pos: Vec3, width: number, height: number): void {
  if (!bodyBumps(get, pos, width, height)) return;
  for (const far of [0.15, 0.3]) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const aside: Vec3 = [pos[0] + dx * far, pos[1], pos[2] + dz * far];
      if (!bodyBumps(get, aside, width, height)) { pos[0] = aside[0]; pos[2] = aside[2]; return; }
    }
  }
  for (let i = 0; i < HEIGHT; i++) {
    const hit = bodyBumps(get, pos, width, height);
    if (!hit) return;
    pos[1] = hit[4];
  }
}

/** Whether a body would be inside any of these blocks, once they are placed. */
export function inTheWay(get: GetBlock, edits: readonly Edit[], pos: Vec3, width: number, height: number): boolean {
  const after: GetBlock = (x, y, z) => edits.find((e) => e[0] === x && e[1] === y && e[2] === z)?.[3] ?? get(x, y, z);
  const [px, py, pz] = pos;
  const half = width / 2;
  return edits.some(([x, y, z, id]) => bumpBoxes(id, fenceJoins(after, id, x, y, z)).some((b) =>
    px + half > x + b[0] && px - half < x + b[3] && py + height > y + b[1] && py < y + b[4] && pz + half > z + b[2] && pz - half < z + b[5]));
}

/** Where a ray (unit `dir`) first meets these boxes. `normal` is missing if it started inside one. */
export function rayBoxes(boxes: readonly Box[], cell: Vec3, origin: Vec3, dir: Vec3): { t: number; normal?: Vec3 } | null {
  let best: { t: number; normal?: Vec3 } | null = null;
  for (const b of boxes) {
    let near = -Infinity;
    let far = Infinity;
    let axis = 0;
    for (let i = 0; i < 3; i++) {
      const lo = cell[i] + b[i] - origin[i];
      const hi = cell[i] + b[i + 3] - origin[i];
      if (dir[i] === 0) {
        if (lo > 0 || hi < 0) far = -Infinity;
        continue;
      }
      const enter = Math.min(lo / dir[i], hi / dir[i]);
      if (enter > near) { near = enter; axis = i; }
      far = Math.min(far, Math.max(lo / dir[i], hi / dir[i]));
    }
    if (far < Math.max(near, 0)) continue;
    const t = Math.max(near, 0);
    if (best && t >= best.t) continue;
    const normal: Vec3 = [0, 0, 0];
    normal[axis] = -Math.sign(dir[axis]);
    best = { t, ...(near > 0 ? { normal } : {}) };
  }
  return best;
}

/** Aimed at the upper or lower half of the cell the block will go in. */
export const aimedHigh = (hit: { adjacent: Vec3; point: Vec3 }): boolean => hit.point[1] - hit.adjacent[1] > 0.5;

/** The block to place for a held one, given the way the player faces and whether they aimed high. */
export function placedBlock(held: number, facing: Facing, high: boolean): number {
  // A chest or a furnace turns its front to whoever puts it down.
  if (BLOCKS[held]?.box) return turnedTo(held, (FACINGS.indexOf(facing) + 2) % 4);
  const s = BLOCKS[held]?.shape;
  if (!s) return held;
  const half = s.family === 'door' ? 0 : high ? 1 : 0;
  return shapeId(s.family, FACINGS.indexOf(facing), half);
}

/** Why a shaped block can't go there, in words for the player, or null if it can. */
export function whyNot(get: GetBlock, [x, y, z, id]: Edit): string | null {
  if (BLOCKS[id]?.furniture) return furnitureWhyNot(get, [x, y, z, id]);
  const s = BLOCKS[id]?.shape;
  if (!s) return null;
  if (!isReplaceable(get(x, y, z))) return 'There is something there already';
  if (s.open || (s.family === 'door' && s.half)) return "That can't be placed by hand";
  if (s.family === 'door') {
    if (y + 1 >= HEIGHT || !isReplaceable(get(x, y + 1, z))) return 'A door needs two blocks of space';
    if (!holdsUp(get(x, y - 1, z))) return 'A door needs a floor';
  }
  if (s.family === 'ladder') {
    const [dx, dz] = FACING_DIR[FACINGS[s.facing]];
    if (!isSolid(get(x + dx, y, z + dz))) return 'A ladder needs a wall';
  }
  if (s.family === 'torch') {
    if (get(x, y, z) === B.water) return "A torch can't burn under water";
    if (!torchHeld(get, [x, y, z], id)) return 'A torch needs a floor or a wall';
  }
  return null;
}

/** Whether the floor or the wall a torch is fixed to is still there. */
export function torchHeld(get: GetBlock, [x, y, z]: Vec3, id: number): boolean {
  const facing = BLOCKS[id].shape!.facing;
  if (!facing) return holdsUp(get(x, y - 1, z));
  const [dx, dz] = FACING_DIR[FACINGS[facing - 1]];
  return isSolid(get(x + dx, y, z + dz));
}

/** The torches next to a cell that have nothing to hold them, now that it has changed. */
export function looseTorches(get: GetBlock, [x, y, z]: Vec3): Vec3[] {
  const beside: Vec3[] = [[x, y + 1, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1]];
  return beside.filter((at) => { const id = get(...at); return BLOCKS[id]?.shape?.family === 'torch' && !torchHeld(get, at, id); });
}

/**
 * What a right click with `held` changes: one block, or two for a door (the second is added by the server).
 * A string says why nothing can go there.
 */
export function placement(get: GetBlock, held: number, facing: Facing, hit: { block: Vec3; adjacent: Vec3; point: Vec3 }): Edit[] | string {
  const [x, y, z] = hit.adjacent;
  const joined = slabJoin(get, held, hit);
  if (joined) return [joined];
  if (BLOCKS[held]?.furniture) return furniturePlacement(get, held, facing, hit.adjacent);
  if (BLOCKS[held]?.shape?.family === 'torch') {
    // On the wall that was clicked, or else standing on the floor.
    const wall = FACINGS.findIndex((f) => FACING_DIR[f][0] === hit.block[0] - x && FACING_DIR[f][1] === hit.block[2] - z);
    const id = shapeId('torch', wall >= 0 && hit.block[1] === y && isSolid(get(...hit.block)) ? wall + 1 : 0);
    return whyNot(get, [x, y, z, id]) ?? [[x, y, z, id]];
  }
  let towards = facing;
  // A ladder goes on the wall that was clicked, whichever way the player is turned.
  if (BLOCKS[held]?.shape?.family === 'ladder') {
    const dx = hit.block[0] - x;
    const dz = hit.block[2] - z;
    towards = FACINGS.find((f) => FACING_DIR[f][0] === dx && FACING_DIR[f][1] === dz) ?? facing;
  }
  const id = placedBlock(held, towards, aimedHigh(hit));
  const problem = BLOCKS[id].shape ? whyNot(get, [x, y, z, id]) : isReplaceable(get(x, y, z)) ? null : '';
  if (problem !== null) return problem;
  const edits: Edit[] = [[x, y, z, id]];
  if (BLOCKS[id].shape?.family === 'door') edits.push([x, y + 1, z, shapeId('door', FACINGS.indexOf(towards), 1)]);
  return edits;
}
