/** Hand recipes for doors, ladders, stairs, slabs, fences, gates and trapdoors. */
import { registerRecipe } from '../crafting';
import { SHAPE_FAMILIES, type ShapeFamily } from '../shape-table';

const make = (item: ShapeFamily, count: number, inputs: Record<string, number>) =>
  registerRecipe({ id: item, name: SHAPE_FAMILIES[item].name, inputs, output: { item, count } });

make('door', 1, { planks: 4 });
make('ladder', 3, { stick: 5 });
make('wood_stairs', 2, { planks: 3 });
make('stone_stairs', 2, { cobble: 3 });
make('wood_slab', 2, { planks: 1 });
make('stone_slab', 2, { cobble: 1 });
make('fence', 3, { planks: 2, stick: 2 });
make('gate', 1, { planks: 2, stick: 3 });
make('trapdoor', 1, { planks: 3 });
