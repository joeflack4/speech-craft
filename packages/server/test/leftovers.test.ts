/** Small survival leftovers (issue 62): slabs, stairs, falling doors and ladders, chest fronts and the rest. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, beforeEach, expect, it, vi } from 'vitest';
import {
  B, BLOCKS, BLOCK_LIST, Canvas, MOSSLING, PLAN_IDS, STRUCTURES, blockDrops, freeLeaf, blockItem, bodyBumps, blockBoxes, fenceJoins, freshVitals, isLeaves, itemDef, placement, shapeId,
  type ActionCall, type Edit, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import { boxAt, boxKind, containersIn } from '../src/containers';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import '../src/features';
import { dice, spawnCreature } from '../src/features/creatures';
import { breakable } from '../src/features/raid';
import { dropLoose } from '../src/features/shaped-blocks';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { GameState } from '../src/state';

/** A flat stone floor at height 40, and one player on it. */
function arena(mode: 'creative' | 'survival' = 'creative') {
  const state = new GameState(1337);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y < 50; y++) state.set(x, y, z, y === 40 ? B.stone : B.air);
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 41, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, [0.5, 41, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true });
  game.joined(player);
  const hold = (item: string, count = 1) => { const bag = bagOf(game, player); bag.fill(null); addItem(bag, { item, count }); game.message(player, 'survival:select', { slot: 0 }); };
  const have = () => ({ ...countItems(bagOf(game, player)) });
  return { state, game, player, sent, hold, have };
}
const top = (block: Vec3) => ({ block, adjacent: [block[0], block[1] + 1, block[2]] as Vec3, point: [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5] as Vec3 });

// Nothing rare by chance.
beforeEach(() => { dice.roll = () => 0.25; });

describe('two slabs', () => {
  it.each([['wood_slab', 'planks'], ['stone_slab', 'stone']] as const)('%s and another make %s', (slab, whole) => {
    const { state } = arena();
    state.set(0, 41, -2, B[slab]);
    expect(placement(state.get, B[slab], 'n', top([0, 41, -2]))).toEqual([[0, 41, -2, B[whole]]]);
    // Aimed into the cell of a slab, from the side of a block beside it.
    expect(placement(state.get, B[slab], 'n', { block: [1, 41, -2], adjacent: [0, 41, -2], point: [1, 41.8, -1.5] })).toEqual([[0, 41, -2, B[whole]]]);
    // From underneath an upper one.
    state.set(3, 42, -2, shapeId(slab, 0, 1));
    expect(placement(state.get, B[slab], 'n', { block: [3, 42, -2], adjacent: [3, 41, -2], point: [3.5, 42.5, -1.5] })).toEqual([[3, 42, -2, B[whole]]]);
  });
  it('of different kinds, or on the closed face, stay two', () => {
    const { state } = arena();
    state.set(0, 41, -2, B.wood_slab);
    expect(placement(state.get, B.stone_slab, 'n', top([0, 41, -2]))).toEqual([[0, 42, -2, B.stone_slab]]);
    state.set(0, 41, -2, shapeId('wood_slab', 0, 1));
    expect(placement(state.get, B.wood_slab, 'n', top([0, 41, -2]))).toEqual([[0, 42, -2, B.wood_slab]]);
  });
  it('use up one slab in survival, and only a slab will do', () => {
    const { state, game, player, hold, have } = arena('survival');
    state.set(0, 41, -2, B.wood_slab);
    hold('planks', 3);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(false);
    hold('stone_slab', 3);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(false);
    hold('wood_slab', 3);
    expect(game.edit(player, [0, 41, -2, B.stone])).toBe(false);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(true);
    expect(state.get(0, 41, -2)).toBe(B.planks);
    expect(have()).toEqual({ wood_slab: 2 });
  });
});

describe('what Pip takes the support from', () => {
  const clear = (state: GameState, game: Game, player: GamePlayer, ...cells: Vec3[]) => {
    state.drainEdits();
    for (const c of cells) state.set(...c, B.air);
    dropLoose(game, player, state.changedCells());
  };
  it.each(['creative', 'survival'] as const)('falls in %s: a door with its floor, a ladder with its wall', (mode) => {
    const { state, game, player, have } = arena(mode);
    state.set(2, 41, -3, B.stone);
    state.set(2, 42, -3, B.door);
    state.set(2, 43, -3, shapeId('door', 0, 1));
    state.set(-2, 41, -3, B.stone);
    state.set(-2, 41, -2, shapeId('ladder', 0));
    clear(state, game, player, [2, 41, -3], [-2, 41, -3]);
    expect([state.get(2, 42, -3), state.get(2, 43, -3), state.get(-2, 41, -2)]).toEqual([B.air, B.air, B.air]);
    expect(have()).toEqual(mode === 'survival' ? { door: 1, ladder: 1 } : {});
  });
  it('stays in everything Pip builds', () => {
    const wrong: string[] = [];
    const builds: ActionCall[] = [
      ...STRUCTURES.map((structure): ActionCall => ({ action: 'build_structure', params: { structure, material: 'auto', size: 4, at: 'place:crosshair' } })),
      ...PLAN_IDS.map((plan): ActionCall => ({ action: 'build_plan', params: { plan, material: 'auto', size: 2, at: 'place:crosshair' } })),
    ];
    for (const call of builds) {
      const { state, game, player } = arena();
      const view = { pos: [0.5, 41, 30.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
      state.drainEdits();
      expect(executeCalls(state, [call], buildContext(state, view, 'Ana'), 'Ana').results[0]).toMatchObject({ ok: true });
      const built = state.changedCells();
      const before = built.map((c) => state.get(...c));
      dropLoose(game, player, built);
      if (built.some((c, i) => state.get(...c) !== before[i])) wrong.push(String(Object.values(call.params)[0]));
    }
    expect(wrong).toEqual([]);
  });
});

describe('chests and furnaces', () => {
  const cell: Vec3 = [0, 41, -2];
  it.each([['n', 's'], ['e', 'w'], ['s', 'n'], ['w', 'e']] as const)('put down looking %s, face %s', (facing, front) => {
    const { state } = arena();
    for (const held of [B.chest, B.furnace]) {
      const [edit] = placement(state.get, held, facing, top([0, 40, -2])) as Edit[];
      expect(BLOCKS[edit[3]].box).toEqual({ base: held, front: 'nesw'.indexOf(front) });
      expect([boxKind(edit[3]), blockItem(edit[3])]).toEqual([BLOCKS[held].key, BLOCKS[held].key]);
    }
  });
  it('keep their old ids, and add 216 to 224', () => {
    expect([B.furnace, B.furnace_lit, B.chest]).toEqual([51, 52, 53]);
    expect(BLOCK_LIST.filter((b) => b.box && b.id > 200).map((b) => b.id).sort()).toEqual(Array.from({ length: 9 }, (_, i) => 216 + i));
  });
  it('are used up, filled, broken and saved like the old ones, whichever way they face', () => {
    const { state, game, player, hold, have } = arena('survival');
    hold('chest', 2);
    expect(game.edit(player, [...cell, B.chest_e])).toBe(true);
    expect(have()).toEqual({ chest: 1 });
    boxAt(state, 'chest', cell).slots[0] = { item: 'dirt', count: 5 };
    game.interact(player, { block: cell });
    game.message(player, 'containers:quick', { from: { area: 'box', index: 0 } });
    expect(have()).toEqual({ chest: 1, dirt: 5 });
    // A third chest may not join, whichever way the others face.
    state.set(1, 41, -2, B.chest_w);
    expect(game.edit(player, [2, 41, -2, B.chest])).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-fronts-'));
    state.save(dir);
    const again = GameState.load(dir, 1);
    rmSync(dir, { recursive: true, force: true });
    expect([again.get(...cell), again.get(1, 41, -2)]).toEqual([B.chest_e, B.chest_w]);
  });
  it('keep their front while a furnace burns and goes out', () => {
    const { state, game } = arena();
    state.set(...cell, B.furnace_n);
    boxAt(state, 'furnace', cell).slots[0] = { item: 'sand', count: 1 };
    boxAt(state, 'furnace', cell).slots[1] = { item: 'coal', count: 1 };
    game.tick();
    expect(state.get(...cell)).toBe(B.furnace_lit_n);
    for (let i = 0; i < 200 * 15; i++) game.tick();
    expect(state.get(...cell)).toBe(B.furnace_n);
    expect(boxAt(state, 'furnace', cell).slots[2]).toEqual({ item: 'glass', count: 1 });
  });
  it('move with a house, and come back with undo, facing the same way', () => {
    const { state } = arena();
    const view = { pos: [0.5, 41, 11.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
    const run = (call: ActionCall) => executeCalls(state, [call], buildContext(state, view, 'Ana'), 'Ana').results[0];
    expect(run({ action: 'build_structure', params: { structure: 'house', material: 'auto', size: 3, at: 'place:crosshair' } }).ok).toBe(true);
    const house = () => [...state.objects.values()][0];
    const spot = house().cells.find(([x, y, z, b]) => b === B.air && state.get(x, y - 1, z) !== B.air)!.slice(0, 3) as Vec3;
    state.set(...spot, B.chest_w);
    boxAt(state, 'chest', spot).slots[0] = { item: 'dirt', count: 7 };
    const id = house().id;
    expect(run({ action: 'move_object', params: { target: id, to: 'place:left' } }).ok).toBe(true);
    const at = containersIn(state, house());
    expect(at).toHaveLength(1);
    expect([state.get(...at[0]), boxAt(state, 'chest', at[0]).slots[0]]).toEqual([B.chest_w, { item: 'dirt', count: 7 }]);
    expect(run({ action: 'undo_last', params: {} }).ok).toBe(true);
    expect([state.get(...spot), boxAt(state, 'chest', spot).slots[0]]).toEqual([B.chest_w, { item: 'dirt', count: 7 }]);
  });
  it('turn their fronts with a house, and back with undo', () => {
    const { state } = arena();
    const view = { pos: [0.5, 41, 11.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
    const run = (call: ActionCall) => executeCalls(state, [call], buildContext(state, view, 'Ana'), 'Ana').results[0];
    expect(run({ action: 'build_structure', params: { structure: 'house', material: 'auto', size: 3, at: 'place:crosshair' } }).ok).toBe(true);
    const house = () => [...state.objects.values()][0];
    const spot = house().cells.find(([x, y, z, b]) => b === B.air && state.get(x, y - 1, z) !== B.air)!.slice(0, 3) as Vec3;
    state.set(...spot, B.chest);
    boxAt(state, 'chest', spot).slots[0] = { item: 'dirt', count: 7 };
    const chest = () => { const [at] = containersIn(state, house()); return [state.get(...at), boxAt(state, 'chest', at).slots[0]?.count]; };
    expect(run({ action: 'turn_object', params: { target: 'obj-1', direction: 'right' } }).ok).toBe(true);
    // Turned to the player's right, a front that looked south looks east.
    expect(chest()).toEqual([B.chest_e, 7]);
    expect(run({ action: 'undo_last', params: {} }).ok).toBe(true);
    expect(chest()).toEqual([B.chest, 7]);
    expect(run({ action: 'redo_last', params: {} }).ok).toBe(true);
    expect(chest()).toEqual([B.chest_e, 7]);
  });
  it('that Pip builds face whoever it is for', () => {
    const env = { get: () => B.air, ground: () => 40, seaLevel: 20 };
    for (const [facing, block] of [['n', B.chest], ['e', B.chest_w], ['s', B.chest_n], ['w', B.chest_e]] as const) {
      const canvas = new Canvas(env, { x: 0, z: 0, facing, size: 3, material: 'auto', seed: 1 });
      canvas.set(0, 1, 0, B.chest);
      expect(canvas.edits()[0][3]).toBe(block);
    }
  });
  it('are left alone by raiders', () => {
    const { state, game } = arena();
    for (const block of [B.chest_n, B.furnace_e, B.furnace_lit_w]) {
      state.set(...cell, block);
      expect(breakable(game, cell)).toBe(false);
    }
    state.set(...cell, B.planks);
    expect(breakable(game, cell)).toBe(true);
  });
});

describe('recolouring a house with a full chest in it', () => {
  const view = { pos: [0.5, 41, 11.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
  /** A house of Pip's with a chest of dirt on its floor and an empty furnace beside it. */
  function house(mode: 'creative' | 'survival' = 'creative') {
    const a = arena();
    const { state } = a;
    const run = (call: ActionCall) => executeCalls(state, [call], buildContext(state, view, 'Ana'), 'Ana', a.game.settings.mode === 'survival' ? bagOf(a.game, a.player) : undefined).results[0];
    expect(run({ action: 'build_structure', params: { structure: 'house', material: 'wood', size: 3, at: 'place:crosshair' } }).ok).toBe(true);
    a.game.changeSettings({ mode, peaceful: true });
    const obj = () => [...state.objects.values()][0];
    const spot = obj().cells.find(([x, y, z, b]) => b === B.air && state.get(x, y - 1, z) !== B.air && state.get(x + 1, y, z) === B.air)!.slice(0, 3) as Vec3;
    const beside: Vec3 = [spot[0] + 1, spot[1], spot[2]];
    state.set(...spot, B.chest_e);
    state.set(...beside, B.furnace);
    boxAt(state, 'chest', spot).slots[3] = { item: 'dirt', count: 9 };
    const untouched = () => expect([state.get(...spot), state.get(...beside), boxAt(state, 'chest', spot).slots[3]]).toEqual([B.chest_e, B.furnace, { item: 'dirt', count: 9 }]);
    const made = (block: number) => obj().cells.filter(([x, y, z]) => state.get(x, y, z) === block).length;
    return { ...a, run, obj, untouched, made };
  }
  const red = () => ({ action: 'recolor_object', params: { target: 'obj-1', material: 'wool_red' } }) as ActionCall;

  it('leaves the chest alone, and so do undo and redo', () => {
    const { state, run, untouched, made } = house();
    expect(run(red()).ok).toBe(true);
    const wool = made(B.wool_red);
    expect(wool).toBeGreaterThan(20);
    untouched();
    expect(run({ action: 'undo_last', params: {} }).ok).toBe(true);
    expect([...state.objects.values()]).toHaveLength(1);
    expect(made(B.wool_red)).toBe(0);
    untouched();
    expect(run({ action: 'redo_last', params: {} }).ok).toBe(true);
    expect(made(B.wool_red)).toBe(wool);
    untouched();
  });
  it('also when asked as "make it red" of what was just built', () => {
    const { run, untouched, made } = house();
    expect(run({ action: 'build_structure', params: { structure: 'house', material: 'wool_red', size: 3, at: 'place:crosshair' }, amends: true }).ok).toBe(true);
    expect(made(B.wool_red)).toBeGreaterThan(20);
    untouched();
  });
  it('still refuses another size, and to take it down', () => {
    const { run, untouched } = house();
    expect(run({ action: 'resize_object', params: { target: 'obj-1', change: 'bigger' } }).message).toMatch(/still has things in it/);
    expect(run({ action: 'remove_object', params: { target: 'obj-1' } }).message).toMatch(/still has things in it/);
    untouched();
  });
  it('costs the wool in survival, all or nothing', () => {
    const { game, player, run, untouched, made, have } = house('survival');
    expect(run(red()).message).toMatch(/I need \d+ more .*wool/);
    expect(made(B.wool_red)).toBe(0);
    untouched();
    for (const item of ['wool_red', 'wool_white']) for (let i = 0; i < 4; i++) addItem(bagOf(game, player), { item, count: 64 });
    const before = have();
    expect(run(red()).ok).toBe(true);
    untouched();
    // Every new block came out of the bag.
    expect(before.wool_red - have().wool_red!).toBe(made(B.wool_red));
    expect(run({ action: 'undo_last', params: {} }).ok).toBe(true);
    expect(have()).toEqual(before);
    untouched();
  });
});

describe('creatures and the garden', () => {
  const lying = (game: Game) => game.entities.filter((e) => e.def.item).map((e) => e.state.item);
  it.each([['a pinch', false], ['a puff', true]] as const)('leave something when beaten by %s', (_how, flies) => {
    const { game } = arena('survival');
    const fern = game.spawn('garden_pinchfern', [3.5, 41, 3.5])!;
    const by = flies ? game.spawn('garden_breezebell', [5.5, 41, 3.5])! : fern;
    const moss = spawnCreature(game, MOSSLING, [3.5, 41, 4.5])!;
    game.damageEntity(moss, 999, { entity: by });
    expect(lying(game)).toHaveLength(1);
  });
  it('leave nothing when something else gets them', () => {
    const { game } = arena('survival');
    const other = spawnCreature(game, MOSSLING, [3.5, 41, 3.5])!;
    game.damageEntity(spawnCreature(game, MOSSLING, [3.5, 41, 4.5])!, 999, { entity: other });
    game.damageEntity(other, 999, { cause: 'a fall' });
    expect(lying(game)).toEqual([]);
  });
});

describe('a hurt plant', () => {
  const at: Vec3 = [1, 41, -2];
  function garden() {
    const a = arena('survival');
    a.game.changeSettings({ mods: { garden: true } });
    a.state.set(1, 40, -2, B.dirt);
    const plant = () => a.game.entities.find((e) => e.kind === 'garden_rootknot')!;
    const dig = () => {
      a.game.message(a.player, 'survival:dig', { block: at, slot: 0 });
      vi.advanceTimersByTime(20_000);
      expect(a.game.edit(a.player, [...at, B.air])).toBe(true);
    };
    return { ...a, plant, dig };
  }
  it('stays hurt when dug up and planted again, and keeps apart from whole ones', () => {
    vi.useFakeTimers();
    const { game, player, hold, plant, dig } = garden();
    hold('rootknot');
    expect(game.edit(player, [...at, B.rootknot])).toBe(true);
    game.damageEntity(plant(), 25);
    addItem(bagOf(game, player), { item: 'rootknot', count: 2 });
    dig();
    const bag = () => bagOf(game, player).filter((s) => s);
    expect(bag()).toEqual([{ item: 'rootknot', count: 2 }, { item: 'rootknot', count: 1, used: 25 }]);
    game.message(player, 'survival:move', { from: { area: 'bag', index: 0 }, to: { area: 'bag', index: 1 } });
    // Dropping one on the other swaps them.
    expect(bag().map((s) => s!.count)).toEqual([1, 2]);
    game.message(player, 'survival:select', { slot: 0 });
    expect(game.edit(player, [...at, B.rootknot])).toBe(true);
    expect([plant().hp, plant().maxHp]).toEqual([35, 60]);
    vi.useRealTimers();
  });
  it('drops as a hurt one when its ground goes', () => {
    const { state, game, player, hold, plant } = garden();
    hold('rootknot');
    game.edit(player, [...at, B.rootknot]);
    game.damageEntity(plant(), 10);
    state.set(1, 40, -2, B.air);
    game.tick();
    game.tick();
    game.tick();
    game.tick();
    expect(game.entities.find((e) => e.def.item)!.state).toMatchObject({ item: 'rootknot', used: 10 });
  });
});

describe('leaves Pip builds for free', () => {
  it('have a kind that gives none back for each tree of the newer lands', () => {
    for (const key of ['leaves', 'willow_leaves', 'jungle_leaves', 'amber_leaves', 'gold_leaves', 'pine_needles'] as const) {
      const free = freeLeaf(B[key]);
      expect([free === B[key], isLeaves(free), BLOCKS[free].name, blockDrops(free, itemDef('shears'))]).toEqual([false, true, BLOCKS[B[key]].name, []]);
      expect(freeLeaf(free)).toBe(free);
    }
    expect(freeLeaf(B.stone)).toBe(B.stone);
  });
  const view = { pos: [0.5, 41, 11.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
  function pip() {
    const a = arena('survival');
    const run = (action: string, params: ActionCall['params']) => executeCalls(a.state, [{ action, params }], buildContext(a.state, view, 'Ana'), 'Ana', bagOf(a.game, a.player)).results[0];
    const count = (block: number) => {
      let n = 0;
      for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 41; y < 60; y++) if (a.state.get(x, y, z) === block) n++;
      return n;
    };
    /** A tree that grew by itself. */
    const grown = () => {
      for (let y = 41; y <= 44; y++) a.state.set(-6, y, -6, B.log);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) a.state.set(-6 + dx, 45, -6 + dz, B.leaves);
    };
    return { ...a, run, count, grown };
  }
  it('look and count as leaves, but give none', () => {
    const { state, game, player, run, count, have } = pip();
    expect(run('add_feature', { feature: 'tree', size: 3, at: 'place:crosshair' })).toMatchObject({ ok: false });
    for (let i = 0; i < 2; i++) addItem(bagOf(game, player), { item: 'log', count: 64 });
    expect(run('add_feature', { feature: 'tree', size: 3, at: 'place:crosshair' }).ok).toBe(true);
    expect([count(B.leaves), count(B.leaves_free) > 10]).toEqual([0, true]);
    for (const [x, y, z] of [...state.objects.values()][0].cells) {
      if (state.get(x, y, z) !== B.leaves_free) continue;
      expect(isLeaves(state.get(x, y, z))).toBe(true);
      expect(blockDrops(B.leaves_free, itemDef('shears'))).toEqual([]);
    }
    const before = count(B.leaves_free);
    expect(run('undo_last', {}).ok).toBe(true);
    expect(count(B.leaves_free)).toBe(0);
    expect(run('redo_last', {}).ok).toBe(true);
    expect([count(B.leaves_free), count(B.leaves), have().leaves]).toEqual([before, 0, undefined]);
  });
  it('are not made from real ones that are only moved, but are from a copy', () => {
    const { state, run, count, grown, game, player } = pip();
    grown();
    addItem(bagOf(game, player), { item: 'log', count: 64 });
    const real = count(B.leaves);
    const tree = () => buildContext(state, { ...view, pos: [-6, 41, 0], hit: { block: [-6, 42, -6], adjacent: [-6, 42, -5] } }, 'Ana');
    const act = (action: string) => executeCalls(state, [{ action, params: { target: 'tree@-6,41,-6', to: 'place:crosshair' } }], { ...tree(), places: new Map([['place:crosshair', [6, 41, -6] as Vec3]]) }, 'Ana', bagOf(game, player)).results[0];
    expect(act('copy_object').ok).toBe(true);
    expect([count(B.leaves), count(B.leaves_free)]).toEqual([real, real]);
    expect(run('undo_last', {}).ok).toBe(true);
    expect(act('move_object').ok).toBe(true);
    expect([count(B.leaves), count(B.leaves_free)]).toEqual([real, 0]);
  });
});

describe('raiders over water and steep ground', () => {
  /** Whether a raider 24 blocks off gets to the player's end of a wide flat floor within the time. */
  function arrives(build: (state: GameState) => void, seconds: number, raider = true): boolean {
    const state = new GameState(1337);
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 12; z++) for (let y = 30; y < 50; y++) state.set(x, y, z, y <= 40 ? B.stone : B.air);
    build(state);
    const to: Vec3 = [0.5, 41, 0.5];
    const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [...to], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    const game = new Game(state, to, { players: () => [player], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
    const it = spawnCreature(game, MOSSLING, [0.5, 41, -23.5], { stays: raider, leavesPlayers: true, target: to })!;
    for (let i = 0; i < seconds * 15; i++) {
      game.tick();
      if (Math.hypot(it.pos[0] - to[0], it.pos[2] - to[2]) < 2.5 && Math.abs(it.pos[1] - to[1]) < 1) return true;
    }
    return false;
  }
  const river = (state: GameState) => {
    for (let x = -40; x <= 40; x++) for (let z = -14; z <= -10; z++) { state.set(x, 40, z, B.air); state.set(x, 39, z, B.water); state.set(x, 38, z, B.water); }
  };
  const wall = (state: GameState) => {
    for (let x = -40; x <= 40; x++) if (x < 22 || x > 23) for (let y = 41; y <= 42; y++) state.set(x, y, -12, B.stone);
  };
  it('climb out of a river with a bank above the water', () => {
    expect(arrives(river, 20)).toBe(true);
  });
  it('go a long way round to a gap', () => {
    expect(arrives(wall, 40)).toBe(true);
    // Only raiders look that far.
    expect(arrives(wall, 40, false)).toBe(false);
  });
});

describe('stairs at a corner', () => {
  /** Stairs going up north at the middle, with a second one that runs across. */
  const corner = (z: number, facing: number, half = 0) => {
    const { state } = arena();
    const stair = shapeId('wood_stairs', 0, half);
    state.set(0, 41, 0, stair);
    state.set(0, 41, z, shapeId('stone_stairs', facing, half));
    return { state, joins: fenceJoins(state.get, stair, 0, 41, 0), stair };
  };
  it.each([[-1, 3, 1], [-1, 1, 2], [1, 3, 3], [1, 1, 4]])('with one at z %i facing %i is shape %i', (z, facing, joins) => {
    expect(corner(z, facing).joins).toBe(joins);
    expect(corner(z, facing, 1).joins).toBe(joins);
  });
  it('is straight alone, beside its own run, or across the other half', () => {
    const { state, stair } = corner(-1, 1);
    state.set(-1, 41, 0, stair);
    expect(fenceJoins(state.get, stair, 0, 41, 0)).toBe(0);
    const other = corner(-1, 1).state;
    other.set(0, 41, -1, shapeId('stone_stairs', 1, 1));
    expect(fenceJoins(other.get, stair, 0, 41, 0)).toBe(0);
  });
  it('is what you walk into', () => {
    const { state, joins, stair } = corner(-1, 1);
    expect(blockBoxes(stair, joins)).toEqual([[0, 0, 0, 1, 0.5, 1], [0.5, 0.5, 0, 1, 1, 0.5]]);
    // The quarter an outer corner lost is free above the step.
    expect(bodyBumps(state.get, [0.25, 41.5, 0.25], 0.4, 0.4)).toBeNull();
    expect(bodyBumps(state.get, [0.75, 41.5, 0.25], 0.4, 0.4)).not.toBeNull();
  });
});
