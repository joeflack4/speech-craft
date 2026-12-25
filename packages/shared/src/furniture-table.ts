/**
 * The furniture blocks, 165-199. These numbers are in saved worlds, so they never change. Pieces that hang on a wall, the
 * foot of a bed and the top of a wardrobe have no direction in their id: it is read from what is beside them (furniture.ts).
 */
import type { BlockDef } from './blocks';

export type Piece = 'bed_head' | 'bed' | 'rug' | 'curtains' | 'wardrobe' | 'wardrobe_top' | 'chair' | 'bench' | 'table' | 'floor_lamp' | 'shelf' | 'picture' | 'clock';
export type Cloth = 'white' | 'red' | 'yellow' | 'green' | 'blue' | 'purple';
/** `facing` indexes n, e, s, w, as for shaped blocks. */
export interface Furniture { piece: Piece; facing: number; cloth?: Cloth }

/** The wool colours, and the block of wool each one looks like. */
export const CLOTHS: Readonly<Record<Cloth, { wool: number; colour: number }>> = {
  white: { wool: 14, colour: 0xeeeeee }, red: { wool: 15, colour: 0xd64545 }, yellow: { wool: 16, colour: 0xf2c531 },
  green: { wool: 17, colour: 0x52b55a }, blue: { wool: 18, colour: 0x3f66cf }, purple: { wool: 19, colour: 0x8e56c2 },
};
const ALL_CLOTHS = Object.keys(CLOTHS) as Cloth[];
/** Ids ran short, so curtains come in three colours. */
export const CURTAIN_CLOTHS: readonly Cloth[] = ['white', 'red', 'blue'];

export type FurnitureKey =
  | `bed_${Cloth}` | `rug_${Cloth}` | 'curtains_white' | 'curtains_red' | 'curtains_blue' | 'wardrobe' | 'wardrobe_top'
  | 'chair' | 'bench' | 'table' | 'floor_lamp' | 'shelf' | 'picture' | 'clock';

const PLANKS = 7;
const WOOD = 0xc4935a;
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `tile` shares another block's picture. Without one the block has a picture of its own, painted in the client. */
function block(id: number, key: string, name: string, colour: number, furniture: Furniture, item: string, seconds: number, tile?: number): BlockDef {
  // The head of a bed and the top of a wardrobe give nothing: the other half does.
  const drops = item === key.replace(/_[nesw]$/, '') || item === key ? [{ item, count: 1 }] : [];
  return {
    id, key, name, kind: 'shape', top: colour, side: colour, bottom: colour, item, furniture,
    dig: { seconds, ...(seconds > 1 ? { tool: 'axe' as const } : {}), drops }, ...(tile === undefined ? {} : { tile }),
  };
}
/** One block for each direction. The north one is keyed by the name and is the item. */
const turned = (base: number, piece: Piece, name: string, facings: number, tile?: number): BlockDef[] =>
  Array.from({ length: facings }, (_, f) => block(base + f, f ? `${piece}_${'nesw'[f]}` : piece, name, WOOD, { piece, facing: f }, piece, 1.5, tile));

export const BED_HEAD = 165;
export const WARDROBE_TOP = 188;

export const FURNITURE_BLOCKS: BlockDef[] = [
  ...Array.from({ length: 4 }, (_, f) => block(BED_HEAD + f, `bed_head_${'nesw'[f]}`, 'Bed', 0xeeeeee, { piece: 'bed_head', facing: f }, 'bed', 0.8, PLANKS)),
  ...ALL_CLOTHS.map((c, i) => block(169 + i, `bed_${c}`, `${title(c)} Bed`, CLOTHS[c].colour, { piece: 'bed', facing: 0, cloth: c }, `bed_${c}`, 0.8, CLOTHS[c].wool)),
  ...ALL_CLOTHS.map((c, i) => block(175 + i, `rug_${c}`, `${title(c)} Rug`, CLOTHS[c].colour, { piece: 'rug', facing: 0, cloth: c }, `rug_${c}`, 0.4, CLOTHS[c].wool)),
  ...CURTAIN_CLOTHS.map((c, i) => block(181 + i, `curtains_${c}`, `${title(c)} Curtains`, CLOTHS[c].colour, { piece: 'curtains', facing: 0, cloth: c }, `curtains_${c}`, 0.4, CLOTHS[c].wool)),
  ...turned(184, 'wardrobe', 'Wardrobe', 4),
  block(WARDROBE_TOP, 'wardrobe_top', 'Wardrobe', WOOD, { piece: 'wardrobe_top', facing: 0 }, 'wardrobe_half', 1.5),
  ...turned(189, 'chair', 'Chair', 4, PLANKS),
  ...turned(193, 'bench', 'Bench', 2, PLANKS),
  block(195, 'table', 'Table', WOOD, { piece: 'table', facing: 0 }, 'table', 1.5, PLANKS),
  block(196, 'floor_lamp', 'Reading Lamp', 0xffe9b0, { piece: 'floor_lamp', facing: 0 }, 'floor_lamp', 0.8),
  block(197, 'shelf', 'Shelf', WOOD, { piece: 'shelf', facing: 0 }, 'shelf', 1.5),
  block(198, 'picture', 'Wall Picture', 0x8fd0ff, { piece: 'picture', facing: 0 }, 'picture', 0.6),
  block(199, 'clock', 'Wall Clock', 0xfff6df, { piece: 'clock', facing: 0 }, 'clock', 0.6),
];
