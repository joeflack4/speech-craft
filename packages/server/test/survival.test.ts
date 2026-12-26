import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B, BAG_SLOTS, BLOCKS, shapeId, digSeconds, freshVitals, handRecipes, defaultSettings, itemDef, type ActionCall, type PlayerView, type ServerMessage, type Stack, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { farmDice } from '../src/features/farming';
import { BREATH_SECONDS, HUNGER_SECONDS, forgetFall } from '../src/features/survival';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems, moveSlot, newSlots, quickMove, takeItems } from '../src/inventory';
import { settle } from '../src/materials';
import { GameState, newTransaction } from '../src/state';
import { Worlds } from '../src/worlds';

let now = 1_000_000;
// No seeds or saplings turn up by chance while digging here.
beforeEach(() => { vi.spyOn(Date, 'now').mockImplementation(() => now); farmDice.roll = () => 0.99; });
afterEach(() => { vi.restoreAllMocks(); });

const FLOOR = 40;
const stand: Vec3 = [0.5, FLOOR + 1, 0.5];

/** A flat grass floor well above the landscape, with one player on it. */
function world(mode: 'survival' | 'creative' = 'survival', state = new GameState(1337), name = 'Ana') {
  for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) state.set(x, FLOOR, z, B.grass);
  state.drainEdits();
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name, pos: [...stand], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, stand, { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  // None come by themselves: these runs are long, and they come by day too.
  game.changeSettings({ mode, features: { creatures: { on: false } } });
  game.joined(player);
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const tell = (what: string, data: unknown) => game.message(player, `survival:${what}`, data);
  const bag = () => bagOf(game, player);
  const give = (item: string, count = 1) => { expect(addItem(bag(), { item, count })).toBeNull(); };
  const have = () => ({ ...countItems(bag()) });
  /** Digs as the client does: says so, waits, then sends the edit. */
  const dig = (at: Vec3, slot = 0, seconds = digSeconds(state.get(...at), bag()[slot] ? itemDef(bag()[slot]!.item) : undefined)) => {
    tell('dig', { block: at, slot });
    now += seconds * 1000;
    return game.edit(player, [...at, B.air]);
  };
  const move = (pos: Vec3, seconds = 0.1) => { player.pos = [...pos]; run(seconds); };
  return { state, game, player, sent, run, tell, bag, give, have, dig, move };
}

describe('slots', () => {
  const stacks = (...list: (Stack | null)[]) => list;

  it('tops up, then fills empty slots, and returns what is left', () => {
    const slots = stacks({ item: 'dirt', count: 60 }, null);
    expect(addItem(slots, { item: 'dirt', count: 10 })).toBeNull();
    expect(slots).toEqual([{ item: 'dirt', count: 64 }, { item: 'dirt', count: 6 }]);
    expect(addItem(slots, { item: 'stone', count: 2 })).toEqual({ item: 'stone', count: 2 });
    expect(addItem(slots, { item: 'dirt', count: 100 })).toEqual({ item: 'dirt', count: 42 });
    const tools = newSlots(2);
    addItem(tools, { item: 'wooden_axe', count: 2, used: 5 });
    expect(tools).toEqual([{ item: 'wooden_axe', count: 1, used: 5 }, { item: 'wooden_axe', count: 1, used: 5 }]);
  });

  it('takes all of what is asked for or nothing', () => {
    const slots = stacks({ item: 'dirt', count: 5 }, null, { item: 'dirt', count: 5 });
    expect(takeItems(slots, 'dirt', 11)).toBe(false);
    expect(countItems(slots).dirt).toBe(10);
    expect(takeItems(slots, 'dirt', 7)).toBe(true);
    expect(slots).toEqual([{ item: 'dirt', count: 3 }, null, null]);
  });

  it('merges, swaps and splits', () => {
    const a = stacks({ item: 'dirt', count: 7 }, { item: 'stone', count: 1 });
    const b = stacks(null, { item: 'dirt', count: 62 });
    expect(moveSlot(a, 0, b, 0, true)).toBe(true);
    expect([a[0]!.count, b[0]!.count]).toEqual([3, 4]);
    expect(moveSlot(a, 0, b, 1)).toBe(true);
    expect([a[0]!.count, b[1]!.count]).toEqual([1, 64]);
    expect(moveSlot(a, 0, a, 1)).toBe(true);
    expect(a.map((s) => s!.item)).toEqual(['stone', 'dirt']);
    for (const [i, j] of [[0, 0], [-1, 0], [0, 9], [1.5, 0], [Number.NaN, 0]]) expect(moveSlot(a, i, a, j)).toBe(false);
    expect(quickMove(b, 0, a)).toBe(true);
    expect([b[0], a[1]!.count]).toEqual([null, 5]);
  });
});

describe('digging and placing', () => {
  const at: Vec3 = [2, FLOOR + 1, 0];

  it('breaks only after long enough, within reach, and collects the drop', () => {
    const { state, game, player, tell, have, dig } = world();
    state.set(...at, B.log);
    expect(game.edit(player, [...at, B.air])).toBe(false);
    expect(dig(at, 0, 1)).toBe(false);
    tell('dig', { block: at, slot: 0 });
    now += 10_000;
    state.set(...at, B.stone);
    expect(game.edit(player, [...at, B.air]), 'changed since').toBe(false);
    state.set(...at, B.log);
    expect(dig(at)).toBe(true);
    expect(state.get(...at)).toBe(B.air);
    expect(have()).toEqual({ log: 1 });
    state.set(20, FLOOR + 1, 0, B.log);
    expect(dig([20, FLOOR + 1, 0])).toBe(false);
    tell('dig', { block: 'here', slot: 99 });
  });

  it('is quicker with the right tool, which wears out', () => {
    const { state, give, bag, dig, have } = world();
    state.set(...at, B.stone);
    expect(dig(at)).toBe(true);
    expect(have()).toEqual({});
    give('wooden_pickaxe');
    bag()[0]!.used = 58;
    state.set(...at, B.stone);
    expect(dig(at)).toBe(true);
    expect(have()).toEqual({ wooden_pickaxe: 1, cobble: 1 });
    expect(bag()[0]!.used).toBe(59);
    state.set(...at, B.stone);
    expect(dig(at)).toBe(true);
    expect(have()).toEqual({ cobble: 2 });
  });

  it('does not let another tool stand in', () => {
    const { state, give, bag, tell, game, player } = world();
    give('stone_pickaxe');
    state.set(...at, B.stone);
    tell('dig', { block: at, slot: 0 });
    now += 2000;
    bag()[0] = null;
    expect(game.edit(player, [...at, B.air])).toBe(false);
  });

  it('turns some leaves into food, and drops what does not fit', () => {
    const { state, dig, have, bag, sent } = world();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    state.set(...at, B.leaves);
    dig(at);
    expect(have()).toEqual({ berries: 1 });
    random.mockReturnValue(0.12);
    state.set(...at, B.leaves);
    dig(at);
    expect(have()).toEqual({ berries: 1, leaves: 1 });
    state.set(2, FLOOR + 1, 1, B.log);
    state.set(...at, B.leaves);
    dig(at);
    expect(have().apple).toBe(1);
    bag().fill({ item: 'brick', count: 64 });
    state.set(...at, B.dirt);
    expect(dig(at)).toBe(true);
    expect(have()).toEqual({ brick: 64 * BAG_SLOTS });
    expect(sent).toContainEqual({ type: 'feature', name: 'survival:hint', data: 'Your bag is full!' });
  });

  it('places from the held slot, and only what is there', () => {
    const { state, game, player, give, tell, have } = world();
    expect(game.edit(player, [...at, B.planks])).toBe(false);
    give('planks');
    expect(game.edit(player, [2, FLOOR, 0, B.planks]), 'not over a block').toBe(false);
    expect(game.edit(player, [...at, B.brick])).toBe(false);
    tell('select', { slot: 3 });
    expect(game.edit(player, [...at, B.planks])).toBe(false);
    tell('select', { slot: 0 });
    expect(game.edit(player, [...at, B.planks])).toBe(true);
    expect(state.get(...at)).toBe(B.planks);
    expect(have()).toEqual({});
    expect(game.edit(player, [3, FLOOR + 1, 0, B.planks])).toBe(false);
  });
});

describe('crafting', () => {
  it('makes things from what is in the bag, checked by the server', () => {
    const { tell, give, have, bag } = world();
    tell('craft', { id: 'survival:planks' });
    expect(have()).toEqual({});
    give('log', 2);
    tell('craft', { id: 'survival:planks' });
    tell('craft', { id: 'survival:planks' });
    tell('craft', { id: 'survival:stick' });
    tell('craft', { id: 'survival:wooden_pickaxe' });
    tell('craft', { id: 'nothing' });
    expect(have()).toEqual({ planks: 3, stick: 2, wooden_pickaxe: 1 });
    bag().fill({ item: 'brick', count: 64 });
    bag()[0] = { item: 'log', count: 2 };
    tell('craft', { id: 'survival:planks' });
    expect(bag()[0]).toEqual({ item: 'log', count: 2 });
    expect(handRecipes(defaultSettings()).map((r) => r.output.item)).toContain('stone_pickaxe');
  });
});

describe('hunger, falls and water', () => {
  it('gets hungry, faster when running, and never starves below one heart', () => {
    const { player, run, move } = world();
    expect(player.vitals.hunger).toBe(20);
    run(HUNGER_SECONDS * 2);
    expect(player.vitals.hunger).toBeCloseTo(18, 0);
    for (let i = 1; i <= HUNGER_SECONDS * 10; i++) move([Math.abs((i % 80) - 40) * 0.7 - 14, FLOOR + 1, 0.5]);
    expect(player.vitals.hunger).toBeCloseTo(15, 0);
    player.vitals.hunger = 0;
    run(300);
    expect(player.vitals.hp).toBe(2);
    expect(player.vitals.dead).toBe(false);
  });

  it('heals when well fed, and eating fills up', () => {
    const { player, run, give, tell, have } = world();
    player.vitals.hp = 10;
    run(9);
    expect(player.vitals.hp).toBe(12);
    give('apple', 2);
    player.vitals.hunger = 10;
    tell('eat', { slot: 0 });
    tell('eat', { slot: 0 });
    expect(player.vitals.hunger).toBe(14);
    expect(have()).toEqual({ apple: 1 });
    run(1);
    player.vitals.hunger = 20;
    tell('eat', { slot: 0 });
    expect(have()).toEqual({ apple: 1 });
  });

  it('hurts for a long fall, but not a short one or one into water', () => {
    const fall = (height: number, setup?: (w: ReturnType<typeof world>) => void) => {
      const w = world();
      // Past the moment of grace after switching to survival.
      w.run(3);
      setup?.(w);
      w.move(stand);
      for (let y = FLOOR + 1; y <= FLOOR + 1 + height; y += 3) w.move([0.5, y, 0.5]);
      w.move([0.5, FLOOR + 1 + height, 0.5]);
      for (let y = FLOOR + height - 2; y > FLOOR + 1; y -= 3) w.move([0.5, y, 0.5]);
      w.move(stand, 0.2);
      return 20 - w.player.vitals.hp;
    };
    expect(fall(3)).toBe(0);
    expect(fall(9)).toBe(6);
    expect(fall(9, (w) => w.state.set(0, FLOOR + 1, 0, B.water))).toBe(0);
    expect(fall(9, (w) => w.game.changeSettings({ mode: 'creative' }))).toBe(0);
  });

  it('forgives teleports, respawns and a change of mode in mid air', () => {
    const { game, player, move, state } = world();
    state.set(20, FLOOR + 15, 0, B.stone);
    move(stand, 3);
    move([20.5, FLOOR + 16, 0.5]);
    move(stand);
    expect(player.vitals.hp).toBe(20);
    move([0.5, FLOOR + 3, 0.5]);
    move([0.5, FLOOR + 6, 0.5]);
    forgetFall(player);
    move(stand, 3);
    expect(player.vitals.hp).toBe(20);
    game.changeSettings({ mode: 'creative' });
    move([0.5, FLOOR + 20, 0.5]);
    game.changeSettings({ mode: 'survival' });
    move([0.5, FLOOR + 12, 0.5]);
    move(stand);
    expect(player.vitals.hp).toBe(20);
  });

  it('runs out of air under water', () => {
    const { state, player, run } = world();
    for (let y = FLOOR + 1; y < FLOOR + 4; y++) state.set(0, y, 0, B.water);
    run(BREATH_SECONDS);
    expect(player.vitals.hp).toBe(20);
    run(3.5);
    expect(player.vitals.hp).toBeLessThan(20);
  });

  it('keeps the bag through death', () => {
    const { game, player, give, have } = world();
    give('log', 3);
    game.damagePlayer(player, 99, 'a test');
    game.respawn(player);
    expect(player.vitals.hunger).toBe(20);
    expect(have()).toEqual({ log: 3 });
  });
});

describe('landing on breezestone', () => {
  const soft = 'Puff! The breezestone softened your landing.';
  /** Falls `height` blocks to stand at `to`, after putting blocks under it. */
  function drop(height: number, blocks: [number, number, number, number][] = [], to: Vec3 = stand, mode: 'survival' | 'creative' = 'survival') {
    const w = world(mode);
    w.run(3);
    for (const [x, y, z, b] of blocks) w.state.set(x, y, z, b);
    w.move(to);
    for (let y = to[1]; y < to[1] + height; y += 3) w.move([to[0], y, to[2]]);
    w.move([to[0], to[1] + height, to[2]]);
    for (let y = to[1] + height - 2; y > to[1]; y -= 3) w.move([to[0], y, to[2]]);
    w.move(to, 0.2);
    const hinted = w.sent.some((m) => m.type === 'feature' && m.data === soft);
    return { hurt: 20 - w.player.vitals.hp, hinted };
  }
  const under = (b: number): [number, number, number, number][] => [[0, FLOOR, 0, b]];

  it('does a third of the harm, on the ore and on the block', () => {
    for (const block of [B.breezestone_ore, B.breezestone_block]) {
      expect([3, 5, 9, 15, 23].map((h) => drop(h, under(block)).hurt)).toEqual([0, 0, 2, 4, 6]);
    }
    expect([3, 5, 9, 15, 23].map((h) => drop(h).hurt)).toEqual([0, 2, 6, 12, 20]);
    expect(drop(9, under(B.breezestone_block)).hinted).toBe(true);
    expect(drop(3, under(B.breezestone_block)).hinted).toBe(false);
    expect(drop(9).hinted).toBe(false);
  });

  it('changes nothing for other blocks', () => {
    for (const block of [B.stone, B.lanternstone_block, B.diamond_block, B.glass, B.leaves, B.wool_white]) expect(drop(9, under(block))).toEqual({ hurt: 6, hinted: false });
  });

  it('counts half on the edge of one, but not beside it', () => {
    const beside: [number, number, number, number][] = [[1, FLOOR, 0, B.breezestone_block]];
    expect(drop(9, beside, [0.8, FLOOR + 1, 0.5]).hurt).toBe(2);
    expect(drop(9, beside, [0.6, FLOOR + 1, 0.5]).hurt).toBe(6);
    expect(drop(9, [[1, FLOOR, 1, B.breezestone_block]], [0.8, FLOOR + 1, 0.8]).hurt).toBe(2);
  });

  it('is no help from under a slab or a ladder, and water still takes all the harm away', () => {
    const covered: [number, number, number, number][] = [...under(B.breezestone_block), [0, FLOOR + 1, 0, shapeId('stone_slab')]];
    expect(drop(9, covered, [0.5, FLOOR + 1.5, 0.5])).toEqual({ hurt: 6, hinted: false });
    const ladder = shapeId('ladder');
    const hanging: [number, number, number, number][] = [...under(B.breezestone_block), [0, FLOOR + 1, 0, ladder], [0, FLOOR + 2, 0, ladder], [0, FLOOR + 3, 0, ladder]];
    expect(drop(9, hanging, [0.5, FLOOR + 3, 0.5])).toEqual({ hurt: 6, hinted: false });
    // At the foot of a ladder the breezestone is what is landed on.
    expect(drop(9, [...under(B.breezestone_block), [0, FLOOR + 1, 0, ladder]]).hurt).toBe(2);
    expect(drop(9, [...under(B.breezestone_block), [0, FLOOR + 1, 0, B.water]])).toEqual({ hurt: 0, hinted: false });
  });

  it('leaves creative alone', () => {
    expect(drop(9, under(B.breezestone_block), stand, 'creative')).toEqual({ hurt: 0, hinted: false });
  });
});

describe('saving', () => {
  it('keeps bags, health and hunger by name, through a change of mode and a restart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-survival-'));
    try {
      const first = world('survival', new GameState(1337), 'Ana');
      first.give('log', 3);
      first.player.vitals.hp = 7;
      first.player.vitals.hunger = 9;
      first.game.left(first.player);
      first.game.changeSettings({ mode: 'creative' });
      expect(first.player.vitals.hunger).toBeNull();
      first.game.changeSettings({ mode: 'survival' });
      expect(first.player.vitals.hunger).toBe(9);
      first.state.save(dir);
      const back = world('survival', GameState.load(dir, 1), 'ANA');
      expect(back.have()).toEqual({ log: 3 });
      expect([back.player.vitals.hp, back.player.vitals.hunger]).toEqual([7, 9]);
      const other = world('survival', GameState.load(dir, 1), '__proto__');
      expect(other.have()).toEqual({});
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('can make a world that starts in survival', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sc-worlds-'));
    try {
      const worlds = new Worlds(dir, 1337);
      for (const mode of ['survival', 'creative'] as const) {
        const state = worlds.open(worlds.create(mode, undefined, mode).id);
        const game = new Game(state, stand, { players: () => [], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
        expect(game.settings).toMatchObject({ mode, peaceful: mode === 'creative' });
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('creative is as it was', () => {
  it('edits freely, has no hunger, and ignores survival messages', () => {
    const { state, game, player, run, tell, move, sent } = world('creative');
    expect(game.edit(player, [2, FLOOR, 0, B.air])).toBe(true);
    expect(game.edit(player, [2, FLOOR, 0, B.brick])).toBe(true);
    expect(game.edit(player, [2, FLOOR, 0, B.glass])).toBe(true);
    tell('craft', { id: 'survival:planks' });
    tell('dig', { block: [2, FLOOR, 0], slot: 0 });
    for (let y = FLOOR + 1; y < FLOOR + 20; y += 3) move([0.5, y, 0.5]);
    move(stand);
    run(60);
    expect(player.vitals).toEqual(freshVitals());
    expect(sent.some((m) => (m.type === 'feature' && !m.name.startsWith('map:')) || m.type === 'vitals')).toBe(false);
    expect(state.get(2, FLOOR, 0)).toBe(B.glass);
  });
});

describe("Pip's blocks in survival", () => {
  function pip(mode: 'survival' | 'creative' = 'survival') {
    const w = world(mode);
    const view = (dx: number, dz: number): PlayerView => ({ pos: [...stand], yaw: 0, pitch: -0.3, hit: { block: [dx, FLOOR, dz], adjacent: [dx, FLOOR + 1, dz] } });
    const say = (action: string, params: Record<string, string | number> = {}, at: [number, number] = [0, -10]) => {
      const ctx = buildContext(w.state, view(...at), 'Ana');
      const here = ctx.candidates.find((c) => c.refType === 'place' && c.focused)!.id;
      const object = ctx.candidates.find((c) => c.refType === 'object')?.id ?? '';
      const full: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(params)) full[k] = v === 'here' ? here : v === 'it' ? object : v;
      const call: ActionCall = { action, params: full };
      return executeCalls(w.state, [call], ctx, 'Ana', w.game.settings.mode === 'survival' ? w.bag() : undefined).results[0];
    };
    const count = (block: number) => { let n = 0; for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) for (let y = FLOOR - 1; y < FLOOR + 16; y++) if (w.state.get(x, y, z) === block) n++; return n; };
    const floor = (size = 1) => say('fill_area', { shape: 'flat_square', material: 'wood', size, at: 'here' });
    return { ...w, say, count, floor };
  }

  it('builds only when every block is there, and says what is missing', () => {
    const { floor, give, have, count, state } = pip();
    give('planks', 5);
    const no = floor();
    expect(no).toMatchObject({ ok: false, message: 'I need 4 more planks for that' });
    expect([count(B.planks), have().planks, state.objects.size, state.undoStack.length]).toEqual([0, 5, 0, 0]);
    give('planks', 5);
    expect(floor().ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([9, 1]);
  });

  it('charges one door for a doorway, and still hands everything back afterwards', () => {
    const w = pip();
    for (const [item, n] of [['planks', 300], ['log', 128], ['glass', 60], ['lamp', 10], ['brick', 200], ['cobble', 200], ['door', 5]] as const) w.give(item, n);
    const before = w.have();
    const built = w.say('build_structure', { structure: 'house', at: 'here', size: 3, material: 'wood' });
    expect(built.message).toMatch(/^I built/);
    expect(w.have().door).toBe(4);
    const id = w.state.lastBy.get('Ana')!;
    // An opened door is still the one that was paid for.
    const [x, y, z, block] = w.state.objects.get(id)!.cells.find((c) => BLOCKS[c[3]].shape?.family === 'door')!;
    w.state.set(x, y, z, block + 8);
    expect(w.say('undo_last').ok).toBe(true);
    expect(w.have()).toEqual(before);
  });

  it('charges for a door it adds, and keeps what the building already cost', () => {
    const w = pip();
    for (let y = 1; y <= 3; y++) for (let x = -2; x <= 2; x++) w.state.set(x, FLOOR + y, -10, B.air);
    w.give('planks', 200);
    expect(w.say('fill_area', { shape: 'flat_square', material: 'wood', size: 1, at: 'here' }).ok).toBe(true);
    const obj = w.state.objects.get(w.state.lastBy.get('Ana')!)!;
    const tx = newTransaction('Ana');
    w.give('door');
    const [x, y, z] = obj.cells[0];
    w.state.amend(obj, [[x, y + 1, z, shapeId('door')], [x, y + 2, z, shapeId('door', 0, 1)]], tx);
    expect(settle(w.bag(), tx, newTransaction('Ana'), false).problem).toBeNull();
    expect(w.have()).toEqual({ planks: 191 });
    expect(w.say('remove_object', { target: 'it' }).ok).toBe(true);
    expect(w.have()).toEqual({ planks: 200, door: 1 });
  });

  it('gives no free blocks', () => {
    const { say, have } = pip();
    expect(say('give_block', { block: 'glass' })).toMatchObject({ ok: false });
    expect(have()).toEqual({});
  });

  it('pays stone with cobblestone and gets cobblestone back', () => {
    const { say, give, have } = pip();
    give('cobble', 9);
    expect(say('fill_area', { shape: 'flat_square', material: 'stone', size: 1, at: 'here' }).ok).toBe(true);
    expect(have()).toEqual({});
    expect(say('remove_object', { target: 'it' }).ok).toBe(true);
    expect(have()).toEqual({ cobble: 9 });
  });

  it('gives back what was used once, by undo, and takes it again for redo', () => {
    const { say, floor, give, have, count } = pip();
    give('planks', 9);
    floor();
    expect(say('undo_last').ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([0, 9]);
    expect(say('undo_last').ok).toBe(false);
    expect(have().planks).toBe(9);
    expect(say('redo_last').ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([9, undefined]);
  });

  it('will not undo or redo once blocks have been dug out of it', () => {
    const { say, give, have, count, dig, state } = pip();
    give('planks', 9);
    say('fill_area', { shape: 'flat_square', material: 'wood', size: 1, at: 'here' }, [0, -4]);
    const cells = [...state.objects.values()][0].cells;
    const near = cells.reduce((a, b) => (b[2] > a[2] ? b : a)).slice(0, 3) as Vec3;
    // Slot 1 is empty: this is a bare hand, and the plank goes into the bag.
    expect(dig(near, 1, 100)).toBe(true);
    const total = () => count(B.planks) + (have().planks ?? 0);
    expect(total()).toBe(9);
    expect(say('undo_last')).toMatchObject({ ok: false, message: "some of it has changed since, so I can't do that" });
    expect(total()).toBe(9);
  });

  it('removes a build once, handing back only what is still there', () => {
    const { say, floor, give, have, state, count } = pip();
    give('planks', 9);
    floor();
    const [x, y, z] = [...state.objects.values()][0].cells[0];
    state.set(x, y, z, B.air);
    expect(say('remove_object', { target: 'it' }).ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([0, 8]);
    // Undoing the removal takes them back again.
    expect(say('undo_last').ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([8, undefined]);
  });

  it('moves and copies without making blocks', () => {
    const { say, floor, give, have, count } = pip();
    give('planks', 9);
    floor();
    expect(say('move_object', { target: 'it', to: 'here' }, [10, -10]).ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([9, undefined]);
    expect(say('copy_object', { target: 'it', to: 'here' }, [-12, -12])).toMatchObject({ ok: false });
    expect(count(B.planks)).toBe(9);
    give('planks', 9);
    expect(say('copy_object', { target: 'it', to: 'here' }, [-12, -12]).ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([18, undefined]);
  });

  it('charges or repays the difference when resizing and recolouring', () => {
    const { say, floor, give, have, count, state } = pip();
    give('planks', 25);
    floor();
    expect(say('resize_object', { target: 'it', change: 'bigger' }).ok).toBe(true);
    const big = count(B.planks);
    expect(big).toBeGreaterThan(9);
    expect(big + (have().planks ?? 0)).toBe(25);
    expect(say('resize_object', { target: 'it', change: 'smaller' }).ok).toBe(true);
    expect([count(B.planks), have().planks]).toEqual([9, 16]);
    expect(say('recolor_object', { target: 'it', material: 'brick' })).toMatchObject({ ok: false, message: 'I need 9 more brick for that' });
    expect([count(B.planks), state.objects.size]).toEqual([9, 1]);
    give('brick', 9);
    expect(say('recolor_object', { target: 'it', material: 'brick' }).ok).toBe(true);
    expect([count(B.planks), count(B.brick), have().planks, have().brick]).toEqual([0, 9, 25, undefined]);
  });

  it('gets nothing from taking down a creative build, and pays to undo that', () => {
    const { game, say, floor, have, count } = pip('creative');
    floor();
    game.changeSettings({ mode: 'survival' });
    expect(say('remove_object', { target: 'it' }).ok).toBe(true);
    expect(have()).toEqual({});
    expect(say('undo_last').ok).toBe(true);
    expect(count(B.planks)).toBe(9);
    // That undo put back what Pip had taken away without paying out, so it costs nothing.
    expect(have()).toEqual({});
  });
});

describe('doors, ladders and stairs in survival', () => {
  const at: Vec3 = [2, FLOOR + 1, 0];

  it('places any direction from one item, and gives back one door for both halves', () => {
    const { state, game, player, tell, give, have, dig } = world();
    give('door');
    tell('select', { slot: 0 });
    expect(game.edit(player, [...at, B.ladder])).toBe(false);
    expect(game.edit(player, [...at, shapeId('door', 1)])).toBe(true);
    expect(state.get(2, FLOOR + 2, 0)).toBe(shapeId('door', 1, 1));
    expect(have()).toEqual({});
    game.interact(player, { block: at });
    expect(BLOCKS[state.get(...at)].shape!.open).toBe(1);
    expect(dig([2, FLOOR + 2, 0])).toBe(true);
    expect(state.get(...at)).toBe(B.air);
    expect(have()).toEqual({ door: 1 });
  });

  it('puts what falls in the bag', () => {
    const { state, have, dig } = world();
    state.set(...at, shapeId('door'));
    state.set(2, FLOOR + 2, 0, shapeId('door', 0, 1));
    expect(dig([2, FLOOR, 0])).toBe(true);
    expect(have()).toEqual({ dirt: 1, door: 1 });
  });

  it('does not hurt to climb down a ladder or stairs', () => {
    const { state, player, run, move } = world();
    for (let y = 1; y <= 8; y++) state.set(0, FLOOR + y, 0, shapeId('ladder'));
    run(3);
    for (let y = 9; y >= 1; y -= 0.5) move([0.5, FLOOR + y, 0.5]);
    for (let i = 0; i < 8; i++) state.set(i, FLOOR + 8 - i, 5, B.wood_stairs);
    for (let i = 0; i < 8; i++) move([i + 0.5, FLOOR + 8.5 - i, 5.5]);
    expect(player.vitals.hp).toBe(player.vitals.maxHp);
  });
});
