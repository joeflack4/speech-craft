/** Recipes for making items. Items are named by string: a block's key, such as "planks", or a feature's own item id. */
export interface CraftRecipe {
  id: string;
  name: string;
  inputs: Record<string, number>;
  output: { item: string; count: number };
  /** Which feature or mod it belongs to, so that it can be hidden while that is off. */
  feature?: string;
  /** Where it has to be made, such as 'workbench' or 'furnace'. Missing means by hand. */
  place?: string;
  /** For the furnace: how long one takes. Its recipes have one input, and use one of it at a time. */
  seconds?: number;
}

const recipes = new Map<string, CraftRecipe>();
export function registerRecipe(recipe: CraftRecipe): void {
  if (recipes.has(recipe.id)) throw new Error(`Recipe "${recipe.id}" is registered twice`);
  recipes.set(recipe.id, recipe);
}
export const craftRecipe = (id: string): CraftRecipe | undefined => recipes.get(id);
export const craftRecipes = (feature?: string): CraftRecipe[] => [...recipes.values()].filter((r) => feature === undefined || r.feature === feature);
/** What a furnace makes of an item, if anything. */
export const smeltRecipe = (item: string): CraftRecipe | undefined => craftRecipes().find((r) => r.place === 'furnace' && Object.hasOwn(r.inputs, item));
export const canCraft = (recipe: CraftRecipe, have: Readonly<Record<string, number>>): boolean =>
  Object.entries(recipe.inputs).every(([item, count]) => (have[item] ?? 0) >= count);
