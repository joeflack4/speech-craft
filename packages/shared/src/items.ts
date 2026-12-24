/** Things a player can carry in survival. Every block is an item too, under its key ("planks"). */
import { BLOCKS, BLOCK_LIST, type Tier, type ToolKind } from './blocks';

export interface Tool {
  kind: ToolKind;
  tier: Tier;
  /** Times faster than a hand on the right blocks. */
  speed: number;
  /** Damage of a hit. A hand does 2. */
  damage: number;
  /** How many uses it lasts. */
  uses: number;
  /** What its head is made of, such as 'iron'. */
  material?: string;
  /** Chance of one more from an ore. */
  extraFinds?: number;
  /** More damage to hostile creatures at night. */
  nightDamage?: number;
}
export interface ItemDef {
  id: string;
  name: string;
  /** How many fit in one slot. */
  stack: number;
  /** The block it places. */
  block?: number;
  /** How much hunger it fills, out of 20. */
  food?: number;
  tool?: Tool;
  /** sRGB hex, for a simple picture until it has its own. */
  colour?: number;
}

/** The item that places a block: one for all the directions of a door. */
export const blockItem = (block: number): string | undefined => BLOCKS[block]?.item ?? BLOCKS[block]?.key;

const items = new Map<string, ItemDef>();
export function registerItem(item: Omit<ItemDef, 'stack'> & { stack?: number }): ItemDef {
  if (items.has(item.id)) throw new Error(`Item "${item.id}" is registered twice`);
  const full: ItemDef = { stack: item.tool ? 1 : 64, ...item };
  items.set(item.id, full);
  return full;
}
for (const b of BLOCK_LIST) if (b.kind !== 'air' && b.kind !== 'liquid' && blockItem(b.id) === b.key) registerItem({ id: b.key, name: b.name, block: b.id, colour: b.side });

/** Safe for names from outside: undefined if there is no such item. */
export const itemDef = (id: string): ItemDef | undefined => items.get(id);
export const allItems = (): ItemDef[] => [...items.values()];

/** One slot of a bag or chest. `used` counts a tool's uses so far. */
export interface Stack { item: string; count: number; used?: number }

const rightTool = (block: number, held?: ItemDef): boolean => !!BLOCKS[block]?.dig?.tool && held?.tool?.kind === BLOCKS[block].dig!.tool;

/** Seconds to break a block in survival. Infinity if it can't be broken. */
export function digSeconds(block: number, held?: ItemDef): number {
  const seconds = BLOCKS[block]?.dig?.seconds ?? 1;
  return rightTool(block, held) ? seconds / held!.tool!.speed : seconds;
}

/** What breaking a block gives, which is nothing if it needs a better tool. */
export function blockDrops(block: number, held?: ItemDef): { item: string; count: number }[] {
  const def = BLOCKS[block];
  const own = blockItem(block);
  if (!def || !itemDef(own!)) return [];
  if (def.dig?.tier && !(rightTool(block, held) && held!.tool!.tier >= def.dig.tier)) return [];
  return def.dig?.drops ?? [{ item: own!, count: 1 }];
}
