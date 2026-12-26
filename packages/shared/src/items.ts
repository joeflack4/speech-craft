/** Things a player can carry in survival. Every block is an item too, under its key ("planks"). */
import { BLOCKS, BLOCK_LIST, type Tier, type ToolKind } from './blocks';
import type { ArmorPiece } from './features/armor';
import { modOn, type WorldSettings } from './world-settings';

export interface Tool {
  kind: ToolKind;
  tier: Tier;
  /** How many times faster than a block's own seconds, on the right blocks. */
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
  /** For an upgraded tool (+1 to +4): its level, how many times the plain one's damage, and how much faster it recharges. */
  level?: number;
  boost?: number;
  haste?: number;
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
  /** Worn on the body. */
  armor?: ArmorPiece;
  /** How many uses it lasts, for what wears out and is neither tool nor armor. */
  uses?: number;
  /** sRGB hex, for a simple picture until it has its own. */
  colour?: number;
  /** The mod it belongs to. Hidden while that is off. */
  mod?: string;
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
for (const b of BLOCK_LIST) if (b.kind !== 'air' && b.kind !== 'liquid' && blockItem(b.id) === b.key) registerItem({ id: b.key, name: b.name, block: b.id, colour: b.side, ...(b.mod ? { mod: b.mod } : {}) });

/** Safe for names from outside: undefined if there is no such item. */
export const itemDef = (id: string): ItemDef | undefined => items.get(id);
export const allItems = (): ItemDef[] => [...items.values()];

/** What can be listed or talked about in a world: everything but the things of mods that are off. */
export const shownItems = (settings: WorldSettings): ItemDef[] => allItems().filter((i) => !i.mod || modOn(settings, i.mod));

/** One slot of a bag or chest. `used` counts a tool's uses so far, or the harm a plant has taken. */
export interface Stack { item: string; count: number; used?: number }

const rightTool = (block: number, held?: ItemDef): boolean => !!BLOCKS[block]?.dig?.tool && held?.tool?.kind === BLOCKS[block].dig!.tool;

/**
 * Without the tool a block is meant for, it takes this many times its own seconds, and never fewer than this many: ten
 * swings (a swing is 0.3 seconds). What no tool is meant for, such as a torch or glass, takes its own.
 */
export const WRONG_TOOL = { times: 1.5, least: 3 };

/** Seconds to break a block in survival. Infinity if it can't be broken. */
export function digSeconds(block: number, held?: ItemDef): number {
  const { seconds, tool } = BLOCKS[block]?.dig ?? { seconds: 1 };
  if (rightTool(block, held)) return seconds / held!.tool!.speed;
  if (!tool) return seconds;
  return Math.max(WRONG_TOOL.least, seconds * WRONG_TOOL.times);
}

/** What breaking a block gives, which is nothing if it needs a better tool. */
export function blockDrops(block: number, held?: ItemDef): { item: string; count: number }[] {
  const def = BLOCKS[block];
  const own = blockItem(block);
  if (!def || !itemDef(own!)) return [];
  if (def.dig?.tier && !(rightTool(block, held) && held!.tool!.tier >= def.dig.tier)) return [];
  return def.dig?.drops ?? [{ item: own!, count: 1 }];
}
