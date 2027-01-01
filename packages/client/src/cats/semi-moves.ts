/**
 * What the four `semi` cat people look like in each of CAT_POSES, each in their own way. A pose puts every bone where it
 * belongs at that moment; what hangs on them (hair, ears, skirt) comes after, in semi.ts.
 */
import * as THREE from 'three';
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import { BASKET, type Thing } from './semi-things';
import { add, clamp, ease, euler, mix, onto, SIDES, sub, turned, unit, type SemiRig, type V } from './semi-rig';

const { PI, sin, cos, abs, max, min } = Math;
export type Who = 'girl' | 'woman' | 'boy' | 'man';
export const whoOf = (id: CatId): Who => id.slice(4) as Who;

export interface Moment {
  who: Who;
  pose: CatPose;
  /** Seconds since the pose began, and a clock that always runs. */
  since: number;
  t: number;
  /** How much they are talking, 0 to 1. */
  say: number;
  /** How far their step is, and how much they are on the way. */
  step: number;
  go: number;
  /** 1, or less with Less movement. */
  calm: number;
  holds?: CatHold;
}
export interface Held { at: V; q: THREE.Quaternion; long?: number }
/** What a pose says about the rest of them. */
export interface Shown {
  held: Partial<Record<Thing, Held>>;
  face: Partial<Record<'blink' | 'jaw' | 'wide' | 'round' | 'smile' | 'brows', number>>;
  /** Where the tail lies, from root to tip. None: it hangs as when they stand. */
  tail?: V[];
  /** How much the tail waves. */
  wag: number;
  floor: (x: number, z: number) => number;
  /** How much they look about, and how the ears stand: below 0 they lie back. */
  about: number;
  ears: number;
}
export const nothing = (): Shown => ({ held: {}, face: {}, wag: 1, floor: () => 0, about: 1, ears: 0 });
type Move = (r: SemiRig, m: Moment, s: Shown) => void;

const UP: V = [0, 1, 0];
const AHEAD: V = [0, 0, -1];
const DOWN: V = [0, -1, 0];
/** Something between keys: [time, value] pairs, slow at each. */
const keys = (at: number, ...list: readonly (readonly [number, number])[]): number => {
  for (let i = 1; i < list.length; i++) if (at <= list[i][0]) return mix(list[i - 1][1], list[i][1], ease(list[i - 1][0], list[i][0], at));
  return list[list.length - 1][1];
};
const spin = (a: V, by: number): V => [a[0] * cos(by) + a[2] * sin(by), a[1], a[2] * cos(by) - a[0] * sin(by)];
/** How big things are that are made for children. */
export const SMALL = 0.82;
const scaleOf = (r: SemiRig) => (r.size < 0.85 ? SMALL : 1);
/** The middle of the lips, as they stand. */
const lipsOf = (r: SemiRig): V => [0, r.rest.eyeL[1] - 0.059, r.rest.eyeL[2] - 0.03];
/** Measures of somebody: the hips over the ground, half of that between the legs, and the chest's own places. */
const kit = (r: SemiRig) => {
  const u = r.size;
  const hip = r.rest.thighL[1];
  return { u, hip, half: r.rest.thighR[0], neck: r.rest.neck[1], waist: r.rest.waist[1], front: -0.13 * u, shoulder: r.rest.armR };
};
/** Both feet flat on the ground. */
function stand(r: SemiRig, o: { apart?: number; ahead?: readonly [number, number]; lift?: readonly [number, number]; toes?: number; out?: number; yaw?: number; knee?: number } = {}): void {
  const { half } = kit(r);
  for (const [s, k] of SIDES) {
    const i = k < 0 ? 0 : 1;
    const up = (o.lift?.[i] ?? 0) + sin(-min(0, o.toes ?? 0)) * 0.13 * r.size;
    const at = spin([k * (half * 0.95 + (o.apart ?? 0)), r.ankle + up, o.ahead?.[i] ?? 0], o.yaw ?? 0);
    r.leg(s, at, spin([k * (o.knee ?? 0.12), 0, -1], o.yaw ?? 0), (o.toes ?? 0) - (o.lift?.[i] ?? 0) * 1.5, (o.out ?? 0.14) + k * -(o.yaw ?? 0));
  }
}
/** While they talk, the right hand leaves what it was doing and helps. */
function help(r: SemiRig, m: Moment, much = 1): void {
  const k = clamp(m.say * 1.3) * ease(-0.2, 0.7, sin(m.t * 1.25)) * much;
  if (k < 0.08) return;
  const { u, waist } = kit(r);
  const was = r.place('handR').p;
  const to = r.on('chest', [0.24 * u, waist + 0.16 * u + sin(m.t * 5) * 0.02 * u, -0.3 * u]);
  const at = add([mix(was[0], to[0], k), mix(was[1], to[1], k), mix(was[2], to[2], k)], [0, 0.04 * u * sin(k * PI), -0.04 * u * sin(k * PI)]);
  if (k > 0.45) { r.arm('R', at, [1, -1, 0.4], [0.2, 0.8, -0.6], [-0.5, 0.5, -0.3]); r.fist('R', 0.18); } else r.arm('R', at, [1, -1, 0.4], [-0.1, -0.1, -1], [-0.6, -0.8, 0]);
}

// ---------- what is in their hands while they stand or walk ----------

const basketAt = (s: Shown, at: V, q = euler(0)): void => { s.held.basket = { at, q }; };
export const BRING: Record<CatHold, Move> = {
  basket: (r, m, s) => {
    const { u, waist, neck, front } = kit(r);
    const b = scaleOf(r);
    const [w, h, d] = [BASKET[0] * b, BASKET[1] * b, BASKET[2] * b];
    const bob = abs(cos(m.step)) * m.go * 0.012;
    if (m.who === 'woman') {
      // On her hip, with one arm round it and the other hand at its edge.
      const at = add(r.on('hips', [0.27 * u, r.rest.hips[1] + 0.12 * u, -0.06 * u]), [0, bob, 0]);
      basketAt(s, at, euler(0, PI / 2 - 0.25, 0.06));
      r.lay('R', add(at, [0.03, -h * 0.6, -w * 0.72]), [-1, -0.25, -0.15], [0, 0.35, 1], [1, -0.6, 0.6], 0.35);
      r.lay('L', add(at, [-d * 0.55, h + 0.012, -w * 0.72]), [1, -0.1, 0.1], [0, -1, 0.2], [-0.8, -0.8, -0.2], 0.45);
    } else if (m.who === 'man') {
      const at = r.on('waist', [0, waist - 0.02 * u + bob, front - d - 0.07 * u]);
      basketAt(s, at);
      for (const [side, k] of SIDES) r.lay(side, add(at, [k * w * 0.94, -h * 0.5, 0.02]), [-k * 0.35, -0.35, -1], [-k, 0.5, 0], [k, -0.5, 0.7], 0.4);
    } else if (m.who === 'girl') {
      // Hugged, with her chin just over it.
      const at = r.on('chest', [0, waist + 0.14 * u + bob, front - d * 0.95]);
      basketAt(s, at, euler(0.06));
      r.lay('L', add(at, [-w * 0.3, -h * 0.55, -d * 0.95]), [1, -0.15, -0.1], [0, 0.1, 1], [-1, -0.5, 0.1], 0.3);
      r.lay('R', add(at, [w * 0.3, h * 0.1, -d * 1.02]), [-1, -0.1, -0.1], [0, 0, 1], [1, -0.4, 0.1], 0.3);
    } else {
      // On his shoulder, as the men on the landing stage do.
      const at = add(r.on('chest', [0.2 * u, neck + 0.13 * u, -0.02]), [0, bob, 0]);
      basketAt(s, at, euler(0, PI / 2, 0.04 * sin(m.step) * m.go));
      r.lay('R', add(at, [d * 0.98, -h * 0.3, -w * 0.2]), [-0.2, 0.7, 0.5], [-1, 0.15, 0], [0.9, -0.3, -1], 0.35);
      r.head(0.02, 0, 0.13);
    }
  },
  fish: (r, m, s) => {
    const { u, waist, neck } = kit(r);
    const proud = m.who === 'boy' || m.who === 'girl';
    const at = r.on('chest', [0.19 * u, proud ? neck + 0.02 * u : waist + 0.06 * u, -0.34 * u]);
    r.hold('R', at, [-0.2, 0.2, -1], [-0.8, 0.5, 0], [0.7, -1, 0.2], 1);
    s.held.fish = { at, q: euler(0.1 * sin(m.t * 2.3) + sin(m.step) * m.go * 0.12, 0.7, 0.1 * sin(m.t * 1.9)) };
  },
  flute: (r, m, s) => {
    const { u, waist } = kit(r);
    const at = r.on('chest', [0.24 * u, waist - 0.06 * u, -0.16 * u]);
    const up = unit([0.1, 0.35, -1]);
    r.hold('R', at, up, [-0.5, -0.9, -0.3], [0.6, -0.4, 1], 0.95);
    s.held.flute = { at: add(at, up, -0.14), q: onto(AHEAD, UP, up, UP) };
  },
  broom: (r, m, s) => {
    // At her side, its brush on the ground, and she leans on it a little.
    const { u } = kit(r);
    const foot = mix(0, 0.1, m.go);
    const up = unit([-0.06, 1, 0.1 + foot * 2]);
    const low: V = [0.3 * u, 0.02 + foot, -0.2 * u];
    const q = onto(UP, AHEAD, up, AHEAD);
    s.held.broom = { at: add(low, up, 0.69 * scaleOf(r)), q };
    r.hold('R', add(low, up, 0.95 * u), up, [-0.9, 0, -0.5], [1, -0.6, 0.5], 0.95);
  },
};

// ---------- sitting ----------

const SEAT = 0.5;
/** Hands that lie one in the other. */
function folded(r: SemiRig, at: V): void {
  r.lay('L', at, [0.85, -0.15, -0.4], [0, -1, 0.1], [-1, -0.4, 0.6], 0.25);
  r.lay('R', add(at, [0.01, 0.027, -0.01]), [-0.85, -0.15, -0.4], [0, -1, 0.1], [1, -0.4, 0.6], 0.25);
}
const sit: Move = (r, m, s) => {
  const { u, half } = kit(r);
  const thick = { girl: 0.062, woman: 0.085, boy: 0.065, man: 0.09 }[m.who];
  const y = SEAT + thick;
  // Near the edge of the seat, so that the knees are past it.
  const z = -(0.6 - r.thigh);
  const breath = sin(m.t * 1.7) * 0.01 * m.calm;
  s.floor = (x, back) => (abs(x) < 0.5 && abs(back) < 0.5 ? SEAT : 0);
  s.wag = 0.7;
  const low = max(r.ankle, y - r.shin + 0.02);
  const knee = z - r.thigh;
  if (m.who === 'woman') {
    // Upright, her ankles crossed to one side.
    r.hips([0, y, z], 0.02, 0.1);
    r.spine(0.02 + breath, -0.1, 0.01);
    r.head(0, 0.02 + 0.05 * sin(m.t * 0.4), 0.05);
    r.leg('L', [-0.02, low + 0.005, knee + 0.1], [-0.05, 0.5, -1], -0.1, 0.3);
    r.leg('R', [0.07, low, knee + 0.03], [0.05, 0.5, -1], -0.05, 0.1);
    folded(r, [0, y + 0.105, z - 0.2]);
    s.tail = [[0.1, 0, 1], [0.6, 0, 1], [1, 0, 0.5], [0.8, -0.6, 0.1], [0.3, -1, 0]];
  } else if (m.who === 'man') {
    // His elbows on his knees and his hands together.
    r.hips([0, y, z], -0.24);
    r.spine(-0.36 + breath);
    r.head(-0.02, 0.05 * sin(m.t * 0.4), -0.04);
    for (const [side, k] of SIDES) r.leg(side, [k * (half + 0.09), low, knee + (k < 0 ? 0.07 : 0.01)], [k * 0.3, 0.5, -1], 0, 0.3);
    const at: V = [0, y + 0.13, z - r.thigh - 0.05];
    r.lay('L', add(at, [-0.018, -0.01, 0.02]), [0.6, -0.25, -0.75], [0.8, 0, 0.55], [-1, -0.9, 0.1], 0.5);
    r.lay('R', add(at, [0.018, 0.012, 0]), [-0.6, -0.2, -0.75], [-0.8, 0, 0.55], [1, -0.9, 0.1], 0.5);
    s.tail = [[-0.1, 0, 1], [-0.4, 0, 1], [-0.6, 0.02, 0.9], [-0.5, -0.5, 0.7], [-0.2, -1, 0.3], [0.1, -0.6, 0.6]];
  } else if (m.who === 'girl') {
    // Her feet don't reach the ground, so they swing.
    r.hips([0, y, z], -0.08);
    r.spine(-0.06 + breath, 0, 0.04 * sin(m.t * 0.9) * m.calm);
    r.head(0.1, 0, 0.1);
    for (const [side, k] of SIDES) {
      const kick = sin(m.t * 2.7 + k * 1.5) * 0.1 * m.calm;
      r.leg(side, [k * half * 0.8, low + abs(kick) * 0.4, knee + 0.01 - kick], [k * 0.04, 0.5, -1], -0.25 - kick * 2);
      r.lay(side, [k * 0.19 * u / 0.75, SEAT + 0.012, z - 0.06], [k * 0.3, -0.05, -1], DOWN, [k * 0.8, 0.1, 1], 0.1);
    }
    s.tail = [[0, 0.1, 1], [0, 0, 1], [0.1, -0.7, 0.8], [0.2, -1, 0.3], [0.3, -0.2, 0.7], [0.3, 0.7, 0.6]];
  } else {
    // One foot up on the seat, and his arms round that knee.
    r.hips([0.01, y, z + 0.05], 0.16, 0.08);
    r.spine(-0.3 + breath);
    r.head(0.04, 0.06, -0.1);
    r.leg('R', [half * 0.9, SEAT + r.ankle, z - 0.17], [0.16, 1, -0.5], 0, 0.12);
    const kick = sin(m.t * 3.1) * 0.07 * m.calm;
    r.leg('L', [-half * 1.1, low + abs(kick) * 0.4, knee + 0.05 - kick], [-0.1, 0.5, -1], -0.2 - kick);
    const shin = r.on('shinR', add(r.rest.shinR, [0, -0.1, -0.055]));
    r.lay('L', add(shin, [-0.03, 0, 0]), [1, -0.1, -0.1], [0, 0, 1], [-1, -0.4, 0.2], 0.4);
    r.lay('R', add(shin, [0.03, 0.045, -0.02]), [-1, -0.1, -0.1], [0, 0, 1], [1, -0.4, 0.2], 0.4);
    s.tail = [[0, 0.3, 1], [0, 0.9, 1], [-0.1, 1, 0.2], [-0.3, 1, -0.1], [-0.6, 0.6, 0.1]];
  }
  help(r, m);
};

/** Legs crossed on the ground. */
function crossed(r: SemiRig, z: number): void {
  const { u, half } = kit(r);
  r.leg('L', [0.1 * u, r.ankle * 0.85, z - 0.24 * u], [-1, 0.28, -0.45], -0.3, -0.9);
  r.leg('R', [-half * 1.3, r.ankle * 0.85, z - 0.33 * u], [1, 0.28, -0.45], -0.3, -0.9);
}
const ground: Move = (r, m, s) => {
  const { u } = kit(r);
  const breath = sin(m.t * 1.6) * 0.012 * m.calm;
  s.wag = 0.6;
  if (m.who === 'woman') {
    // On her heels, her hands in her lap.
    const y = 0.24 * u;
    r.hips([0, y, 0.12], 0.02);
    r.spine(0.02 + breath, 0.04 * sin(m.t * 0.4));
    r.head(-0.01, 0, 0.07);
    heels(r, 0.12);
    folded(r, [0, y + 0.12 * u, -0.12]);
    s.tail = [[0.2, -0.3, 1], [0.9, -0.1, 0.9], [1, 0, 0], [0.7, 0, -1], [0.1, 0.2, -1]];
  } else if (m.who === 'man') {
    // Legs crossed, one hand on his knee; he leans on the other.
    r.hips([-0.02, 0.115, 0.1], 0.12, -0.1);
    r.spine(-0.02 + breath, 0.05, 0.03);
    r.head(0, 0.04, -0.06);
    crossed(r, 0.1);
    r.lay('R', add(r.place('shinR').p, [-0.02, 0.085, 0.03]), [0.3, -0.35, -1], DOWN, [1, 0.1, 0.5], 0.3);
    r.lay('L', [-0.33, 0.014, 0.32], [-0.5, 0, 0.8], DOWN, [-0.5, 0.3, 1], 0.05);
    s.tail = [[0.2, -0.3, 1], [0.8, 0, 1], [1, 0, 0.3], [0.9, 0.05, -0.5], [0.4, 0.3, -0.9]];
  } else if (m.who === 'girl') {
    // Legs crossed, holding her feet, and she rocks a little.
    const rock = 0.05 * sin(m.t * 1.4) * m.calm;
    r.hips([0, 0.08, 0.08], -0.04, 0, rock);
    r.spine(-0.16 + breath, 0, -rock);
    r.head(0.12, 0, 0.1);
    crossed(r, 0.08);
    r.lay('L', add(r.place('footR').p, [-0.02, 0.05, -0.02]), [0.5, -0.5, -0.7], DOWN, [-1, 0, 0.3], 0.4);
    r.lay('R', add(r.place('footL').p, [0.02, 0.05, -0.02]), [-0.5, -0.5, -0.7], DOWN, [1, 0, 0.3], 0.4);
    s.tail = [[0, -0.2, 1], [-0.5, 0, 1], [-1, 0, 0.4], [-0.9, 0.1, -0.4], [-0.3, 0.8, -0.2]];
  } else {
    // Leaning back on his hands, his legs out in front, one boot on the other.
    r.hips([0, 0.085, 0.14], 0.34);
    r.spine(0.06 + breath);
    r.head(0.06, 0, -0.1);
    const tap = 0.16 * sin(m.t * 3) * m.calm;
    r.leg('L', [-0.03, r.ankle * 0.75, 0.14 - r.thigh - r.shin + 0.05], [-0.15, 1, 0], 1.1, 0.2);
    r.leg('R', [0.015, r.ankle * 0.75 + 0.075, 0.14 - r.thigh - r.shin + 0.1], [0.3, 1, 0], 1.0 + tap, 0.1);
    for (const [side, k] of SIDES) r.lay(side, [k * 0.21, 0.014, 0.36], [k * 0.5, 0, 0.9], DOWN, [k * 0.4, 0.2, 1], 0.05);
    s.tail = [[0.1, -0.1, 1], [0.6, 0, 1], [1, 0.1, 0.3], [0.7, 0.8, 0], [0.1, 1, -0.2]];
  }
  help(r, m);
};
/** On the knees, sitting on the heels. */
function heels(r: SemiRig, z: number): void {
  for (const [side, k] of SIDES) {
    r.leg(side, [k * 0.07 * r.size, 0.07 * r.size, z + 0.1 * r.size], [k * 0.1, -0.2, -1]);
    r.put(`foot${side}`, euler(-1.5, k * 0.1));
  }
}

const fish: Move = (r, m, s) => {
  const { u, waist } = kit(r);
  // Now and then something pulls: a jerk, and then they pull too.
  const at = m.since % 12;
  const tug = keys(at, [0, 0], [6.9, 0], [7.05, 1], [7.3, 0.1], [7.45, 0.8], [7.8, 0], [12, 0]);
  const pull = keys(at, [0, 0], [7.7, 0], [8.2, 1], [9.8, 0.8], [10.8, 0], [12, 0]);
  const eager = { girl: 1, woman: 0.7, boy: 1.5, man: 0.6 }[m.who];
  s.wag = 0.5;
  const lean = pull * 0.2 * eager;
  if (m.who === 'woman') {
    r.hips([0, 0.24 * u, 0.12], lean * 0.4);
    heels(r, 0.12);
  } else if (m.who === 'man') {
    r.hips([0, 0.115, 0.1], 0.06 + lean * 0.4);
    crossed(r, 0.1);
  } else if (m.who === 'girl') {
    r.hips([0, 0.08, 0.08], -0.02 + lean * 0.4);
    crossed(r, 0.08);
  } else {
    // His legs hang wide before him, over the edge if there is one.
    r.hips([0, 0.085, 0.12], 0.02 + lean * 0.5);
    for (const [side, k] of SIDES) r.leg(side, [k * 0.15, r.ankle * 0.9, 0.16 - r.thigh - r.shin + 0.06 + k * 0.03], [k * 0.25, 1, 0], 1.0 + 0.15 * sin(m.t * 2 + k) * m.calm, 0.3);
  }
  r.spine((m.who === 'man' ? -0.18 : -0.14) - tug * 0.16 * eager + lean + sin(m.t * 1.4) * 0.01 * m.calm);
  r.head(-0.08 + tug * 0.15, 0, { girl: 0.1, woman: -0.05, boy: -0.06, man: 0.04 }[m.who]);
  const grip = r.on('chest', [0.07 * u, waist + 0.06 * u, -0.31 * u]);
  const way = unit([-0.04, 0.3 - tug * 0.3 + pull * 0.5 * eager + 0.02 * sin(m.t * 1.1) * m.calm, -1]);
  r.hold('R', grip, way, [-0.8, -0.4, -0.2], [1, -0.7, 0.5], 1);
  r.hold('L', add(grip, way, -0.1 * u), way, [0.8, -0.4, -0.1], [-1, -0.7, 0.4], 1);
  const q = onto(AHEAD, UP, way, UP);
  s.held.rod = { at: grip, q };
  const tip = add(grip, turned(q, [0, 0.06 * scaleOf(r), -1.18 * scaleOf(r)]));
  const caught = m.holds === 'fish' || !m.holds ? ease(0.3, 0.9, pull) : 0;
  const drop = mix(tip[1] + 0.32, 0.5, caught);
  const swing = caught * 0.25 * sin(m.t * 4);
  s.held.line = { at: tip, q: euler(0, 0, swing), long: drop };
  if (caught > 0.02) s.held.fish = { at: add(tip, [sin(swing) * drop, -cos(swing) * drop, 0]), q: euler(0.3 * sin(m.t * 9) * caught, m.t * 0.8, swing) };
  s.face = { brows: max(tug, pull * 0.8), ...(pull > 0.3 ? { smile: 0.8 } : {}) };
  s.ears = tug * 0.5;
  s.about = 0.5;
  s.tail = [[0, -0.3, 1], [0.6, 0, 1], [1, 0, 0.3], [0.9, 0.1 + tug * 0.8, -0.4], [0.4, 0.5 + tug, -0.5]];
};

// ---------- a stretch and a yawn ----------

const stretch: Move = (r, m, s) => {
  const { u, hip, neck } = kit(r);
  const at = m.since % 5.4;
  const k = keys(at, [0, 0], [1.3, 1], [3.8, 1], [5.1, 0], [5.4, 0]);
  const shake = k > 0.95 ? sin(m.t * 31) * 0.004 * m.calm : 0;
  s.about = 1 - k;
  s.face = { blink: ease(0.5, 0.9, k), smile: 0.5 * k, jaw: 0 };
  s.ears = -0.5 * k;
  s.wag = 0.4;
  if (m.who === 'boy') {
    // As a cat does it: his hands far out on the ground, and everything else up.
    r.hips([0, mix(hip, hip * 0.92, k), 0.16 * k], -1.05 * k);
    r.spine(-0.75 * k + shake);
    r.head(mix(0, -0.35, k), 0, 0);
    stand(r, { apart: 0.05, ahead: [0.18 * k, 0.24 * k], knee: 0.1 });
    for (const [side, j] of SIDES) {
      const down: V = [j * 0.12, 0.016, -0.42];
      const rest: V = [j * 0.24, hip * 0.95, -0.03];
      const p: V = [mix(rest[0], down[0], k), mix(rest[1], down[1], k), mix(rest[2], down[2], k)];
      r.lay(side, p, [0, mix(-1, -0.05, k), mix(-0.2, -1, k)], [mix(-j, 0, k), mix(0, -1, k), 0], [j * 0.5, 0.4, 0.6], 0.1);
    }
    s.tail = [[0, 0.6 * k, 1], [0, k, 0.5], [0.1, 1, 0], [0.2, 1, -0.4], [0.3, 0.6, -0.8]];
    if (k < 0.3) s.tail = undefined;
    return;
  }
  if (m.who === 'woman') {
    // Her hands linked high over her head, and slowly to one side and to the other.
    const side = k * 0.22 * sin((at - 1.3) * 1.9) * m.calm;
    r.hips([side * 0.25, hip + 0.03 * k, 0], 0, 0, side * 0.3);
    stand(r, { toes: -0.35 * k });
    r.spine(0.1 * k + shake, 0, side);
    r.head(0.25 * k, 0, side * 0.8);
    for (const [s_, j] of SIDES) {
      const up = r.on('chest', [j * mix(0.28, 0.035, k) * u, mix(hip, neck + 0.52 * u, k), mix(-0.03, 0.02, k) - sin(k * PI) * 0.34 * u]);
      r.arm(s_, up, [j, 0, 0.1], [-j * 0.7 * k, mix(-1, 0.6, k), -0.2], [mix(-j, 0, k), 0.9 * k, 0.1]);
      r.fist(s_, 0.3);
    }
  } else if (m.who === 'girl') {
    // On her toes, one hand after the other as high as it goes.
    const turn = sin(max(0, at - 1.1) * 3.4) * k;
    r.hips([-turn * 0.02, hip + 0.045 * k, 0], 0, 0, turn * 0.07);
    stand(r, { toes: -0.55 * k });
    r.spine(0.08 * k + shake, 0, turn * 0.16);
    r.head(0.35 * k, 0, -turn * 0.1);
    for (const [s_, j] of SIDES) {
      const high = mix(0.3, 0.5, 0.5 - j * 0.5 * turn) * u;
      r.arm(s_, r.on('chest', [j * mix(0.27, 0.17, k) * u, mix(hip, neck + high, k), -sin(k * PI) * 0.3 * u - 0.02]), [j, -0.1, 0.2], [0, mix(-1, 1, k), -0.15], [mix(-j, 0, k), 0, -k]);
      r.fist(s_, 0.15);
    }
  } else {
    // His fists in the small of his back, and then his shoulders go wide.
    const open = ease(2.2, 3.1, at) * (1 - ease(4.2, 5.1, at));
    r.hips([0, hip, -0.05 * k], 0.12 * k);
    stand(r, { apart: 0.05 * k, ahead: [0, 0] });
    r.spine(0.38 * k + shake);
    r.head(0.5 * k, 0, 0.12 * sin(at * 2) * k);
    for (const [s_, j] of SIDES) {
      const back = r.on('waist', [j * 0.11 * u, r.rest.waist[1] + 0.01, 0.19 * u]);
      const out = r.on('chest', [j * 0.62 * u, neck - 0.02 * u, 0.12 * u]);
      const rest = r.on('chest', [j * 0.33 * u, hip, -0.02]);
      const p = add([0, 0, 0], [mix(mix(rest[0], back[0], k), out[0], open) + j * 0.14 * u * sin(ease(0, 1, k) * PI) * (1 - open), mix(mix(rest[1], back[1], k), out[1], open), mix(mix(rest[2], back[2], k), out[2], open)]);
      r.arm(s_, p, [j, mix(0, -0.3, open), mix(1, 0.3, open)], [j * mix(0, 1, open), mix(-1, 0.15, open), 0.05], [mix(-j, 0, open), mix(0, -0.3, open), mix(-0.3, -1, open)]);
      r.fist(s_, mix(0.9 * k, 0.2, open));
    }
  }

  s.tail = undefined;
};

const yawn: Move = (r, m, s) => {
  const { u, hip, neck } = kit(r);
  const at = m.since % 4.6;
  const k = keys(at, [0, 0], [0.7, 0.25], [1.5, 1], [2.9, 1], [3.7, 0], [4.6, 0]);
  const hand = keys(at, [0, 0], [0.35, 0], [1.2, 1], [3.1, 1], [4, 0], [4.6, 0]);
  s.about = 1 - k;
  s.ears = -0.7 * k;
  s.face = { jaw: k * 1.15, blink: ease(0.3, 0.85, k), brows: k, smile: 0, round: 0.15 * k, wide: 0 };
  s.wag = 0.5;
  r.hips([0, hip, 0], 0.03 * k);
  stand(r);
  r.spine(0.16 * k);
  r.head(0.2 * k, 0, { girl: 0.1, woman: -0.08, boy: 0.12, man: 0 }[m.who] * k);
  const mouth = r.on('head', lipsOf(r));
  const to = (s_: 'L' | 'R', p: V, fingers: V, palm: V, curl: number, pole: V) => {
    const j = s_ === 'L' ? -1 : 1;
    const from = r.on('chest', [j * 0.31 * u, hip, -0.04]);
    const way: V = add([mix(from[0], p[0], hand), mix(from[1], p[1], hand), mix(from[2], p[2], hand)], [j * 0.06, 0, -0.16 * u], sin(hand * PI));
    r.arm(s_, way, pole, [mix(0, fingers[0], hand), mix(-1, fingers[1], hand), mix(-0.2, fingers[2], hand)], [mix(-j, palm[0], hand), mix(0, palm[1], hand), mix(0, palm[2], hand)]);
    r.fist(s_, mix(0.3, curl, hand));
  };
  if (m.who === 'woman') {
    // Politely, behind the back of her hand.
    to('R', add(mouth, [0.085 * u, -0.05 * u, -0.045 * u]), [-0.85, 0.5, 0.05], [0.1, 0.1, 1], 0.2, [0.7, -1, 0.1]);
    r.lay('L', r.on('waist', [0.02, r.rest.waist[1] + 0.04 * u, -0.15 * u]), [0.95, 0.1, -0.1], [0, 0, 1], [-1, -0.5, 0.4], 0.3);
  } else if (m.who === 'man') {
    // As big as he is, and the other hand scratches his neck.
    to('R', add(mouth, [0.1 * u, -0.06 * u, -0.07 * u]), [-0.6, 0.75, 0.15], [-0.3, 0.1, 1], 0.55, [1, -0.5, 0]);
    to('L', r.on('head', [-0.11 * u, r.rest.head[1] - 0.05 * u, 0.09 * u + 0.008 * sin(m.t * 13) * k]), [0.5, 0.3, 0.8], [0.9, 0, -0.5], 0.35, [-1, 0.5, 0.1]);
  } else if (m.who === 'girl') {
    // And she rubs an eye.
    to('R', add(mouth, [0.07 * u, -0.055 * u, -0.05 * u]), [-0.7, 0.7, 0.1], [0, 0.1, 1], 0.3, [0.8, -1, 0]);
    to('L', add(mouth, [-0.08 * u + 0.006 * sin(m.t * 9), 0.02 * u, 0.0]), [0.4, 0.75, 0.5], [0.3, 0.1, 1], 1, [-1, -0.5, 0]);
  } else {
    // One arm up as it will, and the hand comes to his mouth too late.
    const late = keys(at, [0, 0], [1.9, 0], [2.6, 1], [3.3, 1], [4.1, 0], [4.6, 0]);
    const p = add(mouth, [0.08 * u, -0.06 * u, -0.05 * u]);
    const from = r.on('chest', [0.31 * u, hip, -0.04]);
    r.arm('R', add([mix(from[0], p[0], late), mix(from[1], p[1], late), mix(from[2], p[2], late)], [0.05, 0, -0.15 * u], sin(late * PI)), [1, -0.8, 0.1], [mix(0, -0.7, late), mix(-1, 0.7, late), 0], [mix(-1, 0, late), 0, late]);
    r.fist('R', 0.3);
    to('L', r.on('chest', [-0.3 * u, neck + 0.34 * u, 0.02]), [-0.3, 1, 0], [0.6, 0, -0.6], 0.85, [-1, -0.2, 0.4]);
  }
};

// ---------- dancing ----------

const dance: Move = (r, m, s) => {
  const { u, hip, neck, waist, half } = kit(r);
  // To the tune's beat.
  const beat = m.since * PI * 2 * 0.95;
  const c = m.calm;
  const fit = min(1, m.since / 0.5);
  s.about = 0.35;
  s.wag = 1.8;
  s.face = { smile: 0.75 };
  if (m.who === 'woman') {
    // She turns slowly, and her arms go round like water.
    const yaw = m.since * 0.85 * c;
    const sway = sin(beat / 2) * c;
    r.hips([sway * 0.05, hip - 0.025 - 0.015 * cos(beat), 0], 0, yaw + sway * 0.16, -sway * 0.1);
    stand(r, { ahead: [0.06 * sway, -0.06 * sway], lift: [max(0, sin(beat / 2)) * 0.03, max(0, -sin(beat / 2)) * 0.03], yaw });
    r.spine(0.05, -sway * 0.16, sway * 0.24);
    r.head(0.06, yaw - sway * 0.1, -sway * 0.14);
    for (const [s_, j] of SIDES) {
      const a = beat / 4 + (j > 0 ? 0 : PI);
      const high = 0.5 + 0.5 * sin(a);
      const at = r.on('chest', [j * (0.42 - 0.16 * high + 0.06 * cos(a)) * u, mix(waist - 0.02 * u, neck + 0.4 * u, high * fit), (-0.22 + 0.1 * cos(a)) * u]);
      r.arm(s_, at, spin([j, -0.5, 0.5], yaw), spin([j * mix(1, -0.25, high), mix(0.25, 0.9, high) * (0.6 + 0.4 * cos(a)), -0.25], yaw), spin([-j * 0.4 * high, mix(-1, 0.3, high), -0.3], yaw));
      r.fist(s_, 0.12);
    }
  } else if (m.who === 'girl') {
    // Hop, hop and round, with the corners of her skirt in her hands.
    const hop = abs(sin(beat / 2));
    const foot = sin(beat / 2) > 0 ? 1 : 0;
    const yaw = (keys(m.since % 8.4, [0, 0], [6.3, 0], [8.1, 1], [8.4, 1]) * PI * 2) * (c < 1 ? 0 : 1);
    const sway = sin(beat / 4) * c;
    r.hips([0, hip - 0.03 + hop * 0.075 * c, 0], 0, yaw, sway * 0.08);
    const up = ease(0.1, 0.9, hop) * 0.15 * c;
    stand(r, { lift: [hop * 0.055 * c + (foot ? 0 : up), hop * 0.055 * c + (foot ? up : 0)], ahead: foot ? [0, -0.08] : [-0.08, 0], yaw, toes: -0.1 });
    r.spine(0.04, sway * 0.12, -sway * 0.16);
    r.head(0.1, yaw, sway * 0.22);
    for (const [s_, j] of SIDES) {
      const at = r.on('hips', [j * (half + (0.25 + 0.03 * hop) * u), r.rest.hips[1] - 0.12 * u + 0.04 * hop, -0.09 * u]);
      r.arm(s_, at, spin([j, 0.2, 1], yaw), spin([j * 0.25, -0.9, -0.35], yaw), spin([-j, 0, 0.1], yaw));
      r.fist(s_, 0.85);
    }
  } else if (m.who === 'boy') {
    // He stamps and kicks, with his elbows out, and throws an arm up every fourth time.
    const side = sin(beat / 2) > 0 ? 1 : -1;
    const k = abs(sin(beat / 2)) * c;
    const cheer = keys((beat / (PI * 2)) % 8, [0, 0], [5.8, 0], [6.3, 1], [7.5, 1], [8, 0]);
    r.hips([side * 0.03 * k, hip - 0.05 + 0.04 * k, 0], -0.05, -side * 0.2 * k, 0);
    stand(r, { apart: 0.05, ahead: side > 0 ? [0, -0.24 * k] : [-0.24 * k, 0], lift: side > 0 ? [0, 0.17 * k] : [0.17 * k, 0], toes: 0, knee: 0.5, out: 0.35 });
    r.spine(-0.06 + 0.08 * k, side * 0.3 * k, side * 0.08 * k);
    r.head(0.06 + 0.1 * cheer, 0, -side * 0.12 * k);
    for (const [s_, j] of SIDES) {
      const high = j > 0 ? cheer : 0;
      const at = r.on('chest', [j * mix(0.19, 0.26, high) * u, mix(waist + 0.04 * u, neck + 0.5 * u, high), mix(-0.05, -0.02, high) + side * j * 0.03 * k]);
      r.arm(s_, at, [j, -0.1 + high * 0.3, 0.6 * (1 - high)], [mix(-j * 0.6, 0, high), mix(-0.5, 1, high), -0.4], [0, mix(0.3, 0, high), mix(1, -1, high)]);
      r.fist(s_, 1);
    }
  } else {
    // A step to one side and a step to the other, and he claps.
    const sway = sin(beat / 2);
    const clap = 0.5 + 0.5 * cos(beat);
    r.hips([sway * 0.08 * c, hip - 0.03 - 0.02 * abs(cos(beat / 2)), 0], -0.02, sway * 0.1 * c, sway * 0.05 * c);
    stand(r, { apart: 0.06, lift: [max(0, sway - 0.35) * 0.1 * c, max(0, -sway - 0.35) * 0.1 * c], out: 0.25 });
    r.spine(0.03, sway * 0.14 * c, -sway * 0.1 * c);
    r.head(0.05, 0, sway * 0.12 * c);
    for (const [s_, j] of SIDES) {
      const at = r.on('chest', [j * mix(0.19, 0.045, clap) * u, neck - 0.1 * u, -0.34 * u]);
      r.arm(s_, at, [j, -0.7, 0.2], [-j * 0.1, 0.55, -0.8], [-j, 0, 0.05]);
      r.fist(s_, 0.08);
    }
  }
};

// ---------- picking up, and the broom ----------

const reach: Move = (r, m, s) => {
  const { u, hip, half } = kit(r);
  const k = ease(0, 0.55, m.since) * (1 - ease(0.68, 1.2, m.since));
  s.about = 0.2;
  s.ears = 0.2 * k;
  const b = scaleOf(r);
  const down: V = [0, BASKET[1] * b + 0.02, { girl: -0.4, woman: -0.56, boy: -0.38, man: -0.46 }[m.who]];
  if (m.who === 'woman') {
    // Her back stays straight: she goes down on one knee.
    r.hips([0, mix(hip, 0.47 * u, k), 0.02 * k], -0.22 * k, 0.1 * k);
    r.leg('L', [-half, r.ankle, -0.18 * k], [-0.1, 0.3, -1], 0, 0.1);
    r.leg('R', [half, r.ankle + 0.07 * k, 0.24 * k], [0.15, 0, -1], -0.75 * k, 0.1);
    r.spine(-0.62 * k);
    r.head(-0.45 * k);
  } else if (m.who === 'man') {
    r.hips([0, mix(hip, hip * 0.72, k), 0.14 * k], -0.75 * k);
    stand(r, { apart: 0.06 * k, ahead: [-0.08 * k, 0.06 * k], knee: 0.35 });
    r.spine(-0.75 * k);
    r.head(-0.6 * k);
  } else if (m.who === 'girl') {
    // Right down, her knees to her chin.
    r.hips([0, mix(hip, 0.21, k), 0.1 * k], -0.25 * k);
    stand(r, { apart: 0.03 * k, knee: 0.45, toes: -0.3 * k });
    r.spine(-0.5 * k);
    r.head(-0.25 * k);
  } else {
    // Headlong, with one leg up behind him.
    r.hips([0, hip * mix(1, 0.93, k), 0.06 * k], -1.15 * k);
    r.leg('L', [-half * 0.7, r.ankle, 0.0], [-0.1, 0, -1]);
    r.leg('R', [half, mix(r.ankle, 0.42, k), 0.42 * k], [0.1, -0.5, -1], -1.1 * k);
    r.spine(-0.75 * k);
    r.head(-0.9 * k);
  }
  const load = m.holds === 'basket';
  const w = BASKET[0] * b;
  for (const [s_, j] of SIDES) {
    const low = add(down, [j * w * (load ? 0.96 : 0.6), 0, 0]);
    const rest = r.on('chest', load ? [j * w * 0.96, r.rest.waist[1], -0.3 * u] : [j * 0.3 * u, hip, -0.04]);
    const p: V = [mix(rest[0], low[0], k), mix(rest[1], low[1], k), mix(rest[2], low[2], k)];
    r.lay(s_, p, [-j * 0.15, mix(load ? -0.3 : -1, -0.9, k), mix(load ? -1 : -0.2, -0.45, k)], [-j, 0, 0.1], [j, 0.1, 0.5], load ? 0.4 : mix(0.3, 0.15, k));
  }
  if (load) s.held.basket = { at: between2(r.on('chest', [0, r.rest.waist[1], -0.3 * u]), down, k), q: euler(0) };
};
const between2 = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

const sweep: Move = (r, m, s) => {
  const { u, hip, neck } = kit(r);
  const c = m.calm;
  const quick = { girl: 2.9, woman: 2.3, boy: 3.4, man: 2 }[m.who];
  // Drawn across slowly, and back in the air.
  const a = m.t * quick;
  const k = sin(a + 0.45 * sin(a)) * c;
  const back = max(0, -cos(a)) * c;
  s.about = 0.35;
  s.wag = 0.8;
  r.hips([k * 0.03, hip - 0.035 * u, 0.02], -0.08, -k * 0.16, 0);
  stand(r, { apart: 0.03, ahead: [-0.1 * u, 0.09 * u], out: 0.2 });
  r.spine(-0.24, -k * 0.24, 0);
  r.head(-0.3, -k * 0.12, { girl: 0.1, woman: 0.03, boy: -0.08, man: 0 }[m.who]);
  const brush: V = [(k * 0.3 - 0.02) * u, 0.02 + back * 0.05, -0.5 * u];
  const high = r.on('chest', [0.13 * u, neck - 0.22 * u, -0.3 * u]);
  const up = unit(sub(high, brush));
  const at = add(brush, up, 0.68 * scaleOf(r));
  s.held.broom = { at, q: onto(UP, AHEAD, up, spin(AHEAD, -0.2)) };
  r.hold('R', high, up, [-0.55, 0, -1], [1, -0.7, 0.4], 1);
  r.hold('L', add(high, up, -0.33 * u), up, [0.6, -0.2, -1], [-1, -0.7, 0.3], 1);
};

// ---------- the flute ----------

const flute: Move = (r, m, s) => {
  const { hip } = kit(r);
  const c = m.calm;
  const sway = sin(m.t * 1.15) * c;
  const tap = max(0, sin(m.t * 6)) * 0.1 * c;
  s.about = 0.15;
  s.wag = 1.2;
  s.face = { blink: 0.75 + 0.2 * sin(m.t * 0.6), round: 0.55, smile: 0.2, jaw: 0.04, brows: 0.3 + 0.3 * sin(m.t * 1.7) };
  r.hips([sway * 0.035, hip - 0.012, 0], 0, sway * 0.08, -sway * 0.04);
  stand(r, { ahead: [0, -0.06] });
  r.put('footR', euler(tap, -0.2));
  r.spine(0.02 + 0.03 * sin(m.t * 0.8) * c, sway * 0.08, sway * 0.07);
  // Hers goes out to her right; the others hold theirs down before them.
  const over = m.who === 'woman';
  r.head(over ? -0.02 : 0.02 + 0.04 * sin(m.t * 0.9) * c, over ? 0.12 : 0, over ? -0.12 : sway * 0.08);
  const lips = r.on('head', lipsOf(r));
  const { q } = r.place('head');
  const way = unit(turned(q, over ? [0.95, -0.08, -0.16] : [0.02, -0.75, -0.72]));
  const from = over ? add(lips, way, -0.06) : lips;
  s.held.flute = { at: add(from, turned(q, over ? [0, -0.012, -0.006] : [0, 0, -0.004])), q: onto(AHEAD, UP, way, turned(q, over ? [0, 0.5, -0.8] : [0, 0.6, -0.7])) };
  const play = (k: number) => 0.38 + 0.12 * sin(m.t * 7.3 + k * 2) * c;
  if (over) {
    r.hold('L', add(from, way, 0.17), way, turned(q, [0.1, 0.6, -0.4]), [-0.8, -1, -0.3], play(0));
    r.hold('R', add(from, way, 0.31), [-way[0], -way[1], -way[2]], turned(q, [-0.1, 0.6, 0.5]), [0.9, -1, 0.1], play(1));
  } else {
    r.hold('L', add(from, way, 0.17), [-way[0], -way[1], -way[2]], [0.85, 0.3, -0.25], [-1, -0.7, 0.2], play(0));
    r.hold('R', add(from, way, 0.29), [-way[0], -way[1], -way[2]], [-0.85, 0.3, -0.25], [1, -0.7, 0.2], play(1));
  }
};

// ---------- as cats do ----------

const stalk: Move = (r, m, s) => {
  const { u, half } = kit(r);
  const c = m.calm;
  const deep = { girl: 0.6, woman: 0.58, boy: 0.5, man: 0.6 }[m.who];
  const hipAt = r.rest.thighL[1] * deep;
  const sn = sin(m.step);
  const still = 1 - m.go;
  // Before they go on they wriggle a little, as one does before a leap.
  const wriggle = still * sin(m.t * 9) * ease(0.5, 0.9, sin(m.t * 0.9)) * 0.06 * c;
  r.hips([wriggle * 0.3, hipAt + 0.01 * abs(cos(m.step)) * m.go, 0.1 * u], -0.62, sn * 0.12 * m.go + wriggle, 0);
  for (const [s_, k] of SIDES) {
    const swing = sn * k * m.go;
    const up = max(0, cos(m.step) * k) * m.go * 0.08;
    r.leg(s_, [k * half * 1.05, r.ankle + up + 0.02, (0.08 - 0.17 * swing + (k < 0 ? -0.05 : 0.07) * still) * u], [k * 0.35, 0.1, -1], -0.2 - up, 0.12);
  }
  r.spine(-0.5, -sn * 0.1 * m.go);
  r.head(0.06, 0, 0.05 * sin(m.t * 0.7));
  for (const [s_, k] of SIDES) {
    const swing = sn * -k * m.go;
    const at = r.on('chest', [k * 0.15 * u, r.rest.chest[1] - 0.04 * u, (-0.36 - 0.08 * swing) * u]);
    r.arm(s_, at, [k * 0.8, -0.3, 0.8], [0, -0.55, -0.8], [0, -0.8, 0.5]);
    r.fist(s_, 0.42);
  }
  s.about = 0;
  s.ears = 0.55;
  s.wag = 0.5;
  s.face = { blink: 0.1, brows: 0, smile: 0.25 };
  const tip = sin(m.t * 3.3) * 0.7 * c;
  s.tail = [[0, 0, 1], [0, -0.35, 1], [0, -0.1, 1], [tip * 0.4, 0.2, 1], [tip, 0.55, 0.7]];
};

const pounce: Move = (r, m, s) => {
  const { u, half } = kit(r);
  const at = m.since;
  const hip = r.rest.thighL[1];
  // Down, up and out, and down on all fours.
  const high = keys(at, [0, 0], [0.14, 0], [0.38, 1], [0.58, 0], [0.8, 0]) * 0.34 * m.calm;
  const y = keys(at, [0, 0.52], [0.14, 0.42], [0.34, 0.9], [0.6, 0.5], [0.8, 0.46]) * hip;
  const out = keys(at, [0, 0], [0.16, 0], [0.36, 1], [0.5, 1], [0.62, 0.55], [0.8, 0.4]);
  const land = ease(0.46, 0.62, at);
  const eager = { girl: 1, woman: 0.85, boy: 1.15, man: 0.8 }[m.who];
  r.hips([0, y + high * eager, 0.1 * u], mix(-0.65, -1.0, land));
  r.spine(mix(-0.4, mix(0.1, -0.35, land), out));
  r.head(0.1);
  const air = clamp(high * 5);
  for (const [s_, k] of SIDES) {
    const ankle: V = [k * (half + 0.02), r.ankle + 0.02 + (high * eager) * 1.0 + 0.1 * air * (k > 0 ? 1 : 0.4), mix(0.06, mix(0.3, 0.1, land), out) + k * 0.04];
    r.leg(s_, ankle, [k * 0.4, 0, -1], mix(-0.25, -0.9, air));
    const chest = r.on('chest', [k * 0.16 * u, r.rest.chest[1] + mix(-0.05, 0.3, out) * u, -mix(0.3, 0.42, out) * u]);
    const floor: V = [k * 0.13 * u, 0.1, -0.46 * u];
    const p = between2(chest, floor, land);
    r.arm(s_, p, [k, mix(-0.2, 0.3, land), 0.5], [0, mix(-0.2, -0.3, land), -1], [0, -1, -0.1]);
    r.fist(s_, mix(0.45, 0.2, out));
  }
  s.about = 0;
  s.ears = mix(0.5, -0.5, air);
  s.face = { blink: 0, smile: 0.9, jaw: 0.35 * air, brows: 0.8 };
  s.tail = [[0, 0.3, 1], [0, mix(0.1, 0.9, out), 1], [0, mix(0, 0.8, out), 0.9], [0.1, 0.9, 0.6], [0.1, 1, 0]];
};

const nap: Move = (r, m, s) => {
  const { u } = kit(r);
  // On one side with the back round, the knees to the chest and the tail over the feet. He and she lie on other sides.
  const way = m.who === 'boy' || m.who === 'woman' ? -1 : 1; // the head is at +x, or at -x
  const tight = { girl: 1.1, woman: 1, boy: 1.05, man: 0.88 }[m.who];
  const breath = sin(m.t * 1.25) * 0.012;
  const thick = { girl: 0.105, woman: 0.145, boy: 0.11, man: 0.15 }[m.who];
  // Her up is now along the ground; a little on the belly, as sleepers lie.
  const lie = onto(UP, AHEAD, unit([way, 0.02, 0.35]), unit([way * 0.25, -0.3, -1]));
  const { hips } = r.bones;
  hips.quaternion.copy(lie);
  hips.position.set(-way * 0.3 * u, thick, 0.12 * u);
  r.spine((-1.05 + breath) * tight, 0, way * 0.06);
  const chest = r.place('chest').q;
  r.put('neck', chest.clone().multiply(euler(-0.3 * tight, 0, way * 0.12)));
  r.put('head', chest.clone().multiply(euler(-0.5 * tight, -way * 0.1, way * 0.3)));
  const inner = way > 0 ? 'R' : 'L'; // the side that is down
  const upper = inner === 'R' ? 'L' : 'R';
  const at = (side: 'L' | 'R') => r.place(`thigh${side}`).p;
  const low = at(inner);
  const top = at(upper);
  r.leg(inner, [low[0] - way * 0.08 * u, r.ankle * 0.6, low[2] - 0.3 * u], [way * 0.45, 0.05, -1]);
  r.leg(upper, [top[0] - way * 0.04 * u, r.ankle * 0.6 + 0.1 * u, low[2] - 0.35 * u], [way * 0.45, -0.12, -1]);
  for (const s_ of SIDES.map(([x]) => x)) r.turn(`foot${s_}`, -0.35);
  // Their hands under the cheek, or a paw over the nose.
  const cheek = r.on('head', [(inner === 'R' ? 1 : -1) * 0.075 * u, r.rest.head[1] + 0.05 * u, -0.1 * u]);
  const face = r.on('head', [0, r.rest.head[1] + 0.05 * u, -0.17 * u]);
  const k = inner === 'R' ? 1 : -1;
  r.lay(inner, [cheek[0], max(0.02, cheek[1] - 0.02), cheek[2] - 0.02], [way * 0.6, 0, 0.6], UP, [-way * 0.3, -0.3, -1], 0.25);
  if (m.who === 'boy' || m.who === 'girl') {
    const over = r.on('head', [-k * 0.03 * u, r.rest.head[1] + 0.03 * u, -0.175 * u]);
    r.lay(upper, over, [way * 0.5, -0.35, 0.3], [way * 0.2, -0.3, 1], [-way * 0.2, 0.7, -1], 0.6);
  } else r.lay(upper, [face[0] - way * 0.06, 0.05, face[2] - 0.03], [way * 0.7, -0.35, 0.2], [0, -1, 0.3], [-way * 0.2, 0.7, -1], 0.35);
  s.about = 0;
  s.wag = 0.25;
  s.ears = -0.15 + (sin(m.t * 0.5) > 0.985 ? 0.6 : 0);
  s.face = { blink: 1, jaw: 0, wide: 0, round: 0, smile: 0.35, brows: 0 };
  s.tail = [[-way * 0.5, -0.2, 0.7], [-way, 0, 0], [-way * 0.5, 0, -1], [way * 0.3, 0, -1], [way, 0.05, -0.5], [way, 0.1, 0]];
};

/** All but standing and walking, which are in semi.ts. */
export const MOVES: Partial<Record<CatPose, Move>> = { sit, ground, stretch, yawn, dance, reach, nap, fish, flute, stalk, pounce, sweep };
