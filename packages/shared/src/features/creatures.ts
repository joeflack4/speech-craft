/**
 * The hostile creatures: every number about them is here. Our own designs: a mossy stump that chases, little dust
 * fluffs, a slow walking boulder, and a sulky mushroom that lobs glowing spores.
 */
import { registerRecipe } from '../crafting';
import { registerEntityKind } from '../entities';
import { registerItem } from '../items';
import { registerFeatureSettings } from '../world-settings';

export interface Creature {
  kind: string;
  name: string;
  width: number;
  height: number;
  hp: number;
  /** Blocks a second. Players walk at 4.5 and run faster. */
  speed: number;
  /** In half hearts. */
  damage: number;
  /** How close, edge to edge, before it winds up. */
  reach: number;
  /** Seconds of warning before the blow lands, and between blows. */
  windup: number;
  rest: number;
  /** A hit stops its wind up. */
  flinches: boolean;
  /** Throws from a distance: it backs off inside `near` and throws from up to `far`. */
  throws?: { near: number; far: number; speed: number; gravity: number };
  /** The first night (from 0) it appears by itself, and how often it is picked compared with the others. */
  fromNight: number;
  chance: number;
  /** A rough strength, for making up raids. */
  strength: number;
  drop: { item: string; min: number; max: number };
}

export const MOSSLING = 'mossling';
export const DUSTNIP = 'dustnip';
export const GRUMBLESTONE = 'grumblestone';
export const GLUMCAP = 'glumcap';
export const SPORE = 'glumcap_spore';

export const CREATURES: readonly Creature[] = [
  { kind: MOSSLING, name: 'Mossling', width: 0.7, height: 1.1, hp: 12, speed: 2.6, damage: 3, reach: 0.8, windup: 0.7, rest: 1.6, flinches: true,
    fromNight: 0, chance: 4, strength: 2, drop: { item: 'berries', min: 1, max: 2 } },
  { kind: DUSTNIP, name: 'Dustnip', width: 0.5, height: 0.6, hp: 4, speed: 3.8, damage: 1, reach: 0.6, windup: 0.5, rest: 2, flinches: true,
    fromNight: 0, chance: 8, strength: 1, drop: { item: 'goldtuft_seeds', min: 1, max: 2 } },
  { kind: GLUMCAP, name: 'Glumcap', width: 0.7, height: 1.3, hp: 10, speed: 2, damage: 3, reach: 0, windup: 1, rest: 3, flinches: true,
    throws: { near: 4, far: 11, speed: 11, gravity: 12 }, fromNight: 2, chance: 2, strength: 3, drop: { item: 'glowcap', min: 1, max: 1 } },
  { kind: GRUMBLESTONE, name: 'Grumblestone', width: 0.9, height: 1.6, hp: 30, speed: 1.5, damage: 6, reach: 0.9, windup: 1.1, rest: 2.5, flinches: false,
    fromNight: 3, chance: 1, strength: 5, drop: { item: 'apple', min: 1, max: 3 } },
];
export const creature = (kind: string): Creature | undefined => CREATURES.find((c) => c.kind === kind);

/** By night (by the clock) they all take another form: red eyes, quicker, and stronger both ways. */
export const NIGHT_FORM = { speed: 1.2, strength: 1.33 };
/** What comes each time: a pack of seven with a leader, a small pack of one kind, or one alone. */
export const PACKS = { led: { chance: 0.02, size: 7 }, small: { chance: 0.1, sizes: [2, 3] } };
/** A pack's leader, against the others of its kind. Its damage multiplies with the night's. */
export const LEADER = { size: 1.5, health: 3.5, damage: 1.33 };
/** Arrivals by day are this many times further apart than by night. */
export const DAY_EVERY = 3;
/** By day, one player has this many times fewer about them before no more come (never less than 1). */
export const DAY_FEWER = 3;
/** While a world has been played less than this, they come this often. */
export const NEW_WORLD = { seconds: 600, often: 0.5 };

/**
 * How many may be near one player and in one world, and the seconds between arrivals after dark, night by night of the
 * world. The last one stays. A pack may go over what one player may have, never over the world's limit.
 */
export const NIGHTS = [
  { perPlayer: 2, every: 30 },
  { perPlayer: 3, every: 20 },
  { perPlayer: 4, every: 15 },
  { perPlayer: 6, every: 10 },
];
export const WORLD_LIMIT = 18;

/** Set under Developer, all in percent of the numbers here. Raids have settings of their own. */
export type CreatureOptions = { on: boolean; often: number; most: number; attack: number };
registerFeatureSettings('creatures', [
  { key: 'on', label: 'Creatures come by themselves', type: 'toggle', default: true },
  { key: 'often', label: 'How often they come', type: 'number', min: 25, max: 300, step: 25, default: 100, unit: '%' },
  { key: 'most', label: 'Most at once', type: 'number', min: 25, max: 200, step: 25, default: 100, unit: '%' },
  { key: 'attack', label: 'Creature damage', type: 'number', min: 25, max: 300, step: 25, default: 100, unit: '%' },
], { host: true });
/** A switch in the menu, not under Developer. */
export const CREATIVE_NIGHT = 'creative_night';
registerFeatureSettings(CREATIVE_NIGHT, [{ key: 'on', label: 'Night creatures in creative', type: 'toggle', default: false }]);

for (const c of CREATURES) {
  registerEntityKind({ kind: c.kind, name: c.name, width: c.width, height: c.height, hp: c.hp, speed: c.speed, faction: 'hostile' });
}
registerEntityKind({ kind: SPORE, name: 'Spore', width: 0.3, height: 0.3, hp: 1, speed: 0, faction: 'neutral', flies: true });

registerItem({ id: 'glowcap', name: 'Glowcap', colour: 0xa8ff8a });
registerRecipe({ id: 'creatures:lamp', name: 'Glowcap Lamp', inputs: { glowcap: 2, stick: 1 }, output: { item: 'lamp', count: 1 }, feature: 'survival' });
