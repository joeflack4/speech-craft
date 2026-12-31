import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import {
  B, DEW, GARDEN, MOSSLING, PLANTS, PLANT_LIMIT, PUFF, bookRecipes, craftRecipes, defaultSettings, freshVitals, handRecipes,
  isPlant, itemDef, shownItems, type ClientMessage, type Plant, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import { change, count, dewWatch } from '../../bot/src/random-rules';
import '../src/features';
import { overwritten } from '../src/containers';
import { drops } from '../src/dropped-items';
import { chooseTarget, dice, spawnCreature } from '../src/features/creatures';
import { dewOf, isGrown, plantAt, plants } from '../src/features/garden';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { launch } from '../src/projectiles';
import { recipeAnswer } from '../src/recipe-help';
import { startServer } from '../src/server';
import { GameState } from '../src/state';

const F = 40;
const UP = F + 1;
const [dewcup, breezebell, rootknot, syrupmoss, pinchfern, bangleberry] = PLANTS;
let now = 1_000_000;
beforeEach(() => {
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  dice.roll = () => 0.25;
});

/** A grass floor in the sky with one player, and the mod switched on. */
function garden({ mode = 'creative', on = true, state = new GameState(1337) } = {}) {
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) if (state.get(x, F, z) !== B.grass) state.set(x, F, z, B.grass);
  state.drainEdits();
  state.setTime(0.5);
  const sent: ServerMessage[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, [0.5, UP, -100], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  // Planting is free here; the costs have their own tests below.
  game.changeSettings({ mode, mods: { [GARDEN]: on }, features: { [GARDEN]: { costs: false, cooldown: false, trickle: 0 } } });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, UP, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds * 15); i++) { game.tick(); each?.(); } };
  const bag = () => bagOf(game, player);
  const have = () => ({ ...countItems(bag()) });
  const give = (item: string, count = 1) => { expect(addItem(bag(), { item, count })).toBeNull(); };
  const hold = (slot = 0) => game.message(player, 'survival:select', { slot });
  const place = (p: Plant, x: number, z: number) => game.edit(player, [x, UP, z, p.block]);
  /** Plants as a creative player, and lets it grow. */
  const grown = (p: Plant, x: number, z: number) => {
    expect(game.settings.mode === 'survival' || place(p, x, z), p.name).toBeTruthy();
    const e = plantAt(game, [x, UP, z])!;
    e.state.secs = p.grow;
    return e;
  };
  const dig = (at: Vec3) => {
    game.message(player, 'survival:dig', { block: at, slot: 0 });
    now += 5000;
    return game.edit(player, [...at, B.air]);
  };
  /** A creature that stands where it is put unless `free`. */
  const mossling = (x: number, z: number, free = false) => {
    const e = spawnCreature(game, MOSSLING, [x, UP, z], { stays: true })!;
    if (!free) { e.memory.mind.readyAt = Infinity; Object.defineProperty(e, 'walk', { get: () => [0, 0], set: () => {} }); }
    return e;
  };
  const use = (at: Vec3) => game.interact(player, { block: at });
  return { state, game, player, sent, run, bag, have, give, hold, place, grown, dig, mossling, use };
}
type Garden = ReturnType<typeof garden>;
const until = (a: Garden, seconds: number, happened: () => unknown): boolean => {
  for (let i = 0; i < seconds * 15; i++) { a.game.tick(); if (happened()) return true; }
  return false;
};
const lying = (a: Garden) => drops(a.game).map((e) => `${e.state.count} ${e.state.item}`).sort();

describe('the mod switched off, on and off again', () => {
  const off = defaultSettings();
  const on = { ...off, mods: { [GARDEN]: true } };
  const mine = (ids: string[]) => ids.filter((id) => id === DEW || PLANTS.some((p) => p.item === id));

  it('is off to begin with, and shows nothing until switched on', () => {
    for (const settings of [off, on, off]) {
      const want = settings === on ? 1 + PLANTS.length : 0;
      expect(mine(bookRecipes(settings).map((r) => r.output.item))).toHaveLength(want);
      expect(mine(handRecipes(settings).map((r) => r.output.item))).toHaveLength(want);
      expect(mine(shownItems(settings).map((i) => i.id))).toHaveLength(want);
      for (const name of ['dewcup', 'breezebell', 'rootknot', 'syrupmoss', 'pinchfern', 'bangleberry', 'glimmerdew', 'dew']) {
        const answer = recipeAnswer(`how do I make a ${name}?`, { ...settings, mode: 'survival' });
        if (settings === on) expect(answer, name).not.toBeNull(); else expect(answer, name).toBeNull();
      }
      for (const name of ['pickaxe', 'door', 'chest']) expect(recipeAnswer(`how do I make a ${name}`, settings)).not.toMatch(/dew|moss|fern|bell|knot/i);
    }
  });

  it('answers Pip from the real recipes, which only name things that exist', () => {
    const settings = { ...on, mode: 'survival' as const };
    expect(recipeAnswer('how do I make a breezebell', settings)).toMatch(/^Breezebell: you need 3 glimmerdew, 2 sticks and 2 leaves\. Press Tab to make it\. Glimmerdew: you need 8 leaves\./);
    for (const r of craftRecipes(GARDEN)) for (const item of [...Object.keys(r.inputs), r.output.item]) expect(itemDef(item), `${r.id} uses ${item}`).toBeDefined();
    for (const p of PLANTS) expect(craftRecipes(GARDEN).find((r) => r.output.item === p.item)!.inputs).toEqual(p.cost);
  });

  it('leaves plants standing, asleep and unharmed while off, and wakes them again', () => {
    const a = garden();
    const cup = a.grown(dewcup, 3, 3);
    const bell = a.grown(breezebell, 0, 5);
    const sprout = (a.place(rootknot, -3, 3), plantAt(a.game, [-3, UP, 3])!);
    const foe = a.mossling(0.5, 9.5);
    a.game.changeSettings({ mods: { [GARDEN]: false } });
    a.run(30);
    expect([foe.hp, cup.state.dew, sprout.state.secs]).toEqual([foe.maxHp, undefined, 0]);
    expect(a.sent.some((m) => m.type === 'entity_spawn' && m.entities.some((e) => e.kind === PUFF))).toBe(false);
    a.game.damageEntity(bell, 100);
    expect(bell.hp).toBe(bell.maxHp);
    expect(chooseTarget(a.game, a.mossling(-3.5, 6.5))?.entity).toBeUndefined();
    expect(a.place(dewcup, 6, 6)).toBe(false);
    a.use([0, UP, 5]);
    expect(a.sent.filter((m) => m.type === 'feature' && m.name === 'survival:hint')).toEqual([]);
    expect(plants(a.game)).toHaveLength(3);
    a.game.changeSettings({ mods: { [GARDEN]: true } });
    expect(until(a, 5, () => foe.hp < foe.maxHp)).toBe(true);
    a.run(30);
    expect(cup.state.dew as number).toBeGreaterThan(0);
    expect(isGrown(sprout)).toBe(true);
  });
});

describe('planting and digging', () => {
  it('takes one from the bag, one to a cell, and gives it back once', () => {
    const a = garden({ mode: 'survival' });
    a.give(breezebell.item, 2);
    a.hold();
    expect(a.place(breezebell, 2, 0)).toBe(true);
    expect(a.have()).toEqual({ [breezebell.item]: 1 });
    expect(plants(a.game)).toHaveLength(1);
    expect(a.place(breezebell, 2, 0)).toBe(false);
    expect(a.have()).toEqual({ [breezebell.item]: 1 });
    a.give(dewcup.item);
    a.hold(1);
    expect(a.place(dewcup, 2, 0)).toBe(false);
    expect(a.dig([2, UP, 0])).toBe(true);
    expect(a.have()).toEqual({ [breezebell.item]: 2, [dewcup.item]: 1 });
    expect([plants(a.game).length, lying(a).length, a.state.get(2, UP, 0)]).toEqual([0, 0, B.air]);
  });

  it('refuses hard ground, water, what is not held, and plants from a mod that is off', () => {
    const a = garden({ mode: 'survival' });
    a.state.set(3, F, 0, B.stone);
    a.state.set(4, UP, 0, B.water);
    a.hold();
    expect(a.place(dewcup, 2, 0)).toBe(false);
    a.give(dewcup.item);
    for (const [x, z] of [[3, 0], [4, 0]]) expect(a.place(dewcup, x, z)).toBe(false);
    expect(a.game.edit(a.player, [2, UP + 1, 0, dewcup.block])).toBe(false);
    expect(a.have()).toEqual({ [dewcup.item]: 1 });
    const b = garden({ on: false });
    expect(b.place(dewcup, 2, 0)).toBe(false);
    expect(plants(b.game)).toEqual([]);
  });

  it(`holds ${PLANT_LIMIT} plants and no more, apart from the creatures' own limit`, () => {
    const a = garden();
    let placed = 0;
    for (let x = -6; x <= 6; x++) for (let z = 2; z <= 8; z++) if (a.place(rootknot, x, z)) placed++;
    expect(placed).toBe(PLANT_LIMIT);
    expect(plants(a.game)).toHaveLength(PLANT_LIMIT);
    for (let i = 0; i < 150; i++) expect(a.game.spawn(MOSSLING, [-18.5, UP, -18.5]), `creature ${i}`).toBeDefined();
  });

  it('drops a plant and its dew once when the ground or the block goes', () => {
    const a = garden({ mode: 'survival' });
    for (const [x, p] of [[2, dewcup], [5, pinchfern]] as const) {
      a.give(p.item);
      a.hold();
      expect(a.place(p, x, 0)).toBe(true);
    }
    a.player.pos = [15.5, UP, 15.5];
    plantAt(a.game, [2, UP, 0])!.state.dew = 3;
    a.state.set(2, F, 0, B.air);
    a.state.set(5, UP, 0, B.brick);
    a.run(2);
    expect(plants(a.game)).toEqual([]);
    expect(lying(a)).toEqual([`1 ${dewcup.item}`, `1 ${pinchfern.item}`, `3 ${DEW}`].sort());
    expect([a.state.get(2, UP, 0), a.state.get(5, UP, 0)]).toEqual([B.air, B.brick]);
  });

  it('is free in creative, and leaves nothing lying about', () => {
    const a = garden();
    expect(a.place(pinchfern, 2, 0)).toBe(true);
    expect(a.game.edit(a.player, [2, UP, 0, B.air])).toBe(true);
    a.place(pinchfern, 2, 0);
    a.state.set(2, F, 0, B.air);
    a.run(1);
    expect([plants(a.game).length, drops(a.game).length]).toEqual([0, 0]);
  });

  it('is not built over by Pip', () => {
    const a = garden();
    expect(overwritten(a.state, [[2, UP, 0, dewcup.block, B.brick]])).toContain('planted');
    expect(overwritten(a.state, [[2, UP, 0, B.air, B.brick]])).toBeNull();
  });
});

describe('each plant', () => {
  it('grows before it works', () => {
    const a = garden();
    a.place(pinchfern, 0, 3);
    const e = plantAt(a.game, [0, UP, 3])!;
    const foe = a.mossling(0.5, 4.5);
    a.run(pinchfern.grow - 1);
    expect([isGrown(e), foe.hp]).toEqual([false, foe.maxHp]);
    a.run(2);
    expect(isGrown(e)).toBe(true);
    expect(foe.hp).toBe(foe.maxHp - pinchfern.damage!);
  });

  it('Dewcup gathers dew up to its limit, and it is picked up once', () => {
    const a = garden({ mode: 'survival' });
    a.give(dewcup.item);
    a.hold();
    a.place(dewcup, 0, 3);
    a.player.pos = [10.5, UP, 10.5];
    const e = plantAt(a.game, [0, UP, 3])!;
    a.run(dewcup.grow + dewcup.rest! + 1);
    expect(e.state.dew).toBe(1);
    a.run(dewcup.rest! * 8);
    expect(e.state.dew).toBe(dewcup.holds);
    a.player.pos = [0.5, UP, 2.5];
    a.run(2);
    expect([e.state.dew, a.have()]).toEqual([0, { [DEW]: dewcup.holds }]);
    // From farther off, a right click takes it.
    e.state.dew = 2;
    a.player.pos = [0.5, UP, 0.5];
    a.use([0, UP, 3]);
    expect([e.state.dew, a.have()[DEW]]).toEqual([0, dewcup.holds! + 2]);
  });

  it('Glimmerdew is pressed from leaves, the way to the first Dewcup', () => {
    const a = garden({ mode: 'survival' });
    a.give('leaves', 16);
    a.give('planks', 3);
    const craft = (id: string) => a.game.message(a.player, 'survival:craft', { id });
    craft('garden:dew');
    craft('garden:dew');
    craft('garden:dewcup');
    expect(a.have()).toEqual({ [dewcup.item]: 1 });
    a.give('leaves', 8);
    a.game.changeSettings({ mods: { [GARDEN]: false } });
    craft('garden:dew');
    expect(a.have()).toEqual({ [dewcup.item]: 1, leaves: 8 });
  });

  it('Breezebell blows puffs at hostile creatures, and at nothing else', () => {
    const a = garden();
    a.grown(breezebell, 0, 4);
    const friend = a.mossling(0.5, 8.5);
    friend.faction = 'friendly';
    a.player.pos = [0.5, UP, 7.5];
    a.run(6);
    expect([friend.hp, a.player.vitals.hp]).toEqual([friend.maxHp, a.player.vitals.maxHp]);
    expect(a.sent.some((m) => m.type === 'entity_spawn' && m.entities.some((e) => e.kind === PUFF))).toBe(false);
    // A friend and a player stand in the line of fire.
    const foe = a.mossling(0.5, 10.5);
    expect(until(a, 4, () => foe.hp < foe.maxHp)).toBe(true);
    expect(foe.hp).toBe(foe.maxHp - breezebell.damage!);
    expect([friend.hp, a.player.vitals.hp]).toEqual([friend.maxHp, a.player.vitals.maxHp]);
    // Pushed back a little each time, and hit again once it is in reach.
    expect(until(a, 4, () => foe.hp <= foe.maxHp - 2 * breezebell.damage!)).toBe(true);
    const far = a.mossling(0.5, 4.5 + breezebell.range! + 1);
    a.run(5);
    expect(far.hp).toBe(far.maxHp);
  });

  it("Breezebell doesn't shoot through walls", () => {
    const a = garden();
    a.grown(breezebell, 0, 4);
    for (let x = -10; x <= 10; x++) for (let y = UP; y < UP + 3; y++) a.state.set(x, y, 7, B.glass);
    const foe = a.mossling(0.5, 10.5);
    a.run(8);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it('Rootknot stands in the way and is attacked, even with a player beyond it', () => {
    const a = garden({ mode: 'survival' });
    a.game.changeSettings({ peaceful: false });
    for (let x = -20; x <= 20; x++) if (x !== 0) for (let y = UP; y < UP + 3; y++) a.state.set(x, y, 4, B.stone);
    a.give(rootknot.item);
    a.hold();
    a.place(rootknot, 0, 4);
    const knot = plantAt(a.game, [0, UP, 4])!;
    knot.state.secs = rootknot.grow;
    const foe = a.mossling(0.5, 7.5, true);
    let nearest = Infinity;
    a.run(12, () => { nearest = Math.min(nearest, foe.pos[2]); });
    expect(nearest).toBeGreaterThan(4.9);
    expect(knot.hp).toBeLessThan(knot.maxHp);
    expect(a.player.vitals.hp).toBe(a.player.vitals.maxHp);
  });

  it('Syrupmoss slows those near it', () => {
    const walked = (moss: boolean) => {
      const a = garden();
      a.player.pos = [0.5, UP, -1.5];
      if (moss) a.grown(syrupmoss, 0, 4);
      const foe = a.game.spawn(MOSSLING, [0.5, UP, 5.5])!;
      foe.onGround = true;
      spawnCreature(a.game, MOSSLING, [15.5, UP, 15.5]);
      const start = foe.pos[2];
      foe.memory.mind = { natural: false, stays: true, noDrops: false, seenAt: 0, chooseAt: 0, readyAt: 0, doneAt: 0, wanderAt: 0 };
      a.run(0.6);
      return start - foe.pos[2];
    };
    expect(walked(true)).toBeLessThan(walked(false) * 0.6);
    expect(walked(true)).toBeGreaterThan(0);
  });

  it('Pinchfern pinches what is close, then needs time', () => {
    const a = garden();
    const fern = a.grown(pinchfern, 0, 4);
    const near = a.mossling(0.5, 6);
    const far = a.mossling(0.5, 8.5);
    a.run(0.5);
    expect([near.hp, far.hp]).toEqual([near.maxHp - pinchfern.damage!, far.maxHp]);
    expect(fern.state.ready).toBe(false);
    a.run(pinchfern.rest! - 1);
    expect(near.hp).toBe(near.maxHp - pinchfern.damage!);
    a.run(1);
    expect(a.game.entity(near.id)).toBeUndefined();
  });
});

describe('harm and mending', () => {
  it('players and their arrows never hurt plants', () => {
    const a = garden();
    const knot = a.grown(rootknot, 0, 2);
    a.game.attack(a.player, knot.id);
    a.game.damageEntity(knot, 5, { player: a.player });
    a.game.spawn(MOSSLING, [-15, UP, -15]);
    launch(a.game, 'arrow', [0.5, UP + 0.4, 0.6], [0, 0, 12], { damage: 8, by: { player: a.player } });
    a.run(0.5);
    expect(knot.hp).toBe(knot.maxHp);
  });

  it('creatures leave a player for a plant only when the plant is in the way', () => {
    const a = garden();
    const knot = a.grown(rootknot, 0, 10);
    const foe = a.mossling(0.5, 14.5);
    a.player.pos = [0.5, UP, 19.5];
    expect(chooseTarget(a.game, foe)?.player).toBe(a.player);
    a.player.pos = [0.5, UP, -15.5];
    expect(chooseTarget(a.game, foe)?.entity).toBe(knot);
  });

  it('creatures can destroy a plant, which leaves only its dew', () => {
    const a = garden({ mode: 'survival' });
    a.give(dewcup.item);
    a.hold();
    a.place(dewcup, 0, 3);
    a.player.pos = [15.5, UP, 15.5];
    const e = plantAt(a.game, [0, UP, 3])!;
    e.state.dew = 2;
    a.game.damageEntity(e, 100);
    a.run(1);
    expect([plants(a.game).length, a.state.get(0, UP, 3), lying(a)]).toEqual([0, B.air, [`2 ${DEW}`]]);
  });

  it('mends with one glimmerdew in survival, and freely in creative', () => {
    const a = garden({ mode: 'survival' });
    a.give(rootknot.item);
    a.hold();
    a.place(rootknot, 0, 3);
    const knot = plantAt(a.game, [0, UP, 3])!;
    knot.hp = 10;
    a.use([0, UP, 3]);
    expect(knot.hp).toBe(10);
    a.give(DEW, 3);
    a.hold();
    a.use([0, UP, 3]);
    expect([knot.hp, a.have()[DEW]]).toEqual([40, 2]);
    a.use([0, UP, 3]);
    expect([knot.hp, a.have()[DEW]]).toEqual([60, 1]);
    a.use([0, UP, 3]);
    expect(a.have()[DEW]).toBe(1);
    const b = garden();
    const fern = b.grown(pinchfern, 0, 3);
    fern.hp = 1;
    b.use([0, UP, 3]);
    expect(fern.hp).toBe(fern.maxHp);
  });
});

describe('saving', () => {
  it('keeps plants with their health and state', () => {
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-garden-'));
    const a = garden();
    const cup = a.grown(dewcup, 0, 3);
    cup.state.dew = 4;
    cup.hp = 3;
    a.place(breezebell, 2, 3);
    a.state.save(dir);
    const state = GameState.load(dir, 1);
    const b = garden({ state });
    expect(plants(b.game).map((e) => [e.kind, e.hp, e.state.secs, e.state.dew])).toEqual([[dewcup.kind, 3, dewcup.grow, 4], [breezebell.kind, breezebell.hp, 0, undefined]]);
    expect([state.get(0, UP, 3), state.get(2, UP, 3)]).toEqual([dewcup.block, breezebell.block]);
    expect(b.game.mod(GARDEN)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('two players', () => {
  it('see the same garden, and a made-up message plants nothing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-garden-ws-'));
    const server = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir });
    const join_ = async (name: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
      const got: ServerMessage[] = [];
      ws.on('message', (d) => got.push(JSON.parse(d.toString())));
      await new Promise((resolve) => ws.once('open', resolve));
      const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
      send({ type: 'hello', name });
      const next = async <T extends ServerMessage['type']>(type: T) => vi.waitFor(() => {
        const i = got.findIndex((m) => m.type === type);
        expect(i, type).toBeGreaterThanOrEqual(0);
        return got.splice(i, 1)[0] as Extract<ServerMessage, { type: T }>;
      });
      return { ws, send, next, got };
    };
    const a = await join_('Ana');
    const b = await join_('Bo');
    const { spawn } = await a.next('welcome');
    const [x, y, z] = spawn.map(Math.floor);
    const spot = { x: x + 2, y: y + 3, z };
    a.send({ type: 'edit', ...spot, y: spot.y - 1, block: B.dirt });
    await b.next('edits');
    a.send({ type: 'edit', ...spot, block: dewcup.block }); // the mod is still off
    a.send({ type: 'settings', patch: { mods: { [GARDEN]: true } } });
    expect((await b.next('settings')).settings.mods[GARDEN]).toBe(true);
    expect(b.got.some((m) => m.type === 'entity_spawn')).toBe(false);
    a.send({ type: 'feature', name: 'garden:plant', data: spot });
    a.send({ type: 'edit', ...spot, block: dewcup.block });
    expect((await b.next('edits')).edits).toEqual([[spot.x, spot.y, spot.z, dewcup.block]]);
    const [made] = (await b.next('entity_spawn')).entities;
    expect([made.kind, made.pos]).toEqual([dewcup.kind, [spot.x + 0.5, spot.y, spot.z + 0.5]]);
    expect(isPlant(dewcup.block)).toBe(true);
    a.ws.close();
    b.ws.close();
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('glimmerdew and waits in creative', () => {
  const costly = () => {
    const a = garden();
    a.game.changeSettings({ features: { [GARDEN]: { costs: true, cooldown: true } } });
    return a;
  };

  it('spends dew, and refuses a plant there is not enough for', () => {
    const a = costly();
    a.game.changeSettings({ features: { [GARDEN]: { start: 5, cooldown: false } } });
    expect(a.place(breezebell, 2, 0)).toBe(true);
    expect(dewOf(a.game, a.player)).toBe(2);
    expect(a.place(breezebell, 3, 0)).toBe(false);
    expect(a.place(rootknot, 3, 0)).toBe(true);
    expect(dewOf(a.game, a.player)).toBe(0);
  });

  it('makes the same player wait before planting the same kind again', () => {
    const a = costly();
    expect(a.place(rootknot, 2, 0)).toBe(true);
    expect(a.place(rootknot, 3, 0)).toBe(false);
    expect(a.place(dewcup, 3, 0)).toBe(true);
    a.run(rootknot.again + 0.2);
    expect(a.place(rootknot, 4, 0)).toBe(true);
  });

  it('spends nothing on ground that is refused', () => {
    const a = costly();
    a.state.set(2, F, 0, B.stone);
    expect(a.place(rootknot, 2, 0)).toBe(false);
    expect(dewOf(a.game, a.player)).toBe(20);
  });

  it('trickles in, comes from a Dewcup, and is saved with the world', () => {
    const a = costly();
    a.game.changeSettings({ features: { [GARDEN]: { trickle: 2, start: 0 } } });
    a.run(4.2);
    expect(dewOf(a.game, a.player)).toBe(2);
    a.game.changeSettings({ features: { [GARDEN]: { trickle: 0, costs: false } } });
    const cup = a.grown(dewcup, 0, 1);
    cup.state.dew = 3;
    a.run(0.5);
    expect([dewOf(a.game, a.player), cup.state.dew]).toEqual([5, 0]);
    expect((a.game.data(GARDEN, () => ({ purse: {} as Record<string, number> }))).purse.ana).toBe(5);
  });
});

describe('Bangleberry', () => {
  it('waits, then bursts once on everything near, and is gone', () => {
    const a = garden();
    const berry = a.grown(bangleberry, 3, 0);
    a.run(1);
    expect(plants(a.game)).toContain(berry);
    const near = a.mossling(4.5, 0.5);
    const also = a.mossling(3.5, 2.5);
    const far = a.mossling(9.5, 0.5);
    a.run(1);
    expect([near.hp < near.maxHp, also.hp < also.maxHp, far.hp === far.maxHp]).toEqual([true, true, true]);
    expect(plants(a.game)).not.toContain(berry);
    expect(a.state.get(3, UP, 0)).toBe(B.air);
  });
});

describe('garden tuning', () => {
  it('scales plant health and damage', () => {
    const a = garden();
    const knot = a.grown(rootknot, 2, 0);
    a.game.changeSettings({ features: { [GARDEN]: { health: 200 } } });
    expect([knot.hp, knot.maxHp]).toEqual([120, 120]);
    a.game.changeSettings({ features: { [GARDEN]: { damage: 25 } } });
    a.grown(pinchfern, -2, 0);
    const c = a.mossling(-3, 0.5);
    a.run(0.2);
    expect(c.maxHp - c.hp).toBe(pinchfern.damage! / 4);
  });

  it('sends pests that leave players alone, and only with the mod on', () => {
    const a = garden();
    a.grown(rootknot, 2, 0);
    a.game.message(a.player, 'garden:pests', {});
    expect(a.game.entities.filter((e) => e.faction === 'hostile').length).toBeGreaterThan(0);
    const off = garden({ on: false });
    off.game.message(off.player, 'garden:pests', {});
    expect(off.game.entities.filter((e) => e.faction === 'hostile')).toHaveLength(0);
  });
});

describe("the random player's count of glimmerdew", () => {
  /** Beats of the world, each with what the things gained and what the count says left the plants. */
  function beats(mode: 'survival' | 'creative') {
    const a = garden();
    const cup = a.grown(dewcup, 0, 1);
    a.game.changeSettings({ mode });
    return Array.from({ length: 30 }, () => {
      // Always about to make the next drop.
      cup.memory.garden = { grown: 0, acted: 0, wait: dewcup.rest! };
      const before = count(a.game);
      const dew = dewWatch(a.game);
      a.game.tick();
      return [change(before, count(a.game)).get(DEW) ?? 0, dew()];
    });
  }

  it('agrees when a drop is made and collected in the same beat', () => {
    const seen = beats('survival');
    expect(seen.some(([got]) => got > 0)).toBe(true);
    for (const [got, left] of seen) expect(left).toBe(got);
  });

  it('expects nothing in the bag in creative, where it goes to the purse', () => {
    for (const [got, left] of beats('creative')) expect([got, left]).toEqual([0, 0]);
  });
});
