/** Survival: the bag's size, food and the first things that can be crafted by hand. Tools are in tools.ts. */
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
for (const log of ['jungle_log', 'amber_log']) registerRecipe({ id: `survival:planks_${log}`, name: 'Planks', inputs: { [log]: 1 }, output: { item: 'planks', count: 4 }, feature: 'survival' });
recipe('stick', 'Sticks', 4, { planks: 2 });

/** Every recipe, leaving out those of mods that are off. */
export const bookRecipes = (settings: WorldSettings): CraftRecipe[] =>
  craftRecipes().filter((r) => !(allMods().some((m) => m.id === r.feature) && !modOn(settings, r.feature!)));
/** Those that need no workbench or other place. */
export const handRecipes = (settings: WorldSettings): CraftRecipe[] => bookRecipes(settings).filter((r) => r.place === undefined);
/** A recipe is in a player's book once they have held one of its materials. */
export const knowsRecipe = (recipe: CraftRecipe, seen: ReadonlySet<string>): boolean => Object.keys(recipe.inputs).some((item) => seen.has(item));
