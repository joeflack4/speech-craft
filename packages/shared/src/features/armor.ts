/**
 * Armor and the shield: one table of pieces and materials. A full set takes off the material's `protection`, shared
 * between the pieces by their `share`. Falls, drowning and hunger pay armor no heed.
 */
import { registerRecipe } from '../crafting';
import { itemDef, registerItem, type ItemDef } from '../items';

export type ArmorSlot = 'helmet' | 'chest' | 'legs' | 'boots';
/** In the order of the worn slots. */
export const ARMOR_SLOTS: readonly ArmorSlot[] = ['helmet', 'chest', 'legs', 'boots'];

/** `share` of the set's protection, and how much material it takes. */
export const ARMOR_PIECES: Record<ArmorSlot, { share: number; cost: number }> = {
  helmet: { share: 0.2, cost: 4 },
  chest: { share: 0.4, cost: 7 },
  legs: { share: 0.25, cost: 5 },
  boots: { share: 0.15, cost: 3 },
};

export interface ArmorMaterial {
  id: string;
  name: string;
  /** What it is made of. */
  item: string;
  /** The share of a blow a full set takes off. */
  protection: number;
  /** How many blows a piece lasts. */
  uses: number;
  colour: number;
  names: Record<ArmorSlot, string>;
}
const PLATE = { helmet: 'Helmet', chest: 'Breastplate', legs: 'Leg Guards', boots: 'Boots' };

/** Cloth, iron and diamond are steps up. The last two protect less and each do one thing of their own. */
export const ARMOR_MATERIALS: readonly ArmorMaterial[] = [
  { id: 'cloth', name: 'Cloth', item: 'wool_white', protection: 0.24, uses: 40, colour: 0xe6785c, names: { helmet: 'Cap', chest: 'Jacket', legs: 'Trousers', boots: 'Boots' } },
  { id: 'iron', name: 'Iron', item: 'iron', protection: 0.5, uses: 150, colour: 0xc9ccd8, names: PLATE },
  { id: 'diamond', name: 'Diamond', item: 'diamond', protection: 0.7, uses: 400, colour: 0x45d6e4, names: PLATE },
  { id: 'breezestone', name: 'Breezestone', item: 'breezestone', protection: 0.36, uses: 100, colour: 0xb7b4ff, names: PLATE },
  { id: 'lanternstone', name: 'Lanternstone', item: 'lanternstone', protection: 0.4, uses: 150, colour: 0x5fd98a, names: PLATE },
];

/** No mix of pieces takes off more than this. */
export const ARMOR_CAP = 0.7;
/** However good the armor and the shield, this many points (half a heart is one) get through. */
export const LEAST_HARM = 1;
/** Harm from these goes past armor and shields. */
export const UNARMORED: readonly string[] = ['a long fall', 'drowning', 'an empty tummy'];
/** Each breezestone piece takes this share off a fall. */
export const FALL_PER_PIECE = 0.125;
/** Each lanternstone piece makes creatures notice you from this share nearer. */
export const SNEAK_PER_PIECE = 0.1;

export const SHIELD = 'shield';
export const SHIELD_USES = 150;
/** The share a raised shield stops, of what comes from the front. */
export const BLOCK_SHARE = 0.75;
/** "The front" is within this angle of where you face, to each side. */
export const BLOCK_ANGLE = (70 * Math.PI) / 180;
/** Raised this short a time before the blow, it pushes a creature back. */
export const PARRY_SECONDS = 0.4;
/** Times the walking speed while it is up. */
export const BLOCK_PACE = 0.45;

export interface ArmorPiece { slot: ArmorSlot; material: string; protection: number; uses: number }

for (const m of ARMOR_MATERIALS) {
  for (const slot of ARMOR_SLOTS) {
    const id = `${m.id}_${slot}`;
    const name = `${m.name} ${m.names[slot]}`;
    registerItem({ id, name, stack: 1, colour: m.colour, armor: { slot, material: m.id, protection: m.protection * ARMOR_PIECES[slot].share, uses: m.uses } });
    registerRecipe({ id: `armor:${id}`, name, inputs: { [m.item]: ARMOR_PIECES[slot].cost }, output: { item: id, count: 1 }, feature: 'survival', place: 'workbench' });
  }
}
registerItem({ id: SHIELD, name: 'Shield', stack: 1, colour: 0xc4935a, uses: SHIELD_USES });
registerRecipe({ id: `armor:${SHIELD}`, name: 'Shield', inputs: { planks: 5, iron: 1 }, output: { item: SHIELD, count: 1 }, feature: 'survival', place: 'workbench' });

/** How many uses an item lasts before it breaks, if it wears out at all. */
export const usesOf = (item: ItemDef | undefined): number | undefined => item?.tool?.uses ?? item?.armor?.uses ?? item?.uses;

const pieces = (worn: readonly (string | undefined)[]) => worn.flatMap((id) => (id ? itemDef(id)?.armor ?? [] : []));

/** The share of a blow the worn pieces take off. */
export const armorShare = (worn: readonly (string | undefined)[]): number => Math.min(ARMOR_CAP, pieces(worn).reduce((n, p) => n + p.protection, 0));
export const fallShare = (worn: readonly (string | undefined)[]): number => FALL_PER_PIECE * pieces(worn).filter((p) => p.material === 'breezestone').length;
/** Times the distance from which creatures notice the wearer. */
export const noticeScale = (worn: readonly (string | undefined)[]): number => 1 - SNEAK_PER_PIECE * pieces(worn).filter((p) => p.material === 'lanternstone').length;

/** What is left of a blow after each share is taken off in turn. Whole 64ths, so health never drifts. */
export function softened(amount: number, ...shares: number[]): number {
  if (!shares.some((s) => s > 0)) return amount;
  const left = shares.reduce((n, s) => n * (1 - s), amount);
  return Math.max(Math.min(amount, LEAST_HARM), Math.round(left * 64) / 64);
}
