/**
 * The workbench, furnace and chest: what they cost, what the furnace burns and bakes, and the recipes that let
 * everything Pip builds with be made in survival.
 */
import { registerRecipe } from '../crafting';

/** How many seconds one of each burns for. */
const FUEL: Record<string, number> = { coal: 64, coal_block: 640, log: 16, jungle_log: 16, amber_log: 16, planks: 12, stick: 4 };
export const fuelSeconds = (item: string): number => (Object.hasOwn(FUEL, item) ? FUEL[item] : 0);
export const fuelItems = (): string[] => Object.keys(FUEL);

const recipe = (id: string, name: string, inputs: Record<string, number>, item: string, count: number, place?: string, seconds?: number) =>
  registerRecipe({ id: `stations:${id}`, name, inputs, output: { item, count }, feature: 'survival', place, seconds });

recipe('workbench', 'Workbench', { planks: 4 }, 'workbench', 1);
recipe('chest', 'Chest', { planks: 8 }, 'chest', 1, 'workbench');
recipe('furnace', 'Furnace', { cobble: 8 }, 'furnace', 1, 'workbench');
recipe('lamp', 'Glow Lamp', { glass: 1, coal: 1 }, 'lamp', 1, 'workbench');
recipe('lamp_lanternstone', 'Glow Lamps', { glass: 1, lanternstone: 1 }, 'lamp', 2, 'workbench');
// Wool also comes from fluffkins; without one it is fluff pressed out of leaves, then coloured.
recipe('wool_white', 'White Wool', { leaves: 4 }, 'wool_white', 1, 'workbench');
recipe('wool_red', 'Red Wool', { wool_white: 1, berries: 1 }, 'wool_red', 1, 'workbench');
recipe('wool_yellow', 'Yellow Wool', { wool_white: 1, flower: 1 }, 'wool_yellow', 1, 'workbench');
recipe('wool_green', 'Green Wool', { wool_white: 1, leaves: 1 }, 'wool_green', 1, 'workbench');
recipe('wool_blue', 'Blue Wool', { wool_white: 1, glass: 1 }, 'wool_blue', 1, 'workbench');
recipe('wool_purple', 'Purple Wool', { wool_red: 1, wool_blue: 1 }, 'wool_purple', 2, 'workbench');

// The furnace. Cooked food can be added here the same way.
recipe('iron', 'Iron', { raw_iron: 1 }, 'iron', 1, 'furnace', 10);
recipe('glass', 'Glass', { sand: 1 }, 'glass', 1, 'furnace', 8);
recipe('stone', 'Stone', { cobble: 1 }, 'stone', 1, 'furnace', 8);
recipe('brick', 'Brick', { dirt: 1 }, 'brick', 1, 'furnace', 8);
recipe('coal', 'Coal from wood', { log: 1 }, 'coal', 1, 'furnace', 8);

// What grows in the newer lands does the same jobs, and its small plants each have one.
for (const leaves of ['willow_leaves', 'jungle_leaves', 'amber_leaves', 'gold_leaves', 'pine_needles']) recipe(`wool_${leaves}`, 'White Wool', { [leaves]: 4 }, 'wool_white', 1, 'workbench');
recipe('wool_red_tulip', 'Red Wool', { wool_white: 1, tulip: 1 }, 'wool_red', 1, 'workbench');
recipe('wool_blue_bluebell', 'Blue Wool', { wool_white: 1, bluebell: 1 }, 'wool_blue', 1, 'workbench');
recipe('wool_green_fern', 'Green Wool', { wool_white: 1, fern: 1 }, 'wool_green', 1, 'workbench');
recipe('wool_purple_toadstool', 'Purple Wool', { wool_white: 1, toadstool: 1 }, 'wool_purple', 1, 'workbench');
recipe('glass_shells', 'Glass from shells', { seashell: 4 }, 'glass', 1, 'workbench');
recipe('sticks_reeds', 'Sticks from reeds', { reeds: 3 }, 'stick', 2);
recipe('brick_mud', 'Brick', { mud: 1 }, 'brick', 1, 'furnace', 8);
for (const log of ['jungle_log', 'amber_log']) recipe(`coal_${log}`, 'Coal from wood', { [log]: 1 }, 'coal', 1, 'furnace', 8);
