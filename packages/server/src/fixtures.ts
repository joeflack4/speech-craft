/**
 * The small things somebody fixed to a build by hand: torches, ladders, doors, trapdoors and furniture. Changing the
 * build never stops for them. They are taken down first, then put where they were, or on the nearest place of the same
 * wall or floor, or else given back.
 */
import {
  B, BLOCKS, DIRS, FACINGS, FACING_DIR, HEIGHT, blockItem, bumpBoxes, holdsUp, inTheWay, isSolid, onWall, partnerOf, shapeId,
  turnBlock, turnColumn, wallSide, type Edit, type GetBlock, type Vec3,
} from '@speech-craft/shared';
import type { GameState, Transaction, WorldObject } from './state';

export interface Fixture {
  /** The cell that is the item first, then the other half of a door, a bed or a wardrobe. */
  cells: Edit[];
  /** From the first cell to the block that holds it. */
  on: Vec3;
  /** Whether that block is part of the build, and whether it was indoors. */
  fixed: boolean;
  inside: boolean;
}

const SMALL = new Set(['torch', 'door', 'ladder', 'trapdoor']);
const small = (b: number) => SMALL.has(BLOCKS[b]?.shape?.family ?? '') || !!BLOCKS[b]?.furniture;
const door = (b: number) => BLOCKS[b]?.shape?.family === 'door';
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const plus = ([x, y, z]: readonly number[], [a, b, c]: Vec3): Vec3 => [x + a, y + b, z + c];
const DOWN: Vec3 = [0, -1, 0];
const SIDES: Vec3[] = DIRS.map(([x, z]) => [x, 0, z]);

/** The half a fixture is known by: a door's bottom, a bed's foot, the bottom of a wardrobe. */
const second = (b: number) => (door(b) && !!BLOCKS[b].shape!.half) || ['bed_head', 'wardrobe_top'].includes(BLOCKS[b]?.furniture?.piece ?? '');

function heldFrom(get: GetBlock, at: Vec3, b: number): Vec3 {
  const shape = BLOCKS[b]?.shape;
  const piece = BLOCKS[b]?.furniture?.piece;
  if (shape?.family === 'ladder' || (shape?.family === 'torch' && shape.facing)) {
    const [x, z] = FACING_DIR[FACINGS[shape.family === 'torch' ? shape.facing - 1 : shape.facing]];
    return [x, 0, z];
  }
  if (piece && onWall(piece)) return SIDES[wallSide(get, piece, at) ?? 0];
  if (shape?.family === 'trapdoor') return [DOWN, ...SIDES].find((d) => isSolid(get(...plus(at, d)))) ?? DOWN;
  return DOWN;
}

/** Under a roof, with a wall or a door some way off on every side. */
function indoors(get: GetBlock, [x, y, z]: Vec3, top: number): boolean {
  let roof = false;
  for (let h = y + 1; h <= top + 1 && !roof; h++) roof = get(x, h, z) !== B.air;
  return roof && DIRS.every(([dx, dz]) => {
    for (let i = 1; i <= 20; i++) { const b = get(x + dx * i, y, z + dz * i); if (isSolid(b) || door(b)) return true; }
    return false;
  });
}

/** The fixtures on or in a build. */
export function fixturesOf(state: GameState, obj: WorldObject): Fixture[] {
  const wanted = new Map(obj.cells.map((c) => [key(c[0], c[1], c[2]), c[3]]));
  const solid = (p: Vec3) => isSolid(wanted.get(key(...p)) ?? B.air);
  const found = new Map<string, Fixture>();
  const [x0, y0, z0] = obj.min;
  const [x1, y1, z1] = obj.max;
  for (let x = x0 - 1; x <= x1 + 1; x++) {
    for (let y = Math.max(1, y0); y <= Math.min(HEIGHT - 1, y1 + 2); y++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        let at: Vec3 = [x, y, z];
        if (!small(state.get(...at)) || !state.byHand(...at)) continue;
        if (second(state.get(...at))) at = partnerOf(state.get, state.get(...at), at) ?? at;
        const b = state.get(...at);
        if (found.has(key(...at))) continue;
        const other = partnerOf(state.get, b, at);
        const cells = [at, ...(other ? [other] : [])].map((p): Edit => [...p, state.get(...p)]);
        // A block it was built with, put back by hand, is the build's own.
        if (cells.every((c) => wanted.get(key(c[0], c[1], c[2])) === c[3]) || cells.some((c) => (state.ownerOf(c[0], c[1], c[2])?.id ?? obj.id) !== obj.id)) continue;
        const on = heldFrom(state.get, at, b);
        const fixed = solid(plus(at, on));
        const within = at[0] >= x0 && at[0] <= x1 && at[2] >= z0 && at[2] <= z1;
        if (fixed || within) found.set(key(...at), { cells, on, fixed, inside: indoors(state.get, at, y1) });
      }
    }
  }
  // What stands lowest goes back first, as other things may stand on it.
  return [...found.values()].sort((a, b) => a.cells[0][1] - b.cells[0][1]);
}

/** Takes them down, as part of a change that undo puts back. */
export function liftFixtures(state: GameState, fixtures: readonly Fixture[], step: Transaction): void {
  for (const f of fixtures) for (const [x, y, z] of f.cells) state.set(x, y, z, B.air, step);
}

/** Turned with the build, `quarters` clockwise round its middle. */
export function turnFixture(f: Fixture, quarters: number, [cx, cz]: [number, number]): Fixture {
  const cells = f.cells.map(([x, y, z, b]): Edit => { const [nx, nz] = turnColumn(x, z, cx, cz, quarters); return [nx, y, nz, turnBlock(b, quarters)]; });
  const [ox, oz] = turnColumn(f.on[0], f.on[2], 0, 0, quarters);
  return { ...f, cells, on: [ox, f.on[1], oz] };
}

/** Where to look, nearest first, and on the same height before above or below. */
const NEARBY: Vec3[] = [];
for (let x = -10; x <= 10; x++) for (let y = -3; y <= 3; y++) for (let z = -10; z <= 10; z++) NEARBY.push([x, y, z]);
const far = ([x, y, z]: Vec3) => Math.abs(x) + Math.abs(z) + 3 * Math.abs(y);
NEARBY.sort((a, b) => far(a) - far(b));

const inFrontOfDoor = (get: GetBlock, p: Vec3) => SIDES.some((d) => door(get(...plus(p, d))));

export interface PutBack {
  /** The cells they are in now. */
  placed: Edit[];
  /** Items there was no place for, and where each one was. */
  back: { item: string; at: Vec3 }[];
}

/**
 * Puts fixtures on the build as it is now. `keep` are cells that must stay free, such as the way through a new door, and
 * `body` is the player, who is not shut in.
 */
export function putFixtures(
  state: GameState, fixtures: readonly Fixture[], obj: WorldObject, step: Transaction, body: Vec3, keep: ReadonlySet<string> = new Set(),
): PutBack {
  const own = new Set(obj.cells.filter((c) => isSolid(c[3])).map((c) => key(c[0], c[1], c[2])));
  const out: PutBack = { placed: [], back: [] };
  for (const f of fixtures) {
    const block = f.cells[0][3];
    const fits = (by: Vec3, moved: boolean): Edit[] | undefined => {
      const cells = f.cells.map((c): Edit => [...plus(c, by), c[3]]);
      if (cells.some(([x, y, z]) => y < 1 || y >= HEIGHT || state.get(x, y, z) !== B.air || keep.has(key(x, y, z)))) return undefined;
      const at = plus(f.cells[0], by);
      const holder = plus(at, f.on);
      if (!(f.on[1] ? holdsUp : isSolid)(state.get(...holder))) return undefined;
      if (!moved) return cells;
      if (f.fixed && !own.has(key(...holder))) return undefined;
      if (indoors(state.get, at, obj.max[1]) !== f.inside) return undefined;
      if (door(block)) {
        // A doorway: a wall on both sides of it.
        const [fx, fz] = FACING_DIR[FACINGS[BLOCKS[block].shape!.facing]];
        if (![-1, 1].every((s) => cells.every(([x, y, z]) => isSolid(state.get(x + Math.abs(fz) * s, y, z + Math.abs(fx) * s))))) return undefined;
      } else if (cells.some(([x, y, z]) => inFrontOfDoor(state.get, [x, y, z]))) return undefined;
      return bumpBoxes(block).length && inTheWay(state.get, cells, body, 0.6, 1.8) ? undefined : cells;
    };
    let cells: Edit[] | undefined;
    for (const by of NEARBY) if ((cells = fits(by, !!far(by)))) break;
    if (!cells) {
      const item = blockItem(block) ?? blockItem(shapeId(BLOCKS[block].shape!.family));
      if (item) out.back.push({ item, at: [f.cells[0][0], f.cells[0][1], f.cells[0][2]] });
      continue;
    }
    for (const [x, y, z, b] of cells) state.set(x, y, z, b, step);
    out.placed.push(...cells);
  }
  return out;
}
