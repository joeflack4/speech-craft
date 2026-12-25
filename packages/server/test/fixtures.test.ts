/** Torches, ladders, doors, trapdoors and furniture fixed to a build never stop it being changed, and none get lost. */
import { describe, expect, it } from 'vitest';
import {
  B, BED_HEAD, BLOCKS, DIRS, FACINGS, FACING_DIR, blockItem, isSolid, itemDef, pieceItem, shapeId, type ActionCall, type Vec3,
} from '@speech-craft/shared';
import { addItem, countItems, newSlots, type Slots } from '../src/inventory';
import type { GameState, WorldObject } from '../src/state';
import { FLOOR, arena, run, the } from './plans-kit';

type At = [number, number, number, number];
function place(state: GameState, ...cells: At[]): At[] {
  state.byPlayer = true;
  for (const [x, y, z, b] of cells) state.set(x, y, z, b);
  state.byPlayer = false;
  return cells;
}
const call = (state: GameState, action: string, params: ActionCall['params'], bag?: Slots, more: Partial<ActionCall> = {}) =>
  run(state, { action, params, ...more } as ActionCall, bag);
const on = (state: GameState, action: string, obj: WorldObject, params: ActionCall['params'] = {}, bag?: Slots) => call(state, action, { target: obj.id, ...params }, bag).results[0];

function stocked(): Slots {
  const bag = newSlots(36);
  for (const item of ['planks', 'log', 'glass', 'cobble', 'brick', 'door', 'lamp']) addItem(bag, { item, count: 64 });
  for (let i = 0; i < 4; i++) addItem(bag, { item: 'planks', count: 64 });
  addItem(bag, { item: 'brick', count: 64 });
  return bag;
}
function house(size = 3, bag?: Slots) {
  const state = arena();
  expect(call(state, 'build_structure', { structure: 'house', size, material: 'auto', at: 'place:crosshair' }, bag).results[0]).toMatchObject({ ok: true });
  return { state, obj: the(state) };
}

/** A wall torch on the outside and one inside, on the wall on that side of the house. */
function torches(state: GameState, obj: WorldObject): At[] {
  const out: At[] = [];
  const y = obj.baseY + 2;
  const [cx, cz] = obj.center;
  for (const outside of [true, false]) {
    for (const off of [0, 1, -1, 2, -2]) {
      // Walk in from the east until a wall, and hang the torch on this side of it, or walk out from the middle.
      let x = outside ? obj.max[0] + 1 : cx;
      const z = cz + off;
      const step = outside ? -1 : 1;
      for (let i = 0; i < 16 && !isSolid(state.get(x + step, y, z)); i++) x += step;
      if (state.get(x, y, z) !== B.air || !isSolid(state.get(x + step, y, z))) continue;
      out.push([x, y, z, shapeId('torch', (outside ? 3 : 1) + 1)]);
      break;
    }
  }
  return place(state, ...out);
}

/** Every fixture by hand that is standing and held. */
function standing(state: GameState, [cx, cz]: [number, number], r = 16) {
  const found: At[] = [];
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) for (let y = FLOOR; y < FLOOR + 20; y++) if (state.byHand(x, y, z)) found.push([x, y, z, state.get(x, y, z)]);
  return found;
}
function held(state: GameState, [x, y, z, b]: At): boolean {
  const s = BLOCKS[b].shape;
  if (s?.family === 'torch' && s.facing) { const [dx, dz] = FACING_DIR[FACINGS[s.facing - 1]]; return isSolid(state.get(x + dx, y, z + dz)); }
  if (s?.family === 'ladder') { const [dx, dz] = FACING_DIR[FACINGS[s.facing]]; return isSolid(state.get(x + dx, y, z + dz)); }
  return state.get(x, y - 1, z) !== B.air || !!BLOCKS[b].furniture;
}
/** Whether it has a wall or a door some way off on every side. */
const indoors = (state: GameState, [x, y, z]: At) => DIRS.every(([dx, dz]) => Array.from({ length: 12 }, (_, i) => state.get(x + dx * (i + 1), y, z + dz * (i + 1))).some((b) => b !== B.air && BLOCKS[b].shape?.family !== 'torch'));
const snapshot = (state: GameState) => {
  const out: number[] = [];
  for (let x = -14; x <= 14; x++) for (let z = -24; z <= 4; z++) for (let y = FLOOR - 1; y < FLOOR + 18; y++) out.push(state.get(x, y, z));
  return out;
};

describe('a house with torches on it', () => {
  it.each([
    ['resize_object', { change: 'bigger' }], ['resize_object', { change: 'smaller' }], ['turn_object', { direction: 'right' }],
    ['turn_object', { direction: 'around' }], ['recolor_object', { material: 'brick' }],
  ] as const)('%s %o keeps them on their walls', (action, params) => {
    const { state, obj } = house();
    const mine = torches(state, obj);
    expect(mine).toHaveLength(2);
    const before = snapshot(state);
    expect(on(state, action, obj, { ...params })).toMatchObject({ ok: true });
    const after = standing(state, obj.center);
    expect(after.map((c) => blockItem(c[3]))).toEqual(['torch', 'torch']);
    expect(after.filter((c) => !held(state, c))).toEqual([]);
    expect(after.filter((c) => indoors(state, c))).toHaveLength(1);
    expect(call(state, 'undo_last', {}).results[0].ok).toBe(true);
    expect(snapshot(state)).toEqual(before);
    expect(mine.every(([x, y, z]) => state.byHand(x, y, z))).toBe(true);
    expect(call(state, 'redo_last', {}).results[0].ok).toBe(true);
    expect(standing(state, obj.center)).toEqual(after);
  });

  it('"make it bigger" asked for as a new house does the same', () => {
    const { state, obj } = house();
    torches(state, obj);
    const out = call(state, 'build_structure', { structure: 'house', size: 4, material: 'auto', at: 'place:crosshair' }, undefined, { amends: true });
    expect(out.results[0]).toMatchObject({ ok: true });
    expect(standing(state, obj.center).filter((c) => held(state, c))).toHaveLength(2);
  });

  it('gets a door where torches are all there is in the way', () => {
    const state = arena();
    call(state, 'build_structure', { structure: 'snowman', size: 3, material: 'auto', at: 'place:crosshair' });
    const obj = the(state);
    // A torch on every face of it that a door could be cut into.
    const mine: At[] = [];
    for (let y = obj.baseY + 1; y <= obj.baseY + 4; y++) {
      for (let x = obj.min[0] - 1; x <= obj.max[0] + 1; x++) {
        for (let z = obj.min[2] - 1; z <= obj.max[2] + 1; z++) {
          if (state.get(x, y, z) !== B.air) continue;
          const way = DIRS.findIndex(([dx, dz]) => isSolid(state.get(x + dx, y, z + dz)));
          if (way >= 0) mine.push(...place(state, [x, y, z, shapeId('torch', way + 1)]));
        }
      }
    }
    expect(mine.length).toBeGreaterThan(8);
    const out = on(state, 'add_door', obj);
    expect(out).toMatchObject({ ok: true });
    const kept = standing(state, obj.center).filter((c) => blockItem(c[3]) === 'torch');
    expect(kept.length).toBeLessThanOrEqual(mine.length);
    expect(kept.filter((c) => !held(state, c))).toEqual([]);
    if (kept.length < mine.length) expect(out.message).toContain('so I took');
  });

  it('keeps a bed, a chair, a ladder, a trapdoor and a door of theirs through bigger, turned and smaller', () => {
    const { state, obj } = house();
    const [cx, cz] = obj.center;
    const y = obj.baseY + 1;
    const air = (p: Vec3) => state.get(...p) === B.air;
    const spots = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz): Vec3 => [cx + dx, y, cz + dz])).filter(air);
    const block = (item: string) => itemDef(item)!.block!;
    const foot = spots.find(([x, , z]) => air([x, y, z - 1]))!;
    place(state, [...foot, block(pieceItem('bed', 'red'))], [foot[0], y, foot[2] - 1, BED_HEAD]);
    const [chair, hatch] = spots.filter(air);
    place(state, [...chair, block(pieceItem('chair', 'white'))], [...hatch, shapeId('trapdoor')]);
    const way = (p: Vec3) => DIRS.findIndex(([dx, dz]) => isSolid(state.get(p[0] + dx, p[1], p[2] + dz)));
    const wall = [-3, -2, -1, 0, 1, 2, 3].flatMap((dx) => [-3, -2, -1, 0, 1, 2, 3].map((dz): Vec3 => [cx + dx, y + 1, cz + dz])).find((p) => air(p) && way(p) >= 0)!;
    place(state, [...wall, shapeId('ladder', way(wall))]);
    // A door of their own, in the yard beside the house.
    place(state, [obj.max[0] + 1, y, cz, shapeId('door', 1)], [obj.max[0] + 1, y + 1, cz, shapeId('door', 1, 1)]);
    const items = () => standing(state, obj.center).map((c) => blockItem(c[3])!).sort();
    const before = items();
    expect(before).toHaveLength(7);
    for (const [action, params] of [['resize_object', { change: 'bigger' }], ['turn_object', { direction: 'right' }], ['resize_object', { change: 'smaller' }]] as const) {
      const out = on(state, action, the(state), { ...params });
      expect(out).toMatchObject({ ok: true });
      // Each is there still, or was said to be taken down.
      if (!out.message.includes('so I took')) expect(items()).toEqual(before);
    }
  });
});

describe('in survival', () => {
  const total = (bag: Slots, state: GameState, centre: [number, number], item: string) =>
    (countItems(bag)[item] ?? 0) + standing(state, centre).filter((c) => blockItem(c[3]) === item).length;

  it('counts stay right through a change, undo and redo', () => {
    const bag = stocked();
    const { state, obj } = house(3, bag);
    torches(state, obj);
    const before = countItems(bag);
    for (const [action, params] of [['resize_object', { change: 'bigger' }], ['turn_object', { direction: 'left' }]] as const) {
      expect(on(state, action, the(state), { ...params }, bag)).toMatchObject({ ok: true });
      expect(total(bag, state, obj.center, 'torch')).toBe(2);
    }
    for (const action of ['undo_last', 'undo_last', 'redo_last', 'redo_last', 'undo_last', 'undo_last']) {
      expect(call(state, action, {}, bag).results[0]).toMatchObject({ ok: true });
      expect(total(bag, state, obj.center, 'torch')).toBe(2);
    }
    expect(countItems(bag)).toEqual(before);
  });

  /** A torch on the floor far from any wall of the next size: a ring of them outside can't all fit a smaller house. */
  function crowded(bag: Slots) {
    const { state, obj } = house(3, bag);
    const cells: At[] = [];
    for (let y = obj.baseY + 1; y <= obj.max[1]; y++) {
      for (let x = obj.min[0]; x <= obj.max[0]; x++) {
        for (let z = obj.min[2]; z <= obj.max[2]; z++) {
          if (state.get(x, y, z) !== B.air) continue;
          const way = DIRS.findIndex(([dx, dz]) => isSolid(state.get(x + dx, y, z + dz)));
          if (way >= 0) cells.push([x, y, z, shapeId('torch', way + 1)]);
        }
      }
    }
    place(state, ...cells);
    return { state, obj, count: cells.length };
  }

  it('gives back what has no place, says so, and undo takes it from the bag again', () => {
    const bag = stocked();
    const { state, obj, count } = crowded(bag);
    const before = countItems(bag);
    const out = on(state, 'resize_object', obj, { change: 'smaller' }, bag);
    expect(out).toMatchObject({ ok: true, message: expect.stringMatching(/I put your (\d+ )?torch(es)? back in your bag$/) });
    const back = countItems(bag).torch ?? 0;
    expect(back).toBeGreaterThan(0);
    expect(total(bag, state, obj.center, 'torch')).toBe(count);
    expect(call(state, 'undo_last', {}, bag).results[0]).toMatchObject({ ok: true });
    expect([countItems(bag), total(bag, state, obj.center, 'torch')]).toEqual([before, count]);
    expect(call(state, 'redo_last', {}, bag).results[0]).toMatchObject({ ok: true });
    expect(total(bag, state, obj.center, 'torch')).toBe(count);
  });

  it('leaves it on the ground when the bag is full', () => {
    const bag = stocked();
    const { state, obj, count } = crowded(bag);
    // Every slot taken: the spare blocks still fit on their stacks, and a torch has nowhere to go.
    for (let i = 0; i < bag.length; i++) bag[i] = bag[i] ? { ...bag[i]!, count: 1 } : { item: 'dirt', count: 64 };
    const out = call(state, 'resize_object', { target: obj.id, change: 'smaller' }, bag);
    expect(out.results[0]).toMatchObject({ ok: true, message: expect.stringContaining('on the ground') });
    expect(out.spill.length).toBeGreaterThan(0);
    expect(total(bag, state, obj.center, 'torch') + out.spill.length).toBe(count);
  });
});

it('still never removes a whole block or a chest of theirs', () => {
  const { state, obj } = house();
  const [cx, cz] = obj.center;
  const wall = place(state, ...[FLOOR + 1, FLOOR + 2, FLOOR + 3].flatMap((y) => [-2, -1, 0, 1, 2].map((dz): At => [obj.max[0] + 1, y, cz + dz, B.wool_red])),
    [cx, FLOOR + 1, obj.max[2] + 1, B.chest]);
  torches(state, obj);
  const before = snapshot(state);
  on(state, 'resize_object', obj, { change: 'bigger' });
  expect(wall.filter(([x, y, z, b]) => state.get(x, y, z) !== b)).toEqual([]);
  if (the(state) === obj) expect(snapshot(state)).toEqual(before);
});
