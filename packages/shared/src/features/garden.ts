/**
 * Defense plants, a mod: plants that guard a home. Every number about them is here. Our own designs: a leaf cup that
 * gathers glimmerdew, a bellflower that blows puffs of wind, a knot of roots that stands in the way, a sticky moss,
 * a fern that pinches with its two fronds, and a bunch of berries that bursts once.
 */
import { B, isEarth } from '../blocks';
import { registerRecipe } from '../crafting';
import { registerEntityKind } from '../entities';
import { itemDef, registerItem } from '../items';
import { registerFeatureSettings, registerMod } from '../world-settings';

export const GARDEN = 'garden';
export const DEW = 'garden_dew';
export const PUFF = 'garden_puff';

export type PlantRole = 'makes' | 'shoots' | 'blocks' | 'slows' | 'bites' | 'bursts';
export interface Plant {
  /** The entity kind. */
  kind: string;
  /** The block that holds its cell, and the item that places it. */
  block: number;
  item: string;
  name: string;
  role: PlantRole;
  hp: number;
  height: number;
  /** Seconds from planting until it works. */
  grow: number;
  /** What it is made from in survival, by hand. */
  cost: Record<string, number>;
  /** How far it works, in blocks from the middle of its cell. */
  range?: number;
  /** In half hearts. */
  damage?: number;
  /** Seconds to get ready again: between puffs or pinches, or for one more drop of dew. */
  rest?: number;
  /** The most dew it holds. */
  holds?: number;
  /** The walking speed it leaves creatures, as a share of their own. */
  slow?: number;
  /** How far round itself a burst reaches. */
  blast?: number;
  /** Seconds before the tray lets the same player plant another, in creative. */
  again: number;
  help: string;
}

const made = (block: number, item: string, name: string, role: PlantRole, hp: number, height: number, grow: number, cost: Record<string, number>, again: number, help: string, more: Partial<Plant> = {}): Plant =>
  ({ kind: `garden_${item}`, block, item, name, role, hp, height, grow, cost, again, help, ...more });

export const PLANTS: readonly Plant[] = [
  made(B.dewcup, 'dewcup', 'Dewcup', 'makes', 8, 0.8, 10, { [DEW]: 2, planks: 3 }, 8, 'Gathers glimmerdew. Walk up to it to collect.', { rest: 20, holds: 5 }),
  made(B.breezebell, 'breezebell', 'Breezebell', 'shoots', 10, 1, 6, { [DEW]: 3, stick: 2, leaves: 2 }, 5, 'Rings and blows puffs of wind at creatures.', { range: 9, damage: 2, rest: 1.8 }),
  made(B.rootknot, 'rootknot', 'Rootknot', 'blocks', 60, 0.95, 5, { [DEW]: 2, log: 2 }, 8, 'A tough tangle of roots that stands in the way.'),
  made(B.syrupmoss, 'syrupmoss', 'Syrupmoss', 'slows', 14, 0.25, 4, { [DEW]: 2, dirt: 2 }, 6, 'Sticky moss that slows creatures near it.', { range: 2.2, slow: 0.4 }),
  made(B.pinchfern, 'pinchfern', 'Pinchfern', 'bites', 16, 0.8, 8, { [DEW]: 4, cobble: 2 }, 10, 'Pinches creatures that come close.', { range: 1.8, damage: 6, rest: 3 }),
  made(B.bangleberry, 'bangleberry', 'Bangleberry', 'bursts', 6, 0.7, 6, { [DEW]: 3, leaves: 3 }, 15, 'Bursts once when a creature comes near, and is gone.', { range: 1.8, blast: 2.8, damage: 14 }),
];
export const plant = (kind: string): Plant | undefined => PLANTS.find((p) => p.kind === kind);
export const plantOfBlock = (block: number): Plant | undefined => PLANTS.find((p) => p.block === block);

/** The most dew a player can have to spend in creative. */
export const PURSE_LIMIT = 99;

export type GardenOptions = { costs: boolean; cooldown: boolean; start: number; trickle: number; damage: number; health: number };
registerFeatureSettings(GARDEN, [
  { key: 'costs', label: 'Plants cost glimmerdew (creative)', type: 'toggle', default: true },
  { key: 'cooldown', label: 'Wait between plantings (creative)', type: 'toggle', default: true },
  { key: 'start', label: 'Starting glimmerdew (creative)', type: 'number', min: 0, max: PURSE_LIMIT, step: 1, default: 20 },
  { key: 'trickle', label: 'A free glimmerdew every (creative, 0 is never)', type: 'number', min: 0, max: 60, step: 1, default: 5, unit: 'seconds' },
  { key: 'damage', label: 'Plant damage', type: 'number', min: 25, max: 400, step: 25, default: 100, unit: '%' },
  { key: 'health', label: 'Plant health', type: 'number', min: 25, max: 400, step: 25, default: 100, unit: '%' },
], { host: true });

/** The most plants in one world. */
export const PLANT_LIMIT = 48;
/** How fast a puff flies, in blocks a second. No more are blown while this many things are in the air. */
export const PUFF_SPEED = 14;
export const PUFF_CROWD = 30;
/** How many leaves press into one drop of glimmerdew, which is the way to the first Dewcup. */
export const LEAVES_PER_DEW = 8;
/** The share of a plant's health that one drop of dew mends in survival. In creative mending is free and whole. */
export const MEND = 0.5;
/** Plants grow in these. */
export const isSoil = (block: number): boolean => isEarth(block) || block === B.sand || block === B.snow;

registerMod({ id: GARDEN, name: 'Defense plants', description: 'Grow plants that guard your home from creatures.' });
registerItem({ id: DEW, name: 'Glimmerdew', colour: 0x8ef6e4, mod: GARDEN });
registerRecipe({ id: 'garden:dew', name: 'Glimmerdew', inputs: { leaves: LEAVES_PER_DEW }, output: { item: DEW, count: 1 }, feature: GARDEN });
for (const p of PLANTS) {
  // A plant dug up hurt stays hurt, and the bag shows it as it shows a worn tool.
  itemDef(p.item)!.uses = p.hp;
  registerRecipe({ id: `garden:${p.item}`, name: p.name, inputs: p.cost, output: { item: p.item, count: 1 }, feature: GARDEN });
  registerEntityKind({ kind: p.kind, name: p.name, width: 0.8, height: p.height, hp: p.hp, speed: 0, faction: 'friendly', saved: true, rooted: true, planted: true, mod: GARDEN });
}
registerEntityKind({ kind: PUFF, name: 'Puff', width: 0.3, height: 0.3, hp: 1, speed: 0, faction: 'neutral', flies: true });
