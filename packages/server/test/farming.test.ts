import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B, BLOCKS, CATALOGUE, CROPS, IDLE_SECONDS, SAPLING_SECONDS, allItems, blockItem, craftRecipes, defaultSettings, freshVitals, itemDef,
  seedsOf, smeltRecipe, type ActionCall, type Agent, type PlayerView, type ServerMessage, type TurnInput, type Vec3,
} from '@speech-craft/shared';
import { createAgent } from '@speech-craft/effects';
import '../src/features';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { farmDice } from '../src/features/farming';
import { breakable } from '../src/features/raid';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { recipeAnswer } from '../src/recipe-help';
import { GameState } from '../src/state';
import { StubAgent } from '../src/agent/stub-agent';

let now = 1_000_000;
beforeEach(() => {
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  // The middle of every range, and no lucky finds.
  farmDice.roll = () => 0.5;
});
afterEach(() => { vi.restoreAllMocks(); farmDice.roll = () => Math.random(); });

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];
const view: PlayerView = { pos: stand, yaw: 0, pitch: -0.5 };

function world(mode: 'survival' | 'creative' = 'survival', state = new GameState(1337), floor = true) {
  if (floor) for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) state.set(x, FLOOR, z, B.grass);
  state.drainEdits();
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, stand, { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  // No animals or creatures wandering through the field by chance.
  game.changeSettings({ mode, features: { animals: { on: false }, creatures: { on: false } } });
  game.joined(player);
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds); i++) game.tick(1); };
  const bag = () => bagOf(game, player);
  const give = (item: string, count = 1) => { expect(addItem(bag(), { item, count })).toBeNull(); };
  const have = () => ({ ...countItems(bag()) });
  const select = (slot: number) => game.message(player, 'survival:select', { slot });
  const till = (at: Vec3) => game.message(player, 'farming:till', { block: at });
  const dig = (at: Vec3) => {
    game.message(player, 'survival:dig', { block: at, slot: 0 });
    now += 60_000;
    return game.edit(player, [...at, B.air]);
  };
  const get = (at: Vec3) => state.get(...at);
  /** Soil with a youngest crop on it. */
  const sow = (x: number, z: number, block = CROPS[0].stages[0]) => { state.set(x, FLOOR, z, B.soil); state.set(x, FLOOR + 1, z, block); };
  return { state, game, player, sent, run, bag, give, have, select, till, dig, get, sow };
}
const soil: Vec3 = [2, FLOOR, 0];
const plot: Vec3 = [2, FLOOR + 1, 0];

describe('the hoe', () => {
  it('tills grass and dirt with nothing on them, and wears', () => {
    const { till, get, give, bag, state } = world();
    till(soil);
    expect(get(soil)).toBe(B.grass);
    give('wooden_hoe');
    till(soil);
    expect(get(soil)).toBe(B.soil);
    expect(bag()[0]!.used).toBe(1);
    state.set(3, FLOOR, 0, B.stone);
    till([3, FLOOR, 0]);
    state.set(4, FLOOR + 1, 0, B.stone);
    till([4, FLOOR, 0]);
    till([19, FLOOR, 19]);
    till('here' as never);
    expect([get([3, FLOOR, 0]), get([4, FLOOR, 0]), get([19, FLOOR, 19])]).toEqual([B.stone, B.grass, B.grass]);
  });
  it('gives wet soil beside water, which dries when the water goes', () => {
    const { till, get, give, state, run, sow } = world();
    state.set(6, FLOOR, 0, B.water);
    give('stone_hoe');
    till(soil);
    expect(get(soil)).toBe(B.wet_soil);
    sow(-10, 0);
    state.set(6, FLOOR, 0, B.grass);
    run(5);
    expect(get(soil)).toBe(B.soil);
  });
  it('sometimes turns up seeds', () => {
    const { till, give, have, state } = world();
    give('wooden_hoe');
    farmDice.roll = () => 0.01;
    till(soil);
    state.set(3, FLOOR, 0, B.dirt);
    till([3, FLOOR, 0]);
    expect(have()).toEqual({ wooden_hoe: 1, [seedsOf('goldtuft')]: 1 });
  });
});

describe('planting and growing', () => {
  it('plants the youngest stage on tilled soil only, using a seed', () => {
    const { game, player, give, have, get, state } = world();
    give(seedsOf('moonroot'), 3);
    const [first, , , ripe] = CROPS[1].stages;
    expect(game.edit(player, [...plot, first])).toBe(false);
    state.set(...soil, B.soil);
    expect(game.edit(player, [...plot, ripe])).toBe(false);
    expect(game.edit(player, [...plot, CROPS[0].stages[0]])).toBe(false);
    expect(game.edit(player, [...plot, first])).toBe(true);
    expect(get(plot)).toBe(first);
    expect(have()).toEqual({ [seedsOf('moonroot')]: 2 });
    // Nothing is placed over a crop.
    give('dirt');
    game.message(player, 'survival:select', { slot: 1 });
    expect(game.edit(player, [...plot, B.dirt])).toBe(false);
  });

  it.each(CROPS)('$name grows through each stage, and stops when ripe', (c) => {
    const { get, run, sow } = world();
    sow(2, 0, c.stages[0]);
    for (const stage of [1, 2, 3]) {
      run(c.seconds - 2);
      expect(get(plot)).toBe(c.stages[stage - 1]);
      run(2);
      expect(get(plot)).toBe(c.stages[stage]);
    }
    run(c.seconds * 3);
    expect(get(plot)).toBe(c.stages[3]);
    // Some minutes, and no more than a sitting.
    expect(c.seconds * 3).toBeGreaterThan(120);
    expect(c.seconds * 3).toBeLessThan(600);
  });

  it('grows twice as fast near water', () => {
    const { get, run, sow, state } = world();
    state.set(6, FLOOR, 0, B.water);
    sow(2, 0);
    sow(-8, 0);
    run(CROPS[0].seconds / 2 + 6);
    expect(get(plot)).toBe(CROPS[0].stages[1]);
    expect(get([-8, FLOOR + 1, 0])).toBe(CROPS[0].stages[0]);
  });

  it('grows far from the player, and not while nobody is in the world', () => {
    const { get, sow, run } = world();
    sow(18, 18);
    now += 3_600_000;
    expect(get([18, FLOOR + 1, 18])).toBe(CROPS[0].stages[0]);
    run(CROPS[0].seconds + 2);
    expect(get([18, FLOOR + 1, 18])).toBe(CROPS[0].stages[1]);
  });

  it('takes up a crop whose soil has gone, giving its seed', () => {
    const { state, game, run, sow, get } = world();
    sow(9, 9);
    state.set(9, FLOOR, 9, B.dirt);
    run(2);
    expect(get([9, FLOOR + 1, 9])).toBe(B.air);
    expect(game.entities.map((e) => e.state.item)).toEqual([seedsOf('goldtuft')]);
  });

  it('lets unused soil go back to dirt, and keeps soil that is planted', () => {
    const { state, get, run, sow } = world();
    state.set(...soil, B.soil);
    sow(5, 5);
    run(IDLE_SECONDS - 2);
    expect(get(soil)).toBe(B.soil);
    run(3);
    expect(get(soil)).toBe(B.dirt);
    expect(get([5, FLOOR, 5])).toBe(B.soil);
  });
});

describe('harvest', () => {
  it.each(CROPS)('gives $name and two seeds when ripe, and only the seed when young', (c) => {
    const { dig, have, sow } = world();
    sow(2, 0, c.stages[3]);
    expect(dig(plot)).toBe(true);
    expect(have()).toEqual({ [c.id]: c.yield, [seedsOf(c.id)]: 2 });
    sow(2, 0, c.stages[2]);
    expect(dig(plot)).toBe(true);
    expect(have()).toEqual({ [c.id]: c.yield, [seedsOf(c.id)]: 3 });
  });

  it('finds seeds in grass and flowers, and saplings in leaves', () => {
    const { dig, have, state } = world();
    farmDice.roll = () => 0.05;
    dig(soil);
    state.set(3, FLOOR + 1, 0, B.flower);
    dig([3, FLOOR + 1, 0]);
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    state.set(2, FLOOR + 1, 2, B.leaves);
    dig([2, FLOOR + 1, 2]);
    expect(have()).toEqual({ dirt: 1, flower: 1, leaves: 1, sapling: 1, [seedsOf('goldtuft')]: 2 });
  });

  it('takes the crop too when the soil is dug from under it', () => {
    const { dig, game, sow, get } = world();
    sow(2, 0, CROPS[3].stages[3]);
    expect(dig(soil)).toBe(true);
    expect(get(plot)).toBe(B.air);
    expect(game.entities.map((e) => e.state.item).sort()).toEqual(['puffgourd', seedsOf('puffgourd')]);
  });
});

describe('saplings', () => {
  it('grow into a tree with wood to dig', () => {
    const { game, player, give, get, run, state } = world();
    give('sapling', 2);
    expect(game.edit(player, [...plot, B.sapling_tall])).toBe(false);
    expect(game.edit(player, [...plot, B.sapling])).toBe(true);
    run(SAPLING_SECONDS + 2);
    expect(get(plot)).toBe(B.sapling_tall);
    run(SAPLING_SECONDS + 2);
    expect(get(plot)).toBe(B.log);
    expect(state.treeAt(plot)?.cells.length).toBeGreaterThan(20);
  });
  it('waits while there is no room, and leaves what was built alone', () => {
    const { state, get, run } = world();
    state.set(...plot, B.sapling);
    state.set(2, FLOOR + 3, 0, B.brick);
    run(SAPLING_SECONDS * 3);
    expect(get(plot)).toBe(B.sapling_tall);
    state.set(2, FLOOR + 3, 0, B.air);
    state.set(3, FLOOR + 4, 0, B.brick);
    run(15);
    expect(get(plot)).toBe(B.log);
    expect(get([3, FLOOR + 4, 0])).toBe(B.brick);
  });
});

describe('saving', () => {
  it('keeps half grown crops, which then finish', () => {
    const dir = mkdtempSync(join(tmpdir(), 'farm-'));
    try {
      const first = world();
      first.sow(2, 0);
      first.run(CROPS[0].seconds + 2);
      expect(first.get(plot)).toBe(CROPS[0].stages[1]);
      first.state.save(dir);
      const state = GameState.load(dir, 1);
      expect(state.farm.size).toBe(2);
      const again = world('survival', state, false);
      again.run(CROPS[0].seconds * 2 + 4);
      expect(again.get(plot)).toBe(CROPS[0].stages[3]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a world from before farming', () => {
  it('loads as it was, with nothing to grow', () => {
    const dir = mkdtempSync(join(tmpdir(), 'farm-'));
    try {
      writeFileSync(join(dir, 'world.json'), JSON.stringify({ version: 1, seed: 7, time: 0.5, edits: [[1, 40, 1, B.planks], [2, 40, 1, B.flower]], objects: [], game: { settings: { mode: 'survival' } } }));
      const state = GameState.load(dir, 1);
      const { run, get } = world('survival', state, false);
      run(10);
      expect([get([1, 40, 1]), get([2, 40, 1]), state.farm.size, state.gen]).toEqual([B.planks, B.flower, 0, 1]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('from nothing in a new survival world', () => {
  it('goes from a log to a meal of bread', () => {
    const w = world();
    const craft = (id: string) => w.game.message(w.player, 'survival:craft', { id });
    w.state.set(...plot, B.log);
    expect(w.dig(plot)).toBe(true);
    craft('survival:planks');
    craft('survival:stick');
    craft('survival:wooden_hoe');
    expect(w.have()).toMatchObject({ wooden_hoe: 1 });
    const slot = (item: string) => w.bag().findIndex((s) => s?.item === item);
    w.select(slot('wooden_hoe'));
    farmDice.roll = () => 0.01;
    // Two patches of grass, each with a seed for goldtuft.
    for (const x of [2, 3]) w.till([x, FLOOR, 0]);
    farmDice.roll = () => 0.5;
    w.select(slot(seedsOf('goldtuft')));
    expect(w.game.edit(w.player, [...plot, CROPS[0].stages[0]])).toBe(true);
    expect(w.game.edit(w.player, [3, FLOOR + 1, 0, CROPS[0].stages[0]])).toBe(true);
    w.run(CROPS[0].seconds * 3 + 5);
    expect(w.dig(plot)).toBe(true);
    craft('farming:dough');
    expect(w.have()).toMatchObject({ dough: 1, [seedsOf('goldtuft')]: 2 });
    const at: Vec3 = [4, FLOOR + 1, 0];
    w.state.set(...at, B.furnace);
    w.state.containers[`furnace:${at}`] = { slots: [{ item: 'dough', count: 1 }, { item: 'planks', count: 1 }, null] };
    w.run(15);
    expect(w.state.containers[`furnace:${at}`].slots[2]).toEqual({ item: 'bread', count: 1 });
    w.give('bread');
    w.player.vitals.hunger = 5;
    const bread = slot('bread');
    expect(bread).toBeLessThan(9);
    w.game.message(w.player, 'survival:eat', { slot: bread });
    expect(w.player.vitals.hunger).toBe(12);
  });
});

describe('Pip', () => {
  const plant = (w: ReturnType<typeof world>, calls: ActionCall[], survival = true) =>
    executeCalls(w.state, calls, buildContext(w.state, view, 'Ana'), 'Ana', survival ? w.bag() : undefined);
  const call = (crop?: string): ActionCall => ({ action: 'plant_field', params: { at: 'place:ahead', ...(crop ? { crop } : {}) } });
  const count = (state: GameState) => [...state.farm].filter((k) => k.split(',')[1] === String(FLOOR + 1)).length;

  it('plants a field in creative, a row of each', () => {
    const w = world('creative');
    const out = plant(w, [call()], false);
    expect(out.results[0]).toMatchObject({ ok: true, message: 'I planted a field with 25 plants' });
    expect(count(w.state)).toBe(25);
    const kinds = new Set([...w.state.farm].map((k) => w.state.get(...(k.split(',').map(Number) as Vec3))));
    for (const c of CROPS) expect(kinds).toContain(c.stages[0]);
    plant(w, [{ action: 'undo_last', params: {} }], false);
    expect(count(w.state)).toBe(0);
  });

  it('uses the seeds in the bag, and no more', () => {
    const w = world();
    expect(plant(w, [call()]).results[0]).toMatchObject({ ok: false });
    expect(w.state.farm.size).toBe(0);
    w.give(seedsOf('goldtuft'), 7);
    expect(plant(w, [call('moonroot')]).results[0].message).toContain('moonroot seeds');
    expect(plant(w, [call('goldtuft')]).results[0]).toMatchObject({ ok: true, message: 'I planted a field with 7 plants' });
    expect(count(w.state)).toBe(7);
    expect(w.have()).toEqual({});
    plant(w, [{ action: 'undo_last', params: {} }]);
    expect(w.have()).toEqual({ [seedsOf('goldtuft')]: 7 });
  });

  it('will not undo a field that has grown, or build over crops or their soil', () => {
    const w = world('creative');
    plant(w, [call('goldtuft')], false);
    w.run(CROPS[0].seconds + 30);
    const field = () => [...w.state.farm].sort().map((k) => `${k} ${w.state.get(...(k.split(',').map(Number) as Vec3))}`);
    const before = field();
    expect(plant(w, [{ action: 'undo_last', params: {} }], false).results[0]).toMatchObject({ ok: false });
    for (const action of ['clear_area', 'fill_area']) {
      const out = plant(w, [{ action, params: { at: 'place:ahead', size: 5, shape: 'cube' } }], false);
      expect(out.results[0].message).toContain('planted');
    }
    expect(field()).toEqual(before);
  });

  it('understands the words, offline', async () => {
    const stub = new StubAgent({ name: 'Pip', description: '', scope: '' });
    const real = createAgent({ actions: CATALOGUE, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;
    for (const agent of [stub, real]) {
      for (const text of ['plant a field here', 'Pip, plant a field of goldtuft']) {
        const input: TurnInput = { text, speaker: 'Ana', sessionId: `s${text}${agent === stub}`, history: [], context: { summary: '', candidates: buildContext(new GameState(1337), view, 'Ana').candidates } };
        expect((await agent.handle(input)).calls.map((c) => c.action), text).toEqual(['plant_field']);
      }
    }
  });

  it('answers how to make bread from the real recipes', () => {
    const answer = recipeAnswer('how do I make bread?', { ...defaultSettings(), mode: 'survival' })!;
    expect(answer).toBe('Bread: put dough in a furnace, with coal or wood to burn. Dough: you need 2 goldtuft. Goldtuft: plant goldtuft seeds on tilled soil and wait until it is ripe.');
    for (const what of ['a pie', 'soup', 'a hoe', 'goldtuft seeds']) expect(recipeAnswer(`how do I get ${what}?`, defaultSettings()), what).not.toBeNull();
  });
});

describe('raids', () => {
  it('leave crops and soil alone', () => {
    const { game, sow } = world();
    sow(5, 5);
    expect(breakable(game, [5, FLOOR, 5])).toBe(false);
    expect(breakable(game, [5, FLOOR + 1, 5])).toBe(false);
  });
});

describe('cooking', () => {
  const cooked = ['bread', 'roast_moonroot', 'toasty_beans', 'garden_soup', 'puffgourd_pie'];
  it('fills more than what it is made from', () => {
    for (const id of cooked) {
      const r = craftRecipes().find((x) => x.output.item === id && x.place === 'furnace')!;
      const input = Object.keys(r.inputs)[0];
      const from = craftRecipes().find((x) => x.output.item === input)?.inputs ?? { [input]: 1 };
      const raw = Object.entries(from).reduce((sum, [item, n]) => sum + (itemDef(item)!.food ?? 0) * n, 0);
      expect(itemDef(id)!.food, id).toBeGreaterThan(raw);
    }
  });
  it('happens in the furnace', () => {
    const { state, game, run } = world();
    const at: Vec3 = [3, FLOOR + 1, 0];
    state.set(...at, B.furnace);
    state.containers[`furnace:${at}`] = { slots: [{ item: 'dough', count: 2 }, { item: 'coal', count: 1 }, null] };
    run(smeltRecipe('dough')!.seconds! * 2 + 3);
    expect(state.containers[`furnace:${at}`].slots[2]).toEqual({ item: 'bread', count: 2 });
    expect(game.getBlock(...at)).toBeDefined();
  });
  it('uses only things that exist, all of which can be grown, dug or made', () => {
    const have = new Set(['berries', ...CROPS.flatMap((c) => [c.id, seedsOf(c.id)])]);
    const recipes = craftRecipes().filter((r) => r.id.startsWith('farming:'));
    for (let i = 0; i < 3; i++) for (const r of recipes) if (Object.keys(r.inputs).every((x) => have.has(x))) have.add(r.output.item);
    for (const r of recipes) {
      for (const item of [...Object.keys(r.inputs), r.output.item]) expect(itemDef(item), item).toBeDefined();
      expect(have, r.id).toContain(r.output.item);
    }
    for (const i of allItems()) if (i.block !== undefined) expect(blockItem(i.block), i.id).toBe(i.id);
  });
});

describe('creative', () => {
  it('places crops and saplings from the picker, on the right ground', () => {
    const { game, player, state, get, run } = world('creative');
    for (const id of [...CROPS.map((c) => seedsOf(c.id)), 'soil', 'sapling']) expect(itemDef(id)?.block, id).toBeDefined();
    expect(game.edit(player, [...plot, CROPS[2].stages[0]])).toBe(false);
    expect(game.edit(player, [...soil, B.soil])).toBe(true);
    expect(game.edit(player, [...plot, CROPS[2].stages[0]])).toBe(true);
    run(CROPS[2].seconds * 3 + 6);
    expect(get(plot)).toBe(CROPS[2].stages[3]);
    expect(game.edit(player, [...plot, B.air])).toBe(true);
    // Nothing drops. Animals may well have wandered onto the grass by now.
    expect(game.entities.filter((e) => e.def.item)).toEqual([]);
    expect(state.get(...plot)).toBe(B.air);
    expect(BLOCKS[CROPS[2].stages[3]].name).toBe('Ripe twirlbean');
  });
});

describe('a full farm', () => {
  it('is quick enough with 500 crops', () => {
    const { game, sow } = world();
    for (let i = 0; i < 500; i++) sow((i % 25) - 12, Math.floor(i / 25) - 10);
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      const start = performance.now();
      game.tick();
      times.push(performance.now() - start);
    }
    const mean = times.reduce((a, b) => a + b) / times.length;
    console.log(`500 crops: mean tick ${mean.toFixed(2)} ms, worst ${Math.max(...times).toFixed(1)} ms`);
    expect(mean).toBeLessThan(5);
  });
});
