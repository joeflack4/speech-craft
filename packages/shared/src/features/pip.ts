/** Pip in the game: its numbers for fighting beside the player and crafting for them, and those actions. */
import type { ActionSpec, ChoiceOption } from '../agent-contract';
import { CATALOGUE } from '../catalogue';
import { itemDef } from '../items';
import type { WorldSettings } from '../world-settings';
import { bookRecipes } from './survival';
import { KINDS } from './tools';

export const PIP_FIGHT = {
  /** Only creatures this close to the player are fought. */
  reach: 10,
  /** Pip itself never goes further from them than this. */
  leash: 8,
  /** Seconds between hits, and before the first. */
  every: 1.2,
  first: 0.4,
  /** Of the damage of what the player holds, but never less than `least`. */
  share: 0.25,
  least: 0.5,
  /** Creatures this close can be talked about. */
  hear: 16,
};
/** How close a workbench or furnace has to be for Pip to use it. */
export const PIP_CRAFT_REACH = 6;

/** "A pickaxe", of whatever it can be made from. */
export const TOOL_KINDS: readonly string[] = Object.keys(KINDS);
const WORDS: Record<string, string> = {
  planks: 'boards', lamp: 'torch, light', floor_lamp: 'reading lamp', bed_white: 'bed', bed_red: 'bed', rug_white: 'rug, carpet', workbench: 'work bench', chest: 'box', furnace: 'oven', shears: 'scissors',
  iron: 'iron bar, ingot', pickaxe: 'pick', sword: 'blade',
};

/** Words that only crafting uses. "Stone", "fence" and "lamp" are also things to build, so they stay quiet. */
const OWN = new Set([...Object.keys(KINDS), 'arrow', 'bow', 'shears', 'stick', 'workbench', 'chest', 'furnace', 'ladder', 'trapdoor']);
/** What a tool is for, for the offline reader. */
const CLUES: Record<string, string> = { sword: 'fight with, fight them', axe: 'chop with, chop down', shovel: 'dig with', pickaxe: 'mine with, break rocks' };
const option = (id: string, label: string): ChoiceOption => ({ id, label, ...(WORDS[id] ? { hint: WORDS[id] } : {}), ...(CLUES[id] ? { clues: CLUES[id] } : {}), ...(OWN.has(id) ? {} : { quiet: true }) });
const items = [...new Set(bookRecipes({ mode: 'survival', peaceful: false, mods: {}, features: {} }).map((r) => r.output.item))];
/** Everything there is a recipe for, mods included. */
const allCraftable = [...new Set([...items, ...bookRecipes({ mode: 'survival', peaceful: false, mods: { garden: true }, features: {} }).map((r) => r.output.item)])];

export const PIP_ACTIONS: ActionSpec[] = [
  {
    id: 'attack', groups: ['fight'], clues: 'coming to get me, nasty thing, biting me, hurting me, chasing me, scaring me, attacking me, monster, monsters, baddies, leave me alone, get the mossling', title: 'Attack a creature', done: 'I am helping you fight',
    description: 'Fight a creature, or protect the player from creatures. Never for hitting builds, trees or people.',
    examples: ['attack that mossling', 'protect me', 'get them off me', 'fight the dustnip'],
    params: { target: { kind: 'ref', label: 'Which creature', refType: 'creature', optional: true } },
  },
  {
    id: 'stop_fighting', groups: ['fight'], clues: 'stop hitting, leave poor, stop hurting, poor thing alone', title: 'Stop fighting', done: 'I stopped fighting',
    description: 'Stop attacking creatures and leave them alone until asked again.',
    examples: ['stop fighting', 'leave it alone', 'stop attacking', 'leave them alone'], params: {},
  },
  {
    id: 'craft_item', groups: ['craft'], title: 'Craft an item', done: 'I made {item}', minProbability: 0.55,
    description: 'Make a tool, weapon or other item for the bag out of what the player carries. Not for building things in the world.',
    examples: ['craft me a pickaxe', 'make me a sword', 'craft some torches', 'make me some planks'],
    params: {
      // The kinds of tool come first, so that "a pickaxe" means any of them.
      item: { kind: 'choice', label: 'Item', options: [...TOOL_KINDS.map((k) => option(k, k)), ...allCraftable.map((id) => option(id, itemDef(id)!.name.toLowerCase()))] },
      count: { kind: 'score', label: 'How many', min: 1, max: 64, default: 1 },
    },
  },
];
CATALOGUE.push(...PIP_ACTIONS);

/** The catalogue for a world: nothing of a mod that is off is offered. */
export function catalogueFor(settings: WorldSettings): ActionSpec[] {
  const made = new Set([...TOOL_KINDS, ...bookRecipes(settings).map((r) => r.output.item)]);
  return CATALOGUE.map((a) => {
    const item = a.params.item;
    return a.id === 'craft_item' && item?.kind === 'choice' ? { ...a, params: { ...a.params, item: { ...item, options: item.options.filter((o) => made.has(o.id)) } } } : a;
  });
}
