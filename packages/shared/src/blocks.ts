/** Block registry. Ids are stored in saved worlds and sent over the network, so only append. */
export type BlockKind = 'air' | 'cube' | 'liquid' | 'flower';

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  kind: BlockKind;
  /** sRGB hex colours. */
  top: number;
  side: number;
  bottom: number;
}

const def = (id: number, key: string, name: string, top: number, side = top, bottom = side, kind: BlockKind = 'cube'): BlockDef =>
  ({ id, key, name, kind, top, side, bottom });

export const BLOCKS: readonly BlockDef[] = [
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
  def(10, 'water', 'Water', 0x3b82d6, 0x3b82d6, 0x3b82d6, 'liquid'),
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
];

export const B = Object.fromEntries(BLOCKS.map((b) => [b.key, b.id])) as Record<
  | 'air' | 'grass' | 'dirt' | 'stone' | 'cobble' | 'sand' | 'log' | 'planks' | 'leaves' | 'glass' | 'water' | 'brick' | 'snow'
  | 'lamp' | 'wool_white' | 'wool_red' | 'wool_yellow' | 'wool_green' | 'wool_blue' | 'wool_purple' | 'flower',
  number
>;

export const isBlockId = (id: unknown): id is number => typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < BLOCKS.length;
export const isSolid = (id: number): boolean => BLOCKS[id]?.kind === 'cube';
/** Blocks that completely hide the face behind them. */
export const isOpaque = (id: number): boolean => BLOCKS[id]?.kind === 'cube' && id !== B.glass;
export const blockName = (id: number): string => BLOCKS[id]?.name ?? 'Unknown';
