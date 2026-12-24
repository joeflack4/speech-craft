/**
 * Getting somewhere on foot: straight there when the way is clear, otherwise a small path search over the blocks.
 * Creatures step up one block, drop at most three, swim, and never open doors.
 */
import { B, bodyBumps, bumps, type Vec3 } from '@speech-craft/shared';
import type { Entity, Game } from './game';

export const MAX_DROP = 3;
/** Limits that keep a tick short: squares looked at in one search, and searches in one tick. */
export const SEARCH_LIMIT = 250;
export const SEARCHES_PER_TICK = 3;
/** Further than this, only the start of the way is checked. */
const LOOK = 10;

interface Size { width: number; height: number }

const free = (game: Game, x: number, y: number, z: number, { width, height }: Size) => !bodyBumps(game.state.get, [x, y, z], width, height);
const wet = (game: Game, x: number, y: number, z: number) => game.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === B.water;

/** The height of the feet after walking to (x, z) from height `from`, or null if that is a wall or a high ledge. */
export function standAt(game: Game, x: number, z: number, from: number, size: Size): number | null {
  const hit = bodyBumps(game.state.get, [x, from, z], size.width, size.height);
  if (hit) return hit[4] - from <= 1.001 && free(game, x, hit[4], z, size) ? hit[4] : null;
  const half = size.width / 2;
  let y = from;
  for (let i = 0; i < MAX_DROP; i++, y--) {
    if (wet(game, x, y, z) || wet(game, x, y - 0.6, z)) return y;
    const floor = bumps(game.state.get, x - half, y - 1, z - half, x + half, y, z + half);
    if (floor) return Math.min(y, floor[4]);
  }
  return null;
}

/** Whether walking in a straight line gets there, or as far as is checked. */
export function clearWay(game: Game, from: Vec3, to: Vec3, size: Size): boolean {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const far = Math.min(length, LOOK);
  const steps = Math.ceil(far / 0.45);
  let y = from[1];
  for (let i = 1; i <= steps; i++) {
    const t = (far * i) / steps / length;
    const next = standAt(game, from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t, y, size);
    if (next === null) return false;
    y = next;
  }
  return far < length || Math.abs(y - to[1]) < 1.6;
}

interface Node { x: number; z: number; y: number; cost: number; left: number; from?: Node; done?: boolean }

/** Points to walk through toward `to`. If it can't be reached within the limit, the way to the nearest spot found. */
export function findPath(game: Game, from: Vec3, to: Vec3, size: Size): Vec3[] {
  const [tx, tz] = [Math.floor(to[0]), Math.floor(to[2])];
  const left = (x: number, y: number, z: number) => Math.abs(x - tx) + Math.abs(z - tz) + Math.abs(y - to[1]);
  const start: Node = { x: Math.floor(from[0]), z: Math.floor(from[2]), y: from[1], cost: 0, left: 0 };
  start.left = left(start.x, start.y, start.z);
  const seen = new Map<string, Node>([[`${start.x},${start.z},${Math.floor(start.y)}`, start]]);
  const open = [start];
  let best = start;
  for (let looked = 0; open.length && looked < SEARCH_LIMIT; looked++) {
    let at = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost + open[i].left < open[at].cost + open[at].left) at = i;
    const node = open[at];
    open[at] = open[open.length - 1];
    open.pop();
    if (node.left < best.left) best = node;
    if (node.x === tx && node.z === tz && Math.abs(node.y - to[1]) < 1.6) { best = node; break; }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, z] = [node.x + dx, node.z + dz];
      const y = standAt(game, x + 0.5, z + 0.5, node.y, size);
      // Halfway too, so that a door or a fence on the edge of a square is noticed.
      if (y === null || !free(game, x + 0.5 - dx / 2, Math.max(y, node.y), z + 0.5 - dz / 2, size)) continue;
      const key = `${x},${z},${Math.floor(y)}`;
      // Water and drops are used only when they are clearly the shorter way.
      const cost = node.cost + 1 + (wet(game, x + 0.5, y, z + 0.5) ? 2 : 0) + (y < node.y - 1.001 ? 2 : 0);
      const old = seen.get(key);
      if (old && old.cost <= cost) continue;
      const next: Node = { x, z, y, cost, left: left(x, y, z), from: node };
      seen.set(key, next);
      open.push(next);
    }
  }
  const path: Vec3[] = [];
  for (let n = best; n !== start; n = n.from!) path.unshift([n.x + 0.5, n.y, n.z + 0.5]);
  return path;
}

interface Way { path?: Vec3[]; clear: boolean; lookAt: number; searchAt: number }
const searches = new WeakMap<Game, { at: number; count: number }>();

function maySearch(game: Game): boolean {
  let tick = searches.get(game);
  if (tick?.at !== game.clock) searches.set(game, (tick = { at: game.clock, count: 0 }));
  return tick.count++ < SEARCHES_PER_TICK;
}

/** Sets the walk for this tick, unless the next step would be off a ledge. */
export function step(game: Game, e: Entity, to: Vec3, speed: number): void {
  const [dx, dz] = [to[0] - e.pos[0], to[2] - e.pos[2]];
  const d = Math.hypot(dx, dz);
  if (d < 0.05) return;
  e.yaw = Math.atan2(-dx, -dz);
  const ahead = e.def.width / 2 + 0.3;
  const [x, z] = [e.pos[0] + (dx / d) * ahead, e.pos[2] + (dz / d) * ahead];
  // A wall is left to the physics to stop at; only a missing floor matters here.
  if (e.onGround && free(game, x, e.pos[1], z, e.def) && standAt(game, x, z, e.pos[1], e.def) === null) return;
  e.walk = [(dx / d) * speed, (dz / d) * speed];
}

/** Walks toward a point, going round what is in the way. Call each tick. */
export function walkTo(game: Game, e: Entity, to: Vec3, speed = e.def.speed): void {
  const way: Way = (e.memory.way ??= { clear: true, lookAt: 0, searchAt: 0 });
  if (e.age >= way.lookAt) {
    way.lookAt = e.age + 0.3;
    way.clear = clearWay(game, e.pos, to, e.def);
    if (way.clear) way.path = undefined;
  }
  if (way.clear) return step(game, e, to, speed);
  if (e.age >= way.searchAt && maySearch(game)) {
    way.searchAt = e.age + 1.2;
    way.path = findPath(game, e.pos, to, e.def);
  }
  const path = way.path;
  if (!path) return step(game, e, to, speed);
  while (path.length && Math.hypot(path[0][0] - e.pos[0], path[0][2] - e.pos[2]) < 0.3 && Math.abs(path[0][1] - e.pos[1]) < 1.2) path.shift();
  if (path.length) step(game, e, path[0], speed);
}
