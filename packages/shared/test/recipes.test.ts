import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, FEATURES, MATERIALS, STRUCTURES, blockDrops, blockItem, craftRecipes, fuelItems, generateArea, generateChunk, generateFeature,
  generateStructure, itemDef, smeltRecipe, type AreaShape, type BuildArgs, type BuildEnv,
} from '../src';

/** Everything a survival player can come by, starting with bare hands in a new world of this version. */
function obtainable(gen: number): Set<string> {
  const ground = new Set<number>();
  for (let cx = -12; cx <= 12; cx += 2) for (let cz = -12; cz <= 12; cz += 2) for (const b of generateChunk(1337, cx, cz, gen)) ground.add(b);
  const have = new Set<string>(['berries', 'apple']);
  // The iron pickaxe is made of iron; it is stood in for here, so that diamond can be reached before it is in.
  const tools = () => [undefined, ...[...have].map((id) => itemDef(id)!).filter((i) => i.tool),
    ...(have.has('iron') ? [{ id: 'p', name: 'p', stack: 1, tool: { kind: 'pickaxe' as const, tier: 3 as const, speed: 6, damage: 4, uses: 1 } }] : [])];
  for (let size = -1; size !== have.size;) {
    size = have.size;
    for (const block of ground) for (const tool of tools()) for (const drop of blockDrops(block, tool)) have.add(drop.item);
    for (const r of craftRecipes()) {
      if (r.place && !have.has(r.place)) continue;
      if (r.place === 'furnace' && !fuelItems().some((f) => have.has(f))) continue;
      if (Object.keys(r.inputs).every((item) => have.has(item))) have.add(r.output.item);
    }
  }
  return have;
}

/** Every block any of Pip's generators can put down. */
function built(): Set<number> {
  const env: BuildEnv = { get: (_x, y) => (y <= 20 ? B.grass : B.air), ground: () => 20 };
  const out = new Set<number>();
  const take = (edits: readonly (readonly number[])[]) => { for (const e of edits) out.add(e[3]); };
  for (const material of MATERIALS) {
    for (let size = 1; size <= 5; size++) {
      const args: BuildArgs = { x: 0, z: 0, facing: 'n', size, material, seed: size };
      for (const kind of STRUCTURES) take(generateStructure(kind, env, args));
      for (const kind of FEATURES) take(generateFeature(kind, env, args));
      for (const shape of ['flat_square', 'cube', 'circle'] as AreaShape[]) for (const mode of ['fill', 'clear'] as const) take(generateArea(mode, shape, env, args));
    }
  }
  return out;
}

describe('recipes', () => {
  it('refer only to things that exist', () => {
    for (const r of craftRecipes()) {
      for (const item of [...Object.keys(r.inputs), r.output.item]) expect(itemDef(item), `${r.id} uses ${item}`).toBeDefined();
      if (r.place) expect(['workbench', 'furnace']).toContain(r.place);
    }
    for (const item of fuelItems()) expect(itemDef(item), item).toBeDefined();
  });
  it('give the furnace one thing at a time', () => {
    for (const r of craftRecipes().filter((x) => x.place === 'furnace')) {
      expect(Object.values(r.inputs)).toEqual([1]);
      expect(r.seconds).toBeGreaterThan(0);
      expect(smeltRecipe(Object.keys(r.inputs)[0])).toBe(r);
    }
  });
  it.each([1, 2])('make everything Pip builds with obtainable in a version %i world', (gen) => {
    const have = obtainable(gen);
    // Water, leaves and flowers are free, and the top of a door comes with the bottom.
    let needed = [...built()].filter((b) => b !== B.air && b !== B.water && !(BLOCKS[b].shape?.family === 'door' && BLOCKS[b].shape!.half));
    // Worlds from before there were ores have nothing to make these blocks from.
    if (gen === 1) needed = needed.filter((b) => !([B.iron_block, B.diamond_block, B.lanternstone_block, B.breezestone_block] as number[]).includes(b));
    expect(needed.length).toBeGreaterThan(18);
    for (const block of needed) {
      const item = blockItem(block)!;
      expect(have.has(item) || (item === 'stone' && have.has('cobble')) || (item === 'grass' && have.has('dirt')), item).toBe(true);
    }
  });
});
