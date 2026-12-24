/** Survival: the bag's size, food, the starter tools and what can be crafted by hand. */
import type { ToolKind, Tier } from '../blocks';
import { craftRecipes, registerRecipe, type CraftRecipe } from '../crafting';
import { registerItem } from '../items';
import { allMods, modOn, type WorldSettings } from '../world-settings';

/** The first slots of a bag are the hotbar. */
export const HOTBAR_SLOTS = 9;
export const BAG_SLOTS = 36;

registerItem({ id: 'stick', name: 'Stick', colour: 0x8a6236 });
registerItem({ id: 'berries', name: 'Berries', food: 3, colour: 0xc2417a });
registerItem({ id: 'apple', name: 'Apple', food: 4, colour: 0xd8483e });

const recipe = (item: string, name: string, count: number, inputs: Record<string, number>) =>
  registerRecipe({ id: `survival:${item}`, name, inputs, output: { item, count }, feature: 'survival' });

recipe('planks', 'Planks', 4, { log: 1 });
recipe('stick', 'Sticks', 4, { planks: 2 });

/** The starter tools: id, name, kind, tier, times faster than a hand, damage, uses, and what one is made of. */
const TOOLS: [string, string, ToolKind, Tier, number, number, number, Record<string, number>][] = [
  ['wooden_pickaxe', 'Wooden pickaxe', 'pickaxe', 1, 2, 3, 60, { planks: 3, stick: 2 }],
  ['wooden_axe', 'Wooden axe', 'axe', 1, 2, 4, 60, { planks: 3, stick: 2 }],
  ['wooden_shovel', 'Wooden shovel', 'shovel', 1, 2, 3, 60, { planks: 1, stick: 2 }],
  ['wooden_sword', 'Wooden sword', 'sword', 1, 1.5, 5, 60, { planks: 2, stick: 1 }],
  ['stone_pickaxe', 'Stone pickaxe', 'pickaxe', 2, 4, 4, 130, { cobble: 3, stick: 2 }],
];
for (const [id, name, kind, tier, speed, damage, uses, inputs] of TOOLS) {
  registerItem({ id, name, tool: { kind, tier, speed, damage, uses }, colour: tier > 1 ? 0x9aa3b8 : 0xc4935a });
  recipe(id, name, 1, inputs);
}

/** Every recipe, leaving out those of mods that are off. */
export const bookRecipes = (settings: WorldSettings): CraftRecipe[] =>
  craftRecipes().filter((r) => !(allMods().some((m) => m.id === r.feature) && !modOn(settings, r.feature!)));
/** Those that need no workbench or other place. */
export const handRecipes = (settings: WorldSettings): CraftRecipe[] => bookRecipes(settings).filter((r) => r.place === undefined);
/** A recipe is in a player's book once they have held one of its materials. */
export const knowsRecipe = (recipe: CraftRecipe, seen: ReadonlySet<string>): boolean => Object.keys(recipe.inputs).some((item) => seen.has(item));
