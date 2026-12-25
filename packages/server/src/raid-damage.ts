/**
 * The blocks raiders broke, kept in the saved world until they are put back. A raid only ever moves a block from the
 * world to this list and repair moves it back, so nothing is lost and no items come from nothing.
 */
import { B, BLOCKS, closedForm, inTheWay, partnerOf, torchHeld, type Edit, type Vec3 } from '@speech-craft/shared';
import type { GameState, Transaction, WorldObject } from './state';

export const cellKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const cellOf = (key: string) => key.split(',').map(Number) as Vec3;

/** Takes a block out of the world and remembers it. */
export function breakBlock(state: GameState, [x, y, z]: Vec3): boolean {
  const block = state.get(x, y, z);
  const key = cellKey(x, y, z);
  if (block === B.air || state.broken.has(key) || !state.set(x, y, z, B.air)) return false;
  state.broken.set(key, block);
  return true;
}

export interface Mend { fixed: number; left: number }
type Body = { pos: Vec3; width: number; height: number };

/**
 * Puts back the broken blocks `want` picks, where nothing has been built since and nobody stands. The two halves of a
 * door, a bed or a wardrobe go back together or not at all.
 */
export function mend(state: GameState, want: (at: Vec3, block: number) => boolean = () => true, bodies: readonly Body[] = []): Mend {
  let fixed = 0;
  let left = 0;
  const done = new Set<string>();
  for (const [key, block] of [...state.broken]) {
    const at = cellOf(key);
    if (done.has(key) || !want(at, block)) continue;
    const cells: Edit[] = [[...at, block]];
    // The other half may be on the list too, so look there as well as in the world.
    const other = partnerOf((x, y, z) => state.broken.get(cellKey(x, y, z)) ?? state.get(x, y, z), block, at);
    const half = other && state.broken.get(cellKey(...other));
    if (half !== undefined) cells.push([...other!, half]);
    for (const [x, y, z] of cells) done.add(cellKey(x, y, z));
    // A torch waits until there is something to hold it again.
    const shape = BLOCKS[block]?.shape;
    if (shape?.family === 'torch' && !torchHeld(state.get, at, block)) { left++; continue; }
    if (cells.some(([x, y, z]) => state.get(x, y, z) !== B.air) || bodies.some((b) => inTheWay(state.get, cells, b.pos, b.width, b.height))) {
      left += cells.length;
      continue;
    }
    for (const [x, y, z, b] of cells) {
      state.set(x, y, z, b);
      state.broken.delete(cellKey(x, y, z));
      fixed++;
    }
  }
  return { fixed, left };
}

const mendCells = (state: GameState, cells: readonly Edit[]) => {
  if (!state.broken.size) return;
  const wanted = new Map(cells.filter((c) => c[3] !== B.air).map(([x, y, z, b]) => [cellKey(x, y, z), closedForm(b)]));
  mend(state, ([x, y, z], block) => wanted.get(cellKey(x, y, z)) === closedForm(block));
};

/** Before Pip touches something: what raiders broke of it goes back. */
export const mendObject = (state: GameState, obj: WorldObject): void => mendCells(state, obj.cells);
/** Before an undo (`backwards`) or redo: the blocks that change expects to find. */
export const mendChange = (state: GameState, tx: Transaction, backwards: boolean): void =>
  mendCells(state, tx.changes.map(([x, y, z, prev, next]): Edit => [x, y, z, backwards ? next : prev]));
