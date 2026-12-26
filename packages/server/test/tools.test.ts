import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARROW, B, BOW_USES, TEST_CREATURE, freshVitals, itemDef, shapeId, toggled, type ServerMessage, type Stack, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { farmDice } from '../src/features/farming';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { MAX_PROJECTILES, launch } from '../src/projectiles';
import { GameState } from '../src/state';

let now = 1_000_000;
// No seeds or saplings turn up by chance while digging here.
beforeEach(() => { vi.spyOn(Date, 'now').mockImplementation(() => now); farmDice.roll = () => 0.99; });
afterEach(() => { vi.restoreAllMocks(); });

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];

/** A flat floor with Ana on it, looking north (-z), and optionally Ben beside her. */
function arena(mode: 'survival' | 'creative' = 'survival', friends = 1) {
  const state = new GameState(1337);
  for (let x = -20; x <= 20; x++) for (let z = -30; z <= 10; z++) state.set(x, FLOOR, z, B.grass);
  state.drainEdits();
  const got = new Map<string, ServerMessage[]>();
  const players: GamePlayer[] = [];
  const game = new Game(state, stand, {
    players: () => players,
    send: (p, m) => got.get(p.id)!.push(m),
    broadcast: (m) => { for (const p of players) got.get(p.id)!.push(m); },
    flushEdits: () => {},
  });
  game.changeSettings({ mode });
  const join = (name: string) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    got.set(player.id, []);
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  for (let i = 1; i < friends; i++) join(`Ben${i}`).pos = [8.5, FLOOR + 1, 0.5];
  const bag = () => bagOf(game, player);
  const give = (item: string, count = 1) => { expect(addItem(bag(), { item, count })).toBeNull(); };
  const have = () => ({ ...countItems(bag()) });
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const tell = (name: string, data?: unknown, who = player) => game.message(who, name, data);
  /** Draws for `held` seconds and lets go. */
  const shoot = (pitch = 0, held = 1.2, yaw = 0) => {
    tell('tools:draw');
    now += held * 1000;
    tell('tools:shoot', { yaw, pitch });
  };
  const arrows = () => game.entities.filter((e) => e.kind === ARROW);
  /** A creature that stands still to be shot at. */
  const target = (pos: Vec3) => {
    const e = game.spawn(TEST_CREATURE, pos, { maxHp: 100 })!;
    game.changeSettings({ features: { 'test-creature': { chase: false } } });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    return e;
  };
  const feature = (who: GamePlayer, name: string) => got.get(who.id)!.flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data as any] : []));
  return { state, game, players, player, bag, give, have, run, tell, shoot, arrows, target, join, feature };
}

describe('swinging', () => {
  const hit = (a: ReturnType<typeof arena>, e: ReturnType<ReturnType<typeof arena>['target']>) => {
    const before = e.hp;
    a.game.attack(a.player, e.id);
    return before - e.hp;
  };

  it('does full damage when recharged and less when quicker, the same for every weapon', () => {
    for (const [item, full, quick] of [['diamond_sword', 8, 4.5], ['wooden_axe', 4, 2], ['', 2, 1]] as const) {
      const a = arena();
      if (item) a.give(item);
      const e = a.target([0.5, FLOOR + 1, -2]);
      e.faction = 'friendly';
      const again = () => { e.pos = [0.5, FLOOR + 1, -2]; return hit(a, e); };
      expect(again()).toBe(full);
      a.run(0.4);
      expect(again()).toBe(quick);
      a.run(1);
      expect(again()).toBe(full);
    }
  });

  it('adds to a glowing sword against hostile creatures at night only', () => {
    const a = arena();
    a.give('lanternstone_sword');
    const e = a.target([0.5, FLOOR + 1, -2]);
    const strike = () => { a.run(1); e.pos = [0.5, FLOOR + 1, -2]; return hit(a, e); };
    a.state.setTime(0.5);
    expect(strike()).toBe(6);
    a.state.setTime(0);
    expect(e.faction).toBe('hostile');
    expect(strike()).toBe(9);
    e.faction = 'friendly';
    expect(strike()).toBe(6);
  });

  it('takes two times as many blows to a monster with a tool, and three times with a hand or anything else', () => {
    for (const [item, damage] of [['wooden_sword', 5], ['wooden_axe', 2], ['wooden_shovel', 1.5], ['dirt', 0.67], ['bow', 0.67], ['', 0.67]] as const) {
      const a = arena();
      if (item) a.give(item);
      const e = a.target([0.5, FLOOR + 1, -2]);
      expect(e.faction).toBe('hostile');
      expect(hit(a, e), item || 'a hand').toBeCloseTo(damage);
    }
  });

  it('leaves creative as it was', () => {
    const a = arena('creative');
    const e = a.target([0.5, FLOOR + 1, -2]);
    expect(hit(a, e)).toBe(2);
    a.run(0.4);
    e.pos = [0.5, FLOOR + 1, -2];
    expect(hit(a, e)).toBe(2);
  });
});

describe('the bow', () => {
  it('uses an arrow and the bow, and only with both in hand', () => {
    const a = arena();
    a.shoot();
    a.give('bow');
    a.shoot();
    expect(a.arrows()).toHaveLength(0);
    a.give('arrow', 3);
    a.shoot(0, 0.05);
    a.tell('tools:shoot', { yaw: 0, pitch: 0 });
    expect(a.arrows(), 'not drawn').toHaveLength(0);
    a.tell('tools:draw');
    a.tell('survival:select', { slot: 1 });
    now += 2000;
    a.tell('tools:shoot', { yaw: 0, pitch: 0 });
    expect(a.arrows(), 'put away').toHaveLength(0);
    a.tell('survival:select', { slot: 0 });
    a.tell('tools:draw');
    now += 2000;
    a.tell('tools:shoot', { yaw: 'north', pitch: Number.NaN });
    expect(a.arrows()).toHaveLength(0);
    a.shoot();
    expect(a.arrows()).toHaveLength(1);
    expect(a.have()).toEqual({ bow: 1, arrow: 2 });
    expect(a.bag()[0]!.used).toBe(1);
  });

  it('flies in an arc and hurts what it hits, pushing it back', () => {
    const a = arena();
    a.give('bow');
    a.give('arrow', 2);
    const e = a.target([0.5, FLOOR + 1, -10]);
    a.shoot(-0.02);
    a.run(1);
    expect(e.hp).toBe(92);
    expect(e.pos[2]).toBeLessThan(-10);
    expect(a.arrows()).toHaveLength(0);
    a.shoot(0, 0.3);
    const [arrow] = a.arrows();
    a.run(0.4);
    expect(arrow.pos[1]).toBeLessThan(FLOOR + 2.4);
  });

  it('cannot skip over thin targets or walls, however fast', () => {
    const a = arena();
    const e = a.target([0.5, FLOOR + 1, -10]);
    const fire = (speed = 600) => launch(a.game, ARROW, [0.5, FLOOR + 1.5, 0.5], [0, 0, -speed], { damage: 3 })!;
    fire();
    a.run(0.2);
    expect(e.hp).toBe(97);
    a.state.set(0, FLOOR + 1, -5, B.glass);
    const stuck = fire();
    a.run(0.2);
    expect(e.hp).toBe(97);
    expect(stuck.state.stuck).toBe(true);
    expect(stuck.pos[2]).toBeGreaterThan(-4);
    expect(stuck.pos[2]).toBeLessThan(-3.9);
  });

  it('goes by the shape of a block, so an open door and a flower let it by', () => {
    const a = arena();
    const reaches = (block: number) => {
      a.state.set(0, FLOOR + 1, -5, block);
      const arrow = launch(a.game, ARROW, [0.5, FLOOR + 1.7, 0.5], [0, 0, -30], { damage: 1 })!;
      a.run(0.3);
      a.game.despawn(arrow);
      return arrow.pos[2] < -6;
    };
    expect(reaches(shapeId('door', 0, 0))).toBe(false);
    expect(reaches(toggled(shapeId('door', 0, 0)))).toBe(true);
    expect(reaches(B.flower)).toBe(true);
    expect(reaches(B.water)).toBe(true);
    expect(reaches(B.stone_slab)).toBe(true);
    expect(reaches(shapeId('stone_slab', 0, 1))).toBe(false);
  });

  it('passes through friends, unless a shot is made to hurt players', () => {
    const a = arena('survival', 2);
    const ben = a.players[1];
    ben.pos = [0.5, FLOOR + 1, -5];
    a.give('bow');
    a.give('arrow');
    const e = a.target([0.5, FLOOR + 1, -9]);
    a.shoot(-0.04);
    a.run(1);
    expect(ben.vitals.hp).toBe(20);
    expect(e.hp).toBe(92);
    launch(a.game, ARROW, [0.5, FLOOR + 1.5, 0.5], [0, 0, -30], { damage: 3, hurtsPlayers: true, by: { player: a.player } });
    a.run(0.5);
    expect([a.player.vitals.hp, ben.vitals.hp]).toEqual([20, 17]);
  });

  it('can be picked up after a miss, falls if its block goes, and vanishes in time', () => {
    const a = arena();
    a.give('bow');
    a.give('arrow');
    a.state.set(0, FLOOR + 2, -4, B.stone);
    a.shoot();
    a.run(2);
    expect(a.have().arrow).toBeUndefined();
    const [arrow] = a.arrows();
    expect(arrow.state.stuck).toBe(true);
    a.state.set(0, FLOOR + 2, -4, B.air);
    a.run(2);
    expect(arrow.state.stuck).toBe(true);
    expect(arrow.pos[1]).toBeCloseTo(FLOOR + 1, 1);
    a.player.pos = [arrow.pos[0], FLOOR + 1, arrow.pos[2]];
    a.run(0.2);
    expect(a.have().arrow).toBe(1);
    expect(a.arrows()).toHaveLength(0);
    a.player.pos = [...stand];
    a.shoot(-1.2);
    a.run(30);
    a.player.pos = [15, FLOOR + 1, 0.5];
    a.run(35);
    expect(a.arrows()).toHaveLength(0);
  });

  it('keeps flying far from players, can not be hit, and is limited in number', () => {
    const a = arena();
    for (let i = 0; i < MAX_PROJECTILES + 5; i++) launch(a.game, ARROW, [0.5, 60, -100 - i], [0, 20, 0], { damage: 1 });
    expect(a.arrows()).toHaveLength(MAX_PROJECTILES);
    const [first] = a.arrows();
    a.game.damageEntity(first, 99);
    expect(first.hp).toBe(1);
    a.run(11);
    expect(a.arrows()).toHaveLength(0);
  });
});

describe('wear', () => {
  const at: Vec3 = [2, FLOOR + 1, 0];
  function dig(a: ReturnType<typeof arena>, block = B.stone) {
    a.state.set(...at, block);
    a.tell('survival:dig', { block: at, slot: 0 });
    now += 20_000;
    return a.game.edit(a.player, [...at, B.air]);
  }
  const hints = (a: ReturnType<typeof arena>) => a.feature(a.player, 'survival:hint');

  it('warns before a tool breaks', () => {
    const a = arena();
    a.give('wooden_pickaxe');
    a.bag()[0]!.used = 53;
    dig(a);
    expect(hints(a)).toEqual(['Your wooden pickaxe is nearly worn out!']);
    a.bag()[0]!.used = 59;
    dig(a);
    expect(a.bag().some((s: Stack | null) => s?.item === 'wooden_pickaxe')).toBe(false);
    expect(hints(a).at(-1)).toBe('Your wooden pickaxe broke!');
  });

  it('can be switched off for the whole world', () => {
    const a = arena();
    a.game.changeSettings({ features: { tools: { wear: false } } });
    a.give('wooden_pickaxe');
    a.give('bow');
    a.give('arrow');
    a.bag()[0]!.used = 59;
    dig(a);
    const e = a.target([0.5, FLOOR + 1, -2]);
    a.game.attack(a.player, e.id);
    a.tell('survival:select', { slot: 1 });
    a.shoot();
    expect([a.bag()[0]!.used, a.bag()[1]!.used]).toEqual([59, undefined]);
  });

  it('takes a use from a bow for a shot, not for digging or hitting with it', () => {
    const a = arena();
    a.give('bow');
    dig(a, B.dirt);
    const e = a.target([0.5, FLOOR + 1, -2]);
    a.game.attack(a.player, e.id);
    expect(a.bag()[0]!.used).toBeUndefined();
    a.bag()[0]!.used = BOW_USES - 1;
    addItem(a.bag(), { item: 'arrow', count: 1 });
    a.shoot();
    expect(a.bag()[0]).toBeNull();
    expect(a.arrows()).toHaveLength(1);
  });

  it('gives leaves whole to shears, and more ore to a glowing pickaxe', () => {
    const a = arena();
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    a.give('shears');
    dig(a, B.leaves);
    expect(a.have()).toEqual({ shears: 1, leaves: 1 });
    a.bag().fill(null);
    a.give('lanternstone_pickaxe');
    dig(a, B.coal_ore);
    expect(a.have().coal).toBe(2);
  });
});

describe('what others see', () => {
  it('tells them what is in your hand, from the server\'s bag, and only when it changes', () => {
    const a = arena('survival', 2);
    const ben = a.players[1];
    a.give('iron_sword');
    a.run(1);
    expect(a.feature(ben, 'tools:held')).toEqual([{ id: 'p1', item: 'iron_sword', act: '' }]);
    expect(a.feature(a.player, 'tools:held')).toEqual([]);
    a.tell('tools:show', { block: B.brick });
    a.tell('tools:held', { item: 'diamond_sword' });
    a.tell('tools:draw');
    a.run(0.2);
    expect(a.feature(ben, 'tools:held'), 'the client is not believed').toHaveLength(1);
    a.tell('tools:act', { act: 'dig' });
    a.run(0.2);
    expect(a.feature(ben, 'tools:held').at(-1)).toEqual({ id: 'p1', item: 'iron_sword', act: 'dig' });
    const cat = a.join('Cat');
    expect(a.feature(cat, 'tools:held')).toEqual([{ id: 'p1', item: 'iron_sword', act: 'dig' }]);
    a.tell('survival:select', { slot: 4 });
    a.run(0.1);
    expect(a.feature(ben, 'tools:held').at(-1).item).toBe('');
  });

  it('shows a swing and the drawing of a bow', () => {
    const a = arena('survival', 2);
    const ben = a.players[1];
    a.give('bow');
    a.give('arrow');
    a.tell('tools:draw');
    a.run(0.1);
    expect(a.feature(ben, 'tools:held').at(-1)).toEqual({ id: 'p1', item: 'bow', act: 'draw' });
    now += 1000;
    a.tell('tools:shoot', { yaw: 0, pitch: 0 });
    a.run(0.1);
    expect(a.feature(ben, 'tools:held').at(-1).act).toBe('');
    const e = a.target([0.5, FLOOR + 1, -2]);
    a.game.attack(a.player, e.id);
    expect(a.feature(ben, 'tools:swing')).toEqual([{ id: 'p1' }]);
  });

  it('shows the held block in creative, if it is a real one', () => {
    const a = arena('creative', 2);
    const ben = a.players[1];
    a.tell('tools:show', { block: 9999 });
    a.tell('tools:show', { block: shapeId('door', 2, 0) });
    a.run(0.1);
    expect(a.feature(ben, 'tools:held')).toEqual([{ id: 'p1', item: 'door', act: '' }]);
    expect(itemDef('door')).toBeDefined();
    a.tell('tools:draw');
    a.tell('tools:shoot', { yaw: 0, pitch: 0 });
    expect(a.arrows()).toHaveLength(0);
  });
});
