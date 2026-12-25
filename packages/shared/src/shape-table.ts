/**
 * The ids of shaped blocks, one for each family, direction, half and open state. They are in saved worlds, so these numbers
 * never change. A family's id is `base + facing + facings * (half + halves * open)`. 165-199 are furniture. The torch's five are 21-25.
 */
import type { BlockDef, Dig } from './blocks';

export type ShapeFamily = 'door' | 'ladder' | 'wood_stairs' | 'stone_stairs' | 'wood_slab' | 'stone_slab' | 'fence' | 'gate' | 'trapdoor' | 'torch';
/**
 * `facing` indexes n, e, s, w: the way the player looked when placing it. `half` is 1 for the upper one.
 * A torch's `facing` is 0 on the floor, or 1 to 4 for the wall n, e, s or w of its cell that it is fixed to.
 */
export interface Shape { family: ShapeFamily; facing: number; half: number; open: number }

interface Family {
  base: number;
  name: string;
  facings: 1 | 4 | 5;
  halves: 1 | 2;
  opens: 1 | 2;
  colour: number;
  dig: Dig;
  /** A tile of another block to share. Without one, the family has a picture of its own for each half. */
  tile?: number;
}

const WOOD: Dig = { seconds: 2.5, tool: 'axe' };
const STONE: Dig = { seconds: 5, tool: 'pickaxe', tier: 1 };
const PLANKS = { colour: 0xc4935a, tile: 7 };
const STONE_LOOK = { colour: 0x8f97ab, tile: 3 };

export const SHAPE_FAMILIES: Readonly<Record<ShapeFamily, Family>> = {
  torch: { base: 21, name: 'Torch', facings: 5, halves: 1, opens: 1, colour: 0xffc14d, dig: { seconds: 0.05 } },
  door: { base: 100, name: 'Door', facings: 4, halves: 2, opens: 2, colour: 0xc4935a, dig: WOOD },
  ladder: { base: 116, name: 'Ladder', facings: 4, halves: 1, opens: 1, colour: 0xc4935a, dig: { seconds: 0.6, tool: 'axe' } },
  wood_stairs: { base: 120, name: 'Wood Stairs', facings: 4, halves: 2, opens: 1, dig: WOOD, ...PLANKS },
  stone_stairs: { base: 128, name: 'Stone Stairs', facings: 4, halves: 2, opens: 1, dig: STONE, ...STONE_LOOK },
  wood_slab: { base: 136, name: 'Wood Slab', facings: 1, halves: 2, opens: 1, dig: WOOD, ...PLANKS },
  stone_slab: { base: 138, name: 'Stone Slab', facings: 1, halves: 2, opens: 1, dig: STONE, ...STONE_LOOK },
  fence: { base: 140, name: 'Fence', facings: 1, halves: 1, opens: 1, dig: WOOD, ...PLANKS },
  gate: { base: 141, name: 'Gate', facings: 4, halves: 1, opens: 2, dig: WOOD, ...PLANKS },
  trapdoor: { base: 149, name: 'Trapdoor', facings: 4, halves: 2, opens: 2, colour: 0xc4935a, dig: WOOD },
};

export const shapeId = (family: ShapeFamily, facing = 0, half = 0, open = 0): number => {
  const f = SHAPE_FAMILIES[family];
  return f.base + (facing % f.facings) + f.facings * ((half % f.halves) + f.halves * (open % f.opens));
};

/** One block for each variant. The plain one (north, lower, closed) is keyed by the family name and is the item. */
export const SHAPED_BLOCKS: BlockDef[] = (Object.keys(SHAPE_FAMILIES) as ShapeFamily[]).flatMap((family) => {
  const f = SHAPE_FAMILIES[family];
  return Array.from({ length: f.facings * f.halves * f.opens }, (_, i): BlockDef => {
    const shape = { family, facing: i % f.facings, half: Math.floor(i / f.facings) % f.halves, open: Math.floor(i / (f.facings * f.halves)) };
    const id = f.base + i;
    // Ladders look the same both ways; doors have a top and a bottom picture, trapdoors just one.
    const own = shapeId(family, 0, family === 'door' ? shape.half : 0);
    const tile = f.tile ?? (id === own ? undefined : own);
    const words = [family, 'nesw'[shape.facing], shape.half ? 'upper' : '', shape.open ? 'open' : ''].filter(Boolean);
    return {
      id, key: !i ? family : family === 'torch' ? `torch_wall_${'nesw'[i - 1]}` : words.join('_'), name: f.name, kind: 'shape', top: f.colour, side: f.colour, bottom: f.colour,
      ...(tile === undefined ? {} : { tile }), dig: { ...f.dig, drops: [{ item: family, count: 1 }] }, item: family, shape,
    };
  });
});
