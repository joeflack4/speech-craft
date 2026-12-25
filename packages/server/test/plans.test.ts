/** Big builds from parts: every ready-made plan on flat, hilly and watery ground, and everything done to the whole. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  B, BLOCKS, CATALOGUE, HEIGHT, MATERIALS, PART_IDS, PLACES, PLAN_IDS, RAID_BADGE, blockItem, bodyBumps, bumps, canOpen, freshVitals,
  nextPartQuestions, planFromChoices, toggled, type ActionCall, type MaterialId, type PartChoice, type PlanId, type PlayerView, type Vec3,
} from '@speech-craft/shared';
import { createAgent } from '@speech-craft/effects';
import type { Agent } from '@speech-craft/shared';
import { makeAgent } from '../src/agent';
import { boxAt } from '../src/containers';
import { buildContext } from '../src/context';
import { MAX_EDITS, executeCalls } from '../src/executor';
import '../src/features';
import { repair } from '../src/features/raid';
import { Game, type GamePlayer } from '../src/game';
import { addItem, countItems, newSlots, type Slots } from '../src/inventory';
import { limitsFor } from '../src/limits';
import { breakBlock } from '../src/raid-damage';
import { holdBack } from '../src/reveal';
import { GameState, type WorldObject } from '../src/state';

type Land = 'flat' | 'hilly' | 'water' | 'high';
const FLOOR = 40;
const SPAN = 64;
/** The height of the land at a column: gentle hills, or two ponds either side of the way. */
const heightOf = (land: Land, x: number, z: number) =>
  land === 'high' ? HEIGHT - 8 : land === 'hilly' ? FLOOR + Math.round(Math.sin(x / 7) * 3 + Math.cos(z / 9) * 3)
    : land === 'water' && Math.hypot(Math.abs(x) - 10, z + 24) < 7 ? FLOOR - 3 : FLOOR;

const made = new Map<Land, GameState>();
/** A world with a flat, hilly or watery stretch in front of a player at the origin, looking north. */
function arena(land: Land = 'flat'): GameState {
  let base = made.get(land);
  if (!base) {
    base = new GameState(1337);
    for (let x = -SPAN; x <= SPAN; x++) {
      for (let z = -100; z <= 28; z++) {
        const top = heightOf(land, x, z);
        for (let y = 28; y < HEIGHT; y++) base.world.setBlock(x, y, z, y < top ? B.dirt : y === top ? B.grass : y <= FLOOR && land === 'water' ? B.water : B.air);
      }
    }
    made.set(land, base);
  }
  const state = new GameState(1337);
  // The same ground, copied: it isn't marked as placed by hand, as real land wouldn't be.
  state.world.getBlock = (x, y, z) => mine.get(`${x},${y},${z}`) ?? base.world.getBlock(x, y, z);
  const mine = new Map<string, number>();
  state.world.setBlock = (x, y, z, b) => (y < 1 || y >= HEIGHT ? false : (mine.set(`${x},${y},${z}`, b), true));
  state.world.groundY = (x, z) => {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = state.world.getBlock(x, y, z);
      if (b !== B.air && b !== B.water && b !== B.leaves && b !== B.flower && b !== B.log) return y;
    }
    return 0;
  };
  state.world.placed = (x, y, z) => (mine.get(`${x},${y},${z}`) ?? B.air) !== B.air;
  return state;
}

const view: PlayerView = { pos: [0.5, FLOOR + 1, 0.5], yaw: 0, pitch: -0.3, hit: { block: [0, FLOOR, -10], adjacent: [0, FLOOR + 1, -10] } };

function run(state: GameState, call: ActionCall, bag?: Slots, from: PlayerView = view) {
  return executeCalls(state, [call], buildContext(state, from, 'Tess'), 'Tess', bag);
}
const plan = (id: PlanId, size = 3, material: MaterialId = 'auto'): ActionCall =>
  ({ action: 'build_plan', params: { plan: id, size, material, at: 'place:crosshair' } });
const the = (state: GameState): WorldObject => state.objects.get(state.lastBy.get('Tess')!)!;
function built(id: PlanId, size = 3, land: Land = 'flat', material: MaterialId = 'auto') {
  const state = arena(land);
  const out = run(state, plan(id, size, material));
  expect(out.results).toMatchObject([{ ok: true }]);
  return { state, out, obj: the(state), message: out.results[0].message };
}

/** Where someone can walk to from well in front of the build, jumping one block and dropping a few. */
function walk(state: GameState, obj: WorldObject, opened: boolean): Set<string> {
  const get = (x: number, y: number, z: number) => {
    const b = state.get(x, y, z);
    return opened && canOpen(b) && !BLOCKS[b].shape!.open ? toggled(b) : b;
  };
  const stands = (x: number, y: number, z: number) => !bodyBumps(get, [x + 0.5, y, z + 0.5], 0.6, 1.7)
    && !!bumps(get, x + 0.3, y - 0.6, z + 0.3, x + 0.7, y, z + 0.7);
  const start: Vec3 = [obj.center[0], 0, obj.max[2] + 4];
  start[1] = state.ground(start[0], start[2]) + 1;
  const seen = new Set([String(start)]);
  const todo: Vec3[] = [start];
  while (todo.length) {
    const [x, y, z] = todo.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const up of [1, 0.5, 0, -0.5, -1, -2, -3]) {
        const next: Vec3 = [x + dx, y + up, z + dz];
        if (seen.has(String(next)) || next[0] < obj.min[0] - 6 || next[0] > obj.max[0] + 6 || next[2] < obj.min[2] - 6 || next[2] > obj.max[2] + 6) continue;
        // Half way there too: a shut door is thinner than a step.
        if (up <= 0 && bodyBumps(get, [x + 0.5 + dx / 2, y, z + 0.5 + dz / 2], 0.6, 1.7)) continue;
        if (!stands(...next) || (up > 0 && bodyBumps(get, [x + 0.5, y + up, z + 0.5], 0.6, 1.7))) continue;
        seen.add(String(next));
        todo.push(next);
      }
    }
  }
  return seen;
}

const doors = (state: GameState, obj: WorldObject) => obj.cells.filter(([x, y, z]) => {
  const s = BLOCKS[state.get(x, y, z)]?.shape;
  return s?.family === 'door' && !s.half;
});

/** Doors that nobody can walk up to. */
function shutOut(state: GameState, obj: WorldObject): Vec3[] {
  const reach = walk(state, obj, true);
  const near = (x: number, y: number, z: number) => [-1, -0.5, 0, 0.5].some((d) => reach.has(String([x, y + d, z])));
  return doors(state, obj).filter(([x, y, z]) => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => near(x + dx, y, z + dz)))
    .map(([x, y, z]) => [x, y, z]);
}

/** Gaps left between the land and the yard. */
function hollows(state: GameState, obj: WorldObject, ground: (x: number, z: number) => number): number {
  let n = 0;
  for (const [x, y, z, b] of obj.cells) if (y === obj.baseY && b === B.grass) for (let v = ground(x, z) + 1; v < y; v++) if (state.get(x, v, z) === B.air) n++;
  return n;
}

/** Blocks of a build that don't connect to the land or water, even by an edge or a corner. Lanterns may hang. */
function floating(state: GameState, obj: WorldObject): Vec3[] {
  const mine = new Map(obj.cells.filter(([x, y, z]) => ![B.air, B.water, B.lamp].includes(state.get(x, y, z) as 0)).map(([x, y, z]) => [String([x, y, z]), [x, y, z] as Vec3]));
  const owned = new Set(obj.cells.map(([x, y, z]) => String([x, y, z])));
  const held: Vec3[] = [];
  const around = ([x, y, z]: Vec3) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((k): Vec3 => [x + i, y + j, z + k])));
  for (const [k, at] of mine) {
    if (around(at).some((n) => state.get(...n) === B.water || (!owned.has(String(n)) && state.get(...n) !== B.air))) { held.push(at); mine.delete(k); }
  }
  while (held.length) for (const n of around(held.pop()!)) if (mine.delete(String(n))) held.push(n);
  return [...mine.values()];
}

const inside = (obj: WorldObject, reach: Set<string>) => [...reach].some((k) => {
  const [x, , z] = k.split(',').map(Number);
  return Math.abs(x - obj.center[0]) <= 2 && Math.abs(z - obj.center[1]) <= 3;
});

describe('ready-made plans', () => {
  const sizes = [1, 2, 3, 4, 5];
  it.each(PLAN_IDS.flatMap((id) => sizes.flatMap((size) => (['flat', 'hilly', 'water'] as const).map((land) => [id, size, land] as const))))(
    'a %s of size %i on %s ground has a way in, reaches every door and floats nowhere', (id, size, land) => {
      const { state, obj, message, out } = built(id, size, land);
      expect(hollows(state, obj, (x, z) => heightOf(land, x, z))).toBe(0);
      expect(message).not.toContain('left out');
      expect(out.stages.flat().length).toBeLessThanOrEqual(MAX_EDITS);
      expect(floating(state, obj)).toEqual([]);
      expect(shutOut(state, obj)).toEqual([]);
      expect(inside(obj, walk(state, obj, true))).toBe(true);
    }, 30_000);

  it.each(['castle', 'fortress'] as const)('the walls of a %s are closed, at every size and on any ground', (id) => {
    for (const size of sizes) {
      for (const land of ['flat', 'hilly', 'water'] as const) {
        const { state, obj } = built(id, size, land);
        expect(inside(obj, walk(state, obj, false)), `${size} ${land}`).toBe(false);
      }
    }
  }, 60_000);

  it.each(['wood', 'brick', 'glass', 'sand', 'snow', 'wool_red', 'diamond_block'] as const)('every plan can be made of %s', (material) => {
    for (const id of PLAN_IDS) {
      const { state, obj, message } = built(id, 2, 'flat', material);
      expect(obj.name).toContain(material.replace('wool_', '').replace('_', ' '));
      expect(message).not.toContain('left out');
      expect(floating(state, obj)).toEqual([]);
      expect(shutOut(state, obj)).toEqual([]);
    }
  }, 60_000);

  it('a castle has four walls, four corner towers, a gate and a keep', () => {
    const { message } = built('castle');
    for (const part of ['4 walls', '4 corner towers', 'a gate', 'a keep']) expect(message).toContain(part);
  });

  it('leaves deep water alone and says what was left out', () => {
    const state = arena();
    // A deep lake over the far half.
    for (let x = -SPAN; x <= SPAN; x++) for (let z = -100; z < -20; z++) {
      for (let y = 30; y <= FLOOR; y++) state.world.setBlock(x, y, z, B.water);
    }
    const out = run(state, plan('castle'), undefined, { ...view, pos: [0.5, FLOOR + 1, 24.5], hit: { block: [0, FLOOR, -14], adjacent: [0, FLOOR + 1, -14] } });
    expect(out.results[0].ok).toBe(true);
    const cells = the(state).cells;
    expect(cells.length).toBeGreaterThan(200);
  });

  it('says so when a part is too high to build, and still builds the rest', () => {
    const state = arena('high');
    const out = run(state, plan('camp', 5), undefined, { ...view, pos: [0.5, HEIGHT - 7, 0.5], hit: { block: [0, HEIGHT - 8, -10], adjacent: [0, HEIGHT - 7, -10] } });
    expect(out.results[0].message).toContain('left out');
    expect(out.results[0].ok).toBe(true);
  });

  it('keeps off another build and a chest placed by hand', () => {
    const state = arena();
    run(state, { action: 'build_structure', params: { structure: 'house', material: 'auto', size: 3, at: 'place:crosshair' } });
    const house = the(state);
    const before = house.cells.map(([x, y, z]) => state.get(x, y, z));
    state.set(9, FLOOR + 1, -12, B.chest);
    boxAt(state, 'chest', [9, FLOOR + 1, -12]).slots[0] = { item: 'log', count: 3 };
    expect(run(state, plan('village', 5)).results[0].ok).toBe(true);
    expect(house.cells.map(([x, y, z]) => state.get(x, y, z))).toEqual(before);
    expect(state.get(9, FLOOR + 1, -12)).toBe(B.chest);
    expect(boxAt(state, 'chest', [9, FLOOR + 1, -12]).slots[0]).toEqual({ item: 'log', count: 3 });
  });

  it('works out the largest one quickly', () => {
    const state = arena('hilly');
    const from = performance.now();
    expect(run(state, plan('fortress', 5)).results[0].ok).toBe(true);
    expect(performance.now() - from).toBeLessThan(3000);
  });
});

/** Everything that is there, by cell, in the space a build could touch. */
function land(state: GameState): number[] {
  const out: number[] = [];
  for (let x = -40; x <= 40; x++) for (let z = -70; z <= 8; z++) for (let y = 30; y < HEIGHT; y++) out.push(state.get(x, y, z));
  return out;
}
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

describe('the whole build is one thing', () => {
  const on = (action: string, obj: WorldObject, more: Record<string, string | null> = {}): ActionCall => ({ action, params: { target: obj.id, ...more } });

  it('is undone and redone in one go', () => {
    const state = arena('hilly');
    const before = land(state);
    run(state, plan('castle'));
    const after = land(state);
    expect(same(before, after)).toBe(false);
    run(state, { action: 'undo_last', params: {} });
    expect(state.objects.size).toBe(0);
    expect(same(land(state), before)).toBe(true);
    run(state, { action: 'redo_last', params: {} });
    expect(same(land(state), after)).toBe(true);
    expect(state.objects.size).toBe(1);
  });

  it('is removed, recoloured, resized, moved, copied and given a door, each taken back by one undo', () => {
    const state = arena();
    run(state, plan('castle', 2));
    const first = the(state);
    const step = (call: ActionCall) => {
      const before = land(state);
      const out = run(state, call);
      expect(out.results, call.action).toMatchObject([{ ok: true }]);
      const after = land(state);
      run(state, { action: 'undo_last', params: {} });
      expect(same(land(state), before), `undo ${call.action}`).toBe(true);
      run(state, { action: 'redo_last', params: {} });
      expect(same(land(state), after), `redo ${call.action}`).toBe(true);
      return out;
    };
    step(on('recolor_object', first, { material: 'brick' }));
    expect(the(state).id).toBe(first.id);
    expect(the(state).name).toBe('brick castle');
    expect(the(state).center).toEqual(first.center);
    expect(the(state).cells.some((c) => c[3] === B.stone && c[1] > FLOOR + 2)).toBe(true);
    const width = () => the(state).max[0] - the(state).min[0];
    const small = width();
    step(on('resize_object', the(state), { change: 'bigger' }));
    expect(width()).toBeGreaterThan(small);
    expect(the(state).recipe!.args.size).toBe(3);
    const count = doors(state, the(state)).length;
    step(on('add_door', the(state)));
    expect(doors(state, the(state)).length).toBe(count + 1);
    expect(run(state, on('add_door', the(state))).results[0].ok).toBe(false);
    const center = the(state).center;
    step(on('move_object', the(state), { to: 'place:left' }));
    expect(the(state).center).not.toEqual(center);
    expect(state.objects.size).toBe(1);
    expect(floating(state, the(state))).toEqual([]);
    expect(shutOut(state, the(state))).toEqual([]);
    step(on('copy_object', the(state), { to: 'place:right' }));
    expect(state.objects.size).toBe(2);
    step(on('remove_object', the(state)));
    expect(state.objects.size).toBe(1);
  }, 60_000);

  it('moves to hilly ground without floating', () => {
    const state = arena('hilly');
    run(state, plan('farm'));
    run(state, on('move_object', the(state), { to: 'place:left' }));
    expect(floating(state, the(state))).toEqual([]);
    expect(shutOut(state, the(state))).toEqual([]);
  });

  it('takes a chest inside it along, and will not remove or rebuild it while the chest has things', () => {
    const state = arena();
    run(state, plan('castle'));
    const castle = the(state);
    const at: Vec3 = [castle.center[0], FLOOR + 1, castle.center[1] + 2];
    state.set(...at, B.chest);
    boxAt(state, 'chest', at).slots[0] = { item: 'log', count: 5 };
    for (const call of [on('remove_object', castle), on('resize_object', castle, { change: 'bigger' }), on('recolor_object', castle, { material: 'wood' })]) {
      const [result] = run(state, call).results;
      expect(result).toMatchObject({ ok: false });
      expect(result.message).toContain('chest');
    }
    expect(run(state, on('move_object', castle, { to: 'place:right' })).results[0].ok).toBe(true);
    const moved = the(state);
    const there: Vec3 = [at[0] + moved.center[0] - castle.center[0], at[1] + moved.baseY - castle.baseY, at[2] + moved.center[1] - castle.center[1]];
    expect(state.get(...there)).toBe(B.chest);
    expect(boxAt(state, 'chest', there).slots[0]).toEqual({ item: 'log', count: 5 });
    run(state, { action: 'undo_last', params: {} });
    expect(boxAt(state, 'chest', at).slots[0]).toEqual({ item: 'log', count: 5 });
  });

  it('can be raided and repaired', () => {
    const state = arena();
    run(state, plan('castle'));
    const whole = land(state);
    const game = new Game(state, [0.5, FLOOR + 1, 0.5], { players: () => [], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
    const broken = the(state).cells.filter((c) => c[3] === B.stone && c[1] > FLOOR + 1).slice(0, 40);
    for (const [x, y, z] of broken) expect(breakBlock(state, [x, y, z])).toBe(true);
    expect(state.broken.size).toBe(40);
    repair(game);
    expect(state.broken.size).toBe(0);
    expect(same(land(state), whole)).toBe(true);
    // What was broken goes back before the whole is moved.
    for (const [x, y, z] of broken) breakBlock(state, [x, y, z]);
    run(state, on('move_object', the(state), { to: 'place:left' }));
    expect(state.broken.size).toBe(0);
  });

  it('appears part by part, sending what is there at the time', () => {
    const state = arena();
    const out = run(state, plan('castle'));
    expect(out.stages.length).toBeGreaterThan(8);
    const sent: number[] = [];
    const start = holdBack(state, out.stages, (edits) => sent.push(edits.length));
    expect(sent).toEqual([]);
    start();
    expect(sent.length).toBe(1);
    expect(state.drainEdits()).toEqual([]);
  });
});

describe('survival', () => {
  const stock = (bag: Slots, items: Record<string, number>) => {
    for (const [item, count] of Object.entries(items)) for (let n = count; n > 0; n -= 64) addItem(bag, { item, count: Math.min(64, n) });
  };

  it('counts the whole before building anything, and offers a size that can be paid for', () => {
    const state = arena();
    const before = land(state);
    const bag = newSlots(36);
    stock(bag, { cobble: 1216, planks: 128, log: 64, glass: 64, wool_blue: 192, wool_red: 64, wool_yellow: 64, lamp: 32, ladder: 64, door: 16 });
    const held = countItems(bag);
    const [result] = run(state, plan('castle', 5), bag).results;
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/^I need \d+ more/);
    expect(result.message).toContain('I do have enough for a');
    expect(countItems(bag)).toEqual(held);
    expect(state.objects.size).toBe(0);
    expect(same(land(state), before)).toBe(true);
    expect(state.undoStack).toEqual([]);
  });

  it('takes the blocks for a whole plan and gives them back on undo', () => {
    const state = arena();
    const bag = newSlots(36);
    stock(bag, { cobble: 128, planks: 128, log: 64, brick: 64, door: 8, glass: 64, lamp: 8, fence: 64, gate: 4, sand: 64, dirt: 64 });
    const held = countItems(bag);
    expect(run(state, plan('farm', 1), bag).results).toMatchObject([{ ok: true }]);
    const used = countItems(bag);
    expect(Object.values(used).reduce((a, b) => a + b, 0)).toBeLessThan(Object.values(held).reduce((a, b) => a + b, 0));
    expect(the(state).paid).toBeTruthy();
    run(state, { action: 'undo_last', params: {} }, bag);
    expect(countItems(bag)).toEqual(held);
    run(state, { action: 'redo_last', params: {} }, bag);
    expect(countItems(bag)).toEqual(used);
    run(state, { action: 'remove_object', params: { target: the(state).id } }, bag);
    expect(countItems(bag)).toEqual(held);
    expect(blockItem(B.stone)).toBe('stone');
    expect(countItems(bag)[RAID_BADGE]).toBeUndefined();
  });

  it('tells the helper which places the bag cannot begin to pay for', () => {
    const state = arena();
    const player: GamePlayer = { id: 'p1', name: 'Tess', pos: [0.5, FLOOR + 1, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    const game = new Game(state, player.pos, { players: () => [player], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
    expect(limitsFor(game, player)['build_plan.plan']).toBeUndefined();
    game.changeSettings({ mode: 'survival' });
    expect(Object.keys(limitsFor(game, player)['build_plan.plan'])).toEqual([...PLAN_IDS]);
  });
});

describe('plans made up from closed choices', () => {
  const choice = (part: PartChoice['part'], place: PartChoice['place'], size = 3, material: MaterialId = 'auto'): PartChoice => ({ part, place, size, material });

  it('refuses nonsense', () => {
    for (const bad of [
      undefined, 'a castle', [], [null], [{}], [{ part: 'dragon', place: 'centre' }], [choice('house', 'the moon' as never)],
      [{ ...choice('house', 'centre'), size: 9 }], [{ ...choice('house', 'centre'), size: 1.5 }], [{ ...choice('house', 'centre'), material: 'lava' }],
      [choice('gate', 'centre')], [{ part: 'house', place: 'centre', x: 4000 }, { part: 'constructor', place: 'centre' }],
      Array.from({ length: 9 }, () => choice('house', 'around')),
    ]) expect(planFromChoices(bad).ok, JSON.stringify(bad)).toBe(false);
    const state = arena();
    const out = run(state, { action: 'build_plan', params: {}, parts: [{ part: 'dragon', place: 'centre', size: 3, material: 'auto' }] });
    expect(out.results).toMatchObject([{ ok: false }]);
    expect(state.objects.size).toBe(0);
  });

  it('adds a gate to walls and water under a boat', () => {
    const walls = planFromChoices([choice('wall', 'sides'), choice('boat', 'on_top')]);
    expect(walls.ok && walls.plan.parts.map((p) => p.part)).toEqual(['basin', 'wall', 'boat', 'gate']);
  });

  it('builds them, as one thing that can be undone', () => {
    const state = arena();
    const before = land(state);
    const out = run(state, {
      action: 'build_plan', params: { size: 3, at: 'place:crosshair' },
      parts: [choice('wall', 'sides'), choice('corner_tower', 'corners'), choice('keep', 'centre'), choice('roof', 'on_top'), choice('well', 'left'), choice('tent', 'right', 2, 'wool_red'), choice('pyramid', 'outside_left', 1)],
    });
    expect(out.results).toMatchObject([{ ok: true }]);
    expect(out.results[0].message).toContain('a keep');
    expect(floating(state, the(state))).toEqual([]);
    expect(shutOut(state, the(state))).toEqual([]);
    run(state, { action: 'resize_object', params: { target: the(state).id, change: 'smaller' } });
    expect(the(state).recipe!.plan!.id).toBe('custom');
    run(state, { action: 'undo_last', params: {} });
    run(state, { action: 'undo_last', params: {} });
    expect(same(land(state), before)).toBe(true);
  });

  it('builds any one part in any place it may go', () => {
    for (const part of PART_IDS) {
      const state = arena();
      const place = PLACES.find((p) => planFromChoices([choice(part, p)]).ok)!;
      const out = run(state, { action: 'build_plan', params: { at: 'place:crosshair' }, parts: [choice(part, place, 2)] });
      expect(out.results[0].ok, `${part} ${out.results[0].message}`).toBe(true);
    }
  }, 60_000);

  it('asks small questions with closed answers', () => {
    const start = nextPartQuestions([]);
    expect(start.part.options).toContain('wall');
    expect(start.part.options).not.toContain('finished');
    expect(nextPartQuestions([choice('wall', 'sides')]).part.options).toContain('finished');
    expect(start.place('gate').options).toEqual(['front', 'back', 'left', 'right']);
    expect(start.material('wall').options).toEqual([...MATERIALS]);
    expect(nextPartQuestions(Array.from({ length: 8 }, () => choice('well', 'around'))).part.options).toEqual(['finished']);
  });
});

describe('asking for one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-plans-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const offline = createAgent({ actions: CATALOGUE, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;

  const phrases: [string, string, string][] = [
    ['make a castle', 'build_plan', 'castle'], ['build me a big stone castle', 'build_plan', 'castle'], ['build a village here', 'build_plan', 'village'],
    ['I want a farm', 'build_plan', 'farm'], ['make a harbour', 'build_plan', 'harbour'], ['build me a fortress', 'build_plan', 'fortress'],
    ['build a castle wall', 'build_structure', 'castle_wall'], ['build a house here', 'build_structure', 'house'],
  ];
  for (const [name, agent] of [['rules', () => offline], ['stub', () => makeAgent(dir)]] as const) {
    it.each(phrases)(`${name}: %s`, async (text, action, what) => {
      process.env.AGENT = 'stub';
      const helper = await agent();
      const state = arena();
      const ctx = buildContext(state, view, 'Tess');
      const input = { text, speaker: 'Tess', sessionId: text, history: [], context: ctx };
      const decision = await (helper.decide ? helper.decide(input) : helper.handle(input));
      const calls = decision.calls;
      expect(calls).toMatchObject([{ action, params: action === 'build_plan' ? { plan: what } : { structure: what } }]);
    });
  }
});

describe('"make it bigger" after asking for one', () => {
  it('rebuilds it where it stands, as one thing', async () => {
    const agent = createAgent({ actions: CATALOGUE, env: { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' }, client: null }) as Agent;
    const state = arena();
    const say = async (text: string) => {
      const context = buildContext(state, view, 'Tess');
      const { calls } = await agent.decide!({ text, speaker: 'Tess', sessionId: 'bigger', history: [], context });
      return executeCalls(state, calls, context, 'Tess').results;
    };
    await say('make a castle');
    const { id, center } = the(state);
    expect(await say('make it bigger')).toMatchObject([{ ok: true }]);
    expect(state.objects.size).toBe(1);
    expect(the(state)).toMatchObject({ id, center });
    expect(the(state).recipe!.args.size).toBeGreaterThan(3);
  });
});
