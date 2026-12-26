import { describe, expect, it } from 'vitest';
import {
  B, BLOCKS, BLOCK_LIST, BOW_USES, KINDS, RECHARGE, TOOL_MATERIALS, allItems, blockDrops, bowShot, craftRecipes, defaultSettings, digSeconds,
  handRecipes, itemDef, swingDamage, toolDrops,
} from '../src';

const tool = (id: string) => itemDef(id)!.tool!;

describe('the tool table', () => {
  it('keeps the ids that saved bags use', () => {
    const ids = allItems().filter((i) => i.tool && !i.tool.level).map((i) => i.id).sort();
    expect(ids).toEqual([
      'bow', 'breezestone_axe', 'breezestone_pickaxe', 'breezestone_shovel', 'diamond_axe', 'diamond_hoe', 'diamond_pickaxe', 'diamond_shovel', 'diamond_sword',
      'iron_axe', 'iron_hoe', 'iron_pickaxe', 'iron_shovel', 'iron_sword', 'lanternstone_pickaxe', 'lanternstone_sword', 'shears',
      'stone_axe', 'stone_hoe', 'stone_pickaxe', 'stone_shovel', 'stone_sword', 'wooden_axe', 'wooden_hoe', 'wooden_pickaxe', 'wooden_shovel', 'wooden_sword',
    ]);
    for (const id of ids) expect(itemDef(id)!.stack).toBe(1);
    // As the starter tools were.
    expect(tool('wooden_pickaxe')).toMatchObject({ tier: 1, speed: 2, damage: 3, uses: 60 });
    expect(tool('stone_pickaxe')).toMatchObject({ tier: 2, speed: 4, damage: 4, uses: 130 });
    expect([tool('wooden_axe').damage, tool('wooden_shovel').damage, tool('wooden_sword').damage]).toEqual([4, 3, 5]);
  });
  it('gets better at every step', () => {
    for (const kind of Object.keys(KINDS)) {
      const steps = TOOL_MATERIALS.slice(0, 4).map((m) => tool(`${m.id}_${kind}`));
      for (let i = 1; i < steps.length; i++) for (const key of ['tier', 'speed', 'damage', 'uses'] as const) expect(steps[i][key]).toBeGreaterThan(steps[i - 1][key]);
    }
    expect(tool('breezestone_pickaxe').speed).toBeGreaterThan(tool('diamond_pickaxe').speed);
    expect(tool('breezestone_pickaxe').uses).toBeLessThan(tool('wooden_pickaxe').uses);
  });
  it('has recipes for things that exist, with stone and up at the workbench', () => {
    for (const r of craftRecipes()) for (const id of [r.output.item, ...Object.keys(r.inputs)]) expect(itemDef(id), `${r.id} uses ${id}`).toBeDefined();
    for (const item of allItems()) if ((item.tool && !item.tool.level) || item.id === 'arrow') expect(craftRecipes().some((r) => r.output.item === item.id), item.id).toBe(true);
    const byHand = handRecipes(defaultSettings()).map((r) => r.output.item).filter((id) => itemDef(id)?.tool || id === 'arrow').sort();
    expect(byHand).toEqual(['arrow', 'bow', 'stone_pickaxe', 'wooden_axe', 'wooden_hoe', 'wooden_pickaxe', 'wooden_shovel', 'wooden_sword']);
    for (const id of ['shears', 'iron_sword', 'lanternstone_pickaxe']) expect(craftRecipes().find((r) => r.output.item === id)!.place).toBe('workbench');
    expect(BOW_USES).toBe(tool('bow').uses);
  });
});

describe('digging with tools', () => {
  it('has a sensible time for every block, and tools that exist', () => {
    const kinds = new Set(allItems().map((i) => i.tool?.kind));
    for (const b of BLOCK_LIST) {
      if (b.kind === 'air') continue;
      expect(b.dig, b.key).toBeDefined();
      expect(b.dig!.seconds).toBeGreaterThan(0);
      if (b.dig!.tool) expect(kinds.has(b.dig!.tool), b.key).toBe(true);
      if (b.dig!.tier) expect(b.dig!.tool, b.key).toBe('pickaxe');
    }
  });
  it('is quicker with better tools, and needs a good enough pickaxe', () => {
    for (const [block, kind] of [[B.stone, 'pickaxe'], [B.log, 'axe'], [B.dirt, 'shovel']] as const) {
      const times = TOOL_MATERIALS.slice(0, 4).map((m) => digSeconds(block, itemDef(`${m.id}_${kind}`)));
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(times[0]).toBeLessThan(digSeconds(block));
      expect(digSeconds(block, itemDef(`diamond_sword`))).toBe(digSeconds(block));
    }
    const got = (block: number, id: string) => blockDrops(block, itemDef(id)).length > 0;
    expect([got(B.iron_ore, 'wooden_pickaxe'), got(B.iron_ore, 'stone_pickaxe')]).toEqual([false, true]);
    expect([got(B.diamond_ore, 'stone_pickaxe'), got(B.diamond_ore, 'breezestone_pickaxe'), got(B.diamond_ore, 'iron_pickaxe')]).toEqual([false, false, true]);
    expect(got(B.iron_ore, 'diamond_axe')).toBe(false);
  });
  it('lets shears make quick work of leaves and wool', () => {
    for (const block of [B.leaves, B.wool_red]) {
      expect(digSeconds(block, itemDef('shears'))).toBeCloseTo(BLOCKS[block].dig!.seconds / 5);
      expect(blockDrops(block, itemDef('shears'))).toHaveLength(1);
    }
  });
  it('finds more in ores with a glowing pickaxe, and nowhere else', () => {
    const glow = itemDef('lanternstone_pickaxe');
    expect(toolDrops(B.coal_ore, glow, 0.1)).toEqual([{ item: 'coal', count: 2 }]);
    expect(toolDrops(B.coal_ore, glow, 0.9)).toEqual([{ item: 'coal', count: 1 }]);
    expect(toolDrops(B.coal_ore, itemDef('stone_pickaxe'), 0)).toEqual([{ item: 'coal', count: 1 }]);
    expect(toolDrops(B.stone, glow, 0)).toEqual([{ item: 'cobble', count: 1 }]);
    expect(toolDrops(B.diamond_ore, glow, 0)).toEqual([]);
  });
});

describe('swings and draws', () => {
  it('does full damage after a full recharge, and clicking fast never pays', () => {
    expect([swingDamage(8, RECHARGE), swingDamage(8, 99), swingDamage(8, 0)]).toEqual([8, 8, 1.5]);
    for (const damage of [2, 3, 5, 8, 11]) {
      for (let since = 0.35; since < RECHARGE; since += 0.05) {
        expect(swingDamage(damage, since)).toBeLessThanOrEqual(damage);
        if (since < 0.5) expect(swingDamage(damage, since)).toBeLessThan(damage);
        // A second of damage, allowing for rounding to halves.
        expect(swingDamage(damage, since) / since).toBeLessThanOrEqual(damage / RECHARGE + 0.5);
      }
    }
  });
  it('shoots harder the longer it is drawn', () => {
    expect(bowShot(0.3).speed).toBeLessThan(bowShot(0.8).speed);
    expect(bowShot(1)).toEqual(bowShot(30));
    expect(bowShot(1)).toMatchObject({ power: 1, speed: 36, damage: 8 });
  });
});
