import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, MATERIALS, STRUCTURES, blockItem, craftRecipes, generateStructure, type BuildEnv, type MaterialId, type StructureId,
} from '@speech-craft/shared';
import { MAX_EDITS } from '../src/executor';
import { priceOf } from '../src/materials';
import { FLOOR, arena, floating, inside, run, shutOut, the, walk, type Land } from './plans-kit';

const NEW = ['pirate_ship', 'rocket', 'treasure_cave', 'playground', 'windmill', 'market_stall', 'dinosaur', 'dragon', 'maze', 'snowman'] as const;
/** What has an inside, or a yard, to walk into. */
const ENTERED = new Set<StructureId>(['rocket', 'treasure_cave', 'playground', 'windmill', 'maze']);

const field: BuildEnv = { get: (_x, y) => (y > 40 ? B.air : y === 40 ? B.grass : B.dirt), ground: () => 40 };
const draw = (kind: StructureId, size: number, material: MaterialId = 'auto') => generateStructure(kind, field, { x: 0, z: 0, facing: 'n', size, material, seed: 7 });

describe('the new things to build', () => {
  it.each(NEW)('%s stands on flat and hilly ground at every size', (kind) => {
    for (const land of ['flat', 'hilly'] as Land[]) {
      for (let size = 1; size <= 5; size++) {
        const state = arena(land);
        const out = run(state, { action: 'build_structure', params: { structure: kind, size, material: 'auto', at: 'place:crosshair' } });
        const what = `${kind} ${size} on ${land}`;
        expect(out.results[0], what).toMatchObject({ ok: true });
        const obj = the(state);
        expect(obj.cells.length, what).toBeLessThan(MAX_EDITS);
        expect(floating(state, obj), what).toEqual([]);
        // The way in is tried on every other size, to be quick.
        if (land === 'hilly' || size % 2 === 0) continue;
        const reach = walk(state, obj, true);
        expect(shutOut(state, obj, reach), what).toEqual([]);
        if (ENTERED.has(kind)) expect(inside(obj, reach), what).toBe(true);
      }
    }
  });

  it('grows with its size and can be made of anything', () => {
    for (const kind of NEW) {
      expect(STRUCTURES).toContain(kind);
      const count = (size: number) => draw(kind, size).filter((e) => e[3] !== B.air).length;
      expect(count(5), kind).toBeGreaterThan(count(3));
      expect(count(3), kind).toBeGreaterThan(count(1));
      for (const material of MATERIALS) for (const e of draw(kind, 1, material)) expect(BLOCKS[e[3]], `${kind} ${material}`).toBeDefined();
    }
  });

  it('only asks for blocks that can be had in survival', () => {
    // Dug out of the land as they are, or made from what is.
    const had = new Set(['dirt', 'cobble', 'sand', 'log', 'snow', ...craftRecipes().map((r) => r.output.item)]);
    for (const feature of ['materials', 'survival', 'stations', 'furniture', 'farming']) for (const r of craftRecipes(feature)) had.add(r.output.item);
    for (const kind of NEW) {
      for (let size = 1; size <= 5; size++) {
        for (const item of Object.keys(priceOf(draw(kind, size).map((e) => e[3])))) {
          expect(had.has(item) || item === blockItem(B.stone) || item === 'grass', `${kind} ${size} needs ${item}`).toBe(true);
        }
      }
    }
  });

  it('floats a pirate ship on water', () => {
    const state = arena('flat');
    for (let x = -20; x <= 20; x++) for (let z = -30; z <= -8; z++) { state.set(x, FLOOR, z, B.water); state.set(x, FLOOR - 1, z, B.water); }
    run(state, { action: 'build_structure', params: { structure: 'pirate_ship', size: 2, material: 'auto', at: 'place:crosshair' } });
    const obj = the(state);
    expect(obj.cells.some((c) => c[3] === B.cobble)).toBe(false);
    expect(state.get(obj.center[0], FLOOR, obj.center[1])).not.toBe(B.water);
    expect(floating(state, obj)).toEqual([]);
  });
});
