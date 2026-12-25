import { describe, expect, it } from 'vitest';
import { createAgent, SessionMemory } from '@speech-craft/effects';
import { B, BED_HEAD, BLOCK_LIST, CATALOGUE, GROUPS, blockBoxes, shapeId, turnBlock, type ActionCall, type Box, type Vec3 } from '@speech-craft/shared';
import { boxAt } from '../src/containers';
import { buildContext } from '../src/context';
import { saidWay } from '../src/turn';
import { addItem, countItems, newSlots, type Slots } from '../src/inventory';
import type { GameState, WorldObject } from '../src/state';
import { FLOOR, arena, floating, plan, run, the, view, type Land } from './plans-kit';

/** Every block that isn't air round the build, to compare. */
function snapshot(state: GameState, [cx, cz]: [number, number], r = 16): string[] {
  const out: string[] = [];
  for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) for (let y = FLOOR - 6; y < FLOOR + 24; y++) {
    const b = state.get(x, y, z);
    if (b !== B.air) out.push(`${x},${y},${z}:${b}`);
  }
  return out;
}
const build = (state: GameState, structure: string, size = 3, bag?: Slots) =>
  run(state, { action: 'build_structure', params: { structure, size, material: 'auto', at: 'place:crosshair' } }, bag);
const turn = (state: GameState, obj: WorldObject, direction = 'right', bag?: Slots, from = view) =>
  run(state, { action: 'turn_object', params: { target: obj.id, direction } } as ActionCall, bag, from);
const count = (state: GameState, obj: WorldObject, want: (b: number) => boolean) => obj.cells.filter((c) => want(state.get(c[0], c[1], c[2]))).length;

describe('turning blocks', () => {
  it('turns every shaped block and piece of furniture, and four turns bring it back', () => {
    const rotated = (boxes: readonly Box[]) => boxes.map(([x0, y0, z0, x1, y1, z1]) => [1 - z1, y0, x0, 1 - z0, y1, x1].join()).sort();
    for (const { id, key, shape, furniture } of BLOCK_LIST) {
      let b = id;
      for (let i = 0; i < 4; i++) b = turnBlock(b, 1);
      expect(b, key).toBe(id);
      expect(turnBlock(turnBlock(id, 3), 1), key).toBe(id);
      const directed = shape ? !/slab|fence/.test(shape.family) && !(shape.family === 'torch' && !shape.facing) : ['bed_head', 'chair', 'wardrobe'].includes(furniture?.piece ?? '');
      if (directed) expect(blockBoxes(turnBlock(id, 1)).map((x) => x.join()).sort(), key).toEqual(rotated(blockBoxes(id)));
    }
  });
});

/** A house with a chest that has things in it, a torch and a ladder put in by hand, and furniture. */
function home(land: Land = 'flat') {
  const state = arena(land);
  build(state, 'house');
  run(state, { action: 'add_furniture', params: { piece: 'furniture', colour: 'usual', where: the(state).id } });
  const obj = the(state);
  const [cx, cz] = obj.center;
  const y = obj.baseY + 1;
  const free = (dx: number) => [-1, 0, 1].map((dz): Vec3 => [cx + dx, y, cz + dz]).find((p) => state.get(...p) === B.air)!;
  const chest = free(0);
  state.set(...chest, B.chest);
  boxAt(state, 'chest', chest).slots[0] = { item: 'diamond', count: 5 };
  const spot = [free(1), free(-1), free(2)].find((p) => p && state.get(...p) === B.air)!;
  state.set(...spot, shapeId('torch', 0));
  return { state, obj };
}
const held = (state: GameState) => Object.values(state.containers).flatMap((box) => box.slots.filter(Boolean));

describe('turning a build', () => {
  it('takes furniture, chests and what was added by hand round with it, and back again', () => {
    const { state, obj } = home();
    const before = snapshot(state, obj.center);
    const kinds = (o: WorldObject) => [count(state, o, (b) => !!BLOCK_LIST.find((d) => d.id === b)?.furniture), count(state, o, (b) => b >= BED_HEAD && b < BED_HEAD + 4)];
    const pieces = kinds(obj);
    for (let i = 0; i < 4; i++) {
      expect(turn(state, the(state)).results[0]).toMatchObject({ ok: true, message: 'I turned the house to the right' });
      expect(kinds(the(state))).toEqual(pieces);
      expect(held(state)).toEqual([{ item: 'diamond', count: 5 }]);
      expect(floating(state, the(state))).toEqual([]);
    }
    expect(snapshot(state, obj.center)).toEqual(before);
    expect(the(state).recipe!.args.facing).toBe('n');
  });

  it('can be undone and redone', () => {
    const { state, obj } = home();
    const before = snapshot(state, obj.center);
    turn(state, obj, 'around');
    const after = snapshot(state, obj.center);
    expect(after).not.toEqual(before);
    run(state, { action: 'undo_last', params: {} });
    expect(snapshot(state, obj.center)).toEqual(before);
    expect(held(state)).toHaveLength(1);
    run(state, { action: 'redo_last', params: {} });
    expect(snapshot(state, obj.center)).toEqual(after);
    expect(held(state)).toHaveLength(1);
  });

  it('turns to face the player, and says when it already does', () => {
    const state = arena();
    build(state, 'house');
    expect(turn(state, the(state), 'toward_me').results[0]).toMatchObject({ ok: false, message: 'The house is facing you already' });
    const [cx, cz] = the(state).center;
    const east = { ...view, pos: [cx + 14.5, FLOOR + 1, cz + 0.5] as Vec3, yaw: Math.PI / 2 };
    expect(turn(state, the(state), 'toward_me', undefined, east).results[0]).toMatchObject({ ok: true });
    expect(the(state).recipe!.args.facing).toBe('w');
  });

  it('costs nothing in survival, and undo and removing give the same back', () => {
    const state = arena();
    const bag = newSlots(36);
    for (const item of ['planks', 'log', 'brick', 'glass', 'cobble', 'door', 'lamp', 'flower', 'dirt', 'chest']) addItem(bag, { item, count: 192 });
    expect(build(state, 'house', 3, bag).results[0].message).toBe('I built a house');
    const paid = countItems(bag);
    turn(state, the(state), 'right', bag);
    turn(state, the(state), 'around', bag);
    expect(countItems(bag)).toEqual(paid);
    run(state, { action: 'undo_last', params: {} }, bag);
    expect(countItems(bag)).toEqual(paid);
  });

  it('leaves it as it was when there is no room', () => {
    const state = arena();
    build(state, 'pirate_ship', 2);
    const ship = the(state);
    const [cx, cz] = ship.center;
    for (let y = FLOOR + 1; y < FLOOR + 4; y++) state.set(cx, y, cz + 6, B.brick);
    const before = snapshot(state, ship.center);
    const out = turn(state, ship);
    expect(out.results[0].message).toContain("isn't room to turn");
    expect(out.results[0].ok).toBe(false);
    expect(snapshot(state, ship.center)).toEqual(before);
  });

  it.each(['flat', 'hilly'] as Land[])('turns builds, ladders, stairs, paths and trees on %s ground', (land) => {
    for (const kind of ['tower', 'treehouse', 'igloo', 'staircase', 'path', 'fence_pen', 'treasure_cave', 'windmill', 'rocket']) {
      const state = arena(land);
      build(state, kind, 2);
      const out = turn(state, the(state));
      expect(out.results[0], kind).toMatchObject({ ok: true });
      if (kind !== 'path' && kind !== 'fence_pen') expect(floating(state, the(state)), kind).toEqual([]);
    }
  });

  it('keeps what is in a chest it was built with', () => {
    const state = arena();
    build(state, 'treasure_cave', 2);
    const cave = the(state);
    const chest = cave.cells.find((c) => c[3] === B.chest)!;
    boxAt(state, 'chest', [chest[0], chest[1], chest[2]]).slots[3] = { item: 'apple', count: 2 };
    for (let i = 0; i < 4; i++) turn(state, the(state));
    expect(the(state).cells.filter((c) => c[3] === B.chest)).toEqual([chest]);
    expect(held(state)).toEqual([{ item: 'apple', count: 2 }]);
    state.containers = {};
    run(state, { action: 'remove_object', params: { target: the(state).id } });
    expect(state.get(chest[0], chest[1], chest[2])).not.toBe(B.chest);
  });

  it('turns a natural tree', () => {
    const state = arena();
    for (let y = 1; y <= 4; y++) state.world.setBlock(3, FLOOR + y, -10, B.log);
    state.world.setBlock(4, FLOOR + 4, -10, B.leaves);
    const tree = state.treeAt([3, FLOOR + 1, -10])!;
    const context = { target: tree.id, direction: 'right' };
    const out = run(state, { action: 'turn_object', params: context }, undefined, { ...view, hit: { block: [3, FLOOR + 1, -10], adjacent: [3, FLOOR + 1, -9] } });
    expect(out.results[0]).toMatchObject({ ok: true });
    expect(state.get(4, FLOOR + 4, -10)).toBe(B.air);
    expect(state.get(3, FLOOR + 1, -10)).toBe(B.log);
  });

  it('hears which way was said, and understands the words without any model', async () => {
    expect(saidWay('turn it left')).toBe('left');
    expect(saidWay('can you rotate the big house to the right please')).toBe('right');
    expect(saidWay('move it left and turn it around')).toBe('around');
    expect(saidWay('turn the house')).toBeUndefined();
    const agent = createAgent({ actions: CATALOGUE, groups: GROUPS, deciders: [], client: null, engine: null, memory: new SessionMemory(), env: { EFFECTS_REPLIES: 'templates' } });
    const state = arena();
    build(state, 'house');
    for (const [text, direction] of [['turn the house around', 'around'], ['make it face me', 'toward_me'], ['turn it', 'right']]) {
      const { summary, candidates } = buildContext(state, view, 'Tess');
      const { calls } = await agent.handle({ text, speaker: 'Tess', history: [], context: { summary, candidates } });
      expect(calls, text).toMatchObject([{ action: 'turn_object', params: { direction } }]);
    }
  });

  it('turns a big build of many parts, and back', () => {
    const state = arena();
    run(state, plan('farm', 2));
    const farm = the(state);
    const before = snapshot(state, farm.center, 24);
    expect(turn(state, farm, 'around').results[0]).toMatchObject({ ok: true });
    expect(floating(state, the(state))).toEqual([]);
    expect(turn(state, the(state), 'around').results[0]).toMatchObject({ ok: true });
    expect(snapshot(state, farm.center, 24)).toEqual(before);
  });
});
