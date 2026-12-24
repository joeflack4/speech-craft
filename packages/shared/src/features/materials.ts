/** What the ores give, and their storage blocks. Iron is smelted from raw iron in a furnace, which comes later. */
import { registerRecipe } from '../crafting';
import { registerItem } from '../items';

const MATERIAL_ITEMS = [
  { id: 'coal', name: 'Coal', colour: 0x3a3f4f, block: 'coal_block' },
  { id: 'raw_iron', name: 'Raw Iron', colour: 0xd99a6c },
  { id: 'iron', name: 'Iron', colour: 0xd9d4cc, block: 'iron_block' },
  { id: 'diamond', name: 'Diamond', colour: 0x5fe0e6, block: 'diamond_block' },
  { id: 'lanternstone', name: 'Lanternstone', colour: 0x9dffb4, block: 'lanternstone_block' },
  { id: 'breezestone', name: 'Breezestone', colour: 0xe4f1ff, block: 'breezestone_block' },
];

for (const { id, name, colour, block } of MATERIAL_ITEMS) {
  registerItem({ id, name, colour });
  if (!block) continue;
  registerRecipe({ id: block, name: `${name} Block`, inputs: { [id]: 9 }, output: { item: block, count: 1 } });
  registerRecipe({ id: `${id}_from_block`, name: `${name} from a block`, inputs: { [block]: 1 }, output: { item: id, count: 9 } });
}
