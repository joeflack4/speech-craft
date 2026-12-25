/** What the tests of big builds share: ground to build on, and ways to look a build over. */
import { expect } from 'vitest';
import { B, BLOCKS, HEIGHT, bodyBumps, bumps, canOpen, toggled, type ActionCall, type MaterialId, type PlanId, type PlayerView, type Vec3 } from '@speech-craft/shared';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import '../src/features';
import { type Slots } from '../src/inventory';
import { GameState, type WorldObject } from '../src/state';

export type Land = 'flat' | 'hilly' | 'water' | 'high';
export const FLOOR = 40;
export const SPAN = 64;
/** The height of the land at a column: gentle hills, or two ponds either side of the way. */
export const heightOf = (land: Land, x: number, z: number) =>
  land === 'high' ? HEIGHT - 8 : land === 'hilly' ? FLOOR + Math.round(Math.sin(x / 7) * 3 + Math.cos(z / 9) * 3)
    : land === 'water' && Math.hypot(Math.abs(x) - 10, z + 24) < 7 ? FLOOR - 3 : FLOOR;

/** Numbers are much quicker to look up than words. Heights may be halves. */
export const cell = (x: number, y: number, z: number) => ((x + 512) * 1024 + z + 512) * 512 + y * 2;
export const made = new Map<Land, GameState>();
/** A world with a flat, hilly or watery stretch in front of a player at the origin, looking north. */
export function arena(land: Land = 'flat'): GameState {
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
  state.world.getBlock = (x, y, z) => mine.get(cell(x, y, z)) ?? base.world.getBlock(x, y, z);
  const mine = new Map<number, number>();
  state.world.setBlock = (x, y, z, b) => (y < 1 || y >= HEIGHT ? false : (mine.set(cell(x, y, z), b), true));
  state.world.groundY = (x, z) => {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = state.world.getBlock(x, y, z);
      if (b !== B.air && b !== B.water && b !== B.leaves && b !== B.flower && b !== B.log) return y;
    }
    return 0;
  };
  state.world.placed = (x, y, z) => (mine.get(cell(x, y, z)) ?? B.air) !== B.air;
  return state;
}

export const view: PlayerView = { pos: [0.5, FLOOR + 1, 0.5], yaw: 0, pitch: -0.3, hit: { block: [0, FLOOR, -10], adjacent: [0, FLOOR + 1, -10] } };

export function run(state: GameState, call: ActionCall, bag?: Slots, from: PlayerView = view) {
  return executeCalls(state, [call], buildContext(state, from, 'Tess'), 'Tess', bag);
}
export const plan = (id: PlanId, size = 3, material: MaterialId = 'auto'): ActionCall =>
  ({ action: 'build_plan', params: { plan: id, size, material, at: 'place:crosshair' } });
export const the = (state: GameState): WorldObject => state.objects.get(state.lastBy.get('Tess')!)!;
export function built(id: PlanId, size = 3, land: Land = 'flat', material: MaterialId = 'auto') {
  const state = arena(land);
  const out = run(state, plan(id, size, material));
  expect(out.results).toMatchObject([{ ok: true }]);
  return { state, out, obj: the(state), message: out.results[0].message };
}

/** Where someone can walk to from well in front of the build, jumping one block and dropping a few. */
export function walk(state: GameState, obj: WorldObject, opened: boolean): Set<number> {
  const get = (x: number, y: number, z: number) => {
    const b = state.get(x, y, z);
    return opened && canOpen(b) && !BLOCKS[b].shape!.open ? toggled(b) : b;
  };
  const footings = new Map<number, boolean>();
  const footing = (x: number, y: number, z: number) => {
    const k = cell(x, y, z);
    let ok = footings.get(k);
    if (ok === undefined) footings.set(k, (ok = !!bumps(get, x + 0.3, y - 0.6, z + 0.3, x + 0.7, y, z + 0.7)));
    return ok;
  };
  const stands = (x: number, y: number, z: number) => !bodyBumps(get, [x + 0.5, y, z + 0.5], 0.6, 1.7);
  const start: Vec3 = [obj.center[0], 0, obj.max[2] + 4];
  start[1] = state.ground(start[0], start[2]) + 1;
  const seen = new Set([cell(...start)]);
  const todo: Vec3[] = [start];
  while (todo.length) {
    const [x, y, z] = todo.pop()!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (const up of [1, 0.5, 0, -0.5, -1, -2, -3]) {
        const next: Vec3 = [x + dx, y + up, z + dz];
        // The quickest question first: is there anything to stand on?
        if (!footing(...next)) continue;
        if (seen.has(cell(...next)) || next[0] < obj.min[0] - 6 || next[0] > obj.max[0] + 6 || next[2] < obj.min[2] - 6 || next[2] > obj.max[2] + 6) continue;
        // Half way there too: a shut door is thinner than a step.
        if (up <= 0 && bodyBumps(get, [x + 0.5 + dx / 2, y, z + 0.5 + dz / 2], 0.6, 1.7)) continue;
        if (!stands(...next) || (up > 0 && bodyBumps(get, [x + 0.5, y + up, z + 0.5], 0.6, 1.7))) continue;
        seen.add(cell(...next));
        todo.push(next);
      }
    }
  }
  return seen;
}

export const doors = (state: GameState, obj: WorldObject) => obj.cells.filter(([x, y, z]) => {
  const s = BLOCKS[state.get(x, y, z)]?.shape;
  return s?.family === 'door' && !s.half;
});

/** Doors that nobody can walk up to. */
export function shutOut(state: GameState, obj: WorldObject, reach = walk(state, obj, true)): Vec3[] {
  const near = (x: number, y: number, z: number) => [-1, -0.5, 0, 0.5].some((d) => reach.has(cell(x, y + d, z)));
  return doors(state, obj).filter(([x, y, z]) => ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => near(x + dx, y, z + dz)))
    .map(([x, y, z]) => [x, y, z]);
}

/** Gaps left between the land and the yard. */
export function hollows(state: GameState, obj: WorldObject, ground: (x: number, z: number) => number): number {
  let n = 0;
  for (const [x, y, z, b] of obj.cells) if (y === obj.baseY && b === B.grass) for (let v = ground(x, z) + 1; v < y; v++) if (state.get(x, v, z) === B.air) n++;
  return n;
}

/** Blocks of a build that don't connect to the land or water, even by an edge or a corner. Lanterns may hang. */
export function floating(state: GameState, obj: WorldObject): Vec3[] {
  const mine = new Map(obj.cells.filter(([x, y, z]) => ![B.air, B.water, B.lamp].includes(state.get(x, y, z) as 0)).map(([x, y, z]) => [cell(x, y, z), [x, y, z] as Vec3]));
  const owned = new Set(obj.cells.map(([x, y, z]) => cell(x, y, z)));
  const held: Vec3[] = [];
  const around = ([x, y, z]: Vec3) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((k): Vec3 => [x + i, y + j, z + k])));
  for (const [k, at] of mine) {
    if (around(at).some((n) => state.get(...n) === B.water || (!owned.has(cell(...n)) && state.get(...n) !== B.air))) { held.push(at); mine.delete(k); }
  }
  while (held.length) for (const n of around(held.pop()!)) if (mine.delete(cell(...n))) held.push(n);
  return [...mine.values()];
}

export const inside = (obj: WorldObject, reach: Set<number>) => [...reach].some((k) => {
  const [x, z] = [Math.floor(k / 512 / 1024) - 512, (Math.floor(k / 512) % 1024) - 512];
  return Math.abs(x - obj.center[0]) <= 2 && Math.abs(z - obj.center[1]) <= 3;
});
