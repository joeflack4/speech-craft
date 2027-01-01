/**
 * What the four cat people do all day in the village (docs/villager-room.md). Each has a list of steps that repeats: walk
 * somewhere, then do something there. Nothing is left to chance, so a day always goes the same way. Now and then one of
 * the grown-ups plays the flute at the fire and the others come to dance, and the boy is forever after a butterfly.
 */
import { BASKET_KIND, BUTTERFLY_KIND, FOLK_KIND, ROOM_TALK_REACH, type CatHold, type CatId, type CatPose, type CatStyle, type Vec3 } from '@speech-craft/shared';
import type { Entity, Game } from '../game';
import { FIRE, FIRE_SLOTS, MEADOW, ROCK, SEATS, STORE_SLOTS, groundOf, pathTo, type Ground, type XZ } from './villager-village';

export interface Step {
  /** Where, in the village's blocks. */
  at: XZ;
  pose: CatPose;
  /** Seconds, once there. */
  for: number;
  /** What they look toward while at it. */
  face?: XZ;
  /** How far above the floor, where `at` alone doesn't say: on a seat the floor, on the rock its top. */
  up?: number;
  holds?: CatHold;
  /** Picks a basket up from there, or puts the one in hand down there. Without one to move, the step is passed over. */
  take?: 'store' | 'fire';
  put?: 'store' | 'fire';
  /** Creeps after the butterfly and pounces. */
  hunt?: boolean;
  /** What they are doing, in words, for the talk with them. */
  doing: string;
}

const SLOTS = { store: STORE_SLOTS, fire: FIRE_SLOTS };
/** How long one stretch and one yawn take to be shown, in seconds: a step of either lasts that long. */
const STRETCH = 5.4;
const YAWN = 4.6;
const STAND: Record<'store' | 'fire', XZ> = { store: [-6, -15], fire: [2, -9] };

const seat = (i: number, seconds: number, doing: string): Step => ({ at: SEATS[i]!, pose: 'sit', for: seconds, face: FIRE, up: 0, doing });
const take = (from: 'store' | 'fire', doing: string): Step => ({ at: STAND[from], take: from, pose: 'reach', for: 1.2, face: SLOTS[from][1], doing });
const put = (to: 'store' | 'fire', doing: string): Step => ({ at: STAND[to], put: to, pose: 'reach', for: 1.2, face: SLOTS[to][1], doing });

export const ROUTINES: Record<CatId, readonly Step[]> = {
  'cat-girl': [
    { at: [8, -16], pose: 'ground', for: 24, face: [13, -16], doing: 'sitting on the end of the jetty, watching the water' },
    { at: [9, -4], pose: 'reach', for: 1.2, face: [11, -5], doing: 'picking something interesting up from under the big tree' },
    { at: [9, -4], pose: 'stand', for: 6, face: [0, 0], doing: 'turning a find over in her hands' },
    { at: [-7, -3], pose: 'stretch', for: STRETCH, up: 0.5, face: [0, 0], doing: 'standing on the sunny rock to see further' },
    { at: [1, -5], pose: 'dance', for: 8, face: [0, 0], doing: 'dancing among the flowers for no reason at all' },
    { at: [-5, -21], pose: 'stand', for: 8, face: [-9, -23], doing: 'looking for things round the red-roofed house' },
    seat(1, 22, 'sitting by the lantern fire telling what she found'),
    { at: [-2, -20], pose: 'yawn', for: YAWN, face: [0, -12], doing: 'having a big yawn near the house on stilts' },
  ],
  'cat-woman': [
    take('store', 'lifting a basket at the store'),
    put('fire', 'carrying a basket to the fire'),
    { at: [0, -2], pose: 'stand', for: 10, face: [0, 2], doing: 'standing watch on the path' },
    { at: [-5, -10], pose: 'sweep', for: 18, holds: 'broom', face: [-6, -11], doing: 'sweeping the path by the store' },
    take('store', 'lifting another basket'),
    put('fire', 'taking another basket to the fire'),
    seat(0, 25, 'sitting by the lantern fire resting her feet'),
    { at: [4, -13], pose: 'stand', for: 8, face: [12, -18], up: 0, doing: 'looking over the pond to see how high the water is' },
    { at: [2, -20], pose: 'stretch', for: STRETCH, face: [0, -12], doing: 'having a long stretch' },
  ],
  'cat-boy': [
    { at: [8, -17], pose: 'fish', for: 40, holds: 'fish', face: [13, -17], doing: 'fishing off the end of the jetty' },
    { at: MEADOW, hunt: true, pose: 'stalk', for: 14, doing: 'creeping up on a butterfly' },
    { at: MEADOW, pose: 'stretch', for: STRETCH, face: [0, 0], doing: 'stretching, as if he had never been after any butterfly' },
    { at: [6, -8], pose: 'stand', for: 6, face: [5, -7], doing: 'checking the drying rack for nets' },
    seat(2, 18, 'sitting by the lantern fire'),
    { at: [-6, -18], pose: 'ground', for: 12, face: [0, -13], doing: 'sitting on the ground by the store' },
    { at: MEADOW, hunt: true, pose: 'stalk', for: 14, doing: 'after that butterfly again' },
    { at: MEADOW, pose: 'yawn', for: YAWN, face: [0, 0], doing: 'yawning, quite unbothered' },
  ],
  'cat-man': [
    { at: [5, -8], pose: 'reach', for: 1.2, face: [5, -7], doing: 'hanging things on the drying rack' },
    { at: [5, -8], pose: 'stand', for: 12, face: [5, -7], doing: 'mending at the drying rack' },
    take('fire', 'picking up a basket by the fire'),
    put('store', 'carrying a basket back to the store'),
    { at: ROCK, pose: 'yawn', for: YAWN, up: 0.5, face: [0, 0], doing: 'yawning on the sunny rock' },
    { at: ROCK, pose: 'nap', for: 35, up: 0.5, face: [0, 0], doing: 'napping on the sunny rock' },
    { at: ROCK, pose: 'stretch', for: STRETCH, up: 0.5, face: [0, 0], doing: 'waking up with a stretch' },
    take('fire', 'picking up another basket'),
    put('store', 'putting a basket away'),
    seat(3, 20, 'sitting by the lantern fire'),
  ],
};

/** The flute at the fire: the first after a minute, then every few minutes, the two grown-ups taking turns. */
export const SHOW = { first: 60, every: 200, plays: 29, wait: 45 };
const PERFORMERS: readonly CatId[] = ['cat-woman', 'cat-man'];
const FLUTE: XZ = [-1, -11];
const DANCE: readonly XZ[] = [[-3, -12], [1, -12], [1, -15]];
const SPEED: Record<CatId, number> = { 'cat-girl': 1.7, 'cat-woman': 1.4, 'cat-boy': 1.6, 'cat-man': 1.15 };
const STALK_SPEED = 0.6;
/** How long they stay with the visitor after the last word, and how far off the visitor ends it. */
export const QUIET = 8;
const AWAY = ROOM_TALK_REACH;
const POUNCE = 0.8;

export interface Actor {
  id: CatId;
  entity: Entity;
  step: number;
  /** Seconds done of the step, once there. */
  spent: number;
  path: XZ[];
  goal?: XZ;
  basket?: Entity;
  /** Seconds left of talking with the visitor; none while 0. */
  talk: number;
  waking: number;
  pounce: number;
  /** How often the routine has begun again. */
  rounds: number;
}

export interface Village {
  ground: Ground;
  actors: Actor[];
  baskets: Entity[];
  butterfly: Entity;
  /** Seconds since the village was made. */
  clock: number;
  next: number;
  shows: number;
  show?: { who: CatId; since: number; playing: number };
  /** When the butterfly was last sent up. */
  fled: number;
}

const toWorld = (ground: Ground, [x, z]: XZ, up: number): Vec3 => [ground.base[0] + 0.5 + x, ground.base[1] + up, ground.base[2] + 0.5 + z];
export const toVillage = (ground: Ground, pos: Vec3): XZ => [pos[0] - ground.base[0] - 0.5, pos[2] - ground.base[2] - 0.5];
const yawTo = (from: XZ, to: XZ) => Math.atan2(from[0] - to[0], from[1] - to[1]);
const heightAt = (ground: Ground, [x, z]: XZ) => ground.height(Math.floor(x + 0.5), Math.floor(z + 0.5));
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const inSlot = (v: Village, basket: Entity, slot: XZ) => !basket.state.held && far(toVillage(v.ground, basket.pos), slot) < 0.2;

export function makeVillage(game: Game, style: CatStyle): Village {
  const ground = groundOf(game);
  const home = [ground.base[0] + 0.5, ground.base[1], ground.base[2] + 0.5].join(' ');
  const actors = (Object.keys(ROUTINES) as CatId[]).map((id): Actor => {
    const first = ROUTINES[id][0]!;
    // They are about their business already: each begins where their first step is.
    const entity = game.spawn(FOLK_KIND, toWorld(ground, first.at, first.up ?? heightAt(ground, first.at) ?? 0), { state: { who: id, style, pose: 'stand', holds: '', home } })!;
    return { id, entity, step: 0, spent: 0, path: [], talk: 0, waking: 0, pounce: 0, rounds: 0 };
  });
  const baskets = STORE_SLOTS.map((slot) => game.spawn(BASKET_KIND, toWorld(ground, slot, 0), { state: { held: false } })!);
  const butterfly = game.spawn(BUTTERFLY_KIND, toWorld(ground, MEADOW, 1))!;
  return { ground, actors, baskets, butterfly, clock: 0, next: SHOW.first, shows: 0, fled: -100 };
}

function pose(a: Actor, what: CatPose, holds?: CatHold): void {
  const state = a.entity.state;
  const inHand = a.basket ? 'basket' : holds ?? '';
  if (state.pose !== what) state.pose = what;
  if (state.holds !== inHand) state.holds = inHand;
}

/** Walks one tick toward `goal`; true when there. `up` is the height at the goal, where the ground doesn't say it. */
function walk(v: Village, a: Actor, dt: number, goal: XZ, up: number | undefined, speed: number, how: CatPose, holds?: CatHold): boolean {
  let here = toVillage(v.ground, a.entity.pos);
  if (far(goal, here) < 0.06) {
    a.path = [];
    a.goal = undefined;
    a.entity.pos = toWorld(v.ground, goal, up ?? heightAt(v.ground, goal) ?? 0);
    a.entity.vel = [0, 0, 0];
    return true;
  }
  // A new way for a new goal, and again if they were put somewhere else or something is in the way now.
  const corner = a.path[0];
  const blocked = corner && a.path.length > 1 && heightAt(v.ground, corner) === undefined;
  if (!a.goal || a.goal[0] !== goal[0] || a.goal[1] !== goal[1] || !corner || blocked) {
    a.goal = goal;
    a.path = pathTo(v.ground, here, goal);
  }
  let left = speed * dt;
  while (a.path.length && left > 0) {
    const next = a.path[0]!;
    const long = far(next, here);
    if (long > 1e-6) a.entity.yaw = yawTo(here, next);
    if (long <= left) { here = next; left -= long; a.path.shift(); }
    else { here = [here[0] + ((next[0] - here[0]) / long) * left, here[1] + ((next[1] - here[1]) / long) * left]; left = 0; }
  }
  const before = a.entity.pos;
  const level = far(goal, here) < 0.7 && up !== undefined ? up : heightAt(v.ground, here) ?? 0;
  a.entity.pos = toWorld(v.ground, here, level);
  a.entity.vel = [(a.entity.pos[0] - before[0]) / dt, 0, (a.entity.pos[2] - before[2]) / dt];
  pose(a, a.basket ? 'carry' : how, holds);
  return false;
}

function onward(a: Actor): void {
  a.spent = 0;
  a.pounce = 0;
  a.goal = undefined;
  a.path = [];
  a.step = (a.step + 1) % ROUTINES[a.id].length;
  if (!a.step) a.rounds++;
}

/** Is there nothing for this step to move? */
const idle = (v: Village, a: Actor, s: Step) => (s.take ? !!a.basket || !SLOTS[s.take].some((slot) => v.baskets.some((b) => inSlot(v, b, slot))) : s.put ? !a.basket : false);

function move(v: Village, a: Actor, s: Step): void {
  if (s.take) {
    const found = v.baskets.find((b) => SLOTS[s.take!].some((slot) => inSlot(v, b, slot)));
    if (found) { found.state.held = true; a.basket = found; }
  } else if (s.put && a.basket) {
    const free = SLOTS[s.put].find((slot) => !v.baskets.some((b) => inSlot(v, b, slot)));
    if (!free) return;
    a.basket.pos = toWorld(v.ground, free, 0);
    a.basket.state.held = false;
    a.basket = undefined;
  }
}

/** Creeping after the butterfly, then a leap that misses. */
function hunt(v: Village, a: Actor, s: Step, dt: number): void {
  const fly = toVillage(v.ground, v.butterfly.pos);
  const here = toVillage(v.ground, a.entity.pos);
  if (!a.pounce && far(fly, here) > 1.3 && a.spent < s.for) {
    // To the meadow at a walk first.
    if (!a.spent && far(here, s.at) > 4) { walk(v, a, dt, s.at, undefined, SPEED[a.id], 'walk'); return; }
    a.spent += dt;
    walk(v, a, dt, [Math.round(fly[0]), Math.round(fly[1])], undefined, STALK_SPEED, 'stalk');
    pose(a, 'stalk');
    return;
  }
  if (!a.pounce) { a.entity.yaw = yawTo(here, fly); v.fled = v.clock; }
  a.pounce += dt;
  pose(a, 'pounce');
  const ahead: XZ = [here[0] - Math.sin(a.entity.yaw) * dt * 1.6, here[1] - Math.cos(a.entity.yaw) * dt * 1.6];
  const level = heightAt(v.ground, ahead);
  if (level !== undefined) a.entity.pos = toWorld(v.ground, ahead, level);
  a.entity.vel = [0, 0, 0];
  if (a.pounce >= POUNCE) onward(a);
}

/** Their own day. */
function routine(v: Village, a: Actor, dt: number): void {
  const list = ROUTINES[a.id];
  for (let i = 0; i < list.length && idle(v, a, list[a.step]!); i++) onward(a);
  const s = list[a.step]!;
  if (s.hunt) { hunt(v, a, s, dt); return; }
  if (!walk(v, a, dt, s.at, s.up, SPEED[a.id], 'walk', s.holds === 'broom' ? 'broom' : undefined)) return;
  if (s.face) a.entity.yaw = yawTo(s.at, s.face);
  a.spent += dt;
  pose(a, s.pose, s.holds);
  if (a.spent >= s.for) { move(v, a, s); onward(a); }
}

/** The flute and the dancing, for as long as it lasts. */
function attend(v: Village, a: Actor, dt: number): void {
  const show = v.show!;
  const flautist = a.id === show.who;
  const spot = flautist ? FLUTE : DANCE[v.actors.filter((o) => o.id !== show.who).indexOf(a)]!;
  if (!walk(v, a, dt, spot, undefined, SPEED[a.id], 'walk', flautist ? 'flute' : undefined)) return;
  a.entity.yaw = yawTo(spot, flautist ? [spot[0], 0] : FIRE);
  if (flautist) {
    pose(a, 'flute', 'flute');
    show.playing += dt;
  } else pose(a, show.playing ? 'dance' : 'stand');
}

/** With the visitor: still, turned to them, listening. A sleeper wakes first; who sits stays sitting. */
function attendVisitor(a: Actor, v: Village, game: Game, dt: number): void {
  const from = toVillage(v.ground, a.entity.pos);
  const visitor = game.players.map((p) => toVillage(v.ground, p.pos)).sort((p, q) => far(p, from) - far(q, from))[0];
  a.talk = visitor && far(visitor, from) > AWAY ? 0 : Math.max(0, a.talk - dt);
  a.entity.vel = [0, 0, 0];
  // Wherever they were going, they find the way again from here.
  a.goal = undefined;
  a.path = [];
  const was = a.entity.state.pose as CatPose;
  if (was === 'nap') a.waking = YAWN;
  if (a.waking > 0) {
    a.waking -= dt;
    pose(a, 'yawn');
    return;
  }
  if (visitor) a.entity.yaw = yawTo(from, visitor);
  if (was === 'sit' || was === 'ground' || was === 'fish') return;
  pose(a, a.basket ? 'carry' : 'stand', (a.entity.state.holds || undefined) as CatHold | undefined);
}

/** Somebody has been spoken to: they stay for `seconds` more than the quiet they always allow. */
export function engage(v: Village, id: CatId, seconds = 0): void {
  const a = v.actors.find((o) => o.id === id);
  if (a) a.talk = QUIET + Math.min(60, Math.max(0, seconds));
}

export function doing(v: Village, id: CatId): string {
  const a = v.actors.find((o) => o.id === id)!;
  if (v.show && !a.basket) return v.show.who === id ? 'playing the flute at the lantern fire' : 'dancing to the flute at the lantern fire';
  return ROUTINES[id][a.step]!.doing;
}

function flutter(v: Village): void {
  const t = v.clock;
  // Up and away for a while when pounced at.
  const fled = Math.max(0, 1 - (t - v.fled) / 7);
  const pos = toWorld(v.ground, [MEADOW[0] + 2 * Math.sin(t * 0.31) + fled, MEADOW[1] + 1.4 * Math.sin(t * 0.53)], 0.9 + 0.35 * Math.sin(t * 2.3) + fled * 2.4);
  v.butterfly.yaw = Math.atan2(v.butterfly.pos[0] - pos[0], v.butterfly.pos[2] - pos[2]);
  v.butterfly.pos = pos;
}

/** One tick of the village. */
export function live(v: Village, game: Game, dt: number): void {
  v.clock += dt;
  if (!v.show && v.clock >= v.next) v.show = { who: PERFORMERS[v.shows++ % PERFORMERS.length]!, since: v.clock, playing: 0 };
  flutter(v);
  for (const a of v.actors) {
    if (a.talk > 0) attendVisitor(a, v, game, dt);
    // Somebody with a basket puts it down before joining in.
    else if (v.show && !a.basket) attend(v, a, dt);
    else routine(v, a, dt);
    if (a.basket) a.basket.pos = [a.entity.pos[0] - Math.sin(a.entity.yaw) * 0.35, a.entity.pos[1] + 0.6, a.entity.pos[2] - Math.cos(a.entity.yaw) * 0.35];
  }
  const show = v.show;
  if (show && (show.playing >= SHOW.plays || v.clock - show.since > SHOW.wait + SHOW.plays)) {
    v.show = undefined;
    v.next = v.clock + SHOW.every;
    for (const a of v.actors) { a.goal = undefined; a.path = []; }
  }
}
