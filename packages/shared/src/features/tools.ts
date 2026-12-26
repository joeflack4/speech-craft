/** Every tool and weapon, made from one table of kinds and materials, and the numbers for swinging and shooting. */
import { BLOCKS, type Tier } from '../blocks';
import { registerRecipe } from '../crafting';
import { registerEntityKind } from '../entities';
import { blockDrops, registerItem, type ItemDef, type Tool } from '../items';
import { registerFeatureSettings } from '../world-settings';

export type HandKind = 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe';
export interface Material {
  id: string;
  name: string;
  /** What the head is made of. */
  item: string;
  tier: Tier;
  speed: number;
  /** Added to the kind's damage. */
  power: number;
  uses: number;
  colour: number;
  kinds: readonly HandKind[];
}

/** Head and stick counts, and damage before the material. */
export const KINDS: Record<HandKind, { name: string; damage: number; head: number; sticks: number }> = {
  pickaxe: { name: 'pickaxe', damage: 2, head: 3, sticks: 2 },
  axe: { name: 'axe', damage: 3, head: 3, sticks: 2 },
  shovel: { name: 'shovel', damage: 2, head: 1, sticks: 2 },
  sword: { name: 'sword', damage: 4, head: 2, sticks: 1 },
  hoe: { name: 'hoe', damage: 1, head: 2, sticks: 2 },
};
const ALL: readonly HandKind[] = ['pickaxe', 'axe', 'shovel', 'sword', 'hoe'];

/** The first four are in order of strength. The last two are side choices that each do one thing well. */
export const TOOL_MATERIALS: readonly Material[] = [
  { id: 'wooden', name: 'Wooden', item: 'planks', tier: 1, speed: 2, power: 1, uses: 60, colour: 0xc4935a, kinds: ALL },
  { id: 'stone', name: 'Stone', item: 'cobble', tier: 2, speed: 4, power: 2, uses: 130, colour: 0x8d93a8, kinds: ALL },
  { id: 'iron', name: 'Iron', item: 'iron', tier: 3, speed: 6, power: 3, uses: 250, colour: 0xe9e3da, kinds: ALL },
  { id: 'diamond', name: 'Diamond', item: 'diamond', tier: 4, speed: 8, power: 4, uses: 600, colour: 0x45d6e4, kinds: ALL },
  { id: 'breezestone', name: 'Breezestone', item: 'breezestone', tier: 2, speed: 12, power: 2, uses: 45, colour: 0xb7b4ff, kinds: ['pickaxe', 'axe', 'shovel'] },
  { id: 'lanternstone', name: 'Lanternstone', item: 'lanternstone', tier: 2, speed: 4, power: 2, uses: 180, colour: 0x7dff9a, kinds: ['pickaxe', 'sword'] },
];
/** How often a lanternstone pickaxe finds one more in an ore, and what its sword adds against hostile creatures at night. */
export const EXTRA_FINDS = 0.35;
export const NIGHT_DAMAGE = 3;
export const SHEARS_SPEED = 5;
export const BOW_USES = 200;

registerItem({ id: 'arrow', name: 'Arrow', colour: 0xb9b2a0 });

const recipe = (item: string, name: string, count: number, inputs: Record<string, number>, place?: string) =>
  registerRecipe({ id: `survival:${item}`, name, inputs, output: { item, count }, feature: 'survival', place });

/** The stone pickaxe stays a hand recipe until there is a workbench. */
const BY_HAND = new Set(['stone_pickaxe']);

for (const m of TOOL_MATERIALS) {
  for (const kind of m.kinds) {
    const k = KINDS[kind];
    const id = `${m.id}_${kind}`;
    const name = `${m.name} ${k.name}`;
    const glow = m.id === 'lanternstone' ? (kind === 'pickaxe' ? { extraFinds: EXTRA_FINDS } : { nightDamage: NIGHT_DAMAGE }) : {};
    registerItem({ id, name, colour: m.colour, tool: { kind, material: m.id, tier: m.tier, speed: m.speed, damage: k.damage + m.power, uses: m.uses, ...glow } });
    recipe(id, name, 1, { [m.item]: k.head, stick: k.sticks }, m.id === 'wooden' || BY_HAND.has(id) ? undefined : 'workbench');
  }
}

registerItem({ id: 'shears', name: 'Shears', colour: 0xe9e3da, tool: { kind: 'shears', material: 'iron', tier: 3, speed: SHEARS_SPEED, damage: 2, uses: 200 } });
recipe('shears', 'Shears', 1, { iron: 2 }, 'workbench');
// There is no string or feathers yet: leafy vines string the bow.
registerItem({ id: 'bow', name: 'Bow', colour: 0xc4935a, tool: { kind: 'bow', material: 'wooden', tier: 1, speed: 1, damage: 2, uses: BOW_USES } });
recipe('bow', 'Bow', 1, { stick: 3, leaves: 3 });
recipe('arrow', 'Arrows', 4, { stick: 1, cobble: 1 });

registerFeatureSettings('tools', [{ key: 'wear', label: 'Tools wear out', type: 'toggle', default: true }]);

/** What digging gives with this in hand: a glowing pickaxe sometimes finds one more in an ore. `roll` is 0 to 1. */
export function toolDrops(block: number, held: ItemDef | undefined, roll: number): { item: string; count: number }[] {
  const drops = blockDrops(block, held);
  if (!held?.tool?.extraFinds || roll >= held.tool.extraFinds || !BLOCKS[block]?.key.endsWith('_ore')) return drops;
  return drops.map((d) => ({ item: d.item, count: d.count + 1 }));
}

// ---------- swinging ----------

/** Seconds for a swing to be ready again. */
export const RECHARGE = 0.7;
/**
 * A full swing does full damage and a quicker one less, so clicking fast never pays. In halves of a point. An upgraded
 * tool recharges faster, and its share is added after the rounding, so that no level comes out the same as the one below.
 */
export function swingDamage(damage: number, since: number, tool?: Tool): number {
  const boost = tool?.boost ?? 1;
  const ready = Math.min(1, Math.max(0, (since * (tool?.haste ?? 1)) / RECHARGE));
  const plain = Math.max(0.5, Math.round((damage / boost) * (0.2 + 0.8 * ready * ready) * 2) / 2);
  return Math.round(plain * boost * 100) / 100;
}

/** How much of a blow a monster feels: all of it from a weapon, half from any other tool, a third from a hand or anything else. */
export const NOT_A_WEAPON = { tool: 1 / 2, hand: 1 / 3 };
export function weaponShare(tool?: Tool): number {
  if (tool?.kind === 'sword') return 1;
  return tool && tool.kind in KINDS ? NOT_A_WEAPON.tool : NOT_A_WEAPON.hand;
}

// ---------- the bow ----------

export const ARROW = 'arrow';
/** Seconds to draw fully. Let go sooner than MIN_DRAW and nothing is shot. */
export const DRAW_SECONDS = 1;
export const MIN_DRAW = 0.2;
export const ARROW_GRAVITY = 20;
export function bowShot(seconds: number): { power: number; speed: number; damage: number } {
  const power = Math.min(1, Math.max(0, seconds / DRAW_SECONDS));
  return { power, speed: 12 + 24 * power, damage: Math.round(2 + 6 * power) };
}

registerEntityKind({ kind: ARROW, name: 'Arrow', width: 0.2, height: 0.2, hp: 1, speed: 0, faction: 'neutral', flies: true });
