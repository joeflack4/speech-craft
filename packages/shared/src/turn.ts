/** Turning blocks and cells by quarters, clockwise seen from above. */
import { BLOCKS, turnedTo } from './blocks';
import { shapeId } from './shape-table';

/** The same block turned. Shaped blocks and furniture with a direction of their own change, and chests and furnaces. */
export function turnBlock(id: number, quarters: number): number {
  const q = ((quarters % 4) + 4) % 4;
  const s = BLOCKS[id]?.shape;
  if (s) {
    // A torch's facing is the wall it is on, after 0 for the floor.
    if (s.family === 'torch') return s.facing ? shapeId(s.family, 1 + ((s.facing - 1 + q) % 4)) : id;
    return ['wood_slab', 'stone_slab', 'fence'].includes(s.family) ? id : shapeId(s.family, (s.facing + q) % 4, s.half, s.open);
  }
  const box = BLOCKS[id]?.box;
  if (box) return turnedTo(id, (box.front + q) % 4);
  const f = BLOCKS[id]?.furniture;
  const ways = f?.piece === 'bench' ? 2 : f && ['bed_head', 'wardrobe', 'chair'].includes(f.piece) ? 4 : 1;
  return ways === 1 ? id : id - f!.facing + ((f!.facing + q) % ways);
}

/** Where the column (x, z) ends up when everything turns about the column (cx, cz). */
export function turnColumn(x: number, z: number, cx: number, cz: number, quarters: number): [number, number] {
  let dx = x - cx;
  let dz = z - cz;
  for (let i = ((quarters % 4) + 4) % 4; i > 0; i--) [dx, dz] = [-dz, dx];
  return [cx + dx, cz + dz];
}
