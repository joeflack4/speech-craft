/** What furniture looks like, bumps into and needs round it. All our own designs. */
import { isWet, B, BLOCKS, isSolid, isFlower } from './blocks';
import { BED_HEAD, CLOTHS, WARDROBE_TOP, type Furniture, type Piece } from './furniture-table';
import type { Box, GetBlock } from './shapes';
import { HEIGHT } from './terrain';
import { FACING_DIR, type Edit, type Facing, type Vec3 } from './types';

export const DIRS: readonly (readonly [number, number])[] = (['n', 'e', 's', 'w'] as const).map((f) => FACING_DIR[f]);
const WAYS: readonly Facing[] = ['n', 'e', 's', 'w'];

export const furnitureOf = (id: number): Furniture | undefined => BLOCKS[id]?.furniture;
export const isBed = (id: number): boolean => { const p = furnitureOf(id)?.piece; return p === 'bed' || p === 'bed_head'; };
export const isSeat = (id: number): boolean => { const p = furnitureOf(id)?.piece; return p === 'chair' || p === 'bench'; };
/** Hangs on a wall, whichever one is beside it. */
export const onWall = (p: Piece): boolean => p === 'curtains' || p === 'shelf' || p === 'picture' || p === 'clock';

const beside = ([x, y, z]: Vec3, way: number): Vec3 => [x + DIRS[way][0], y, z + DIRS[way][1]];
const at = (get: GetBlock, p: Vec3) => get(p[0], p[1], p[2]);

/** The wall a hanging piece is on. Curtains go to a window before anything else, the others keep off glass. */
export function wallSide(get: GetBlock, piece: Piece, cell: Vec3): number | undefined {
  const sides = [0, 1, 2, 3].filter((i) => isSolid(at(get, beside(cell, i))));
  const glass = (i: number) => at(get, beside(cell, i)) === B.glass;
  return sides.find((i) => glass(i) === (piece === 'curtains')) ?? sides[0];
}

/** For a foot of a bed: the way to its head. */
function headWay(get: GetBlock, cell: Vec3): number | undefined {
  return [0, 1, 2, 3].find((i) => at(get, beside(cell, i)) === BED_HEAD + i);
}

/** How far round a piece is turned by what is beside it, in quarters. 0 for those with a direction of their own. */
export function furnitureTurn(get: GetBlock, id: number, x: number, y: number, z: number): number {
  const f = furnitureOf(id);
  if (!f) return 0;
  if (f.piece === 'bed') return headWay(get, [x, y, z]) ?? 0;
  if (f.piece === 'wardrobe_top') { const below = furnitureOf(get(x, y - 1, z)); return below?.piece === 'wardrobe' ? below.facing : 0; }
  return onWall(f.piece) ? wallSide(get, f.piece, [x, y, z]) ?? 0 : 0;
}

/** Which way a piece faces: the way the player looked when putting it there, so its front is toward them. */
export const furnitureFacing = (get: GetBlock, [x, y, z]: Vec3): number => {
  const id = get(x, y, z);
  return ((furnitureOf(id)?.facing ?? 0) + furnitureTurn(get, id, x, y, z)) % 4;
};

/** The other cell of a bed or a wardrobe, or undefined. The cell itself may already be gone. */
export function furniturePartner(get: GetBlock, id: number, cell: Vec3): Vec3 | undefined {
  const f = furnitureOf(id);
  const [x, y, z] = cell;
  if (f?.piece === 'bed') { const way = headWay(get, cell); return way === undefined ? undefined : beside(cell, way); }
  if (f?.piece === 'bed_head') { const foot = beside(cell, (f.facing + 2) % 4); return furnitureOf(at(get, foot))?.piece === 'bed' ? foot : undefined; }
  if (f?.piece === 'wardrobe') return get(x, y + 1, z) === WARDROBE_TOP ? [x, y + 1, z] : undefined;
  if (f?.piece === 'wardrobe_top') return furnitureOf(get(x, y - 1, z))?.piece === 'wardrobe' ? [x, y - 1, z] : undefined;
  return undefined;
}

// ---------- shapes, all facing north, where the back is at z = 0 ----------

/**
 * One box of a piece. `tile` is the picture: a block id's own. `fit` stretches the whole picture over the side rather than
 * cutting it from the cell, and `glow` draws it at full brightness.
 */
export interface Part { box: Box; tile: number; fit?: boolean; glow?: boolean }

const PLANKS = 7;
const BARK = 6;
const SHEET = 12;
const LINEN = 14;

const part = (tile: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, more: Partial<Part> = {}): Part => ({ box: [x0, y0, z0, x1, y1, z1], tile, ...more });
const legs = (tile: number, inset: number, top: number): Part[] => [inset, 0.875 - inset].flatMap((x) => [inset, 0.875 - inset].map((z) => part(tile, x, 0, z, x + 0.125, top, z + 0.125)));

function northParts(id: number): Part[] {
  const f = furnitureOf(id)!;
  const cloth = f.cloth ? CLOTHS[f.cloth].wool : LINEN;
  switch (f.piece) {
    case 'bed_head': return [
      part(BARK, 0, 0, 0, 1, 0.9375, 0.125), part(PLANKS, 0, 0.125, 0.125, 1, 0.3125, 1), part(SHEET, 0.0625, 0.3125, 0.125, 0.9375, 0.5, 1),
      part(LINEN, 0.1875, 0.5, 0.1875, 0.8125, 0.625, 0.5625),
    ];
    case 'bed': return [
      part(PLANKS, 0, 0.125, 0, 1, 0.3125, 0.875), part(cloth, 0, 0.3125, 0, 1, 0.5625, 0.875), part(f.cloth === 'white' ? SHEET : LINEN, 0, 0.5625, 0, 1, 0.578, 0.1875),
      part(BARK, 0, 0, 0.875, 1, 0.6875, 1),
    ];
    case 'rug': return [part(f.cloth === 'white' ? CLOTHS.yellow.wool : LINEN, 0, 0, 0, 1, 0.047, 1), part(cloth, 0.125, 0.047, 0.125, 0.875, 0.0625, 0.875)];
    case 'curtains': return [
      part(BARK, 0, 0.875, 0, 1, 0.9375, 0.1875),
      ...[0, 0.6875].flatMap((x) => [part(cloth, x, 0, 0, x + 0.3125, 0.875, 0.0625), part(cloth, x + 0.03, 0, 0.0625, x + 0.11, 0.875, 0.125), part(cloth, x + 0.19, 0, 0.0625, x + 0.27, 0.875, 0.125)]),
    ];
    case 'wardrobe': return [part(BARK, 0, 0, 0, 1, 1, 0.75), part(184, 0.0625, 0.0625, 0.75, 0.9375, 1, 0.8125, { fit: true })];
    case 'wardrobe_top': return [
      part(BARK, 0, 0, 0, 1, 0.875, 0.75), part(188, 0.0625, 0, 0.75, 0.9375, 0.875, 0.8125, { fit: true }), part(PLANKS, 0, 0.875, 0, 1, 1, 0.875),
    ];
    case 'chair': return [
      ...legs(BARK, 0.1875, 0.375), part(PLANKS, 0.125, 0.375, 0.125, 0.875, 0.5, 0.875), part(CLOTHS.red.wool, 0.1875, 0.5, 0.25, 0.8125, 0.5625, 0.8125),
      part(BARK, 0.1875, 0.5, 0.125, 0.3125, 0.75, 0.25), part(BARK, 0.6875, 0.5, 0.125, 0.8125, 0.75, 0.25), part(PLANKS, 0.125, 0.75, 0.125, 0.875, 1, 0.25),
    ];
    case 'bench': return [
      part(PLANKS, 0, 0.375, 0.25, 1, 0.5, 0.75), part(BARK, 0.0625, 0, 0.3125, 0.1875, 0.375, 0.6875), part(BARK, 0.8125, 0, 0.3125, 0.9375, 0.375, 0.6875),
      part(BARK, 0.1875, 0.125, 0.4375, 0.8125, 0.1875, 0.5625),
    ];
    case 'table': return [...legs(BARK, 0.0625, 0.75), part(PLANKS, 0, 0.75, 0, 1, 0.875, 1)];
    case 'floor_lamp': return [
      part(BARK, 0.3125, 0, 0.3125, 0.6875, 0.0625, 0.6875), part(BARK, 0.4375, 0.0625, 0.4375, 0.5625, 0.625, 0.5625),
      part(196, 0.25, 0.625, 0.25, 0.75, 1, 0.75, { glow: true }),
    ];
    case 'shelf': return [
      part(PLANKS, 0, 0.25, 0, 1, 0.3125, 0.375), part(197, 0.0625, 0.3125, 0, 0.9375, 0.75, 0.25, { fit: true }),
      part(BARK, 0.125, 0.0625, 0, 0.1875, 0.25, 0.1875), part(BARK, 0.8125, 0.0625, 0, 0.875, 0.25, 0.1875),
    ];
    case 'picture': return [part(BARK, 0.0625, 0.125, 0, 0.9375, 0.875, 0.0625), part(198, 0.125, 0.1875, 0.0625, 0.875, 0.8125, 0.078, { fit: true })];
    case 'clock': return [part(PLANKS, 0.1875, 0.1875, 0, 0.8125, 0.8125, 0.0625), part(199, 0.25, 0.25, 0.0625, 0.75, 0.75, 0.094, { fit: true })];
  }
}

/** What walking into each piece hits. The thin ones, and those on walls, can be walked through. */
const BUMPS: Record<Piece, readonly Box[]> = {
  bed_head: [[0, 0, 0, 1, 0.5, 1], [0, 0, 0, 1, 0.9375, 0.125]],
  bed: [[0, 0, 0, 1, 0.5625, 1], [0, 0, 0.875, 1, 0.6875, 1]],
  chair: [[0.125, 0, 0.125, 0.875, 0.5, 0.875], [0.125, 0, 0.125, 0.875, 1, 0.25]],
  bench: [[0, 0, 0.25, 1, 0.5, 0.75]],
  table: [[0, 0, 0, 1, 0.875, 1]],
  floor_lamp: [[0.3125, 0, 0.3125, 0.6875, 1, 0.6875]],
  wardrobe: [[0, 0, 0, 1, 1, 0.8125]],
  wardrobe_top: [[0, 0, 0, 1, 1, 0.8125]],
  rug: [], curtains: [], shelf: [], picture: [], clock: [],
};

/** Turns a box clockwise, seen from above. */
function turn([x0, y0, z0, x1, y1, z1]: Box, quarters: number): Box {
  let box: Box = [x0, y0, z0, x1, y1, z1];
  for (let i = 0; i < quarters % 4; i++) box = [1 - box[5], box[1], box[0], 1 - box[2], box[4], box[3]];
  return box;
}

/** The boxes to draw, turned. `around` is from furnitureTurn. */
export function furnitureParts(id: number, around = 0): Part[] {
  const quarters = furnitureOf(id)!.facing + around;
  return northParts(id).map((p) => ({ ...p, box: turn(p.box, quarters) }));
}

/** The outline is one box round the whole piece; what is bumped into follows it more closely. */
export function furnitureBoxes(id: number, around: number, bump: boolean): Box[] {
  const f = furnitureOf(id)!;
  if (bump) return BUMPS[f.piece].map((b) => turn(b, f.facing + around));
  const all = furnitureParts(id, around).map((p) => p.box);
  return [[0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min : Math.max)(...all.map((b) => b[i]))) as unknown as Box];
}

// ---------- placing ----------

const free = (id: number) => id === B.air || isWet(id) || isFlower(id);
const holds = (id: number) => { const s = BLOCKS[id]?.shape; return isSolid(id) || (!!s && s.half === 1 && /_(slab|stairs)$/.test(s.family)); };

/** Why a piece can't go in this cell, in words for the player, or null if it can. */
export function furnitureWhyNot(get: GetBlock, [x, y, z, id]: Edit): string | null {
  const f = furnitureOf(id)!;
  if (f.piece === 'bed_head' || f.piece === 'wardrobe_top') return "That can't be placed by hand";
  if (!free(get(x, y, z))) return 'There is something there already';
  if (f.piece === 'wardrobe' && (y + 1 >= HEIGHT || !free(get(x, y + 1, z)))) return 'A wardrobe needs two blocks of space';
  if (f.piece === 'rug' && !holds(get(x, y - 1, z))) return 'A rug needs a floor';
  if (onWall(f.piece) && wallSide(get, f.piece, [x, y, z]) === undefined) return 'That needs a wall to hang on';
  return null;
}

/** The cells a piece takes when put at (x, y, z) facing `way`, or why it can't go there. `held` is the item's block. */
export function furnitureCells(get: GetBlock, held: number, way: number, [x, y, z]: Vec3): Edit[] | string {
  const f = furnitureOf(held)!;
  const id = f.piece === 'wardrobe' || f.piece === 'chair' ? held - f.facing + way : f.piece === 'bench' ? held - f.facing + (way % 2) : held;
  const problem = furnitureWhyNot(get, [x, y, z, id]);
  if (problem) return problem;
  if (f.piece === 'wardrobe') return [[x, y, z, id], [x, y + 1, z, WARDROBE_TOP]];
  if (f.piece !== 'bed') return [[x, y, z, id]];
  const [hx, , hz] = beside([x, y, z], way);
  if (!free(get(hx, y, hz))) return 'A bed needs two blocks of space';
  return [[x, y, z, id], [hx, y, hz, BED_HEAD + way]];
}

/** What a right click with a piece in hand changes. */
export const furniturePlacement = (get: GetBlock, held: number, facing: Facing, cell: Vec3): Edit[] | string => furnitureCells(get, held, WAYS.indexOf(facing), cell);
