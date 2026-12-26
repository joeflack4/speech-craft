/**
 * The villagers who live in generated villages: every number about them is here. Our own folk: a few looks, each in a
 * short cape of their own colour. They come when somebody is near, go when everybody is far, and nothing hurts them.
 */
import { registerEntityKind } from '../entities';
import { STARTER, writeLook, type Look } from '../person';

export const VILLAGER = 'villager';

export const VILLAGERS = {
  /** In each village, at least and at most. */
  few: 3,
  most: 5,
  /** In one world. */
  world: 24,
  /** They come when a player is this close to the village's edge, and go when every player is further than `gone`. */
  near: 48,
  gone: 72,
  /** Blocks a second. */
  speed: 1.3,
};

/** How many voices there are, lowest first, and how many ways each can speak. */
export const VILLAGER_VOICES = 8;
export const VILLAGER_WAYS = 4;

export const VILLAGER_NAMES = ['Alder', 'Bryony', 'Cass', 'Dell', 'Ferris', 'Hollis', 'Juniper', 'Linnet', 'Merrin', 'Orla', 'Perrin', 'Rowan', 'Sorrel', 'Tamsin', 'Wren', 'Yarrow'];

const look = (parts: Partial<Look>): string => writeLook({ ...STARTER, ...parts });
/** Only ever add to the end: what is out in a world names a look by its place here. */
export const VILLAGER_LOOKS: readonly string[] = [
  look({ skin: 2, hair: 0, hairColour: 4, outfit: 7, colour: 10, second: 0, shoes: 12, hat: 3, extra: 1 }),
  look({ skin: 7, hair: 9, hairColour: 0, eyes: 2, outfit: 8, colour: 2, second: 0, shoes: 13, glasses: 1, extra: 9 }),
  look({ skin: 1, hair: 11, hairColour: 6, eyes: 1, eyeColour: 3, outfit: 2, colour: 11, second: 1, shoes: 12, hat: 8, extra: 3 }),
  look({ skin: 5, hair: 7, hairColour: 7, eyes: 3, outfit: 6, colour: 3, second: 0, shoes: 13, neck: 0, extra: 11 }),
  look({ skin: 8, hair: 12, hairColour: 1, mouth: 1, outfit: 1, colour: 9, second: 12, shoes: 2, hat: 1, extra: 2 }),
  look({ skin: 3, hair: 4, hairColour: 13, eyes: 6, outfit: 4, colour: 5, second: 0, shoes: 12, hat: 4, extra: 8 }),
];

registerEntityKind({ kind: VILLAGER, name: 'Villager', width: 0.55, height: 1.7, hp: 20, speed: VILLAGERS.speed, faction: 'neutral', safe: true });
