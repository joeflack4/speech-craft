/**
 * The friendly animals: every number about them is here. Our own designs: a cloud of a fluffkin, a butter-yellow
 * butterbun, a round little bird called a tumblet, and a floppy-eared nuzzlet that can be a friend. Players can hunt them for meat; a friend can't be hurt, and nothing but a
 * player's own blow or shot hurts any of them.
 */
import type { ActionSpec } from '../agent-contract';
import { CATALOGUE } from '../catalogue';
import { registerRecipe } from '../crafting';
import { CROPS, seedsOf } from '../crop-table';
import { registerEntityKind } from '../entities';
import { itemDef, registerItem } from '../items';
import type { Biome } from '../terrain';
import { registerFeatureSettings, type WorldSettings } from '../world-settings';

export interface Animal {
  kind: string;
  name: string;
  width: number;
  height: number;
  /** Blocks a second. */
  speed: number;
  /** Health, more for a bigger one. A bare hand takes off 2. */
  hp: number;
  /** What a grown one leaves when hunted in survival, raw and then cooked in a furnace, and how much each fills. */
  meat: { id: string; name: string; raw: number; cooked: number; colour: number };
  /** Items it comes for and eats. Those that are blocks can be held in creative too. */
  foods: readonly string[];
  /** The same in words. */
  likes: string;
  /** What a right click gets once it is ready again. A pet's present is some seeds. */
  gives: { item: string; count: number; what: string };
  /** How many feeds make it a friend. Missing means it can't be tamed. */
  tame?: number;
  /** Where it appears by itself, and how many together. */
  biomes: readonly Biome[];
  group: number;
}

export const FLUFFKIN = 'fluffkin';
export const BUTTERBUN = 'butterbun';
export const TUMBLET = 'tumblet';
export const NUZZLET = 'nuzzlet';

export const ANIMALS: readonly Animal[] = [
  { kind: FLUFFKIN, name: 'Fluffkin', width: 0.8, height: 0.9, speed: 1.8, hp: 8, meat: { id: 'puff_chop', name: 'puff chop', raw: 3, cooked: 9, colour: 0xeda7a0 }, foods: ['flower', 'goldtuft', 'tulip', 'bluebell'], likes: 'flowers or goldtuft',
    gives: { item: 'wool_white', count: 2, what: 'some white wool' }, biomes: ['meadow', 'snowfield', 'valley', 'mountains'], group: 2 },
  { kind: BUTTERBUN, name: 'Butterbun', width: 0.85, height: 0.85, speed: 1.6, hp: 10, meat: { id: 'butter_steak', name: 'butter steak', raw: 3, cooked: 11, colour: 0xe8968a }, foods: ['leaves', 'moonroot', 'willow_leaves', 'jungle_leaves', 'amber_leaves', 'gold_leaves', 'pine_needles'], likes: 'leaves or moonroot',
    gives: { item: 'milk', count: 1, what: 'a cup of milk' }, biomes: ['meadow', 'forest', 'valley', 'autumn'], group: 2 },
  { kind: TUMBLET, name: 'Tumblet', width: 0.5, height: 0.65, speed: 2.1, hp: 4, meat: { id: 'tumblet_drumstick', name: 'tumblet drumstick', raw: 2, cooked: 7, colour: 0xf2bfa4 }, foods: CROPS.map((c) => seedsOf(c.id)), likes: 'any seeds',
    gives: { item: 'egg', count: 1, what: 'an egg' }, biomes: ['meadow', 'forest', 'desert', 'coast', 'jungle', 'swamp'], group: 2 },
  { kind: NUZZLET, name: 'Nuzzlet', width: 0.55, height: 0.65, speed: 3.4, hp: 6, meat: { id: 'nuzzlet_cutlet', name: 'nuzzlet cutlet', raw: 2, cooked: 8, colour: 0xf0a993 }, foods: ['berries', 'apple', 'sapling'], likes: 'berries, apples or saplings',
    gives: { item: 'seeds', count: 2, what: 'a present of seeds' }, tame: 3, biomes: ['forest', 'meadow', 'snowfield', 'autumn', 'jungle', 'swamp'], group: 1 },
];
export const animal = (kind: string): Animal | undefined => ANIMALS.find((a) => a.kind === kind);

export const ANIMAL_LIMITS = {
  /** In one world, and of those, ones nobody has fed or befriended that appear by themselves. */
  world: 60,
  wild: 24,
  /** Within `area` blocks: new ones appear below `few`, and no babies or called ones past `most`. */
  area: 32,
  few: 4,
  most: 16,
  /** Friends one player may have. */
  pets: 3,
};
export const ANIMAL_TIMES = {
  /** Seconds for a baby to grow up, and what one feed takes off that. */
  grow: 300,
  feed: 60,
  /** Looking for a partner after a feed, and resting after a baby. */
  love: 30,
  breed: 300,
  /** Until it has something to give again. */
  give: 240,
};
export const PET_MODES = ['follow', 'sit', 'stay'] as const;
export type PetMode = (typeof PET_MODES)[number];
export const PET_NAME = 16;

export const ANIMAL_SETTINGS = 'animals';
registerFeatureSettings(ANIMAL_SETTINGS, [{ key: 'on', type: 'toggle', label: 'Friendly animals', default: true }]);

for (const a of ANIMALS) {
  registerEntityKind({ kind: a.kind, name: a.name, width: a.width, height: a.height, hp: a.hp, speed: a.speed, faction: 'friendly', saved: true });
}

registerItem({ id: 'milk', name: 'Cup of milk', food: 5, stack: 16, colour: 0xf6f3ea });
registerItem({ id: 'egg', name: 'Egg', food: 2, colour: 0xf3e3c3 });
registerItem({ id: 'fried_egg', name: 'Fried egg', food: 7, colour: 0xffd35a });
registerRecipe({ id: 'animals:fried_egg', name: 'Fried egg', inputs: { egg: 1 }, output: { item: 'fried_egg', count: 1 }, feature: 'survival', place: 'furnace', seconds: 8 });

for (const { meat } of ANIMALS) {
  const cooked = `cooked_${meat.id}`;
  registerItem({ id: meat.id, name: `Raw ${meat.name}`, food: meat.raw, colour: meat.colour });
  registerItem({ id: cooked, name: `Cooked ${meat.name}`, food: meat.cooked, colour: 0xb8733f });
  registerRecipe({ id: `animals:${cooked}`, name: `Cooked ${meat.name}`, inputs: { [meat.id]: 1 }, output: { item: cooked, count: 1 }, feature: 'survival', place: 'furnace', seconds: 9 });
}

/** Where raw meat comes from, for "how do I get a puff chop?". */
export function meatSource(id: string): string | undefined {
  const a = ANIMALS.find((each) => each.meat.id === id);
  return a && `Raw ${a.meat.name}: in survival, hit a grown-up ${a.name.toLowerCase()} until it goes in a puff.`;
}

// ---------- Pip ----------

export const ANIMAL_ACTIONS: ActionSpec[] = [
  {
    id: 'bring_animal', groups: ['me'], clues: 'go get, call pet, call the fluffkin, come to me, come over here, come here', title: 'Bring an animal', done: 'I am bringing it', minProbability: 0.55,
    description: 'Lead a friendly animal or pet over to the player. Not for moving builds or trees.',
    examples: ['bring me my nuzzlet', 'bring the fluffkin here', 'fetch my pet', 'call my pet over'],
    params: { animal: { kind: 'ref', label: 'Which animal', refType: 'animal', optional: true } },
  },
  {
    id: 'find_animal', groups: ['me'], clues: "ran away, lost pet, see pet, where did go, gone missing, can't find animals, can't find pet", title: 'Find an animal', done: 'I found it',
    description: 'Say where a lost pet or a friendly animal is, and point to it.',
    examples: ['where is my nuzzlet', 'find my pet', 'find a butterbun', 'where are the animals'],
    params: { animal: { kind: 'ref', label: 'Which animal', refType: 'animal', optional: true } },
  },
];
CATALOGUE.push(...ANIMAL_ACTIONS);

const ASKS = /\bhow +(?:(?:do|can|would|should) +(?:i|you|we)|to) +(tame|befriend|feed|breed|ride|get|collect|hunt|cook|roast|make friends with)\b([a-z ]*)/;

/** "How do I tame a nuzzlet?", answered from the list above, or null if it isn't about that. */
export function animalHelp(text: string, settings: WorldSettings): string | null {
  const found = ASKS.exec(text.trim().toLowerCase());
  if (!found) return null;
  const [, verb, rest] = found;
  const named = ANIMALS.find((a) => new RegExp(`\\b${a.kind}s?\\b`).test(rest));
  const product = ANIMALS.find((a) => !a.tame && new RegExp(`\\b${a.gives.item === 'wool_white' ? 'wool' : a.gives.item}s?\\b`).test(rest));
  const pet = ANIMALS.find((a) => a.tame)!;
  const off = featureOff(settings) ? ' Friendly animals are switched off in the menu just now.' : '';
  const feed = (a: Animal) => `${a.name}s like ${a.likes}.`;
  const meat = ANIMALS.find((a) => new RegExp(`\\b${a.meat.name}s?\\b`).test(rest));
  const anyMeat = /\bmeat\b/.test(rest);
  if (verb === 'cook' || verb === 'roast') {
    const of = meat ?? named;
    if (!of && !anyMeat && !/\banimals?\b/.test(rest)) return null;
    const what = of ? `a raw ${of.meat.name}` : 'raw meat';
    return `Put ${what} in a furnace, with coal or wood to burn. Cooked, it fills you up much more.`;
  }
  if (verb === 'hunt' || ((verb === 'get' || verb === 'collect') && anyMeat)) {
    if (!named && !anyMeat && !/\banimals?\b/.test(rest)) return null;
    const which = named ? `a grown-up ${named.name.toLowerCase()}` : 'a grown-up animal';
    return `In survival, hit ${which} until it goes in a puff, and it leaves some raw meat. Cook it in a furnace. A friend you have tamed can't be hurt.${off}`;
  }
  if (verb === 'get' || verb === 'collect') {
    if (!product) return null;
    const also = product.gives.item === 'wool_white' ? ' You can also make wool from leaves at a workbench.' : '';
    return `Right click a grown-up ${product.name.toLowerCase()} for ${product.gives.what}. ${feed(product)}${also}${off}`;
  }
  if (verb === 'tame' || verb === 'befriend' || verb === 'make friends with') {
    if (!named && !/\b(animals?|pet)\b/.test(rest)) return null;
    const first = named && !named.tame ? `You can't tame a ${named.name.toLowerCase()}, but you can feed it. ` : '';
    return `${first}Hold ${pet.likes} and right click a ${pet.name.toLowerCase()} ${pet.tame} times. Then it follows you, and you can name it.${off}`;
  }
  if (verb === 'ride') return named || /\banimals?\b/.test(rest) ? `The animals are too little to ride.${off}` : null;
  if (!named && !/\banimals?\b/.test(rest)) return null;
  const list = named ? feed(named) : ANIMALS.map(feed).join(' ');
  return `${list} Hold the food and right click.${verb === 'breed' ? ' Feed two of a kind and they have a baby.' : ''}${off}`;
}
const featureOff = (settings: WorldSettings) => settings.features[ANIMAL_SETTINGS]?.on === false;
/** A friend's name, or its kind. */
export const animalTitle = (kind: string, name?: unknown): string => (typeof name === 'string' && name ? name : animal(kind)?.name ?? itemDef(kind)?.name ?? 'animal');
