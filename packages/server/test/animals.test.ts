import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgent, RulesDecider } from '@speech-craft/effects';
import {
  ANIMALS, ANIMAL_LIMITS, ANIMAL_TIMES, ARROW, B, BUTTERBUN, CATALOGUE, FLUFFKIN, MOSSLING, NUZZLET, TUMBLET, animal, catalogueFor, defaultSettings,
  craftRecipes, freshVitals, itemDef, shapeId, validateCall, type PlayerView, type ServerMessage, type TurnInput, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { loadModeration } from '../src/agent';
import { StubAgent } from '../src/agent/stub-agent';
import { buildContext } from '../src/context';
import { drops } from '../src/dropped-items';
import { executeCalls } from '../src/executor';
import { animalDice, meadow, penned, spawnAnimal, useNameCheck } from '../src/features/animals';
import { chooseTarget, spawnCreature } from '../src/features/creatures';
import { pipTurn } from '../src/features/pip';
import { Game, type Entity, type GamePlayer } from '../src/game';
import { bagOf, countItems } from '../src/inventory';
import { launch } from '../src/projectiles';
import { recipeAnswer } from '../src/recipe-help';
import { GameState } from '../src/state';

const F = 40;
const UP = F + 1;
const NOON = 0.5;
const MIDNIGHT = 0;

useNameCheck(await loadModeration());
/** The same numbers every time, spread out like chance. */
let seed = 1;
beforeEach(() => {
  seed = 1;
  animalDice.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
});

interface Options { mode?: 'survival' | 'creative'; on?: boolean; time?: number; state?: GameState; half?: number }
/** A flat meadow in the sky that counts as land, not as something built. */
const flatten = (state: GameState, half: number) => {
  for (let x = -half; x <= half; x++) for (let z = -half; z <= half; z++) for (let y = F - 3; y < F + 6; y++) state.set(x, y, z, y === F ? B.grass : y < F ? B.stone : B.air);
  return state;
};
const flatState = (half: number) => flatten(new GameState(1337, 2), half);

function arena({ mode = 'survival', on = false, time = NOON, state, half = 24 }: Options = {}) {
  const built = !!state;
  state ??= new GameState(1337);
  if (!built) flatten(state, half);
  state.drainEdits();
  state.setTime(time);
  vi.spyOn(state.world, 'placed').mockReturnValue(false);
  const sent: ServerMessage[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, UP, 0.5], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on } } });
  const join = (name: string, pos: Vec3 = [0.5, UP, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds * 15); i++) { game.tick(); each?.(); } };
  /** Time for timers, a second at a go, with nobody near enough for anything to move. */
  const later = (seconds: number) => {
    const spots = players.map((p) => p.pos);
    for (const p of players) p.pos = [500, UP, 500];
    for (let i = 0; i < seconds; i++) game.tick(1);
    players.forEach((p, i) => { p.pos = spots[i]; });
  };
  const animals = () => game.entities.filter((e) => animal(e.kind));
  const call = (kind: string, pos: Vec3, options = {}) => spawnAnimal(game, kind, pos, options)!;
  /** Fills the hand: the first slot of the bag in survival, the picked block in creative. */
  const hold = (item: string | null, count = 10, who = player) => {
    if (game.settings.mode === 'creative') return game.message(who, 'animals:hold', { block: item === null ? 0 : (B as Record<string, number>)[item] });
    bagOf(game, who)[0] = item === null ? null : { item, count };
    game.message(who, 'survival:select', { slot: 0 });
  };
  const use = (e: Entity, who = player) => {
    who.pos = [e.pos[0], e.pos[1], e.pos[2] + 1.5];
    game.interact(who, { id: e.id });
  };
  const have = (who = player) => ({ ...countItems(bagOf(game, who)) });
  const hints = () => sent.flatMap((m) => (m.type === 'feature' && m.name === 'survival:hint' ? [m.data as string] : []));
  const menus = () => sent.flatMap((m) => (m.type === 'feature' && m.name === 'animals:menu' ? [m.data as { id: string }] : []));
  const tame = (e: Entity, who = player) => {
    hold('berries', 10, who);
    for (let i = 0; i < 3; i++) { e.age += 1; use(e, who); }
    hold(null, 0, who);
  };
  return { state, game, player, players, join, sent, run, later, animals, call, hold, use, have, hints, menus, tame };
}
type Arena = ReturnType<typeof arena>;
const gap = (e: Entity, p: { pos: Vec3 }) => Math.hypot(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]);
const AWAY: Vec3 = [-20, UP, -20];

/** A ring of fence from `a` to `b`, with a closed gate in the middle of the side nearest +z. */
function pen(a: Arena, from: number, to: number) {
  for (let i = from; i <= to; i++) for (const [x, z] of [[i, from], [i, to], [from, i], [to, i]]) a.state.set(x, UP, z, B.fence);
  const gate: Vec3 = [Math.floor((from + to) / 2), UP, to];
  a.state.set(...gate, shapeId('gate', 0));
  return { gate, open: () => a.state.set(...gate, shapeId('gate', 0, 0, 1)) };
}
const inside = (e: Entity, from: number, to: number) => e.pos[0] > from && e.pos[0] < to + 1 && e.pos[2] > from && e.pos[2] < to + 1;

describe('the animals', () => {
  it.each(ANIMALS.map((a) => [a.name, a] as const))('%s: comes for each of its foods and eats it', (_name, a) => {
    for (const food of a.foods) {
      const w = arena();
      const e = w.call(a.kind, [0.5, UP, -7.5]);
      w.hold(food);
      w.run(8);
      expect(gap(e, w.player), food).toBeLessThan(3);
      w.use(e);
      expect(w.have()[food], food).toBe(9);
      expect(e.state.fed).toBe(true);
    }
  });

  it('does not come for food it does not like', () => {
    const w = arena();
    const e = w.call(FLUFFKIN, [0.5, UP, -8.5]);
    animalDice.roll = () => 0.1;
    w.hold('berries');
    w.run(5);
    expect(gap(e, w.player)).toBeGreaterThan(8);
  });

  it('gives wool, milk and eggs without being hurt, once until it is ready again', () => {
    const w = arena();
    for (const [kind, item, count] of [[FLUFFKIN, 'wool_white', 2], [BUTTERBUN, 'milk', 1], [TUMBLET, 'egg', 1]] as const) {
      const e = w.call(kind, [0.5, UP, -3.5]);
      w.hold(null);
      w.use(e);
      w.use(e);
      expect(w.have()[item], item).toBe(count);
      expect(e.state.ready).toBe(false);
      w.later(ANIMAL_TIMES.give + 1);
      w.use(e);
      expect(w.have()[item], item).toBe(count * 2);
      w.game.despawn(e);
    }
  });

  it('two players at once get one lot between them, and a full bag leaves it on the ground', () => {
    const w = arena();
    const bo = w.join('Bo');
    const e = w.call(FLUFFKIN, [0.5, UP, -3.5]);
    w.use(e);
    w.use(e, bo);
    expect([w.have().wool_white, w.have(bo).wool_white]).toEqual([2, undefined]);
    w.later(ANIMAL_TIMES.give + 1);
    bagOf(w.game, bo).fill({ item: 'dirt', count: 64 });
    w.use(e, bo);
    expect(drops(w.game).map((d) => [d.state.item, d.state.count])).toEqual([['wool_white', 2]]);
  });

  it('creative has food in the hand for every animal, and uses none up', () => {
    const w = arena({ mode: 'creative' });
    const food: Record<string, string> = { [FLUFFKIN]: 'flower', [BUTTERBUN]: 'leaves', [TUMBLET]: 'sapling', [NUZZLET]: 'sapling' };
    food[TUMBLET] = 'goldtuft_seeds';
    for (const a of ANIMALS) {
      const e = w.call(a.kind, [0.5, UP, -6.5]);
      const block = a.foods.map((id) => (id.endsWith('_seeds') ? id.replace('_seeds', '_1') : id)).find((id) => id in B)!;
      w.hold(block);
      w.run(7);
      expect(gap(e, w.player), `${a.name} with ${block}`).toBeLessThan(3);
      w.use(e);
      expect(e.state.fed, a.name).toBe(true);
      w.game.despawn(e);
    }
  });
});

describe('where they walk', () => {
  it('stay out of water and off cliffs while they wander', () => {
    const w = arena({ half: 8 });
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) { w.state.set(x, F, z, B.water); w.state.set(x, F - 1, z, B.water); }
    // Sheer all round: nothing for a long way down.
    for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) if (Math.abs(x) > 8 || Math.abs(z) > 8) for (let y = 1; y <= F; y++) w.state.set(x, y, z, B.air);
    const list = [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, 6], [0, -6], [6, 0], [-6, 0]].map(([x, z], i) => w.call(ANIMALS[i % 4].kind, [x + 0.5, UP, z + 0.5]));
    let low = UP;
    w.player.pos = [0.5, UP, 0.5];
    w.run(120, () => { for (const e of list) low = Math.min(low, e.pos[1]); });
    expect(low).toBeGreaterThan(UP - 0.5);
    expect(list.every((e) => w.game.entity(e.id))).toBe(true);
  });

  it('fences and closed gates hold them, even with food outside, and an open gate lets them follow', () => {
    const w = arena();
    const { open } = pen(w, -10, -3);
    const list = [FLUFFKIN, BUTTERBUN, TUMBLET, NUZZLET].map((k, i) => w.call(k, [-8 + i * 1.3, UP, -6.5]));
    expect(list.every((e) => penned(w.game, e))).toBe(true);
    w.player.pos = [-6.5, UP, 1.5];
    w.hold('flower');
    w.run(60);
    expect(list.every((e) => inside(e, -10, -3))).toBe(true);
    open();
    expect(penned(w.game, list[0])).toBe(false);
    w.run(15);
    expect(gap(list[0], w.player)).toBeLessThan(3);
    // It did not go through the fence to get there.
    expect(inside(list[1], -10, -3)).toBe(true);
  });

  it('can be led into a pen through its gate', () => {
    const w = arena();
    pen(w, -10, -3).open();
    const e = w.call(BUTTERBUN, [0.5, UP, 2.5]);
    w.hold('leaves');
    for (const spot of [[-6.5, UP, 1.5], [-6.5, UP, -1.5], [-6.5, UP, -6.5]] as Vec3[]) {
      w.player.pos = spot;
      w.run(8);
    }
    expect(inside(e, -10, -3)).toBe(true);
  });

  it('sleep at night, but still get up for food', () => {
    const w = arena({ time: MIDNIGHT });
    const e = w.call(FLUFFKIN, [0.5, UP, -8.5]);
    w.run(10);
    expect([e.state.sleep, gap(e, w.player)]).toEqual([true, 9]);
    w.hold('goldtuft');
    w.run(8);
    expect(e.state.sleep).toBe(false);
    expect(gap(e, w.player)).toBeLessThan(3);
  });
});

describe('hunting', () => {
  /** Hits until it is gone, waiting between blows, and says how many it took. */
  const beat = (w: Arena, e: Entity, who = w.player) => {
    let blows = 0;
    while (w.game.entity(e.id) && blows < 20) {
      who.pos = [e.pos[0], e.pos[1], e.pos[2] + 1.5];
      w.game.attack(who, e.id);
      blows++;
      w.run(1.5);
    }
    return blows;
  };
  const dropped = (w: Arena) => drops(w.game).map((d) => [d.state.item, d.state.count]);

  it.each(ANIMALS.map((a) => [a.name, a] as const))('%s: has hearts for its size and leaves its own meat', (_name, a) => {
    const w = arena();
    animalDice.roll = () => 0.99;
    const e = w.call(a.kind, [0.5, UP, -3.5]);
    expect([e.hp, e.maxHp]).toEqual([a.hp, a.hp]);
    expect(beat(w, e)).toBe(Math.ceil(a.hp / 2));
    w.run(2);
    // Picked up off the ground, or still lying there.
    const got = (w.have()[a.meat.id] ?? 0) + drops(w.game).reduce((n, d) => n + Number(d.state.count), 0);
    expect(got).toBe(3);
    expect(w.sent).toContainEqual({ type: 'entity_remove', ids: [e.id], died: true });
  });

  it('a grown one leaves one to three; a baby and creative leave nothing', () => {
    for (const [roll, count] of [[0, 1], [0.5, 2], [0.99, 3]] as const) {
      const w = arena();
      animalDice.roll = () => roll;
      const e = w.call(TUMBLET, [0.5, UP, -8.5]);
      w.game.damageEntity(e, 99, { player: w.player });
      expect(dropped(w)).toEqual([['tumblet_drumstick', count]]);
    }
    for (const [mode, baby] of [['survival', true], ['creative', false]] as const) {
      const w = arena({ mode });
      const e = w.call(BUTTERBUN, [0.5, UP, -3.5], { baby });
      beat(w, e);
      expect(w.game.entity(e.id)).toBeUndefined();
      expect(dropped(w)).toEqual([]);
    }
  });

  it('flinches and runs from whoever hit it, then settles', () => {
    const w = arena();
    const e = w.call(FLUFFKIN, [0.5, UP, -2.5]);
    w.hold('flower');
    w.game.attack(w.player, e.id);
    expect(e.state.hurt).toBe(true);
    w.run(3);
    expect(e.state.hurt).toBe(false);
    // Even food in the hand doesn't bring it back yet.
    expect(gap(e, w.player)).toBeGreaterThan(8);
    w.run(3);
    w.player.pos = [e.pos[0], UP, e.pos[2] + 7];
    w.run(8);
    expect(gap(e, w.player)).toBeLessThan(3);
  });

  it('a friend can\'t be hurt by any player, by hand or by arrow', () => {
    const w = arena();
    const bo = w.join('Bo');
    const e = w.call(NUZZLET, [0.5, UP, -4.5]);
    w.tame(e);
    w.game.message(w.player, 'animals:mode', { id: e.id, mode: 'sit' });
    for (const who of [w.player, bo]) {
      w.hold('diamond_sword', 1, who);
      who.pos = [e.pos[0], e.pos[1], e.pos[2] + 1.5];
      w.game.attack(who, e.id);
      w.run(4);
      expect([e.hp, bagOf(w.game, who)[0]?.used]).toEqual([e.maxHp, undefined]);
      expect(w.hints().at(-1)).toContain("can't be hurt");
      w.game.damageEntity(e, 99, { player: who });
    }
    expect([w.game.entity(e.id), e.state.hurt]).toEqual([e, undefined]);
  });

  it('one saved with the old health keeps its share of the new', () => {
    const w = arena();
    const e = w.call(TUMBLET, [0.5, UP, -3.5]);
    [e.hp, e.maxHp] = [10, 10];
    w.run(0.2);
    expect([e.hp, e.maxHp]).toEqual([4, 4]);
  });

  it('an area hunted empty fills again', () => {
    const w = arena({ on: true, half: 32 });
    w.run(60);
    for (const e of w.animals()) w.game.damageEntity(e, 99, { player: w.player });
    expect(w.animals()).toEqual([]);
    w.run(60);
    expect(w.animals().length).toBeGreaterThanOrEqual(2);
  });

  it('meat fills a little raw and clearly more cooked, and Pip can say how', () => {
    const say = (text: string) => recipeAnswer(text, defaultSettings());
    for (const { meat, name } of ANIMALS) {
      const [raw, cooked] = [itemDef(meat.id)!, itemDef(`cooked_${meat.id}`)!];
      expect(raw.food).toBeLessThanOrEqual(3);
      expect(cooked.food).toBeGreaterThanOrEqual(7);
      expect(craftRecipes('survival').find((r) => r.output.item === cooked.id)).toMatchObject({ place: 'furnace', inputs: { [meat.id]: 1 } });
      expect(say(`how do I cook a ${meat.name}?`)).toContain(`raw ${meat.name} in a furnace`);
      expect(say(`how do I make a cooked ${meat.name}?`)).toContain('furnace');
      expect(say(`how do I get a raw ${meat.name}?`)).toContain(`grown-up ${name.toLowerCase()}`);
    }
    expect(say('How do I cook meat?')).toContain('raw meat in a furnace');
    expect(say('how do I cook a fluffkin')).toContain('raw puff chop');
    expect(say('how do I get meat')).toContain('hit a grown-up animal');
    expect(say('how do I hunt a butterbun?')).toContain('grown-up butterbun');
    expect(say('how do I hunt treasure')).toBeNull();
  });
});

describe('babies', () => {
  const two = () => {
    const w = arena();
    const list = [w.call(FLUFFKIN, [-1.5, UP, -4.5]), w.call(FLUFFKIN, [2.5, UP, -4.5])];
    w.hold('flower');
    for (const e of list) w.use(e);
    w.hold(null);
    return { ...w, list };
  };

  it('two fed animals have one baby, which grows up, and faster with food', () => {
    const w = two();
    w.run(8);
    const babies = w.animals().filter((e) => e.state.baby);
    expect(babies).toHaveLength(1);
    expect(w.animals()).toHaveLength(3);
    const [baby] = babies;
    expect(baby.state.fed).toBe(true);
    // Nothing to brush yet.
    w.use(baby);
    expect(w.have().wool_white).toBeUndefined();
    const before = Number(baby.state.grow);
    baby.age += 1;
    w.hold('flower', 5);
    w.use(baby);
    expect([Number(baby.state.grow), w.have().flower]).toEqual([before - ANIMAL_TIMES.feed, 4]);
    w.later(ANIMAL_TIMES.grow);
    expect([baby.state.baby, baby.state.ready]).toEqual([false, true]);
  });

  it('parents rest before the next, and do not eat meanwhile', () => {
    const w = two();
    w.run(8);
    w.hold('flower', 5);
    for (const e of w.list) { e.age += 1; w.use(e); }
    expect(w.have().flower).toBe(5);
    w.later(ANIMAL_TIMES.breed);
    for (const e of w.list) w.use(e);
    expect(w.have().flower).toBe(3);
  });

  it('there are no more once there are many close by, and never more than the world may hold', () => {
    const w = arena();
    for (let i = 0; i < ANIMAL_LIMITS.most; i++) w.call(TUMBLET, [(i % 8) - 4, UP, -6 - Math.floor(i / 8)]);
    w.hold('goldtuft_seeds');
    w.use(w.animals()[0]);
    expect(w.have().goldtuft_seeds).toBe(10);
    expect(w.hints().at(-1)).toContain('lots of animals');
    w.game.message(w.player, 'animals:call', { kind: TUMBLET });
    expect(w.animals()).toHaveLength(ANIMAL_LIMITS.most);
    for (let i = 0; i < 80; i++) spawnAnimal(w.game, TUMBLET, [200 + i, UP, 200]);
    expect(w.animals()).toHaveLength(ANIMAL_LIMITS.world);
  });
});

describe('a friend', () => {
  it('takes three feeds, then follows, sits and stays', () => {
    const w = arena();
    const e = w.call(NUZZLET, [0.5, UP, -3.5]);
    w.hold('berries');
    w.use(e);
    // A held button gives one bite, not the whole bag.
    w.use(e);
    expect([e.state.trust, w.have().berries, e.state.owner]).toEqual([1, 9, undefined]);
    w.tame(e);
    expect([e.state.owner, e.state.mode]).toEqual(['Ana', 'follow']);
    w.player.pos = [12.5, UP, 12.5];
    w.run(10);
    expect(gap(e, w.player)).toBeLessThan(3);
    w.game.message(w.player, 'animals:mode', { id: e.id, mode: 'sit' });
    const sat = [...e.pos];
    w.player.pos = [-12.5, UP, -12.5];
    w.run(10);
    expect(e.pos).toEqual(sat);
    w.player.pos = [e.pos[0], UP, e.pos[2] + 2];
    w.game.message(w.player, 'animals:mode', { id: e.id, mode: 'stay' });
    w.player.pos = [-20.5, UP, -20.5];
    w.hold('berries');
    w.run(40);
    expect(Math.hypot(e.pos[0] - sat[0], e.pos[2] - sat[2])).toBeLessThan(5);
  });

  it('left far behind hops to its player, but not while they are up in the air', () => {
    const w = arena();
    const e = w.call(NUZZLET, [0.5, UP, -3.5]);
    w.tame(e);
    w.player.pos = [23.5, UP + 4, 23.5];
    w.run(0.2);
    expect(gap(e, w.player)).toBeGreaterThan(20);
    w.player.pos = [23.5, UP, 23.5];
    w.run(0.2);
    expect(gap(e, w.player)).toBeLessThan(3);
  });

  it('brings its player a present of seeds now and then', () => {
    const w = arena();
    const e = w.call(NUZZLET, [0.5, UP, -3.5]);
    w.tame(e);
    w.use(e);
    const seeds = () => Object.entries(w.have()).reduce((n, [id, c]) => n + (id.endsWith('_seeds') ? c : 0), 0);
    expect(seeds()).toBe(0);
    w.later(ANIMAL_TIMES.give + 1);
    w.use(e);
    w.use(e);
    expect(seeds()).toBe(2);
    expect(w.menus().length).toBeGreaterThan(0);
  });

  it('has a name that is checked, and only its player can change it', () => {
    const w = arena();
    const bo = w.join('Bo');
    const e = w.call(NUZZLET, [0.5, UP, -3.5]);
    w.tame(e);
    w.use(e);
    const name = (text: unknown, who = w.player) => w.game.message(who, 'animals:name', { id: e.id, name: text });
    name('  Biscuit  ');
    expect(e.state.name).toBe('Biscuit');
    for (const bad of ['shit', 'my password', '<b>hi</b>', 'a@b.co', '5551234567890']) {
      name(bad);
      expect(e.state.name, bad).toBe('Biscuit');
    }
    name(42);
    name('Mine now', bo);
    w.game.message(bo, 'animals:mode', { id: e.id, mode: 'sit' });
    w.game.message(w.player, 'animals:mode', { id: e.id, mode: 'fly' });
    w.use(e, bo);
    expect([e.state.name, e.state.mode]).toEqual(['Biscuit', 'follow']);
    expect(w.hints().at(-1)).toBe("That is Ana's friend.");
    name('A name that is far too long to keep');
    expect(String(e.state.name)).toHaveLength(16);
    // From across the meadow it can't be reached.
    w.player.pos = [20.5, UP, 20.5];
    name('Far');
    expect(e.state.name).not.toBe('Far');
    for (const junk of [null, 'x', { id: 5 }, { id: 'e999', name: 'x' }]) w.game.message(w.player, 'animals:name', junk);
  });

  it('is one of at most three for each player', () => {
    const w = arena();
    const bo = w.join('Bo');
    const list = [0, 1, 2, 3].map((i) => w.call(NUZZLET, [i * 2 - 3, UP, -5.5]));
    for (const e of list) w.tame(e);
    expect(list.map((e) => e.state.owner)).toEqual(['Ana', 'Ana', 'Ana', undefined]);
    w.tame(list[3], bo);
    expect(list[3].state.owner).toBe('Bo');
  });
});

describe('others leave them alone', () => {
  it('creatures and raiders never go for them, and only a player\'s shots find them', () => {
    const w = arena();
    const e = w.call(FLUFFKIN, [0.5, UP, -4.5]);
    w.player.pos = [...AWAY];
    const foe = spawnCreature(w.game, MOSSLING, [0.5, UP, -5.5], { stays: true })!;
    expect(chooseTarget(w.game, foe)).toBeUndefined();
    for (const shot of [{ spares: 'hostile' as const }, { by: { entity: foe } }, { by: { player: w.player, pip: true } }, { hurtsPlayers: true }]) {
      w.game.despawn(foe);
      const arrow = launch(w.game, ARROW, [0.5, UP + 0.5, -1.5], [0, 0, -12], { damage: 5, gravity: 0, ...shot })!;
      w.run(0.5);
      expect(arrow.pos[2]).toBeLessThan(-5);
      expect(e.hp).toBe(e.maxHp);
      w.game.despawn(arrow);
    }
    e.pos = [0.5, UP, -4.5];
    launch(w.game, ARROW, [0.5, UP + 0.5, -1.5], [0, 0, -12], { damage: 5, gravity: 0, by: { player: w.player } });
    w.run(0.5);
    expect(e.hp).toBe(e.maxHp - 5);
    // Nor can anything else do them harm.
    w.game.damageEntity(e, 50, { cause: 'a fall' });
    expect(e.hp).toBe(e.maxHp - 5);
  });

  it('crops and farm soil are left as they were', () => {
    const w = arena({ half: 4 });
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) { w.state.set(x, F, z, B.soil); w.state.set(x, UP, z, B.sapling); }
    for (const [i, a] of ANIMALS.entries()) w.call(a.kind, [i - 1.5, UP, 0.5]);
    w.run(30);
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) expect(w.state.get(x, UP, z)).not.toBe(B.air);
  });
});

describe('saved with the world', () => {
  it('keeps names, friends, babies and the food eaten', () => {
    const dir = mkdtempSync(join(tmpdir(), 'animals-'));
    try {
      const w = arena();
      const pet = w.call(NUZZLET, [0.5, UP, -3.5]);
      w.tame(pet);
      w.game.message(w.player, 'animals:name', { id: pet.id, name: 'Biscuit' });
      w.game.message(w.player, 'animals:mode', { id: pet.id, mode: 'sit' });
      const sheared = w.call(FLUFFKIN, [2.5, UP, -3.5]);
      w.use(sheared);
      w.call(BUTTERBUN, [-2.5, UP, -3.5], { baby: true });
      w.state.save(dir);
      const again = arena({ state: GameState.load(dir, 1) });
      const [a, b, c] = again.animals();
      expect(a.state).toMatchObject({ owner: 'Ana', name: 'Biscuit', mode: 'sit', fed: true });
      expect(b.state.ready).toBe(false);
      expect(c.state).toMatchObject({ baby: true, fed: true });
      again.later(ANIMAL_TIMES.grow);
      expect([b.state.ready, c.state.baby]).toEqual([true, false]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('where they appear', () => {
  it.each([['survival', NOON], ['creative', NOON], ['survival', MIDNIGHT]] as const)('a few come to a %s world near the player, peaceful, at %s', (mode, time) => {
    const w = arena({ mode, on: true, time, half: 32 });
    w.run(5);
    expect(w.animals()).toEqual([]);
    w.run(60);
    const list = w.animals();
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.length).toBeLessThanOrEqual(ANIMAL_LIMITS.few + 1);
    for (const e of list) expect(e.faction).toBe('friendly');
    w.run(120);
    expect(w.animals().length).toBeLessThanOrEqual(ANIMAL_LIMITS.few + 1);
  });

  it('only on grass, snow and desert sand, not on what was built', () => {
    const w = arena();
    expect(meadow(w.game, 5, 5)?.pos).toEqual([5.5, UP, 5.5]);
    for (const block of [B.stone, B.planks, B.water]) { w.state.set(5, F, 5, block); expect(meadow(w.game, 5, 5), String(block)).toBeUndefined(); }
    w.state.set(5, F, 5, B.grass);
    vi.spyOn(w.state.world, 'placed').mockReturnValue(true);
    expect(meadow(w.game, 5, 5)).toBeUndefined();
  });

  it('when full, only unmet ones far away make room: fed, friends and penned ones never vanish', () => {
    // Generator 2, whose ground out past the floor is below it, so that those out there are free to wander.
    const w = arena({ on: true, half: 32, state: flatState(32) });
    const far = (x: number, z: number) => w.call(FLUFFKIN, [x, UP, z]);
    w.state.set(300, F, 300, B.grass);
    for (let x = 297; x <= 303; x++) for (let z = 297; z <= 303; z++) w.state.set(x, F, z, B.grass);
    for (let i = 297; i <= 303; i++) for (const [x, z] of [[i, 297], [i, 303], [297, i], [303, i]]) w.state.set(x, UP, z, B.fence);
    const penned1 = far(300.5, 300.5);
    const fed = far(-300, 0);
    fed.state.fed = true;
    const friend = w.call(NUZZLET, [0, UP, -300]);
    friend.state.owner = 'Cy';
    const wild = Array.from({ length: ANIMAL_LIMITS.wild - 1 }, (_, i) => far(100 + i * 3, 100));
    w.run(30);
    for (const e of [penned1, fed, friend]) expect(w.game.entity(e.id)).toBe(e);
    expect(wild.some((e) => !w.game.entity(e.id))).toBe(true);
    expect(w.animals().filter((e) => !e.state.fed && !e.state.owner).length).toBeLessThanOrEqual(ANIMAL_LIMITS.wild);
  });

  it('switched off, none come, the unmet leave and the cared for stay', () => {
    const w = arena({ on: true, half: 32 });
    const fed = w.call(FLUFFKIN, [0.5, UP, -3.5]);
    fed.state.fed = true;
    w.call(FLUFFKIN, [2.5, UP, -3.5]);
    w.game.changeSettings({ features: { animals: { on: false } } });
    expect(w.animals()).toEqual([fed]);
    w.run(30);
    w.game.message(w.player, 'animals:call', { kind: FLUFFKIN });
    expect(w.animals()).toEqual([fed]);
  });
});

describe('Pip', () => {
  const view: PlayerView = { pos: [0.5, UP, 0.5], yaw: 0, pitch: 0, hit: null };
  const ask = async (w: Arena, text: string, agent: { handle(input: TurnInput): Promise<{ calls: any[] }> }) => {
    const ctx = pipTurn(w.game, w.player, buildContext(w.state, { ...view, pos: w.player.pos }, w.player.name), text);
    const { calls } = await agent.handle({ text, speaker: w.player.name, history: [], context: { summary: ctx.summary, candidates: ctx.candidates } });
    return { calls, ...executeCalls(w.state, calls, ctx, w.player.name, bagOf(w.game, w.player)), ctx };
  };
  const withPet = () => {
    const w = arena();
    const pet = w.call(NUZZLET, [0.5, UP, -3.5]);
    w.tame(pet);
    w.game.message(w.player, 'animals:name', { id: pet.id, name: 'Biscuit' });
    w.game.message(w.player, 'animals:mode', { id: pet.id, mode: 'sit' });
    pet.pos = [0.5, UP, -18.5];
    w.player.pos = [0.5, UP, 0.5];
    return { ...w, pet };
  };

  it('has two actions of its own, in the "me" group', () => {
    for (const id of ['bring_animal', 'find_animal']) expect(CATALOGUE.find((a) => a.id === id)?.groups).toEqual(['me']);
    expect(catalogueFor(defaultSettings()).map((a) => a.id)).toContain('find_animal');
    expect(validateCall({ action: 'find_animal', params: {} }, [])).toMatchObject({ ok: true, params: { animal: null } });
  });

  const agents = () => [['offline rules', createAgent({ actions: catalogueFor(defaultSettings()), deciders: [new RulesDecider()], client: null, engine: null, execute: () => ({ ok: true }) })], ['the stub', new StubAgent({ name: 'Pip', description: '', scope: '' })]] as const;

  it.each([0, 1])('finds a lost friend and brings it, by name (agent %i)', async (which) => {
    const [, agent] = agents()[which];
    const w = withPet();
    const found = await ask(w, 'where is Biscuit', agent);
    expect(found.results).toEqual([expect.objectContaining({ action: 'find_animal', ok: true, message: 'Biscuit is 19 blocks away, ahead of you', position: w.pet.pos })]);
    const brought = await ask(w, 'bring me my nuzzlet', agent);
    expect(brought.results[0]).toMatchObject({ action: 'bring_animal', ok: true });
    w.run(12);
    expect(gap(w.pet, w.player)).toBeLessThan(3);
  });

  it('fetches a friend from very far, and leaves another player\'s friend alone', () => {
    const w = withPet();
    w.pet.pos = [200, UP, 200];
    const ctx = pipTurn(w.game, w.player, buildContext(w.state, view, 'Ana'), 'find my pet');
    expect(ctx.pip!.act('bring_animal', { animal: null })).toMatchObject({ ok: true, message: "I'm bringing Biscuit over" });
    expect(gap(w.pet, w.player)).toBeLessThan(3);
    const bo = w.join('Bo');
    const theirs = pipTurn(w.game, bo, buildContext(w.state, view, 'Bo'), 'bring the nuzzlet');
    expect(theirs.pip!.act('bring_animal', { animal: w.pet.id })).toMatchObject({ ok: false, message: "That is Ana's friend, so I'll leave it with them" });
  });

  it('never fights an animal, and says so kindly', () => {
    const w = withPet();
    const e = w.call(FLUFFKIN, [0.5, UP, -4.5]);
    const ctx = pipTurn(w.game, w.player, buildContext(w.state, view, 'Ana'), 'attack the fluffkin');
    const target = ctx.candidates.find((c) => c.id === `foe:animal:${e.id}`)!;
    expect(target.refType).toBe('creature');
    expect(ctx.pip!.act('attack', { target: target.id })).toEqual({ ok: false, message: 'I never hurt animals. I only fight creatures' });
    ctx.pip!.act('attack', { target: null });
    w.run(5);
    expect(w.sent.filter((m) => m.type === 'entity_damage')).toEqual([]);
    expect(w.sent.filter((m) => m.type === 'feature' && m.name === 'pip:strike')).toEqual([]);
  });

  it('only hears of animals when they are spoken of', () => {
    const w = withPet();
    expect(pipTurn(w.game, w.player, buildContext(w.state, view, 'Ana'), 'build a house').candidates.filter((c) => c.refType === 'animal')).toEqual([]);
  });

  it('answers how to tame, feed and get things from the real list', () => {
    const say = (text: string) => recipeAnswer(text, defaultSettings());
    expect(say('How do I tame a nuzzlet?')).toBe('Hold berries, apples or saplings and right click a nuzzlet 3 times. Then it follows you, and you can name it.');
    expect(say('how do i tame a fluffkin')).toContain("can't tame a fluffkin");
    expect(say('how do i feed a butterbun?')).toBe('Butterbuns like leaves or moonroot. Hold the food and right click.');
    expect(say('how do I get milk?')).toContain('grown-up butterbun');
    expect(say('how do I get wool')).toContain('workbench');
    expect(say('how do I feed the animals')).toContain('Tumblets like any seeds');
    expect(say('how do I get stone')).not.toContain('animal');
    expect(say('how do I tame a dragon')).toBeNull();
  });
});

describe('sixty animals', () => {
  it('cost little of each tick', () => {
    const w = arena({ half: 32 });
    for (let i = 0; i < 60; i++) spawnAnimal(w.game, ANIMALS[i % 4].kind, [(i % 10) * 4 - 18, UP, Math.floor(i / 10) * 4 - 10]);
    expect(w.animals()).toHaveLength(60);
    w.hold('flower');
    w.run(2);
    const start = performance.now();
    w.run(20);
    const each = (performance.now() - start) / 300;
    console.log(`60 animals: ${each.toFixed(2)} ms a tick`);
    expect(each).toBeLessThan(8);
  });
});
