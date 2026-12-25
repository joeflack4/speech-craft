import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgent } from '@speech-craft/effects';
import {
  B, CATALOGUE, GRUMBLESTONE, MOSSLING, catalogueFor, defaultSettings, freshVitals, validateCall,
  type ActionCall, type Agent, type PlayerView, type ServerMessage, type Stack, type TurnInput, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { dice, spawnCreature } from '../src/features/creatures';
import { pipTurn, strength } from '../src/features/pip';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, countItems } from '../src/inventory';
import { limitsFor } from '../src/limits';
import { GameState } from '../src/state';

const F = 40;
const UP = F + 1;
const NOON = 0.5;
const MIDNIGHT = 0;
beforeEach(() => { dice.roll = () => 0.25; });

function arena({ mode = 'survival', time = NOON }: { mode?: 'survival' | 'creative'; time?: number } = {}) {
  const state = new GameState(1337);
  for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) for (let y = F; y < F + 12; y++) state.set(x, y, z, y === F ? B.stone : B.air);
  state.drainEdits();
  state.setTime(time);
  const sent: ServerMessage[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, UP, -100], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true });
  const join = (name: string, pos: Vec3 = [0.5, UP, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const call = (z: number, kind = GRUMBLESTONE, x = 0.5) => {
    const e = spawnCreature(game, kind, [x, UP, z])!;
    // It stands where it is put, so that distances are what the test says.
    e.slow = 0;
    return e;
  };
  /** Holds the creatures still while time passes. */
  const hold = (seconds: number) => {
    const spots = new Map(game.entities.map((e) => [e.id, [...e.pos] as Vec3]));
    for (let i = 0; i < Math.round(seconds * 15); i++) {
      for (const e of game.entities) if (spots.has(e.id)) e.pos = [...spots.get(e.id)!];
      player.vitals.hp = player.vitals.maxHp;
      game.tick();
    }
  };
  const hits = (id?: string) => sent.flatMap((m) => (m.type === 'entity_damage' && (!id || m.id === id) ? [m.amount] : []));
  const view: PlayerView = { pos: player.pos, yaw: 0, pitch: 0, hit: null };
  const turn = (text = '') => pipTurn(game, player, buildContext(state, view, player.name), text);
  const act = (action: string, params: ActionCall['params'] = {}, text = 'attack') => {
    const ctx = turn(text);
    const bag = game.settings.mode === 'survival' ? bagOf(game, player) : undefined;
    return executeCalls(state, [{ action, params }], ctx, player.name, bag);
  };
  const attack = (target: string | null = null) => act('attack', { target }).results[0];
  const craft = (item: string, count = 1) => act('craft_item', { item, count }, 'craft').results[0];
  const give = (...stacks: Stack[]) => { const bag = bagOf(game, player); bag.fill(null); stacks.forEach((s, i) => { bag[i] = { ...s }; }); };
  const have = () => ({ ...countItems(bagOf(game, player)) });
  return { state, game, player, players, join, sent, run, hold, call, hits, view, turn, act, attack, craft, give, have };
}

describe('fighting beside the player', () => {
  it('hits for a quarter of what is held, with the night bonus in the same share, and never too little to count', () => {
    const a = arena();
    const e = a.call(-4.5);
    a.give();
    expect(strength(a.game, a.player, e)).toBe(0.5);
    a.give({ item: 'iron_sword', count: 1 });
    expect(strength(a.game, a.player, e)).toBe(7 / 4);
    a.give({ item: 'lanternstone_sword', count: 1 });
    expect(strength(a.game, a.player, e)).toBe(6 / 4);
    a.state.setTime(MIDNIGHT);
    expect(strength(a.game, a.player, e)).toBe(9 / 4);
    const c = arena({ mode: 'creative' });
    expect(strength(c.game, c.player, c.call(-4.5))).toBe(0.5);
  });

  it('joins in when the player attacks, hits about once each 1.2 seconds, and wears nothing out', () => {
    const a = arena();
    a.give({ item: 'wooden_sword', count: 1 });
    const e = a.call(-3.5);
    a.hold(3);
    expect(a.hits()).toEqual([]);
    a.game.attack(a.player, e.id);
    const used = bagOf(a.game, a.player)[0]!.used;
    a.sent.length = 0;
    a.hold(6);
    expect(a.hits(e.id).length).toBeGreaterThanOrEqual(5);
    expect(a.hits(e.id).length).toBeLessThanOrEqual(6);
    expect(new Set(a.hits())).toEqual(new Set([5 / 4]));
    expect(bagOf(a.game, a.player)[0]!.used).toBe(used);
    expect(a.sent.filter((m) => m.type === 'feature' && m.name === 'pip:strike').length).toBe(a.hits().length);
  });

  it('joins in when the player is hurt by a creature, not by a fall', () => {
    const a = arena();
    const e = a.call(-4.5);
    a.game.damagePlayer(a.player, 2, 'a long fall');
    a.hold(2);
    expect(a.hits()).toEqual([]);
    a.game.damagePlayer(a.player, 2, 'a grumblestone', e.pos);
    a.hold(2);
    expect(a.hits(e.id).length).toBeGreaterThan(0);
  });

  it('only goes for creatures within reach of the player that can be seen, and leaves off when they get away', () => {
    const a = arena();
    const far = a.call(-11.5);
    expect(a.attack(far.id)).toMatchObject({ ok: false, message: expect.stringContaining('too far') });
    a.attack();
    a.hold(3);
    expect(a.hits()).toEqual([]);
    far.pos = [0.5, UP, -8.5];
    a.hold(2);
    expect(a.hits(far.id).length).toBeGreaterThan(0);
    far.pos = [0.5, UP, -14.5];
    a.sent.length = 0;
    a.hold(3);
    expect(a.hits()).toEqual([]);
    expect(a.sent).toContainEqual({ type: 'feature', name: 'pip:aim', data: { id: 'p1', target: null } });
    // Behind a wall.
    far.pos = [0.5, UP, -6.5];
    for (let x = -10; x <= 10; x++) for (let y = UP; y < UP + 6; y++) a.state.set(x, y, -3, B.stone);
    a.hold(3);
    expect(a.hits()).toEqual([]);
  });

  it('never hurts players, friends or plants', () => {
    const a = arena();
    const bob = a.join('Bob', [2.5, UP, 0.5]);
    const friend = a.game.spawn('garden_snapjaw', [-2.5, UP, 0.5]);
    a.attack();
    a.game.attack(a.player, friend?.id ?? '');
    a.hold(4);
    expect(a.hits()).toEqual([]);
    expect(bob.vitals.hp).toBe(bob.vitals.maxHp);
    const turn = a.turn('attack Bob');
    expect(turn.candidates).toContainEqual({ id: 'foe:player:p2', refType: 'creature', label: 'Bob, a player' });
    expect(turn.pip!.act('attack', { target: 'foe:player:p2' })).toMatchObject({ ok: false, message: 'Bob is a friend! I only fight creatures' });
  });

  it('refuses kindly to hit a build, which is only on the list when fighting is spoken of', () => {
    const a = arena({ mode: 'creative' });
    a.act('build_structure', { structure: 'house', material: 'auto', size: 3, at: 'place:crosshair' }, 'build');
    const house = [...a.state.objects.values()][0];
    expect(a.turn('build a house next to it').candidates.some((c) => c.id.startsWith('foe:'))).toBe(false);
    const result = a.act('attack', { target: `foe:thing:${house.id}` }, 'attack the house').results[0];
    expect(result).toMatchObject({ ok: false, message: "I only fight creatures, so I won't hit the house" });
    expect(a.state.objects.has(house.id)).toBe(true);
  });

  it('lists close creatures in plain words, and marks the one pointed at', () => {
    const a = arena();
    const ahead = a.call(-6.5, MOSSLING);
    const aside = a.call(0.5, MOSSLING, 5.5);
    a.call(-25.5, MOSSLING);
    a.view.pitch = -0.15;
    const creatures = a.turn().candidates.filter((c) => c.refType === 'creature');
    expect(creatures).toEqual([
      { id: aside.id, refType: 'creature', label: 'a mossling, 5 blocks away', distance: 5, focused: false },
      { id: ahead.id, refType: 'creature', label: 'a mossling, 7 blocks away', distance: 7, focused: true },
    ]);
  });

  it('stops when asked until told otherwise, and keeps guard after "protect me"', () => {
    const a = arena();
    const e = a.call(-3.5);
    expect(a.attack()).toMatchObject({ ok: true, message: "I'll protect you from the grumblestone" });
    a.hold(2);
    expect(a.hits().length).toBeGreaterThan(0);
    expect(a.act('stop_fighting').results[0].ok).toBe(true);
    a.sent.length = 0;
    a.game.attack(a.player, e.id);
    const own = a.hits().length;
    a.game.damagePlayer(a.player, 1, 'a grumblestone', e.pos);
    a.hold(4);
    expect(a.hits().length).toBe(own);
    a.attack(e.id);
    a.hold(2);
    expect(a.hits().length).toBeGreaterThan(own);
    // Guarding: a new one is taken on without being asked again.
    a.attack();
    a.game.despawn(e);
    const next = a.call(-4.5, MOSSLING);
    a.hold(2);
    expect(a.hits(next.id).length).toBeGreaterThan(0);
  });

  it('stays out of it when switched off or hidden', () => {
    for (const off of [{ fights: false }, { shown: false }]) {
      const a = arena();
      const e = a.call(-3.5);
      a.game.message(a.player, 'pip:options', off);
      expect(a.attack().ok).toBe(false);
      a.game.attack(a.player, e.id);
      a.sent.length = 0;
      a.hold(3);
      expect(a.hits()).toEqual([]);
    }
  });

  it('counts a creature it finishes as beaten by the player, drops and all', () => {
    const a = arena();
    const e = a.call(-3.5, MOSSLING);
    e.hp = 0.25;
    const died = vi.spyOn(a.game, 'damageEntity');
    a.attack();
    a.hold(1);
    expect(died).toHaveBeenCalledWith(e, 0.5, { player: a.player, pip: true });
    expect(a.game.entity(e.id)).toBeUndefined();
    expect(a.game.entities.filter((x) => x.def.item).map((x) => x.state.item)).toEqual(['berries']);
    died.mockRestore();
  });

  it('is no shield: its hits neither stop a blow nor turn or shove the creature', () => {
    const a = arena();
    const e = a.call(-3.5, MOSSLING);
    const mind = e.memory.mind as { strikeAt?: number; target?: unknown };
    mind.strikeAt = 99;
    mind.target = undefined;
    a.game.damageEntity(e, 1, { player: a.player, pip: true });
    expect(mind.strikeAt).toBe(99);
    expect(mind.target).toBeUndefined();
    expect(e.push).toEqual([0, 0]);
    // Nothing of Pip is in the world to be gone for.
    a.attack();
    a.hold(1);
    expect(a.game.entities.every((x) => x.kind !== 'pip')).toBe(true);
  });

  it('helps against raiders, in creative too', () => {
    const a = arena({ mode: 'creative' });
    const raider = spawnCreature(a.game, GRUMBLESTONE, [0.5, UP, -4.5], { stays: true, noDrops: true, leavesPlayers: true })!;
    expect(a.attack().ok).toBe(true);
    a.hold(2);
    expect(a.hits(raider.id).length).toBeGreaterThan(0);
  });
});

describe('crafting from the bag', () => {
  const bench = (a: ReturnType<typeof arena>, z = 3) => a.state.set(0, UP, z, B.workbench);

  it('makes the planks and sticks on the way to a pickaxe, and the totals add up', () => {
    const a = arena();
    a.give({ item: 'log', count: 3 });
    const result = a.craft('wooden_pickaxe');
    expect(result).toMatchObject({ ok: true, message: 'I made a wooden pickaxe for your bag, making planks and sticks on the way' });
    // Two logs are 8 planks: 3 for the head, 2 for 4 sticks, of which 2 are used.
    expect(a.have()).toEqual({ log: 1, planks: 3, stick: 2, wooden_pickaxe: 1 });
  });

  it('is all or nothing, and says what is missing', () => {
    const a = arena();
    a.give({ item: 'planks', count: 3 });
    expect(a.craft('wooden_pickaxe')).toMatchObject({ ok: false, message: 'To make a wooden pickaxe I need 2 more sticks' });
    expect(a.have()).toEqual({ planks: 3 });
    expect(a.craft('stone_sword')).toMatchObject({ ok: false, message: 'To make a stone sword I need 2 more cobblestone and a workbench close by' });
    expect(a.have()).toEqual({ planks: 3 });
    a.give({ item: 'log', count: 1 });
    expect(a.craft('wooden_pickaxe').ok).toBe(false);
    expect(a.have()).toEqual({ log: 1 });
  });

  it('needs the workbench close by', () => {
    const a = arena();
    a.give({ item: 'planks', count: 8 });
    bench(a, 8);
    expect(a.craft('chest')).toMatchObject({ ok: false, message: 'To make a chest I need a workbench close by' });
    bench(a, 5);
    expect(a.craft('chest').ok).toBe(true);
    expect(a.have()).toEqual({ chest: 1 });
  });

  it('bakes at a furnace close by, with something to burn', () => {
    const a = arena();
    a.give({ item: 'raw_iron', count: 2 });
    expect(a.craft('iron', 2)).toMatchObject({ ok: false, message: expect.stringContaining('a furnace close by') });
    a.state.set(2, UP, 0, B.furnace);
    expect(a.craft('iron', 2)).toMatchObject({ ok: false, message: 'To make 2 iron I need some coal or wood to burn' });
    a.give({ item: 'raw_iron', count: 2 }, { item: 'coal', count: 3 });
    expect(a.craft('iron', 2).ok).toBe(true);
    expect(a.have()).toEqual({ iron: 2, coal: 2 });
  });

  it('makes as many as asked, in whole batches', () => {
    const a = arena();
    a.give({ item: 'log', count: 3 });
    expect(a.craft('planks', 6)).toMatchObject({ ok: true, message: 'I made 8 planks for your bag' });
    expect(a.have()).toEqual({ log: 1, planks: 8 });
  });

  it('takes "a pickaxe" to mean the best one that can be made', () => {
    const a = arena();
    bench(a);
    a.give({ item: 'cobble', count: 3 }, { item: 'planks', count: 5 }, { item: 'stick', count: 2 });
    expect(a.craft('pickaxe').ok).toBe(true);
    expect(a.have()).toEqual({ planks: 5, stone_pickaxe: 1 });
    a.give();
    expect(a.craft('pickaxe')).toMatchObject({ ok: false, message: expect.stringContaining('To make a wooden pickaxe I need 3 more planks') });
  });

  it('says a full bag is full, and that ores are dug up', () => {
    const a = arena();
    a.give(...Array.from({ length: 36 }, (_, i) => ({ item: i ? 'dirt' : 'log', count: 64 })));
    expect(a.craft('planks')).toMatchObject({ ok: false, message: 'your bag is too full' });
    expect(a.craft('diamond')).toMatchObject({ ok: false, message: expect.stringContaining('dig') });
  });

  it('offers nothing of a mod that is off', () => {
    const items = (mods: Record<string, boolean>) => {
      const spec = catalogueFor({ ...defaultSettings(), mods }).find((c) => c.id === 'craft_item')!.params.item;
      return spec.kind === 'choice' ? spec.options.map((o) => o.id) : [];
    };
    expect(items({})).not.toContain('garden_dew');
    expect(items({ garden: true })).toContain('garden_dew');
    const call = { action: 'craft_item', params: { item: 'garden_dew' } };
    expect(validateCall(call, [], catalogueFor(defaultSettings())).ok).toBe(false);
    const a = arena();
    a.give({ item: 'leaves', count: 64 });
    expect(a.craft('garden_dew').ok).toBe(false);
    expect(a.have()).toEqual({ leaves: 64 });
  });

  it('is free in creative, and hands over the block if it is one', () => {
    const a = arena({ mode: 'creative' });
    const out = a.act('craft_item', { item: 'workbench', count: 1 }, 'craft');
    expect(out).toMatchObject({ give: B.workbench, results: [{ ok: true, message: expect.stringContaining('free') }] });
    const tool = a.act('craft_item', { item: 'wooden_pickaxe', count: 1 }, 'craft');
    expect(tool.give).toBeUndefined();
    expect(tool.results[0]).toMatchObject({ ok: true, message: expect.stringContaining('free') });
  });

  it("tells Pip's helper what can't be made just now", () => {
    const a = arena();
    a.give({ item: 'log', count: 1 });
    const why = limitsFor(a.game, a.player)['craft_item.item'];
    expect(why.planks).toBeUndefined();
    expect(why.stick).toBeUndefined();
    expect(why.wooden_pickaxe).toBe('you need 2 more sticks');
    expect(why.stone_sword).toBe('you need 2 more cobblestone and a workbench close by');
    expect(why.garden_dew).toBeUndefined();
    expect(a.have()).toEqual({ log: 1 });
    a.game.changeSettings({ mode: 'creative' });
    expect(limitsFor(a.game, a.player)['craft_item.item']).toBeUndefined();
  });
});

describe('undo after what cannot be undone', () => {
  it('never reaches past crafting or fighting to an older build by mistake', () => {
    for (const deed of [(a: ReturnType<typeof arena>) => a.craft('planks'), (a: ReturnType<typeof arena>) => a.attack()]) {
      const a = arena({ mode: 'creative' });
      a.act('build_structure', { structure: 'house', material: 'auto', size: 3, at: 'place:crosshair' }, 'build');
      deed(a);
      const first = a.act('undo_last', {}, 'undo').results[0];
      expect(first).toMatchObject({ ok: false, message: expect.stringContaining("I can't undo") });
      expect(a.state.objects.size).toBe(1);
      // Asked again, it is what they want.
      expect(a.act('undo_last', {}, 'undo').results[0].ok).toBe(true);
      expect(a.state.objects.size).toBe(0);
    }
  });

  it('undoes as usual once something new was built', () => {
    const a = arena({ mode: 'creative' });
    a.attack();
    a.act('build_structure', { structure: 'well', material: 'auto', size: 1, at: 'place:crosshair' }, 'build');
    expect(a.act('undo_last', {}, 'undo').results[0].ok).toBe(true);
  });
});

describe("the helper's own words", () => {
  it('understands fighting and crafting offline', async () => {
    const a = arena({ mode: 'creative' });
    const e = a.call(-4.5, MOSSLING);
    a.act('build_structure', { structure: 'house', material: 'auto', size: 3, at: 'place:left' }, 'build');
    const agent = createAgent({ actions: CATALOGUE, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;
    const say = async (text: string) => {
      const ctx = a.turn(text);
      const input: TurnInput = { text, speaker: 'Ana', sessionId: text, history: [], context: ctx };
      return (await agent.decide!(input)).calls.map((c) => [c.action, c.params.target ?? c.params.item]);
    };
    expect(await say('attack that mossling')).toEqual([['attack', e.id]]);
    expect(await say('protect me')).toEqual([['attack', undefined]]);
    expect(await say('Pip, stop fighting')).toEqual([['stop_fighting', undefined]]);
    expect(await say('leave it alone')).toEqual([['stop_fighting', undefined]]);
    expect(await say('attack the house')).toEqual([]); // Offline, a fight is only ever with a creature.
    expect(await say('craft a stone sword')).toEqual([['craft_item', 'stone_sword']]);
    expect(await say('make me a pickaxe')).toEqual([['craft_item', 'pickaxe']]);
  });
});
