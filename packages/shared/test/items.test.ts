import { describe, expect, it } from 'vitest';
import { B, BLOCKS, BLOCK_LIST, allItems, blockDrops, digSeconds, isBlockId, itemDef, type ItemDef } from '../src';

const pick = (tier: 1 | 2 | 3 | 4): ItemDef => ({ id: 'p', name: 'p', stack: 1, tool: { kind: 'pickaxe', tier, speed: 2 * tier, damage: 2, uses: 10 } });

describe('blocks', () => {
  it('keep the ids that saved worlds use', () => {
    expect([B.air, B.grass, B.stone, B.water, B.wool_white, B.flower]).toEqual([0, 1, 3, 10, 14, 20]);
    expect(new Set(BLOCK_LIST.map((b) => b.id)).size).toBe(BLOCK_LIST.length);
    expect(new Set(BLOCK_LIST.map((b) => b.key)).size).toBe(BLOCK_LIST.length);
    // Tiles from 240 up are for extra pictures.
    for (const b of BLOCK_LIST) { expect(b.id).toBeLessThan(240); expect(BLOCKS[b.id]).toBe(b); }
  });
  it('are told apart from other numbers and names', () => {
    for (const bad of [-1, 1.5, 239, '1', 'toString', null, undefined]) expect(isBlockId(bad)).toBe(false);
    expect(isBlockId(B.flower)).toBe(true);
  });
});

describe('digging', () => {
  it('is faster with the right tool only', () => {
    expect(digSeconds(B.stone)).toBe(7.5);
    expect(digSeconds(B.stone, pick(1))).toBe(2.5);
    expect(digSeconds(B.log, pick(4))).toBe(digSeconds(B.log));
    expect(digSeconds(B.water)).toBe(Infinity);
  });
  it('takes at least ten swings of 0.3 seconds without the right tool', () => {
    for (const b of BLOCK_LIST) {
      if (!b.dig?.tool || b.dig.seconds === Infinity) continue;
      for (const held of [undefined, itemDef('dirt'), itemDef('iron_hoe')]) {
        expect(digSeconds(b.id, held), b.key).toBeGreaterThanOrEqual(3);
      }
    }
    expect(digSeconds(B.dirt, itemDef('wooden_shovel'))).toBeCloseTo(0.375);
    // Nothing is meant for these.
    expect([digSeconds(B.flower), digSeconds(B.glass)]).toEqual([0.05, 0.5]);
  });
  it('drops things, if the tool is good enough', () => {
    expect(blockDrops(B.stone)).toEqual([]);
    expect(blockDrops(B.stone, pick(1))).toEqual([{ item: 'cobble', count: 1 }]);
    expect(blockDrops(B.grass)).toEqual([{ item: 'dirt', count: 1 }]);
    expect(blockDrops(B.wool_red)).toEqual([{ item: 'wool_red', count: 1 }]);
    expect(blockDrops(B.air)).toEqual([]);
  });
  it('only drops things that exist', () => {
    for (const b of BLOCK_LIST) for (const d of b.dig?.drops ?? []) expect(itemDef(d.item), `${b.key} drops ${d.item}`).toBeDefined();
    expect(allItems().some((i) => i.id === 'water' || i.id === 'air')).toBe(false);
  });
});
