/** Fishing: a rod, a calm wait by the water, a pull at the right moment, and fish to cook. */
import { registerRecipe } from '../crafting';
import { registerItem } from '../items';

export const FISHING = {
  /** Seconds before a bite: at least, and at most. */
  wait: [5, 11],
  /** Seconds there are to pull once something bites. */
  window: 2.2,
  /** How far off a line can be cast, and how far one can walk from it. */
  reach: 8,
  slack: 12,
  /** Fish need at least this much water together. */
  pool: 6,
  /** One catch in this many is a Glimmerfin. */
  rare: 5,
};
export const ROD = 'fishing_rod';
export const FISH = [
  { id: 'dapplefish', name: 'Dapplefish', food: 2, cooked: 8, colour: 0x7fb2c9 },
  { id: 'glimmerfin', name: 'Glimmerfin', food: 3, cooked: 11, colour: 0xffc14d },
] as const;

registerItem({ id: ROD, name: 'Fishing rod', stack: 1, colour: 0x8a6236 });
registerRecipe({ id: 'fishing:rod', name: 'Fishing rod', inputs: { stick: 3, wool_white: 1 }, output: { item: ROD, count: 1 }, feature: 'survival', place: 'workbench' });
for (const fish of FISH) {
  registerItem({ id: fish.id, name: fish.name, food: fish.food, colour: fish.colour });
  registerItem({ id: `cooked_${fish.id}`, name: `Cooked ${fish.name.toLowerCase()}`, food: fish.cooked, colour: 0xd99a52 });
  registerRecipe({ id: `fishing:cooked_${fish.id}`, name: `Cooked ${fish.name.toLowerCase()}`, inputs: { [fish.id]: 1 }, output: { item: `cooked_${fish.id}`, count: 1 }, feature: 'survival', place: 'furnace', seconds: 9 });
}

/** Where fish come from, for "how do I cook a dapplefish?". */
export function fishSource(id: string): string | undefined {
  const fish = FISH.find((f) => f.id === id);
  return fish && `${fish.name}: hold a fishing rod, right click on water, and right click again when something bites.`;
}
