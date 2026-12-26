/**
 * Block registry. Ids are stored in saved worlds and sent over the network, so never change or reuse one. At most 239.
 * Ids are handed out in ranges, so features built at the same time don't clash:
 *   0-20 the first blocks, 21-29 survival (21-25 are the torch's), 30-49 ores and materials, 50-69 blocks you use (workbench, chest), 70-79 the garden mod's plants,
 *   80-99 farming (crop-table.ts),
 *   100-164 shaped blocks, 165-199 furniture (furniture-table.ts), 200-215 the woods, grounds and plants of the newer lands,
 *   216-224 chests and furnaces facing other ways, 225-230 the leaves Pip makes for free, 231-236 flowing water (features/water.ts).
 */
import { FARM_BLOCKS } from './crop-table';
import { FURNITURE_BLOCKS, type Furniture, type FurnitureKey } from './furniture-table';
import { SHAPED_BLOCKS, type Shape, type ShapeFamily } from './shape-table';

/** `shape` blocks fill only part of their cell; see shapes.ts. */
/** A `plant` is walked through and drawn by the entity that stands in its cell. A `crop` is a flower that grows. */
export type BlockKind = 'air' | 'cube' | 'liquid' | 'flower' | 'shape' | 'plant' | 'crop';

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  kind: BlockKind;
  /** sRGB hex colours. */
  top: number;
  side: number;
  bottom: number;
  /** Texture tile, when it isn't its own. Shaped blocks share the tile of what they are made of. */
  tile?: number;
  /** For survival: how it is dug. Missing means 1 second by hand, dropping itself. */
  dig?: Dig;
  /** The item that places it, when several blocks share one, such as the directions of a door. */
  item?: string;
  shape?: Shape;
  /** Chests and furnaces have a front. `front` indexes n, e, s, w; `base` is the block of the kind that faces south. */
  box?: { base: number; front: number };
  /** A shaped block that is furniture. */
  furniture?: Furniture;
  /** The mod it belongs to. Hidden while that is off. */
  mod?: string;
}

export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'shears' | 'sword' | 'bow';
/** 0 is a bare hand, 1 wood, 2 stone, 3 iron, 4 diamond. */
export type Tier = 0 | 1 | 2 | 3 | 4;
export interface Dig {
  /** Its own seconds, which the right tool divides by its speed and anything else makes longer (`digSeconds`). Infinity can't be broken. */
  seconds: number;
  /** The kind of tool that speeds it up. */
  tool?: ToolKind;
  /** Without that tool, at least this good, it breaks but drops nothing. */
  tier?: Tier;
  /** What it drops, instead of itself. An empty list is nothing. */
  drops?: { item: string; count: number }[];
}

const def = (id: number, key: string, name: string, top: number, side = top, bottom = side, kind: BlockKind = 'cube', more: Partial<BlockDef> = {}): BlockDef =>
  ({ id, key, name, kind, top, side, bottom, ...more });

function ore(id: number, key: string, name: string, colour: number, tier: Tier, item: string): BlockDef {
  return def(id, key, name, colour, colour, colour, 'cube', { dig: { seconds: 6, tool: 'pickaxe', tier, drops: [{ item, count: 1 }] } });
}
function storage(id: number, key: string, name: string, colour: number, tier: Tier): BlockDef {
  return def(id, key, name, colour, colour, colour, 'cube', { dig: { seconds: 5, tool: 'pickaxe', tier } });
}

/** Walked through and drawn as crossed leaves, like the flower. */
function sprout(id: number, key: string, name: string, colour: number): BlockDef {
  return def(id, key, name, colour, colour, colour, 'flower', { dig: { seconds: 0.05 } });
}
function wood(id: number, key: string, name: string, end: number, bark: number): BlockDef {
  return def(id, key, name, end, bark, end, 'cube', { dig: { seconds: 3, tool: 'axe' } });
}
function foliage(id: number, key: string, name: string, colour: number): BlockDef {
  return def(id, key, name, colour, colour, colour, 'cube', { dig: { seconds: 0.35, tool: 'shears' } });
}
/** Ground with its own cover on top: digging it gives dirt. */
function cover(id: number, key: string, name: string, colour: number): BlockDef {
  return def(id, key, name, colour, 0x9a6247, 0xa3603f, 'cube', { dig: { seconds: 0.9, tool: 'shovel', drops: [{ item: 'dirt', count: 1 }] } });
}

function plant(id: number, key: string, name: string, colour: number): BlockDef {
  return def(id, key, name, colour, colour, colour, 'plant', { mod: 'garden', dig: { seconds: 0.6 } });
}

/** Looks like these leaves and counts as them, but gives none back: Pip builds with these in survival, for nothing. */
function freed(id: number, real: BlockDef): BlockDef {
  return { ...real, id, key: `${real.key}_free`, item: real.key, tile: real.id, dig: { seconds: 0.35, tool: 'shears', drops: [] } };
}

/** A chest or furnace, front to the south as in worlds saved before they had one, and then the other three ways. */
function boxes(from: number, south: BlockDef): BlockDef[] {
  const item = south.item ?? south.key;
  return [
    { ...south, box: { base: south.id, front: 2 } },
    ...[0, 1, 3].map((front, i): BlockDef => ({ ...south, id: from + i, key: `${south.key}_${'nesw'[front]}`, item, tile: south.id, box: { base: south.id, front } })),
  ];
}

/** Water on the move: 231-235 are that many blocks from a source, and 236 is falling. Only sources are saved as blocks. */
export const FLOW_REACH = 5;
export const FALLING = 236;
const flowing = (id: number, key: string): BlockDef => def(id, key, 'Water', 0x3b82d6, 0x3b82d6, 0x3b82d6, 'liquid', { tile: 10, dig: { seconds: Infinity } });

/** Every block, in no special order. Look one up by id with `BLOCKS[id]`. */
export const BLOCK_LIST: readonly BlockDef[] = [
  def(0, 'air', 'Air', 0x000000, 0x000000, 0x000000, 'air'),
  def(1, 'grass', 'Grass', 0x57c27a, 0x9a6247, 0xa3603f),
  def(2, 'dirt', 'Dirt', 0xa3603f),
  def(3, 'stone', 'Stone', 0x8f97ab),
  def(4, 'cobble', 'Cobblestone', 0x7d8092),
  def(5, 'sand', 'Sand', 0xe8d58e),
  def(6, 'log', 'Wood Log', 0xb08a55, 0x6e4a2a, 0xb08a55),
  def(7, 'planks', 'Planks', 0xc4935a),
  def(8, 'leaves', 'Leaves', 0x2f9a62),
  def(9, 'glass', 'Glass', 0xcdefff),
  def(10, 'water', 'Water', 0x3b82d6, 0x3b82d6, 0x3b82d6, 'liquid', { item: 'water_bucket' }),
  def(11, 'brick', 'Brick', 0xb4533c),
  def(12, 'snow', 'Snow', 0xf4f8fb),
  def(13, 'lamp', 'Glow Lamp', 0xffe28a),
  def(14, 'wool_white', 'White Wool', 0xeeeeee),
  def(15, 'wool_red', 'Red Wool', 0xd64545),
  def(16, 'wool_yellow', 'Yellow Wool', 0xf2c531),
  def(17, 'wool_green', 'Green Wool', 0x52b55a),
  def(18, 'wool_blue', 'Blue Wool', 0x3f66cf),
  def(19, 'wool_purple', 'Purple Wool', 0x8e56c2),
  def(20, 'flower', 'Flower', 0xff6f91, 0xff6f91, 0xff6f91, 'flower'),
  ore(30, 'coal_ore', 'Coal Ore', 0x3a3f4f, 1, 'coal'),
  ore(31, 'iron_ore', 'Iron Ore', 0xd99a6c, 2, 'raw_iron'),
  ore(32, 'diamond_ore', 'Diamond Ore', 0x5fe0e6, 3, 'diamond'),
  ore(33, 'lanternstone_ore', 'Lanternstone Crystal', 0x9dffb4, 2, 'lanternstone'),
  ore(34, 'breezestone_ore', 'Breezestone Ore', 0xe4f1ff, 1, 'breezestone'),
  storage(35, 'coal_block', 'Coal Block', 0x3a3f4f, 1),
  storage(36, 'iron_block', 'Iron Block', 0xd9d4cc, 2),
  storage(37, 'diamond_block', 'Diamond Block', 0x6fe0e4, 3),
  storage(38, 'lanternstone_block', 'Lanternstone Block', 0x9dffb4, 2),
  storage(39, 'breezestone_block', 'Breezestone Block', 0xd6e8fb, 1),
  def(50, 'workbench', 'Workbench', 0xd9a866, 0xb98350, 0x8a6236, 'cube', { dig: { seconds: 2.5, tool: 'axe' } }),
  ...boxes(219, def(51, 'furnace', 'Furnace', 0x9aa0b4, 0x8f97ab, 0x7d8092, 'cube', { dig: { seconds: 5, tool: 'pickaxe', tier: 1 } })),
  ...boxes(222, def(52, 'furnace_lit', 'Lit Furnace', 0x9aa0b4, 0x8f97ab, 0x7d8092, 'cube', { item: 'furnace', dig: { seconds: 5, tool: 'pickaxe', tier: 1 } })),
  ...boxes(216, def(53, 'chest', 'Chest', 0xc98a4b, 0xb0763f, 0x8a5a30, 'cube', { dig: { seconds: 2.5, tool: 'axe' } })),
  // Looks like leaves and counts as them, but gives none back: Pip builds with these in survival, for nothing.
  freed(225, def(8, 'leaves', 'Leaves', 0x2f9a62, 0x2f9a62, 0x2f9a62, 'cube')),
  plant(70, 'dewcup', 'Dewcup', 0x5fd0b4),
  plant(71, 'breezebell', 'Breezebell', 0x8f9cff),
  plant(72, 'rootknot', 'Rootknot', 0x8a6a45),
  plant(73, 'syrupmoss', 'Syrupmoss', 0xd9a63a),
  plant(74, 'pinchfern', 'Pinchfern', 0x3fae6a),
  plant(75, 'bangleberry', 'Bangleberry', 0xff7f6a),
  ...FARM_BLOCKS,
  ...SHAPED_BLOCKS,
  ...FURNITURE_BLOCKS,
  foliage(200, 'willow_leaves', 'Willow Leaves', 0x8db65a),
  wood(201, 'jungle_log', 'Jungle Wood Log', 0xd29a62, 0x8a4b36),
  foliage(202, 'jungle_leaves', 'Jungle Leaves', 0x1f8f5f),
  wood(203, 'amber_log', 'Amber Wood Log', 0xe0b878, 0x8c6a5c),
  foliage(204, 'amber_leaves', 'Amber Leaves', 0xd9662f),
  foliage(205, 'gold_leaves', 'Gold Leaves', 0xe8b32e),
  foliage(206, 'pine_needles', 'Pine Needles', 0x2b6e68),
  def(207, 'mud', 'Mud', 0x6e5a50, 0x6e5a50, 0x6e5a50, 'cube', { dig: { seconds: 0.75, tool: 'shovel' } }),
  cover(208, 'moss_grass', 'Moss Grass', 0x2e9e4f),
  cover(209, 'litter', 'Leaf Litter', 0xb8793c),
  sprout(210, 'fern', 'Fern', 0x3fa65c),
  sprout(211, 'toadstool', 'Toadstool', 0xc96f8e),
  sprout(212, 'reeds', 'Reeds', 0x9fb45a),
  sprout(213, 'bluebell', 'Bluebell', 0x6f86e8),
  sprout(214, 'tulip', 'Tulip', 0xf0527a),
  sprout(215, 'seashell', 'Seashell', 0xf6c9b4),
  freed(226, foliage(200, 'willow_leaves', 'Willow Leaves', 0x8db65a)),
  freed(227, foliage(202, 'jungle_leaves', 'Jungle Leaves', 0x1f8f5f)),
  freed(228, foliage(204, 'amber_leaves', 'Amber Leaves', 0xd9662f)),
  freed(229, foliage(205, 'gold_leaves', 'Gold Leaves', 0xe8b32e)),
  freed(230, foliage(206, 'pine_needles', 'Pine Needles', 0x2b6e68)),
  ...Array.from({ length: FLOW_REACH }, (_, i) => flowing(231 + i, `flow_${i + 1}`)),
  flowing(FALLING, 'falling_water'),
];

/** How today's blocks are dug. Newer blocks give `dig` in their own line above. */
const DIG: Record<string, Dig> = {
  grass: { seconds: 0.9, tool: 'shovel', drops: [{ item: 'dirt', count: 1 }] },
  dirt: { seconds: 0.75, tool: 'shovel' },
  stone: { seconds: 5, tool: 'pickaxe', tier: 1, drops: [{ item: 'cobble', count: 1 }] },
  cobble: { seconds: 5, tool: 'pickaxe', tier: 1 },
  sand: { seconds: 0.75, tool: 'shovel' },
  log: { seconds: 3, tool: 'axe' },
  planks: { seconds: 2.5, tool: 'axe' },
  leaves: { seconds: 0.35, tool: 'shears' },
  glass: { seconds: 0.5 },
  brick: { seconds: 5, tool: 'pickaxe', tier: 1 },
  snow: { seconds: 0.5, tool: 'shovel' },
  lamp: { seconds: 0.6 },
  flower: { seconds: 0.05 },
  water: { seconds: Infinity },
};
for (const b of BLOCK_LIST) b.dig ??= DIG[b.key] ?? (b.key.startsWith('wool_') ? { seconds: 0.8, tool: 'shears' } : undefined);

export const BLOCKS: Readonly<Record<number, BlockDef>> = Object.fromEntries(BLOCK_LIST.map((b) => [b.id, b]));

export const B = Object.fromEntries(BLOCK_LIST.map((b) => [b.key, b.id])) as Record<
  | 'air' | 'grass' | 'dirt' | 'stone' | 'cobble' | 'sand' | 'log' | 'planks' | 'leaves' | 'leaves_free' | `${'willow_leaves' | 'jungle_leaves' | 'amber_leaves' | 'gold_leaves' | 'pine_needles'}_free` | 'glass' | 'water' | 'brick' | 'snow'
  | 'lamp' | 'wool_white' | 'wool_red' | 'wool_yellow' | 'wool_green' | 'wool_blue' | 'wool_purple' | 'flower'
  | 'coal_ore' | 'iron_ore' | 'diamond_ore' | 'lanternstone_ore' | 'breezestone_ore'
  | 'coal_block' | 'iron_block' | 'diamond_block' | 'lanternstone_block' | 'breezestone_block'
  | 'willow_leaves' | 'jungle_log' | 'jungle_leaves' | 'amber_log' | 'amber_leaves' | 'gold_leaves' | 'pine_needles' | 'mud' | 'moss_grass' | 'litter'
  | 'fern' | 'toadstool' | 'reeds' | 'bluebell' | 'tulip' | 'seashell'
  | 'workbench' | 'furnace' | 'furnace_lit' | 'chest' | `${'furnace' | 'furnace_lit' | 'chest'}_${'n' | 'e' | 'w'}` | 'dewcup' | 'breezebell' | 'rootknot' | 'syrupmoss' | 'pinchfern' | 'bangleberry' | 'soil' | 'wet_soil' | 'sapling' | 'sapling_tall' | ShapeFamily | FurnitureKey,
  number
>;

export const isBlockId = (id: unknown): id is number => typeof id === 'number' && Object.hasOwn(BLOCKS, id);
export const isPlant = (id: number): boolean => BLOCKS[id]?.kind === 'plant';
export const isCrop = (id: number): boolean => BLOCKS[id]?.kind === 'crop';
const LOGS = new Set([B.log, B.jungle_log, B.amber_log]);
const LEAVES = new Set(BLOCK_LIST.filter((b) => b.id === B.leaves || /(_leaves|pine_needles|^leaves)(_free)?$/.test(b.key)).map((b) => b.id));
export const isLog = (id: number): boolean => LOGS.has(id);
export const isLeaves = (id: number): boolean => LEAVES.has(id);
/** Water that came from a source somewhere else. */
export const isFlow = (id: number): boolean => id > 230 && id <= FALLING;
/** A source or flowing. */
export const isWet = (id: number): boolean => id === B.water || isFlow(id);
/** The block as building, digging and undo see it: flowing water comes and goes by itself, so it counts as air. */
export const dry = (id: number): number => (isFlow(id) ? B.air : id);
/** The flower and the other small plants that stand like it. */
export const isFlower = (id: number): boolean => BLOCKS[id]?.kind === 'flower';
/** Ground that a hoe tills and seeds hide in. */
export const isEarth = (id: number): boolean => id === B.grass || id === B.dirt || id === B.moss_grass || id === B.litter || id === B.mud;
export const isSolid = (id: number): boolean => BLOCKS[id]?.kind === 'cube';
/** A chest or furnace whichever way it faces, as the one facing south. Other blocks as they are. */
export const unturned = (id: number): number => BLOCKS[id]?.box?.base ?? id;
/** The same chest or furnace with its front that way (0 to 3 for n, e, s, w). */
export const turnedTo = (id: number, front: number): number => BLOCK_LIST.find((b) => b.box?.base === unturned(id) && b.box.front === front)?.id ?? id;
/** The leaves that look like these and give none back. Other blocks as they are. */
export const freeLeaf = (id: number): number => (LEAVES.has(id) ? BLOCK_LIST.find((b) => b.key === `${BLOCKS[id].key}_free`)?.id ?? id : id);
/** Blocks that shine, drawn at full brightness. */
export const glows = (id: number): boolean => id === B.lamp || id === B.floor_lamp || id === B.lanternstone_ore || id === B.lanternstone_block || unturned(id) === B.furnace_lit;
/** Blocks that completely hide the face behind them. */
export const isOpaque = (id: number): boolean => BLOCKS[id]?.kind === 'cube' && id !== B.glass;
export const blockName = (id: number): string => BLOCKS[id]?.name ?? 'Unknown';
