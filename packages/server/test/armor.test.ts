import { describe, expect, it } from 'vitest';
import {
  ARMOR_SLOTS, B, MOSSLING, SHIELD, SHIELD_USES, SPORE, freshVitals, type ServerMessage, type Stack, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { drops } from '../src/dropped-items';
import { wornOf } from '../src/features/armor';
import { chooseTarget, dice, spawnCreature } from '../src/features/creatures';
import { BREATH_SECONDS, HUNGER_SECONDS } from '../src/features/survival';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf } from '../src/inventory';
import { launch } from '../src/projectiles';
import { GameState } from '../src/state';

const FLOOR = 40;
const UP = FLOOR + 1;
const stand: Vec3 = [0.5, UP, 0.5];
const set = (material: string) => ARMOR_SLOTS.map((slot) => `${material}_${slot}`);
/** In front of a player who faces -z. */
const AHEAD: Vec3 = [0.5, UP, -3];
const BEHIND: Vec3 = [0.5, UP, 4];
const SIDE: Vec3 = [4, UP, 0.5];

/** A flat floor with Ana on it, facing -z, and Ben if asked. */
function arena({ mode = 'survival', friends = false, state = new GameState(1337) } = {}) {
  for (let x = -24; x <= 24; x++) for (let z = -30; z <= 24; z++) state.set(x, FLOOR, z, B.stone);
  state.drainEdits();
  state.setTime(0.5);
  dice.roll = () => 0.25;
  const got = new Map<string, ServerMessage[]>();
  const players: GamePlayer[] = [];
  const game = new Game(state, stand, {
    players: () => players,
    send: (p, m) => got.get(p.id)!.push(m),
    broadcast: (m) => { for (const p of players) got.get(p.id)!.push(m); },
    flushEdits: () => {},
  });
  game.changeSettings({ mode });
  const join = (name: string, pos: Vec3 = stand) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    got.set(player.id, []);
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const friend = friends ? join('Ben', [8.5, UP, 0.5]) : undefined;
  const bag = () => bagOf(game, player);
  const worn = () => wornOf(game, player);
  const give = (item: string, used?: number) => { expect(addItem(bag(), { item, count: 1, ...(used ? { used } : {}) })).toBeNull(); };
  const tell = (name: string, data?: unknown, who = player) => game.message(who, `armor:${name}`, data);
  /** Puts pieces straight from the bag onto the body. */
  const wear = (...items: string[]) => { for (const item of items) { give(item); tell('wear', { from: bag().findIndex((s) => s?.item === item) }); } };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  /** One blow, long enough after the last to count. Returns the harm done. */
  const blow = (amount: number, cause = 'a mossling', from?: Vec3) => {
    game.clock += 1;
    player.vitals.hp = 20;
    game.damagePlayer(player, amount, cause, from);
    return 20 - player.vitals.hp;
  };
  const block = (on = true) => tell('block', { on, slot: 0 });
  const feature = (who: GamePlayer, name: string) => got.get(who.id)!.flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data as any] : []));
  const hints = () => feature(player, 'survival:hint') as string[];
  return { state, game, players, player, friend, join, bag, worn, give, tell, wear, run, blow, block, feature, hints };
}
/** Every item in the world, wherever it is, with how worn it is. */
function everything(a: ReturnType<typeof arena>): string[] {
  const stacks: (Stack | null)[] = [...a.bag(), ...a.worn(), ...drops(a.game).map((e) => e.state as unknown as Stack)];
  return stacks.flatMap((s) => (s ? Array(s.count).fill(`${s.item}:${s.used ?? 0}`) : [])).sort();
}

describe('putting on and taking off', () => {
  it('swaps with what was worn, and takes off into the bag', () => {
    const a = arena();
    a.give('iron_helmet', 7);
    a.give('diamond_helmet');
    a.tell('wear', { from: 0 });
    a.tell('wear', { from: 1, slot: 0 });
    expect(a.worn()[0]).toEqual({ item: 'diamond_helmet', count: 1 });
    expect(a.bag()[1]).toEqual({ item: 'iron_helmet', count: 1, used: 7 });
    a.tell('off', { slot: 0, to: 1 });
    expect([a.worn()[0]!.item, a.bag()[1]!.item]).toEqual(['iron_helmet', 'diamond_helmet']);
    a.tell('off', { slot: 0, to: 20 });
    expect([a.worn()[0], a.bag()[20]!.item, a.bag()[20]!.used]).toEqual([null, 'iron_helmet', 7]);
    a.tell('wear', { from: 20 });
    // Asked onto something else, it goes to the first free slot.
    a.give('dirt');
    a.tell('off', { slot: 0, to: 0 });
    expect([a.bag()[0]!.item, a.bag()[2]!.item]).toEqual(['dirt', 'iron_helmet']);
  });

  it('refuses the wrong thing, the wrong place, nonsense and a full bag', () => {
    const a = arena();
    a.give('dirt');
    a.give(SHIELD);
    a.give('iron_boots');
    const before = everything(a);
    for (const data of [{ from: 0 }, { from: 1 }, { from: 2, slot: 0 }, { from: -1 }, { from: 99 }, { from: '2' }, { from: 1.5 }, {}, null, 'x']) a.tell('wear', data);
    for (const data of [{ slot: 3 }, { slot: -1 }, { slot: 4 }, { slot: 'x' }, null]) a.tell('off', data);
    expect(a.worn().every((s) => !s)).toBe(true);
    expect(everything(a)).toEqual(before);
    a.tell('wear', { from: 2 });
    for (let i = 0; i < a.bag().length; i++) a.bag()[i] ??= { item: 'dirt', count: 64 };
    a.tell('off', { slot: 3 });
    expect(a.worn()[3]!.item).toBe('iron_boots');
    expect(a.hints()).toContain('Your bag is too full.');
  });

  it('never copies or loses anything, however things are moved', () => {
    const a = arena();
    const pieces = [...set('cloth'), ...set('iron'), 'diamond_boots', 'diamond_helmet', SHIELD];
    pieces.forEach((id, i) => a.give(id, i + 1));
    a.give('dirt');
    const before = everything(a);
    // The same every run.
    let seed = 7;
    const pick = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let i = 0; i < 4000; i++) {
      const kind = pick(5);
      if (kind === 0) a.tell('wear', { from: pick(40) - 2 });
      else if (kind === 1) a.tell('wear', { from: pick(14), slot: pick(5) });
      else if (kind === 2) a.tell('off', { slot: pick(5), to: pick(38) - 1 });
      else if (kind === 3) a.tell('off', { slot: pick(4) });
      else a.game.message(a.player, 'survival:move', { from: { area: 'bag', index: pick(36) }, to: { area: 'bag', index: pick(36) } });
    }
    expect(everything(a)).toEqual(before);
    for (const [i, s] of a.worn().entries()) if (s) expect(s.item.endsWith(ARMOR_SLOTS[i])).toBe(true);
  });

  it('is saved with the player and comes back', () => {
    const a = arena();
    a.wear('iron_chest', 'cloth_boots');
    a.worn()[1]!.used = 12;
    const extra = JSON.parse(JSON.stringify(a.state.collectExtra!()));
    const state = new GameState(1337);
    state.extra = extra;
    const b = arena({ state });
    expect(b.worn()).toEqual([null, { item: 'iron_chest', count: 1, used: 12 }, null, { item: 'cloth_boots', count: 1 }]);
    b.run(0.2);
    expect(b.feature(b.player, 'armor:worn').at(-1)).toEqual(b.worn());
  });
});

describe('what it takes off each kind of harm', () => {
  it('lowers a creature, a spore and the like, but not falls, water or hunger', () => {
    const a = arena();
    expect(a.blow(6)).toBe(6);
    a.wear(...set('diamond'));
    expect(a.blow(6)).toBeCloseTo(1.8, 1);
    expect(a.blow(1)).toBe(1);
    expect(a.blow(40, 'a test puff', AHEAD)).toBeCloseTo(12, 0);
    for (const cause of ['a long fall', 'drowning', 'an empty tummy']) expect(a.blow(6, cause)).toBe(6);
    expect(a.worn().map((s) => s!.used)).toEqual([3, 3, 3, 3]);
  });

  it('lowers the real blows of a creature and of its spores', () => {
    const hurt = (armor: string[], harm: (a: ReturnType<typeof arena>) => void) => {
      const a = arena();
      a.wear(...armor);
      harm(a);
      for (let i = 0; i < 90 && a.player.vitals.hp === 20; i++) a.game.tick();
      return 20 - a.player.vitals.hp;
    };
    const mossling = (a: ReturnType<typeof arena>) => { spawnCreature(a.game, MOSSLING, [0.5, UP, -1], { noDrops: true }); };
    const spore = (a: ReturnType<typeof arena>) => { launch(a.game, SPORE, [0.5, UP + 1, -4], [0, 0, 11], { damage: 3, by: { cause: 'a glumcap' }, hurtsPlayers: true }); };
    for (const harm of [mossling, spore]) {
      expect(hurt([], harm)).toBe(3);
      expect(hurt(set('iron'), harm)).toBe(1.5);
    }
  });

  it('leaves falls, drowning and hunger alone when they really happen', () => {
    const a = arena();
    a.wear(...set('diamond'));
    const fall = () => {
      a.player.vitals.hp = 20;
      a.game.clock += 1;
      for (const y of [UP + 4, UP + 8, UP + 9, UP]) { a.player.pos = [0.5, y, 0.5]; a.run(0.2); }
      return 20 - a.player.vitals.hp;
    };
    a.run(3);
    expect(fall()).toBe(6);
    a.player.vitals.hp = 20;
    a.state.set(0, UP + 1, 0, B.water);
    a.run(BREATH_SECONDS + 1.6);
    expect(a.player.vitals.hp).toBe(18);
    a.state.set(0, UP + 1, 0, B.air);
    a.run(1);
    a.player.vitals.hp = 20;
    a.player.vitals.hunger = 0.001;
    a.run(Math.min(8, HUNGER_SECONDS));
    expect(20 - a.player.vitals.hp).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(a.player.vitals.hp)).toBe(true);
    expect(a.worn().every((s) => !s!.used)).toBe(true);
  });

  it('softens falls with breezestone', () => {
    const a = arena();
    a.wear(...set('breezestone'));
    a.run(3);
    for (const y of [UP + 4, UP + 8, UP + 9, UP]) { a.player.pos = [0.5, y, 0.5]; a.run(0.2); }
    expect(20 - a.player.vitals.hp).toBe(3);
  });

  it('keeps creatures from noticing a lanternstone wearer as far away', () => {
    const a = arena();
    a.player.pos = [0.5, UP, 0.5];
    const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -12])!;
    expect(chooseTarget(a.game, e)?.player).toBe(a.player);
    a.wear(...set('lanternstone'));
    delete e.memory.mind;
    expect(chooseTarget(a.game, e)).toBeUndefined();
    e.pos = [0.5, UP, -8];
    expect(chooseTarget(a.game, e)?.player).toBe(a.player);
  });
});

describe('the shield', () => {
  const holding = () => { const a = arena(); a.give(SHIELD); return a; };

  it('stops most of what comes from the front, and nothing from elsewhere', () => {
    const a = holding();
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(8);
    a.block();
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(2);
    expect(a.blow(8, 'a mossling', [3, UP, -3])).toBe(2);
    for (const from of [BEHIND, SIDE, stand]) expect(a.blow(8, 'a mossling', from)).toBe(8);
    expect(a.blow(8, 'a long fall')).toBe(8);
    a.player.yaw = Math.PI;
    expect(a.blow(8, 'a mossling', BEHIND)).toBe(2);
    expect(a.bag()[0]!.used).toBe(3);
    a.block(false);
    expect(a.blow(8, 'a mossling', BEHIND)).toBe(8);
  });

  it('adds to armor, but half a heart still gets through', () => {
    const a = holding();
    a.wear(...set('diamond'));
    a.block();
    expect(a.blow(3, 'a mossling', AHEAD)).toBe(1);
  });

  it('only works while the server sees it in your hand', () => {
    const a = arena();
    a.block();
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(8);
    a.give('dirt');
    a.give(SHIELD);
    a.block();
    a.tell('block', { on: true, slot: 1 });
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(8);
    a.game.message(a.player, 'survival:select', { slot: 1 });
    a.tell('block', { on: true, slot: 1 });
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(2);
    a.game.message(a.player, 'survival:select', { slot: 0 });
    a.run(0.1);
    a.game.message(a.player, 'survival:select', { slot: 1 });
    expect(a.blow(8, 'a mossling', AHEAD), 'put away lowers it').toBe(8);
  });

  it('pushes a creature back when raised just in time', () => {
    const a = holding();
    const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -1])!;
    const hit = () => { e.push = [0, 0]; a.blow(3, 'a mossling', [...e.pos]); return e.push[1]; };
    a.block();
    expect(a.hints()).toEqual([]);
    // blow() moves the clock on a second, so this one is too late.
    expect(hit()).toBe(0);
    a.block(false);
    a.game.clock += 2;
    a.block();
    a.game.clock -= 0.8;
    expect(hit()).toBeLessThan(0);
    // Flicking it up and down doesn't count.
    a.block(false);
    a.block();
    a.game.clock -= 0.8;
    expect(hit()).toBe(0);
  });

  it('wears out and breaks, with a warning first', () => {
    const a = arena();
    a.give(SHIELD, SHIELD_USES - Math.ceil(SHIELD_USES / 10) - 1);
    a.block();
    a.blow(4, 'a mossling', AHEAD);
    expect(a.hints()).toContain('Your shield will break soon!');
    a.bag()[0]!.used = SHIELD_USES - 1;
    a.blow(4, 'a mossling', AHEAD);
    expect([a.bag()[0], a.hints().at(-1)]).toEqual([null, 'Your shield broke!']);
    expect(a.blow(8, 'a mossling', AHEAD)).toBe(8);
  });
});

describe('wear', () => {
  it('breaks a piece when used up, after a warning, and not with wear off', () => {
    const a = arena();
    a.wear('cloth_helmet');
    a.worn()[0]!.used = 35;
    a.blow(3);
    expect(a.hints()).toEqual(['Your cloth cap will break soon!']);
    a.worn()[0]!.used = 39;
    a.game.changeSettings({ features: { tools: { wear: false } } });
    a.blow(3);
    expect(a.worn()[0]!.used).toBe(39);
    a.game.changeSettings({ features: { tools: { wear: true } } });
    a.blow(3);
    expect([a.worn()[0], a.hints().at(-1)]).toEqual([null, 'Your cloth cap broke!']);
  });
});

describe('running out of hearts', () => {
  const die = (keepBag: boolean) => {
    const a = arena();
    a.game.changeSettings({ features: { survival: { keepBag } } });
    a.give('dirt');
    a.wear(...set('iron'));
    a.worn()[0]!.used = 5;
    const before = everything(a);
    a.blow(100);
    expect(a.player.vitals.dead).toBe(true);
    expect(everything(a)).toEqual(before.map((s) => (s.startsWith('iron_') ? s.replace(/\d+$/, (n) => String(Number(n) + 1)) : s)));
    return a;
  };

  it('keeps what is worn when the world keeps bags', () => {
    const a = die(true);
    expect(a.worn().map((s) => s?.item)).toEqual(set('iron'));
    expect(drops(a.game)).toEqual([]);
  });

  it('drops what is worn with the bag when it does not', () => {
    const a = die(false);
    expect(a.worn().every((s) => !s)).toBe(true);
    expect(drops(a.game).map((e) => [e.state.item, e.state.owner])).toContainEqual(['iron_helmet', 'ana']);
    expect(drops(a.game)).toHaveLength(5);
  });
});

describe('friends and creative', () => {
  it('shows others what is worn and when the shield is up', () => {
    const a = arena({ friends: true });
    a.give(SHIELD);
    a.wear('iron_helmet');
    a.block();
    const look = () => a.feature(a.friend!, 'armor:look').at(-1);
    expect(look()).toEqual({ id: 'p1', worn: ['iron_helmet', '', '', ''], up: true });
    const late = a.join('Cam');
    expect(a.feature(late, 'armor:look')).toContainEqual(look());
    a.block(false);
    a.tell('off', { slot: 0 });
    expect(look()).toEqual({ id: 'p1', worn: ['', '', '', ''], up: false });
    // What Ben wears is his own.
    a.run(0.1);
    expect(wornOf(a.game, a.friend!).every((s) => !s)).toBe(true);
    expect(a.feature(a.friend!, 'armor:worn').at(-1)).toEqual([null, null, null, null]);
  });

  it('does nothing in creative, and keeps what was worn for survival', () => {
    const a = arena({ friends: true });
    a.wear(...set('diamond'));
    a.give(SHIELD);
    a.game.changeSettings({ mode: 'creative' });
    a.run(0.2);
    expect(a.feature(a.friend!, 'armor:look').at(-1).worn).toEqual(['', '', '', '']);
    a.block();
    expect(a.blow(6, 'a mossling', AHEAD)).toBe(6);
    a.tell('off', { slot: 0 });
    expect(a.worn().map((s) => s?.item)).toEqual(set('diamond'));
    expect(a.worn().every((s) => !s!.used)).toBe(true);
    a.game.changeSettings({ mode: 'survival' });
    expect(a.blow(6)).toBeCloseTo(1.8, 1);
  });
});
