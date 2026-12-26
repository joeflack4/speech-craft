/** Tools of +1 to +4, and what beaten enemies leave behind. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALSO_DROPS, B, CREATURES, KINDS, LEVELS, RARE_CHANCES, RECHARGE, TOOL_MATERIALS, UPGRADED_MATERIALS, allItems, bookRecipes, digSeconds,
  dropMaterial, freshVitals, itemDef, pipCarries, rareDrop, rareLevel, swingDamage, upgradedId, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { drops } from '../src/dropped-items';
import { dice, spawnCreature } from '../src/features/creatures';
import { Game, type GamePlayer } from '../src/game';
import { clientMessages, hostMessages } from '../src/hooks';
import { GameState } from '../src/state';

const KIND_IDS = Object.keys(KINDS) as (keyof typeof KINDS)[];
const lines = UPGRADED_MATERIALS.flatMap((material) => KIND_IDS.map((kind) => [material, kind] as const));
const tools = (material: (typeof UPGRADED_MATERIALS)[number], kind: keyof typeof KINDS) =>
  [itemDef(`${material}_${kind}`)!, ...LEVELS.map((level) => itemDef(upgradedId(material, kind, level))!)];
const rises = (values: number[]) => values.every((v, i) => !i || v > values[i - 1]);

describe('upgraded tools', () => {
  it('are there for every wooden, stone and iron tool, and can not be made', () => {
    expect(itemDef('wooden_sword_plus1')).toMatchObject({ name: 'Wooden sword +1', stack: 1, tool: { kind: 'sword', material: 'wooden', level: 1 } });
    expect(allItems().filter((i) => i.tool?.level)).toHaveLength(UPGRADED_MATERIALS.length * KIND_IDS.length * LEVELS.length);
    const made = bookRecipes({ mode: 'survival', peaceful: false, mods: { garden: true }, features: {} }).map((r) => r.output.item);
    expect(made.filter((id) => itemDef(id)?.tool?.level)).toEqual([]);
    expect(TOOL_MATERIALS.length).toBeGreaterThan(UPGRADED_MATERIALS.length);
  });

  it('do more damage, dig sooner and last longer at every level, however the numbers round', () => {
    for (const [material, kind] of lines) {
      const all = tools(material, kind);
      expect(rises(all.map((t) => t.tool!.damage))).toBe(true);
      expect(rises(all.map((t) => t.tool!.uses))).toBe(true);
      expect(rises(all.map((t) => t.tool!.speed))).toBe(true);
      // A full swing, part of one, and the quickest click.
      for (const since of [RECHARGE * 2, 0.6, 0.45, 0.35, 0]) {
        const hits = all.map((t) => swingDamage(t.tool!.damage, since, t.tool));
        expect(rises(hits), `${material} ${kind} after ${since}: ${hits}`).toBe(true);
      }
    }
  });

  it('have the asked for share more', () => {
    const [plain, one, two, three, four] = tools('iron', 'sword').map((t) => t.tool!);
    const full = (t: typeof plain) => swingDamage(t.damage, 10, t);
    expect([plain, one, two, three, four].map(full)).toEqual([7, 7.7, 8.4, 9.1, 9.8]);
    expect(swingDamage(plain.damage, 0.3)).toBe(swingDamage(plain.damage, 0.3, plain));
    const [pick, p1, p2, p3, p4] = tools('iron', 'pickaxe');
    const rate = (t: typeof pick) => digSeconds(B.stone, pick) / digSeconds(B.stone, t);
    [1.1, 1.2 * 1.15, 1.3 * 1.25, 1.4 * 1.35].forEach((want, i) => expect(rate([p1, p2, p3, p4][i])).toBeCloseTo(want, 2));
    // The wrong tool is no better for it.
    expect(digSeconds(B.stone, itemDef('iron_sword_plus4'))).toBe(digSeconds(B.stone));
    // From +2 the swing is ready sooner.
    expect([one, two, three, four].map((t) => t.haste)).toEqual([1, 1.15, 1.25, 1.35]);
    expect(swingDamage(four.damage, RECHARGE / 1.35, four)).toBe(full(four));
    expect(swingDamage(one.damage, RECHARGE / 1.35, one)).toBeLessThan(full(one));
  });

  it('are carried by Pip as the plain ones are', () => {
    expect(pipCarries('weapon', 'stone_sword_plus3')).toBe(true);
    expect(pipCarries('tool', 'wooden_hoe_plus1')).toBe(true);
    expect(pipCarries('weapon', 'wooden_hoe_plus1')).toBe(false);
  });
});

const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

describe('the chances', () => {
  it('give each level its share of the rolls, to the edge', () => {
    const e = 1e-9;
    expect([0, 0.0001 - e, 0.0001, 0.0011 - e, 0.0011, 0.0111 - e, 0.0111, 0.1111 - e, 0.1111, 0.999999].map(rareLevel))
      .toEqual([4, 4, 3, 3, 2, 2, 1, 1, undefined, undefined]);
  });

  it('come out right over a million rolls, every kind alike', () => {
    const roll = seeded(12345);
    const levels = new Map<number, number>();
    const kinds = new Map<string, number>();
    const n = 1_000_000;
    for (let i = 0; i < n; i++) {
      const item = rareDrop('iron', roll);
      if (!item) continue;
      const tool = itemDef(item)!.tool!;
      levels.set(tool.level!, (levels.get(tool.level!) ?? 0) + 1);
      kinds.set(tool.kind, (kinds.get(tool.kind) ?? 0) + 1);
    }
    for (const level of LEVELS) {
      const want = n * RARE_CHANCES[level];
      expect(Math.abs((levels.get(level) ?? 0) - want), `+${level}: ${levels.get(level)}`).toBeLessThan(4 * Math.sqrt(want));
    }
    const all = [...kinds.values()].reduce((a, b) => a + b, 0);
    expect([...kinds.keys()].sort()).toEqual([...KIND_IDS].sort());
    for (const count of kinds.values()) expect(Math.abs(count - all / 5)).toBeLessThan(4 * Math.sqrt(all / 5));
  }, 30_000);

  it('never give diamond, breezestone or lanternstone', () => {
    const roll = seeded(7);
    for (const c of CREATURES) {
      const common = [c.drop, ...(ALSO_DROPS[c.kind] ?? [])].map((d) => d.item);
      for (let i = 0; i < 50_000; i++) {
        const item = rareDrop(dropMaterial(c.kind, c.strength), () => roll() * (i % 2 ? 1 : 0.02));
        if (item) common.push(item);
      }
      expect(common.filter((id) => /diamond|breezestone|lanternstone/.test(id))).toEqual([]);
    }
  });

  it('go by how hard the enemy is', () => {
    expect(Object.fromEntries(CREATURES.map((c) => [c.kind, dropMaterial(c.kind, c.strength)])))
      .toEqual({ mossling: 'wooden', dustnip: 'wooden', glumcap: 'stone', grumblestone: 'iron' });
    expect(dropMaterial('new_brute', 6)).toBe('iron');
  });

  it('leave food or seeds from every enemy', () => {
    for (const c of CREATURES) {
      const items = [c.drop, ...(ALSO_DROPS[c.kind] ?? [])].map((d) => d.item);
      expect(items.some((id) => itemDef(id)!.food || id.endsWith('_seeds')), c.kind).toBe(true);
    }
    expect(CREATURES.find((c) => c.kind === 'glumcap')!.drop.item).toBe('glowcap');
  });
});

const UP = 41;
function arena(mode = 'survival') {
  const state = new GameState(1337);
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) state.set(x, UP - 1, z, B.stone);
  state.drainEdits();
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [0.5, UP, -100], { players: () => players, send: () => {}, broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode: mode as 'survival' });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, UP, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  const beat = (kind: string, options = {}) => {
    const e = spawnCreature(game, kind, [0.5, UP, -4] as Vec3, options)!;
    game.damageEntity(e, 1000, { player });
  };
  const lying = () => drops(game).map((e) => e.state.item as string).sort();
  return { game, player, beat, lying };
}

describe('beating an enemy', () => {
  beforeEach(() => { dice.roll = () => 0.25; });

  it('leaves its food, and no tool on an ordinary roll', () => {
    const a = arena();
    a.beat('glumcap');
    expect(a.lying()).toEqual(['glowcap', 'moonroot_seeds']);
  });

  it('now and then leaves a tool of its own material', () => {
    const a = arena();
    dice.roll = () => 0;
    a.beat('grumblestone');
    expect(a.lying()).toEqual(['apple', 'iron_pickaxe_plus4']);
  });

  it('leaves none in creative, or for those told not to', () => {
    dice.roll = () => 0;
    for (const [mode, noDrops] of [['survival', true], ['creative', false]] as const) {
      const a = arena(mode);
      a.beat('mossling', { noDrops });
      expect(a.lying()).toEqual([]);
    }
  });

  it('has a Developer button that drops one of each level, for the host', () => {
    const a = arena();
    const button = clientMessages.get('tools:drop_upgrades')!;
    expect(hostMessages.has('tools:drop_upgrades')).toBe(true);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    button(a.game, a.player, undefined);
    vi.restoreAllMocks();
    expect(a.lying()).toEqual(LEVELS.map((l) => `stone_pickaxe_plus${l}`));
  });
});
