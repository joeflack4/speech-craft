import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARROW, B, BAG_SLOTS, DROPPED_ITEM, TEST_CREATURE, defaultSettings, digSeconds, freshVitals, patchSettings, shapeId,
  type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { DROP_SECONDS, MAX_DROPS, dropItem, drops } from '../src/dropped-items';
import { farmDice } from '../src/features/farming';
import { Game, MAX_ENTITIES, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { launch } from '../src/projectiles';
import { GameState } from '../src/state';
import { Worlds } from '../src/worlds';

let now = 1_000_000;
beforeEach(() => { vi.spyOn(Date, 'now').mockImplementation(() => now); });
afterEach(() => { vi.restoreAllMocks(); });

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];
const away: Vec3 = [15.5, FLOOR + 1, 0.5];
const spot: Vec3 = [5.5, FLOOR + 1, 0.5];

/** A flat floor with Ana on it, and others standing well apart. */
function world({ keepBag = false, mode = 'survival' as 'survival' | 'creative', names = ['Ana'], state = new GameState(1337), floor = true } = {}) {
  if (floor) for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) state.set(x, FLOOR, z, B.grass);
  state.drainEdits();
  const got = new Map<string, ServerMessage[]>();
  const players: GamePlayer[] = [];
  const game = new Game(state, stand, {
    players: () => players,
    send: (p, m) => got.get(p.id)!.push(m),
    broadcast: (m) => { for (const p of players) got.get(p.id)!.push(m); },
    flushEdits: () => {},
  });
  // None come by themselves: these runs are long, and they come by day too.
  game.changeSettings({ mode, features: { creatures: { on: false }, ...(keepBag ? {} : { survival: { keepBag } }) } });
  names.forEach((name, i) => {
    const player: GamePlayer = { id: `p${i + 1}`, name, pos: [stand[0] - i * 8, stand[1], stand[2]], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    got.set(player.id, []);
    players.push(player);
    game.joined(player);
  });
  const [ana, ben] = players;
  const bag = (who = ana) => bagOf(game, who);
  const have = (who = ana) => ({ ...countItems(bag(who)) });
  const give = (item: string, count = 1, who = ana) => { expect(addItem(bag(who), { item, count })).toBeNull(); };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const lying = () => {
    const total: Record<string, number> = {};
    for (const e of drops(game)) total[String(e.state.item)] = (total[String(e.state.item)] ?? 0) + (e.state.count as number);
    return total;
  };
  const dig = (at: Vec3) => {
    game.message(ana, 'survival:dig', { block: at, slot: 0 });
    now += digSeconds(state.get(...at)) * 1000;
    return game.edit(ana, [...at, B.air]);
  };
  const die = (who = ana) => { run(1); expect(game.damagePlayer(who, 99, 'a test')).toBe(true); };
  const marker = (who = ana) => got.get(who.id)!.flatMap((m) => (m.type === 'feature' && m.name === 'drops:bag' ? [m.data as Vec3 | null] : [])).at(-1);
  return { state, game, players, ana, ben, bag, have, give, run, lying, dig, die, marker, got };
}

const temp = <T>(work: (dir: string) => T): T => {
  const dir = mkdtempSync(join(tmpdir(), 'sc-drops-'));
  try { return work(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};

describe('keeping your bag', () => {
  it('is on unless the world says otherwise, in old worlds too', () => temp((dir) => {
    const old = new GameState(1337);
    old.extra = { settings: { mode: 'survival', peaceful: false, mods: {}, features: {} } };
    const a = world({ keepBag: true, state: old });
    expect(a.game.options('survival')).toEqual({ keepBag: true });
    a.give('log', 3);
    a.die();
    expect(a.have()).toEqual({ log: 3 });
    expect(drops(a.game)).toHaveLength(0);

    const worlds = new Worlds(dir, 1337);
    for (const [keep, mode] of [[true, 'survival'], [false, 'survival'], [false, 'creative']] as const) {
      const state = worlds.open(worlds.create('w', undefined, mode, keep).id);
      const game = new Game(state, stand, { players: () => [], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
      expect(game.options('survival')).toEqual({ keepBag: mode === 'creative' || keep });
    }
    expect(patchSettings(defaultSettings(), { features: { survival: { keepBag: 'no' } } }).features.survival).toBeUndefined();
  }));

  it('drops the whole bag where you die, wear included, when set to', () => {
    const a = world();
    a.give('log', 70);
    a.give('stone_pickaxe');
    a.bag()[2]!.used = 17;
    a.ana.pos = [...spot];
    a.die();
    expect(a.have()).toEqual({});
    expect(a.lying()).toEqual({ log: 70, stone_pickaxe: 1 });
    expect(drops(a.game).find((e) => e.state.item === 'stone_pickaxe')!.state).toMatchObject({ used: 17, owner: 'ana' });
    // Not picked up while out of hearts.
    a.run(3);
    expect(a.have()).toEqual({});
    for (const e of drops(a.game)) expect(Math.hypot(e.pos[0] - spot[0], e.pos[2] - spot[2])).toBeLessThan(1.3);
    expect(a.marker()).toEqual([expect.any(Number), FLOOR + 1, expect.any(Number)]);

    a.game.respawn(a.ana);
    a.ana.pos = [...spot];
    a.run(1);
    expect(a.have()).toEqual({ log: 70, stone_pickaxe: 1 });
    expect(a.bag().find((s) => s?.item === 'stone_pickaxe')!.used).toBe(17);
    expect(drops(a.game)).toHaveLength(0);
    expect(a.marker()).toBeNull();
  });

  it('can be changed at any time, and does nothing in creative', () => {
    const a = world();
    a.give('log', 3);
    a.game.changeSettings({ features: { survival: { keepBag: true } } });
    a.die();
    expect(a.have()).toEqual({ log: 3 });
    a.game.respawn(a.ana);
    a.run(4);
    a.game.changeSettings({ mode: 'creative', features: { survival: { keepBag: false } } });
    a.die();
    expect(a.have()).toEqual({ log: 3 });
    a.game.respawn(a.ana);
    a.run(4);
    a.game.changeSettings({ mode: 'survival' });
    a.die();
    expect([a.have(), a.lying()]).toEqual([{}, { log: 3 }]);
  });

  it('puts the bag somewhere you can get to after falling out of the world or into a block', () => {
    for (const pos of [[5.5, -30, 0.5], [5.5, FLOOR, 0.5], [5.5, 1e9, 0.5], [Number.NaN, 0, 0]] as Vec3[]) {
      const a = world();
      a.give('log', 3);
      a.ana.pos = pos;
      a.die();
      a.run(8);
      const [item] = drops(a.game);
      expect(a.lying()).toEqual({ log: 3 });
      expect(item.pos[1]).toBeGreaterThan(1);
      expect(a.state.get(Math.floor(item.pos[0]), Math.floor(item.pos[1] + 0.1), Math.floor(item.pos[2]))).toBe(B.air);
    }
  });

  it('is saved with the world, and nothing is lost or copied by a restart', () => temp((dir) => {
    const a = world();
    a.give('log', 70);
    a.give('stone_pickaxe');
    a.bag()[2]!.used = 5;
    a.ana.pos = [...spot];
    a.die();
    a.run(2);
    a.game.left(a.ana);
    a.state.save(dir);

    const b = world({ state: GameState.load(dir, 1), floor: false });
    expect([b.have(), b.lying()]).toEqual([{}, { log: 70, stone_pickaxe: 1 }]);
    expect(b.game.options('survival')).toEqual({ keepBag: false });
    expect(b.marker()).not.toBeNull();
    b.ana.pos = [...spot];
    b.run(2);
    expect([b.have(), b.lying()]).toEqual([{ log: 70, stone_pickaxe: 1 }, {}]);
    expect(b.bag().find((s) => s?.item === 'stone_pickaxe')!.used).toBe(5);
  }));
});

describe('items on the ground', () => {
  it('fall, rest on real shapes, float up in water and never sit inside a block', () => {
    const a = world();
    a.state.set(3, FLOOR + 1, 0, shapeId('wood_slab'));
    for (let y = 1; y <= 3; y++) a.state.set(8, FLOOR + y, 0, B.water);
    a.state.set(11, FLOOR + 1, 0, B.stone);
    dropItem(a.game, [3.5, FLOOR + 4, 0.5], { item: 'log', count: 1 });
    dropItem(a.game, [8.5, FLOOR + 1.2, 0.5], { item: 'brick', count: 1 });
    dropItem(a.game, [11.5, FLOOR + 1.3, 0.5], { item: 'dirt', count: 1 });
    dropItem(a.game, spot, { item: 'sand', count: 1 });
    a.run(1);
    // Something built on top of one.
    a.state.set(5, FLOOR + 1, 0, B.stone);
    a.run(5);
    const y = Object.fromEntries(drops(a.game).map((e) => [String(e.state.item), e.pos[1]]));
    expect(y.log).toBeCloseTo(FLOOR + 1.5, 2);
    expect(Math.abs(y.brick - (FLOOR + 4))).toBeLessThan(0.3);
    expect(y.dirt).toBeGreaterThanOrEqual(FLOOR + 1);
    expect(drops(a.game).find((e) => e.state.item === 'dirt')!.pos).not.toEqual([11.5, FLOOR + 1.3, 0.5]);
    expect(y.sand).toBeGreaterThanOrEqual(FLOOR + 1);
    const before = JSON.stringify(drops(a.game).map((e) => e.pos));
    a.run(1);
    expect(JSON.stringify(drops(a.game).map((e) => e.pos)), 'still').toBe(before);
  });

  it('are picked up only as far as they fit', () => {
    const a = world();
    a.bag().fill({ item: 'brick', count: 64 });
    a.bag()[0] = { item: 'log', count: 60 };
    dropItem(a.game, stand, { item: 'log', count: 10 });
    dropItem(a.game, stand, { item: 'dirt', count: 2 });
    a.run(2);
    expect(a.have()).toEqual({ log: 64, brick: 64 * (BAG_SLOTS - 1) });
    expect(a.lying()).toEqual({ log: 6, dirt: 2 });
  });

  it('go to one of two players reaching for the same one', () => {
    const a = world({ names: ['Ana', 'Ben'] });
    a.ben.pos = [...a.ana.pos];
    a.bag().fill({ item: 'brick', count: 64 });
    a.bag()[0] = { item: 'log', count: 62 };
    dropItem(a.game, stand, { item: 'log', count: 5 });
    a.run(2);
    expect([a.have().log, a.have(a.ben).log, a.lying()]).toEqual([64, 3, {}]);
    dropItem(a.game, stand, { item: 'dirt', count: 1 });
    a.run(2);
    expect((a.have().dirt ?? 0) + (a.have(a.ben).dirt ?? 0)).toBe(1);
  });

  it('are not picked up through a wall or in creative', () => {
    const a = world();
    for (let y = 1; y <= 3; y++) a.state.set(1, FLOOR + y, 0, B.stone);
    a.ana.pos = [0.9, FLOOR + 1, 0.5];
    dropItem(a.game, [2.1, FLOOR + 1, 0.5], { item: 'log', count: 1 });
    a.run(2);
    expect(a.lying()).toEqual({ log: 1 });
    a.game.changeSettings({ mode: 'creative' });
    dropItem(a.game, a.ana.pos, { item: 'dirt', count: 1 });
    a.run(2);
    expect(a.lying()).toEqual({ log: 1, dirt: 1 });
  });

  it('gather into one stack when equal, near and not from different bags', () => {
    const a = world();
    const at = (dx: number): Vec3 => [spot[0] + dx, spot[1], spot[2]];
    dropItem(a.game, at(0), { item: 'log', count: 40 });
    dropItem(a.game, at(1), { item: 'log', count: 40 });
    expect(drops(a.game).map((e) => e.state.count)).toEqual([64, 16]);
    dropItem(a.game, at(0), { item: 'stone_pickaxe', count: 2 });
    dropItem(a.game, at(0), { item: 'log', count: 5 }, { owner: 'Ana' });
    dropItem(a.game, at(4), { item: 'log', count: 1 });
    dropItem(a.game, at(0), { item: 'not-a-thing', count: 1 });
    dropItem(a.game, at(0), { item: 'log', count: 0 });
    expect(a.lying()).toEqual({ log: 86, stone_pickaxe: 2 });
    expect(drops(a.game)).toHaveLength(6);
    // Two that come together later, the other way about.
    dropItem(a.game, at(8), { item: 'dirt', count: 1 });
    dropItem(a.game, at(11), { item: 'dirt', count: 2 });
    drops(a.game).at(-1)!.pos = at(8.5);
    a.run(2);
    expect(drops(a.game).filter((e) => e.state.item === 'dirt').map((e) => e.state.count)).toEqual([3]);
  });

  it('go after a while, only when someone is near, and never a fallen bag', () => {
    const a = world();
    dropItem(a.game, away, { item: 'log', count: 1 });
    dropItem(a.game, away, { item: 'dirt', count: 1 }, { owner: 'Zed' });
    for (const e of drops(a.game)) e.age = DROP_SECONDS - 1;
    a.ana.pos = [500, FLOOR + 1, 0];
    a.run(5);
    expect(a.lying()).toEqual({ log: 1, dirt: 1 });
    a.ana.pos = [...stand];
    a.run(2);
    expect(a.lying()).toEqual({ dirt: 1 });
    a.run(DROP_SECONDS + 5);
    expect(a.lying()).toEqual({ dirt: 1 });
  });

  it('have a limit of their own, and are not creatures', () => {
    const a = world();
    dropItem(a.game, away, { item: 'dirt', count: 1 }, { owner: 'Zed' });
    for (let i = 0; i <= MAX_DROPS; i++) dropItem(a.game, away, { item: 'stone_pickaxe', count: 1 });
    expect(drops(a.game)).toHaveLength(MAX_DROPS + 1);
    expect(a.lying()).toEqual({ dirt: 1, stone_pickaxe: MAX_DROPS });
    let creatures = 0;
    while (a.game.spawn(TEST_CREATURE, spot)) creatures++;
    expect(creatures).toBe(MAX_ENTITIES);
    for (const e of a.game.entities) if (e.kind === TEST_CREATURE) a.game.despawn(e);

    dropItem(a.game, [0.5, FLOOR + 1, -1.5], { item: 'log', count: 1 });
    const item = drops(a.game).at(-1)!;
    expect(a.game.nearestEntity(stand, 'neutral')).toBeUndefined();
    a.game.attack(a.ana, item.id);
    a.game.damageEntity(item, 5);
    launch(a.game, ARROW, [0.5, FLOOR + 1.1, 1], [0, 0, -20], { damage: 5 });
    a.run(0.4);
    expect(a.game.entities.find((e) => e.kind === ARROW)!.pos[2]).toBeLessThan(-3);
    expect([item.hp, a.game.entity(item.id)?.kind]).toEqual([1, DROPPED_ITEM]);
  });

  it('take what survival has no room for: digging, and doors and ladders that fall', () => {
    // Dirt sometimes turns up seeds: not here.
    vi.spyOn(farmDice, 'roll').mockReturnValue(1);
    const a = world();
    a.bag().fill({ item: 'brick', count: 64 });
    const at: Vec3 = [2, FLOOR + 1, 0];
    a.state.set(...at, B.dirt);
    expect(a.dig(at)).toBe(true);
    expect([a.have(), a.lying()]).toEqual([{ brick: 64 * BAG_SLOTS }, { dirt: 1 }]);
    // A door on the floor, and a ladder on a block.
    a.state.set(2, FLOOR + 1, 1, shapeId('door'));
    a.state.set(2, FLOOR + 2, 1, shapeId('door', 0, 1));
    expect(a.dig([2, FLOOR, 1])).toBe(true);
    a.state.set(...at, B.stone);
    a.state.set(2, FLOOR + 1, 1, shapeId('ladder', 0));
    expect(a.dig(at)).toBe(true);
    expect(a.lying()).toEqual({ dirt: 2, door: 1, ladder: 1 });
  });

  it('does not hold a door open', () => {
    const a = world();
    a.state.set(3, FLOOR + 1, 0, shapeId('door'));
    a.state.set(3, FLOOR + 2, 0, shapeId('door', 0, 1));
    a.game.interact(a.ana, { block: [3, FLOOR + 1, 0] });
    dropItem(a.game, [3.5, FLOOR + 1, 0.95], { item: 'log', count: 1 });
    const open = a.state.get(3, FLOOR + 1, 0);
    a.game.interact(a.ana, { block: [3, FLOOR + 1, 0] });
    expect(a.state.get(3, FLOOR + 1, 0)).not.toBe(open);
  });
});
