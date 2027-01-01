/**
 * The villager test room (docs/villager-room.md), a developer's room: the cat village, or one set of villagers standing
 * in a flat courtyard, the cat people or the people of the cast, to be looked at and talked to. The server opens it only with VILLAGER_ROOM=1; in
 * any other game nothing here is used.
 */
import { registerEntityKind } from '../entities';
import type { Vec3 } from '../types';
import { CAST, CAST_STYLES, castMember, type CastId, type CastMember, type CastStyle } from './villager-cast';
import { CATS, CAT_STYLES, catMember, type CatId, type CatMember, type CatStyle } from './villager-cats';

export const CAST_KIND = 'cast';
/** Somebody who lives in the cat village: moved by the room's routines, not by the game's physics. */
export const FOLK_KIND = 'cat-folk';
export const BASKET_KIND = 'village-basket';
export const BUTTERFLY_KIND = 'village-butterfly';
registerEntityKind({ kind: CAST_KIND, name: 'Cast member', width: 0.55, height: 1.7, hp: 20, speed: 0, faction: 'neutral', safe: true, rooted: true });

registerEntityKind({ kind: FOLK_KIND, name: 'Cat villager', width: 0.55, height: 1.7, hp: 20, speed: 0, faction: 'neutral', safe: true, flies: true, pick: true, grounded: true });
registerEntityKind({ kind: BASKET_KIND, name: 'Basket', width: 0.5, height: 0.4, hp: 1, speed: 0, faction: 'neutral', safe: true, flies: true });
registerEntityKind({ kind: BUTTERFLY_KIND, name: 'Butterfly', width: 0.2, height: 0.2, hp: 1, speed: 0, faction: 'neutral', safe: true, flies: true });

/** Somebody to talk to. */
export const isTalker = (kind: string): boolean => kind === CAST_KIND || kind === FOLK_KIND;

/** Talking to somebody further than this is talking to nobody in particular: the nearest still answers. */
export const ROOM_TALK_REACH = 8;

/** The courtyard, in blocks from where the visitor appears. North is -z, which the visitor faces. */
export const COURT = { west: -15, east: 15, north: -16, south: 5 };
const APART = 3;
/** How far in front each style's row stands. The next one is a block higher and half a step aside, to be seen over the first. */
const ROWS = [8, 12];

export interface CastSpot { id: CastId; style: CastStyle; dx: number; dy: number; dz: number }
export const CAST_SPOTS: readonly CastSpot[] = CAST_STYLES.flatMap((style, row) => CAST.map(({ id }, i) => ({
  id, style, dx: (i - (CAST.length - 1) / 2) * APART + (row ? APART / 2 : 0), dy: row, dz: -ROWS[row],
})));

/**
 * The cat people have a stage for each style, on an arc round where the visitor appears: the flattest style to the left.
 * `far` is how far off, `apart` is between two on a stage, `turn` the most degrees from one stage to the next.
 */
export const STAGE = { far: 12, apart: 1.6, turn: 32 };
/** The middle of stage `i` of `of`, and its bearing: radians clockwise from north. */
export function catStage(i: number, of: number): { angle: number; dx: number; dz: number } {
  const angle = (i - (of - 1) / 2) * Math.min(STAGE.turn, 180 / of) * (Math.PI / 180);
  return { angle, dx: STAGE.far * Math.sin(angle), dz: -STAGE.far * Math.cos(angle) };
}
export interface CatSpot { id: CatId; style: CatStyle; dx: number; dy: number; dz: number }
export const CAT_SPOTS: readonly CatSpot[] = CAT_STYLES.flatMap((style, i) => {
  const { angle, dx, dz } = catStage(i, CAT_STYLES.length);
  return CATS.map(({ id }, j) => {
    const along = (j - (CATS.length - 1) / 2) * STAGE.apart;
    return { id, style, dx: dx + along * Math.cos(angle), dy: 0, dz: dz + along * Math.sin(angle) };
  });
});

// ---------- the two sets: the room shows one at a time ----------

export type RoomSet = 'village' | 'cats' | 'people';
export type RoomId = CastId | CatId;
export type RoomStyle = CastStyle | CatStyle;
export type RoomMember = CastMember | CatMember;
export interface RoomSetOf {
  label: string;
  members: readonly RoomMember[];
  styles: readonly RoomStyle[];
  spots: readonly { id: RoomId; style: RoomStyle; dx: number; dy: number; dz: number }[];
}
export const ROOM_SETS: Record<RoomSet, RoomSetOf> = {
  // One style at a time lives in the village, and they walk about: no spots.
  village: { label: 'Cat village', members: CATS, styles: CAT_STYLES, spots: [] },
  cats: { label: 'Cat people', members: CATS, styles: CAT_STYLES, spots: CAT_SPOTS },
  people: { label: 'People', members: CAST, styles: CAST_STYLES, spots: CAST_SPOTS },
};
/** The first is the one shown until somebody chooses. */
export const ROOM_SET_IDS = Object.keys(ROOM_SETS) as RoomSet[];
export const ROOM_MEMBERS: readonly RoomMember[] = [...CAST, ...CATS];
/** The style the village is in until another is chosen. */
export const VILLAGE_STYLE: CatStyle = 'paper';
export const roomMember = (id: string): RoomMember | undefined => castMember(id) ?? catMember(id);

/** The times of day the room can be looked at in, as the game counts them: 0.5 is noon, 0 midnight. */
export const ROOM_TIMES = { noon: 0.5, evening: 0.72, night: 0 } as const;
export type RoomTime = keyof typeof ROOM_TIMES;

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
