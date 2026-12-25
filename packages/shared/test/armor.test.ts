import { describe, expect, it } from 'vitest';
import {
  ARMOR_CAP, ARMOR_MATERIALS, ARMOR_SLOTS, BLOCK_SHARE, LEAST_HARM, SHIELD, armorShare, craftRecipes, fallShare, itemDef,
  noticeScale, softened, usesOf,
} from '../src';

const set = (material: string) => ARMOR_SLOTS.map((slot) => `${material}_${slot}`);

describe('the armor table', () => {
  it('has four pieces of each material, one to a slot, with a recipe at the workbench', () => {
    expect(ARMOR_MATERIALS.map((m) => m.id)).toEqual(['cloth', 'iron', 'diamond', 'breezestone', 'lanternstone']);
    for (const id of [...ARMOR_MATERIALS.flatMap((m) => set(m.id)), SHIELD]) {
      expect(itemDef(id)!.stack).toBe(1);
      expect(usesOf(itemDef(id))).toBeGreaterThan(0);
      expect(craftRecipes().find((r) => r.output.item === id)).toMatchObject({ place: 'workbench', feature: 'survival' });
    }
  });

  it('takes off the share of the set, more at each step, and never more than the cap', () => {
    for (const m of ARMOR_MATERIALS) expect(armorShare(set(m.id))).toBeCloseTo(m.protection);
    const [cloth, iron, diamond] = ['cloth', 'iron', 'diamond'].map((m) => armorShare(set(m)));
    expect(cloth).toBeLessThan(iron);
    expect(iron).toBeLessThan(diamond);
    expect(diamond).toBeCloseTo(ARMOR_CAP);
    expect(armorShare([...set('diamond'), ...set('iron')])).toBe(ARMOR_CAP);
    expect(armorShare([undefined, 'dirt', '', 'nothing'])).toBe(0);
  });

  it('lowers harm with every single piece, and always lets half a heart through', () => {
    for (const m of ARMOR_MATERIALS) for (const id of set(m.id)) expect(softened(3, armorShare([id]))).toBeLessThan(3);
    expect(softened(6, armorShare(set('diamond')))).toBeCloseTo(1.8, 1);
    expect(softened(1, ARMOR_CAP)).toBe(LEAST_HARM);
    expect(softened(3, BLOCK_SHARE, ARMOR_CAP)).toBe(LEAST_HARM);
    expect(softened(0.5, ARMOR_CAP)).toBe(0.5);
    expect(softened(5)).toBe(5);
  });

  it('gives breezestone and lanternstone a power that grows with each piece', () => {
    expect([fallShare([]), fallShare(['breezestone_boots']), fallShare(set('breezestone')), fallShare(set('diamond'))]).toEqual([0, 0.125, 0.5, 0]);
    expect(noticeScale([])).toBe(1);
    expect(noticeScale(['lanternstone_helmet'])).toBeCloseTo(0.9);
    expect(noticeScale(set('lanternstone'))).toBeCloseTo(0.6);
    expect(noticeScale(set('iron'))).toBe(1);
  });
});
