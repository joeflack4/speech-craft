/** Farming and cooking: what the crops give, the food made from them and the numbers for growing. */
import { B, isCrop } from '../blocks';
import { registerRecipe } from '../crafting';
import { CROPS, SAPLING_IDS, seedsOf, type Crop } from '../crop-table';
import { registerItem } from '../items';

export const SAPLING = 'sapling';
/** Seconds a sapling takes for each of its two stages. */
export const SAPLING_SECONDS = 80;
/** How far water reaches: this many blocks sideways, at the soil's height or one above or below. */
export const WATER_REACH = 4;
/** How many times faster things grow on wet soil. */
export const WET_SPEED = 2;
/** Tilled soil with nothing on it for this long goes back to dirt. */
export const IDLE_SECONDS = 150;
/** Most crops and tilled soil in one world. */
export const FARM_LIMIT = 2000;
/** Chances of finding something while digging in survival. */
export const SEED_IN_GRASS = 0.15;
export const SEED_IN_FLOWER = 0.5;
export const SAPLING_IN_LEAVES = 0.1;
/** Pip's field is this many blocks each way. */
export const FIELD_SIZE = 5;

export const isTilled = (block: number): boolean => block === B.soil || block === B.wet_soil;
export const isFarm = (block: number): boolean => isTilled(block) || isCrop(block);
export const isSapling = (block: number): boolean => SAPLING_IDS.includes(block);
/** A change the farm makes by itself, which nobody did: growing, soil wetting or drying, or unused soil going back. */
export const grows = (before: number, after: number): boolean => isFarm(before) && (isFarm(after) || (isTilled(before) && after === B.dirt));
/** The crop a block is a stage of. */
export const cropOf = (block: number): Crop | undefined => CROPS.find((c) => c.stages.includes(block));
/** What may be placed by hand in survival: the youngest of each. */
export const isSown = (block: number): boolean => block === SAPLING_IDS[0] || CROPS.some((c) => c.stages[0] === block);

// Raw crops fill a little, cooked food much more.
const RAW: Record<string, number> = { moonroot: 2, twirlbean: 2, puffgourd: 3 };
for (const c of CROPS) {
  registerItem({ id: c.id, name: c.name, colour: c.colour, ...(RAW[c.id] ? { food: RAW[c.id] } : {}) });
  registerItem({ id: seedsOf(c.id), name: `${c.name} seeds`, block: c.stages[0], colour: c.colour });
}
const item = (id: string, name: string, colour: number, food?: number) => registerItem({ id, name, colour, ...(food ? { food } : {}) });
item('dough', 'Dough', 0xf0dfb4);
item('bread', 'Bread', 0xd99a52, 7);
item('roast_moonroot', 'Roast moonroot', 0xe0b46a, 5);
item('toasty_beans', 'Toasty beans', 0x8a4f9e, 5);
item('garden_soup', 'Garden soup', 0xe8793c, 11);
item('soup_pot', 'Soup pot', 0x8d93a8);
item('puffgourd_pie', 'Puffgourd pie', 0xe8933a, 12);
item('raw_pie', 'Unbaked pie', 0xf3cf94);

const recipe = (output: string, name: string, inputs: Record<string, number>, place?: string, seconds?: number) =>
  registerRecipe({ id: `farming:${output}`, name, inputs, output: { item: output, count: 1 }, feature: 'survival', place, seconds });
recipe('dough', 'Dough', { goldtuft: 2 });
recipe('soup_pot', 'Soup pot', { moonroot: 1, twirlbean: 1 }, 'workbench');
recipe('raw_pie', 'Unbaked pie', { puffgourd: 1, goldtuft: 1, berries: 1 }, 'workbench');
recipe('bread', 'Bread', { dough: 1 }, 'furnace', 10);
recipe('roast_moonroot', 'Roast moonroot', { moonroot: 1 }, 'furnace', 8);
recipe('toasty_beans', 'Toasty beans', { twirlbean: 1 }, 'furnace', 8);
recipe('garden_soup', 'Garden soup', { soup_pot: 1 }, 'furnace', 12);
recipe('puffgourd_pie', 'Puffgourd pie', { raw_pie: 1 }, 'furnace', 12);

/** Where farm things come from, for "how do I make bread?". */
export function farmSource(id: string): string | undefined {
  if (id === SAPLING) return 'Sapling: dig leaves, and sometimes you find one.';
  const c = CROPS.find((x) => x.id === id || seedsOf(x.id) === id);
  if (!c) return undefined;
  const name = c.name.toLowerCase();
  return c.id === id ? `${c.name}: plant ${name} seeds on tilled soil and wait until it is ripe.` : `${c.name} seeds: dig grass or flowers, or harvest ripe ${name}.`;
}
