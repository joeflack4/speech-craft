/**
 * The villager test room (docs/villager-room.md), a developer's room: the cast stands in a flat courtyard to be talked
 * to. The server opens it only with VILLAGER_ROOM=1; in any other game nothing here is used.
 */
import { registerEntityKind } from '../entities';
import type { Vec3 } from '../types';
import { CAST, CAST_STYLES, type CastId, type CastStyle } from './villager-cast';

export const CAST_KIND = 'cast';
registerEntityKind({ kind: CAST_KIND, name: 'Cast member', width: 0.55, height: 1.7, hp: 20, speed: 0, faction: 'neutral', safe: true, rooted: true });

/** Talking to somebody further than this is talking to nobody in particular: the nearest still answers. */
export const ROOM_TALK_REACH = 8;

/** The courtyard, in blocks from where the visitor appears. North is -z, which the visitor faces. */
export const COURT = { west: -11, east: 11, north: -16, south: 5 };
const APART = 3;
/** How far in front each style's row stands. The next one is a block higher and half a step aside, to be seen over the first. */
const ROWS = [8, 12];

export interface CastSpot { id: CastId; style: CastStyle; dx: number; dy: number; dz: number }
export const CAST_SPOTS: readonly CastSpot[] = CAST_STYLES.flatMap((style, row) => CAST.map(({ id }, i) => ({
  id, style, dx: (i - (CAST.length - 1) / 2) * APART + (row ? APART / 2 : 0), dy: row, dz: -ROWS[row],
})));

/** The one closest to `from` on the ground, within `reach`. */
export function nearestCast<T extends { pos: Vec3 }>(all: Iterable<T>, from: Vec3, reach = Infinity): T | undefined {
  let best: T | undefined;
  let least = reach;
  for (const one of all) {
    const far = Math.hypot(one.pos[0] - from[0], one.pos[2] - from[2]);
    if (far <= least) { least = far; best = one; }
  }
  return best;
}
