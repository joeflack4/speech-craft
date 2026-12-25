/** Nothing Pip does takes away what somebody placed by hand, unless that very thing was asked for. One test for each action. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { B, type ActionCall, type Vec3 } from '@speech-craft/shared';
import { boxAt } from '../src/containers';
import { addItem, countItems, newSlots, type Slots } from '../src/inventory';
import { GameState, type WorldObject } from '../src/state';
import { FLOOR, arena, plan, run, the } from './plans-kit';

type At = [number, number, number, number];
/** As a player does it (game.edit). */
function place(state: GameState, ...cells: At[]): At[] {
  state.byPlayer = true;
  for (const [x, y, z, b] of cells) state.set(x, y, z, b);
  state.byPlayer = false;
  return cells;
}
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b: number = B.brick): At[] => {
  const out: At[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([x, y, z, b]);
  return out;
};
const gone = (state: GameState, cells: At[]) => cells.filter(([x, y, z, b]) => state.get(x, y, z) !== b).length;
const call = (state: GameState, action: string, params: ActionCall['params'], more: Partial<ActionCall> = {}, bag?: Slots) =>
  run(state, { action, params, ...more } as ActionCall, bag).results[0];
const house = (state: GameState, size = 3, more: Partial<ActionCall> = {}) =>
  call(state, 'build_structure', { structure: 'house', size, material: 'auto', at: 'place:crosshair' }, more);
const on = (state: GameState, action: string, obj: WorldObject, params: ActionCall['params'] = {}) => call(state, action, { target: obj.id, ...params });
function withHouse() {
  const state = arena();
  expect(house(state).ok).toBe(true);
  return { state, obj: the(state) };
}
/** A clear spot on the floor inside a house. */
function insideOf(state: GameState, obj: WorldObject): Vec3 {
  const [cx, cz] = obj.center;
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]): Vec3 => [cx + x, obj.baseY + 1, cz + z]).find((p) => state.get(...p) === B.air)!;
}

describe('a new build goes beside what was placed by hand', () => {
  it('build a house', () => {
    const state = arena();
    const mine = place(state, ...box(-2, 2, FLOOR + 1, FLOOR + 2, -10, -10));
    expect(house(state).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
  it('add a pond', () => {
    const state = arena();
    const mine = place(state, ...box(-2, 2, FLOOR, FLOOR, -12, -8, B.planks));
    expect(call(state, 'add_feature', { feature: 'pond', size: 3, at: 'place:crosshair' }).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
  it('fill an area', () => {
    const state = arena();
    const mine = place(state, ...box(-1, 1, FLOOR, FLOOR + 1, -11, -9));
    call(state, 'fill_area', { shape: 'flat_square', material: 'wool_red', size: 3, at: 'place:crosshair' });
    expect(gone(state, mine)).toBe(0);
  });
  it('says what is in the way, and changes nothing, when it is everywhere', () => {
    const state = arena();
    const mine = place(state, ...box(-32, 32, FLOOR + 1, FLOOR + 1, -40, -4));
    const out = house(state);
    expect(out).toMatchObject({ ok: false, message: expect.stringContaining('in the way (brick)') });
    expect(gone(state, mine)).toBe(0);
    expect(state.objects.size).toBe(0);
  });
  it('a castle, round a path and a hut', () => {
    const state = arena();
    const mine = place(state, ...box(-1, 0, FLOOR, FLOOR, -24, -8, B.planks), ...box(5, 6, FLOOR + 1, FLOOR + 3, -16, -15));
    run(state, plan('castle'));
    expect(gone(state, mine)).toBe(0);
  });
});

describe('what is asked for by name still goes', () => {
  it('clear this area', () => {
    const state = arena();
    const mine = place(state, [0, FLOOR + 1, -10, B.brick]);
    expect(call(state, 'clear_area', { shape: 'cube', size: 3, at: 'place:crosshair' }).ok).toBe(true);
    expect(gone(state, mine)).toBe(1);
  });
  it('take away the house, which leaves what was put inside it', () => {
    const { state, obj } = withHouse();
    const mine = place(state, [...insideOf(state, obj), B.wool_red]);
    expect(on(state, 'remove_object', obj).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
});

describe('a field, and furniture', () => {
  it('a field tills the dirt and grass they laid, and leaves their flowers and planks', () => {
    const state = arena();
    const dirt = place(state, [0, FLOOR, -10, B.dirt]);
    const mine = place(state, [1, FLOOR + 1, -10, B.flower], [-1, FLOOR, -10, B.planks]);
    expect(call(state, 'plant_field', { crop: 'mixed', at: 'place:crosshair' }).ok).toBe(true);
    expect([gone(state, mine), gone(state, dirt), state.byHand(0, FLOOR, -10)]).toEqual([0, 1, true]);
    call(state, 'undo_last', {});
    expect([gone(state, dirt), state.byHand(0, FLOOR, -10)]).toEqual([0, true]);
  });
  it('furniture goes round their things', () => {
    const { state, obj } = withHouse();
    const mine = place(state, [...insideOf(state, obj), B.wool_red]);
    call(state, 'add_furniture', { piece: 'furniture', colour: 'usual', where: obj.id });
    expect(gone(state, mine)).toBe(0);
  });
  it('a door is not cut through a block they put in the wall', () => {
    const state = arena();
    expect(call(state, 'build_structure', { structure: 'castle_wall', size: 3, material: 'auto', at: 'place:crosshair' }).ok).toBe(true);
    const obj = the(state);
    const mine = place(state, ...obj.cells.filter((c) => c[1] > obj.baseY && c[1] <= obj.baseY + 2 && c[3] !== B.air)
      .map(([x, y, z]): At => [x, y, z, B.glass]));
    expect(mine.length).toBeGreaterThan(3);
    on(state, 'add_door', obj);
    expect(gone(state, mine)).toBe(0);
  });
});

describe('a change of material', () => {
  it('keeps a chest they put inside, contents and all', () => {
    const { state, obj } = withHouse();
    const at = insideOf(state, obj);
    place(state, [...at, B.chest]);
    boxAt(state, 'chest', at).slots[0] = { item: 'log', count: 3 };
    expect(on(state, 'recolor_object', obj, { material: 'brick' }).ok).toBe(true);
    expect([state.get(...at), state.byHand(...at), boxAt(state, 'chest', at).slots[0]]).toEqual([B.chest, true, { item: 'log', count: 3 }]);
  });
});

describe('move and copy', () => {
  /** A block of bricks where "to your right" is. */
  const wall = (state: GameState) => place(state, ...box(6, 8, FLOOR + 1, FLOOR + 2, -4, -2));
  for (const action of ['move_object', 'copy_object']) {
    it(`${action} lands next to their blocks, not on them`, () => {
      const { state, obj } = withHouse();
      const mine = wall(state);
      expect(on(state, action, obj, { to: 'place:right' }).ok).toBe(true);
      expect(gone(state, mine)).toBe(0);
    });
  }
  it('a castle moved onto a path keeps off it, or stays', () => {
    const state = arena();
    run(state, plan('camp', 2));
    const mine = place(state, ...box(4, 12, FLOOR, FLOOR, -5, -1, B.planks));
    on(state, 'move_object', the(state), { to: 'place:right' });
    expect(gone(state, mine)).toBe(0);
  });
});

describe('turn, resize and recolour', () => {
  const camp = () => {
    const state = arena();
    run(state, plan('camp', 2));
    return { state, obj: the(state) };
  };
  it('turning a camp takes a floor they laid in it round with it', () => {
    const { state, obj } = camp();
    const floor = obj.cells.filter((c) => c[1] === obj.baseY && c[3] === B.grass).slice(0, 8).map(([x, y, z]): At => [x, y, z, B.planks]);
    place(state, ...floor);
    on(state, 'turn_object', obj, { direction: 'right' });
    const after = the(state);
    const planks = after.cells.filter(([x, , z]) => state.byHand(x, after.baseY, z) && state.get(x, after.baseY, z) === B.planks);
    expect(new Set(planks.map(([x, , z]) => `${x},${z}`)).size).toBe(8);
    call(state, 'undo_last', {});
    expect(gone(state, floor)).toBe(0);
    expect(floor.every(([x, y, z]) => state.byHand(x, y, z))).toBe(true);
  });
  it('turning a camp leaves their blocks standing in the yard', () => {
    const { state, obj } = camp();
    const taken = new Set(obj.cells.filter((c) => c[1] > obj.baseY && c[3] !== B.air).map(([x, , z]) => `${x},${z}`));
    const [x, , z] = obj.cells.find(([x, y, z]) => y === obj.baseY && [-1, 0, 1].every((i) => [-1, 0, 1].every((k) => !taken.has(`${x + i},${z + k}`))))!;
    const mine = place(state, [x, obj.baseY + 1, z, B.brick], [x, obj.baseY + 2, z, B.brick]);
    on(state, 'turn_object', obj, { direction: 'right' });
    expect(gone(state, mine)).toBe(0);
  });
  it('turning a house does not land on their floor', () => {
    const state = arena();
    call(state, 'build_structure', { structure: 'pirate_ship', size: 3, material: 'auto', at: 'place:crosshair' });
    const obj = the(state);
    const [cx, cz] = obj.center;
    const used = new Set(obj.cells.filter((c) => c[3] !== B.air).map(([x, , z]) => `${x},${z}`));
    // Ground that the turned one would stand on and this one doesn't.
    const spots = obj.cells.filter((c) => c[3] !== B.air).map(([x, , z]) => [cx - (z - cz), cz + (x - cx)]).filter(([x, z]) => !used.has(`${x},${z}`));
    const mine = place(state, ...spots.flatMap(([x, z]): At[] => [[x, FLOOR, z, B.planks]]));
    expect(mine.length).toBeGreaterThan(0);
    on(state, 'turn_object', obj, { direction: 'right' });
    expect(gone(state, mine)).toBe(0);
  });
  it('making it bigger says what is in the way', () => {
    const { state, obj } = withHouse();
    const mine = place(state, ...box(obj.max[0] + 1, obj.max[0] + 3, FLOOR + 1, FLOOR + 12, obj.min[2] - 2, obj.max[2] + 2, B.wool_red));
    const before = obj.cells.map(([x, y, z]) => state.get(x, y, z));
    expect(on(state, 'resize_object', obj, { change: 'bigger' })).toMatchObject({ ok: false, message: expect.stringContaining('in the way') });
    expect(gone(state, mine)).toBe(0);
    expect(obj.cells.map(([x, y, z]) => state.get(x, y, z))).toEqual(before);
    // The same asked for as a new house of that size.
    house(state, 5, { amends: true });
    expect(gone(state, mine)).toBe(0);
  });
  it.each([['recolor_object', { material: 'brick' }], ['resize_object', { change: 'bigger' }]] as const)('%s keeps what is inside', (action, params) => {
    const { state, obj } = withHouse();
    const mine = place(state, [...insideOf(state, obj), B.wool_red]);
    expect(on(state, action, obj, { ...params }).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
  it('recolour keeps a block they changed in the wall', () => {
    const { state, obj } = withHouse();
    const [x, y, z] = obj.cells.find((c) => c[1] === obj.baseY + 1 && c[3] !== B.air)!;
    const mine = place(state, [x, y, z, B.wool_blue]);
    expect(on(state, 'recolor_object', obj, { material: 'brick' }).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
});

describe('undo and redo leave what was placed since', () => {
  it('a block broken and put back by hand stays', () => {
    const { state, obj } = withHouse();
    const [x, y, z, b] = obj.cells.find((c) => c[1] === obj.baseY + 1 && c[3] !== B.air)!;
    place(state, [x, y, z, B.air]);
    const mine = place(state, [x, y, z, b]);
    expect(call(state, 'undo_last', {}).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
    expect(obj.cells.filter((c) => c[3] !== B.air && c[1] > obj.baseY && state.get(c[0], c[1], c[2]) !== B.air)).toHaveLength(1);
  });
  it('redo does not build over it', () => {
    const { state, obj } = withHouse();
    const [x, y, z] = obj.cells.find((c) => c[1] === obj.baseY && c[3] !== B.air && c[3] !== B.grass)!;
    call(state, 'undo_last', {});
    const mine = place(state, [x, y, z, B.wool_red]);
    expect(call(state, 'redo_last', {}).ok).toBe(true);
    expect(gone(state, mine)).toBe(0);
  });
  it('in survival gives nothing back twice', () => {
    const state = arena();
    const bag = newSlots(36);
    for (const item of ['planks', 'log', 'glass', 'cobble', 'door', 'lamp', 'brick']) addItem(bag, { item, count: 64 });
    for (let i = 0; i < 2; i++) addItem(bag, { item: 'planks', count: 64 });
    const total = () => Object.values(countItems(bag)).reduce((a, b) => a + b, 0);
    const full = total();
    expect(call(state, 'build_structure', { structure: 'house', size: 2, material: 'auto', at: 'place:crosshair' }, {}, bag)).toMatchObject({ ok: true });
    const obj = the(state);
    const [x, y, z, b] = obj.cells.find((c) => c[1] === obj.baseY + 1 && c[3] !== B.air)!;
    place(state, [x, y, z, B.air]);
    const mine = place(state, [x, y, z, b]);
    const after = total();
    expect(call(state, 'undo_last', {}, {}, bag).ok).toBe(false);
    expect([total(), gone(state, mine), full > after]).toEqual([after, 0, true]);
  });
});

it('remembers them in the save, and works them out for an older one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-hands-'));
  const state = new GameState(1337);
  const y = state.ground(3, 3) + 1;
  place(state, [3, y, 3, B.brick]);
  state.save(dir);
  expect(GameState.load(dir, 1).byHand(3, y, 3)).toBe(true);
  const old = new GameState(1337);
  old.set(3, y, 3, B.brick);
  // Put back what the land had: not anybody's.
  old.set(3, y - 1, 3, B.air);
  old.set(3, y - 1, 3, new GameState(1337).get(3, y - 1, 3));
  old.save(dir);
  const file = join(dir, 'world.json');
  const data = JSON.parse(readFileSync(file, 'utf8'));
  delete data.hands;
  writeFileSync(file, JSON.stringify(data));
  const back = GameState.load(dir, 1);
  expect([back.byHand(3, y, 3), back.byHand(3, y - 1, 3)]).toEqual([true, false]);
  rmSync(dir, { recursive: true, force: true });
});
