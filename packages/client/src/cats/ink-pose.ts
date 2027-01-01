/**
 * What the inked cat people do, as drawn films do it: a few strong drawings for each thing, held, with quick steps between
 * them that wind up before and go a little too far after. Each of the four has a way of their own. Here is only where the
 * hips, the hands, the feet and the head are; ink.ts bends the limbs to it, and hair, cloth and tail follow.
 */
import * as THREE from 'three';
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import type { Gaze, Mouth } from './ink-face';
import { clamp, lerp, smooth, type V } from './ink-shape';
import type { Manner } from './ink-tailor';

const { sin, cos, abs, max, min, floor, PI } = Math;

/** What a place is measured from: the ground under them, or the joint of a bone, turning with it. */
type On = 'hips' | 'chest' | 'head';
export interface Arm { /** Where the wrist is. */ at: V; on?: On; /** The way the elbow looks. */ pole: V; turn: number; curl: number }
export interface Leg { /** Where the ankle is. */ at: V; on?: On; /** The way the knee looks. */ pole: V; pitch: number; yaw: number; /** 1: the sole keeps to the ground; 0: the foot goes with the shin. */ flat: number }
/** One drawing of somebody. Left comes first; turns are in radians about x (up at the front), y (to their left) and z (over to their left). */
export interface Stance {
  hips: V; turn: V; spine: V; chest: V; neck: V; head: V;
  legs: [Leg, Leg]; arms: [Arm, Arm];
  /** How much each part of the tail bends down and to their left, and how lively it is. */
  tail: V;
  /** Turned round on the spot, all of them. */
  round: number;
  /** How far each ear lies back. */
  ears: [number, number];
  /** How much the hair hangs straight down by itself. */
  slack: number;
  gaze?: Gaze; mouth?: Mouth;
}
/** The sizes of a person that matter here. */
export interface Build { joints: Record<string, V>; height: number; manner: Manner; who: CatId }
/** `n` counts the drawings since they began, `t` the seconds of their life; `gait` counts steps in walks. */
export interface Moment { n: number; t: number; gait: number; walk: number; speed: number; holds?: CatHold; calm: boolean }

const copyArm = (a: Arm): Arm => ({ ...a, at: [...a.at], pole: [...a.pole] });
const copyLeg = (a: Leg): Leg => ({ ...a, at: [...a.at], pole: [...a.pole] });
const v3 = (a: V, b: V, k: number): V => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** Between two drawings, both with their places measured from the ground (see `settle`). Under 0 and over 1 go too far. */
export function mix(a: Stance, b: Stance, k: number): Stance {
  const arm = (i: 0 | 1): Arm => ({ at: v3(a.arms[i].at, b.arms[i].at, k), pole: v3(a.arms[i].pole, b.arms[i].pole, clamp(k)), turn: lerp(a.arms[i].turn, b.arms[i].turn, k), curl: lerp(a.arms[i].curl, b.arms[i].curl, clamp(k)) });
  const leg = (i: 0 | 1): Leg => ({ at: v3(a.legs[i].at, b.legs[i].at, k), pole: v3(a.legs[i].pole, b.legs[i].pole, clamp(k)), pitch: lerp(a.legs[i].pitch, b.legs[i].pitch, k), yaw: lerp(a.legs[i].yaw, b.legs[i].yaw, k), flat: lerp(a.legs[i].flat, b.legs[i].flat, clamp(k)) });
  const near = k > 0.4 ? b : a;
  return {
    hips: v3(a.hips, b.hips, k), turn: v3(a.turn, b.turn, k), spine: v3(a.spine, b.spine, k), chest: v3(a.chest, b.chest, k), neck: v3(a.neck, b.neck, k), head: v3(a.head, b.head, k),
    legs: [leg(0), leg(1)], arms: [arm(0), arm(1)], tail: v3(a.tail, b.tail, k), round: lerp(a.round, b.round, k), ears: [lerp(a.ears[0], b.ears[0], k), lerp(a.ears[1], b.ears[1], k)], slack: lerp(a.slack, b.slack, clamp(k)),
    gaze: near.gaze, mouth: near.mouth,
  };
}

const TRUNK = ['hips', 'spine', 'chest', 'neck', 'head'] as const;
/** Where the bones of the trunk are in a drawing. */
export function trunkOf(s: Stance, { joints: j }: Build): Record<(typeof TRUNK)[number], THREE.Matrix4> {
  const out = {} as Record<(typeof TRUNK)[number], THREE.Matrix4>;
  let on = new THREE.Matrix4();
  TRUNK.forEach((name, i) => {
    const a = j[name];
    const b: V = i ? j[TRUNK[i - 1]] : [0, 0, 0];
    const turn = name === 'hips' ? s.turn : s[name];
    const at: V = i ? [a[0] - b[0], a[1] - b[1], a[2] - b[2]] : s.hips;
    on = on.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)));
    out[name] = on;
  });
  return out;
}
/** Measures every place from the ground. */
export function settle(s: Stance, b: Build): Stance {
  const limbs = [...s.arms, ...s.legs];
  if (!limbs.some((l) => l.on)) return s;
  const trunk = trunkOf(s, b);
  for (const l of limbs) {
    if (!l.on) continue;
    const m = trunk[l.on];
    l.at = new THREE.Vector3(...l.at).applyMatrix4(m).toArray() as V;
    l.pole = new THREE.Vector3(...l.pole).transformDirection(m).toArray() as V;
    l.on = undefined;
  }
  return s;
}

/** How far a step between two drawings is, one after the other: quick, a little too far, and there. */
const HIT = [0.4, 0.92, 1.07];
type Key = [drawings: number, draw: (s: Stance) => void];

class Artist {
  readonly u: number;
  readonly hip: number; readonly ankle: number; readonly leg: number; readonly head: number; readonly small: boolean;
  /** Where the mouth is, from the joint of the head, and how big the head is. */
  readonly lips: V;
  constructor(readonly b: Build, readonly m: Moment) {
    const j = b.joints;
    this.u = b.height / 1.7;
    this.hip = j.thighL[1]; this.ankle = j.footL[1]; this.leg = this.hip - this.ankle;
    this.head = (b.height - j.head[1]) / 0.86;
    this.small = b.height < 1.5;
    this.lips = [0, 0, -0.37 * this.head];
  }
  /** Standing straight, the arms at the sides. */
  plain(): Stance {
    const { b, u, hip } = this;
    const leg = (side: number): Leg => ({ at: [side * b.joints.thighR[0], this.ankle, 0], pole: [side * 0.12, 0, -1], pitch: 0, yaw: -side * 0.1, flat: 1 });
    const arm = (side: number): Arm => ({ at: [side * (b.joints.upperR[0] + 0.085 * u), hip - 0.05 * u, -0.02], pole: [side * 0.35, 0, 1], turn: 0, curl: 1 });
    return { hips: [0, b.joints.hips[1] - 0.0015, 0], turn: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0.02, 0, 0], head: [0, 0, 0], legs: [leg(-1), leg(1)], arms: [arm(-1), arm(1)], tail: [0, 0, 1], round: 0, ears: [0, 0], slack: 1 };
  }
  from(...draw: ((s: Stance) => void)[]): Stance { const s = this.plain(); for (const d of draw) d(s); return settle(s, this.b); }
  /** Goes through drawings that are held, over and over, or stops at the last with `once`. */
  keys(base: (s: Stance) => void, list: readonly Key[], once = false): Stance {
    const all = list.reduce((a, [d]) => a + d, 0);
    const first = this.m.n < all;
    let q = once ? min(this.m.n, all - 1) : this.m.n % all;
    let i = 0;
    while (q >= list[i][0]) { q -= list[i][0]; i++; }
    const of = (k: number) => this.from(base, list[(k + list.length) % list.length][1]);
    const here = of(i);
    if (q < HIT.length) return i || !first ? mix(of(i - 1), here, HIT[q]) : here;
    // The last of a hold leans away from where it goes next.
    return q === list[i][0] - 1 && q > HIT.length && !(once && i === list.length - 1) ? mix(here, of(i + 1), -0.07) : here;
  }

  hand(s: Stance, side: number, at: V, pole: V, { on, turn = 0, curl = 1 }: { on?: On; turn?: number; curl?: number } = {}): void { s.arms[side < 0 ? 0 : 1] = { at, on, pole, turn, curl }; }
  foot(s: Stance, side: number, at: V, pole: V, { on, pitch = 0, yaw = -side * 0.1, flat = 1 }: { on?: On; pitch?: number; yaw?: number; flat?: number } = {}): void { s.legs[side < 0 ? 0 : 1] = { at, on, pole, pitch, yaw, flat }; }
  /** To a place by the head, in heads from the lips. */
  atFace(s: Stance, side: number, at: V, pole: V, more: { turn?: number; curl?: number } = {}): void { const H = this.head; this.hand(s, side, [at[0] * H, this.lips[1] + at[1] * H, this.lips[2] + at[2] * H], pole, { on: 'head', ...more }); }
  lower(s: Stance, by: number): void { s.hips[1] -= by * this.u; }
}

/** At ease, each in their own way. */
function stand(a: Artist): (s: Stance) => void {
  const { b: { manner, joints: j, who }, u, m } = a;
  const t = m.calm ? 0 : m.t * manner.pace;
  return (s) => {
    const lean = manner.lean;
    s.hips[0] = 0.02 * lean * u; s.hips[1] -= 0.002 * abs(lean);
    s.turn[2] = -0.05 * lean;
    s.spine[2] = 0.055 * lean + 0.012 * sin(t * 0.6); s.chest[2] = 0.03 * lean; s.neck[2] = -0.02 * lean; s.head[2] = -0.035 * lean + 0.015 * sin(t * 0.45);
    // The leg without the weight rests in front, its knee loose.
    const loose = lean > 0 ? 0 : 1;
    s.legs[loose].at[2] -= 0.05 * u * abs(lean); s.legs[loose].at[0] *= 1.25; s.legs[1 - loose].at[0] += s.hips[0] * 0.6;
    s.legs[0].yaw = manner.feet[0]; s.legs[1].yaw = -manner.feet[1];
    ([1, -1] as const).forEach((side, i) => { const { at, elbow, turn = 0, curl = 1 } = manner.rest[i]; a.hand(s, side, [side * at[0] + s.hips[0], j.hips[1] + at[1], at[2]], [side * elbow[0], elbow[1], elbow[2]], { turn, curl }); });
    if (who === 'cat-girl') {
      // She can't stand still: up on her toes and down again.
      const up = m.calm ? 0 : smooth(0.55, 0.9, sin(t * 1.05)) * 0.028;
      s.hips[1] += up; for (const l of s.legs) { l.at[1] += up; l.at[2] -= up * 0.6; l.pitch = -up * 11; }
      s.spine[0] = 0.05; s.turn[1] = 0.1 * sin(t * 0.5);
    }
    if (who === 'cat-boy') { s.chest[0] = 0.08; s.legs[0].at[0] -= 0.035 * u; s.legs[1].at[0] += 0.035 * u; }
    if (who === 'cat-man') { s.legs[0].at[0] -= 0.02; s.legs[1].at[0] += 0.02; s.head[0] = -0.03; }
  };
}

/** One step after another: the foot on the ground stays where it is while the body goes over it. */
function walk(a: Artist, how: { long: number; lift: number; wide: number; bob: number; swing: number; elbows: number; sway: number }): (s: Stance) => void {
  const { u, m, leg, ankle, b: { joints: j } } = a;
  const reach = leg * how.long;
  return (s) => {
    const g = m.gait;
    const down = 0.58;
    for (const side of [-1, 1]) {
      const p = (g + (side < 0 ? 0 : 0.5)) % 1;
      const on = p < down;
      const k = on ? p / down : (p - down) / (1 - down);
      const z = on ? lerp(-reach, reach, k) : lerp(reach, -reach, k * k * (3 - 2 * k));
      const up = on ? max(0, k - 0.72) * 0.16 * u : (0.045 * u * (1 - k) + sin(k * PI) * how.lift * u);
      const pitch = on ? (k < 0.16 ? 0.3 * (1 - k / 0.16) : -max(0, k - 0.62) * 1.5) : lerp(-0.75, 0.3, smooth(0, 0.8, k));
      a.foot(s, side, [side * j.thighR[0] * how.wide, ankle + up, z], [side * 0.1, 0, -1], { pitch, yaw: -side * 0.08 });
    }
    const w = g * 2 * PI;
    s.hips[1] += -0.022 * u + how.bob * u * cos(2 * w - 2.3);
    s.hips[0] = -how.sway * u * sin(w - 0.1) * 0.3;
    s.turn = [-0.03, -0.16 * cos(w), how.sway * sin(w)];
    s.spine = [-0.02, 0.12 * cos(w), -how.sway * 0.9 * sin(w)];
    s.chest = [-0.03, 0.16 * cos(w), 0]; s.head = [0.05 + 0.02 * cos(2 * w), -0.1 * cos(w), 0];
    for (const side of [-1, 1]) {
      const q = -side * cos(w) * how.swing;
      a.hand(s, side, [side * (j.upperR[0] + (0.07 + 0.05 * how.elbows) * u), a.hip - 0.055 * u + (q * q * 0.1 + 0.07 * how.elbows) * u, (-0.05 + q * 0.24) * u], [side * (0.3 + how.elbows), 0, 1], { curl: 1.3 });
    }
  };
}
const GAIT: Record<CatId, Parameters<typeof walk>[1]> = {
  'cat-woman': { long: 0.36, lift: 0.07, wide: 0.55, bob: 0.012, swing: 0.95, elbows: 0.05, sway: 0.075 },
  'cat-man': { long: 0.33, lift: 0.055, wide: 1.25, bob: 0.02, swing: 0.7, elbows: 0.4, sway: 0.045 },
  'cat-girl': { long: 0.4, lift: 0.14, wide: 0.8, bob: 0.034, swing: 1.1, elbows: 0.7, sway: 0.05 },
  'cat-boy': { long: 0.42, lift: 0.1, wide: 1.5, bob: 0.028, swing: 1.3, elbows: 1, sway: 0.06 },
};
/** How far one goes with both feet once. */
export const strideOf = (b: Build): number => (2 * (b.joints.thighL[1] - b.joints.footL[1]) * GAIT[b.who].long) / 0.58;

type Draw = (a: Artist) => Stance;
type Ways = Record<CatId, Draw>;

/** Sat at the front edge of a block 0.5 high, whose middle is under them, so that the knees are over the edge. Small feet don't reach the ground. */
const edge = (a: Artist): number => a.b.joints.thighL[1] - a.b.joints.shinL[1] - 0.6;
const seated = (a: Artist) => (s: Stance) => { s.hips = [0, 0.5 + a.b.joints.hips[1] - a.hip + 0.085 * a.u, edge(a)]; };
const SIT: Ways = {
  // Upright, her ankles crossed to one side and her hands one over the other.
  'cat-woman': (a) => { const { m, u } = a; const t = m.calm ? 0 : m.t; return a.from(seated(a), (s) => {
    s.turn = [0.04, 0.12, 0]; s.chest = [0.05, -0.1, 0.02]; s.head = [-0.02 + 0.02 * sin(t), 0, -0.07];
    a.foot(s, -1, [0.05, a.ankle + 0.01, -0.67], [-0.1, 0.5, -1], { yaw: -0.3 }); a.foot(s, 1, [0.14, a.ankle + 0.035, -0.77], [0.05, 0.5, -1], { yaw: -0.4, pitch: -0.25 });
    a.hand(s, 1, [0.09, 0.74, edge(a) - 0.29 * u], [1, 0, 0.6], { turn: -1.1, curl: 1.2 }); a.hand(s, -1, [-0.08, 0.725, edge(a) - 0.27 * u], [-1, 0, 0.6], { turn: -1.1, curl: 1.2 });
  }); },
  // Leaning on his knees, feet wide, as one who has carried things all day.
  'cat-man': (a) => { const { m } = a; const t = m.calm ? 0 : m.t; return a.from(seated(a), (s) => {
    s.turn = [-0.12, 0, 0]; s.spine = [-0.22, 0, 0]; s.chest = [-0.14, 0, 0.02 * sin(t * 0.7)]; s.neck = [0.14, 0, 0]; s.head = [0.24 + 0.02 * sin(t * 0.9), 0.05, 0.04];
    for (const side of [-1, 1]) a.foot(s, side, [side * 0.2, a.ankle, -0.76 + side * 0.04], [side * 0.45, 0.5, -1], { yaw: -side * 0.35 });
    a.hand(s, 1, [0.09, 0.72, edge(a) - 0.5], [1, 0.25, 0.4], { turn: -0.5, curl: 2.3 }); a.hand(s, -1, [-0.1, 0.71, edge(a) - 0.47], [-1, 0.25, 0.4], { turn: -0.8, curl: 2.3 });
  }); },
  // Her hands beside her on the seat, her feet swinging.
  'cat-girl': (a) => { const { m, u } = a; const t = m.calm ? 0 : m.t; return a.from(seated(a), (s) => {
    s.turn = [-0.05, 0, 0]; s.spine = [0.06, 0, 0]; s.chest = [0.1, 0.06 * sin(t * 1.1), 0]; s.head = [0.02, 0.1 * sin(t * 0.8), 0.12 * sin(t * 0.55)];
    for (const side of [-1, 1]) { const q = sin(t * 4.2) * side * (sin(t * 0.7) > -0.5 ? 1 : 0.25); a.foot(s, side, [side * 0.06, 0.3 - 0.03 * abs(q), -0.65 - 0.08 * q], [0, 0.4, -1], { flat: 0.3, pitch: 0.2 }); }
    for (const side of [-1, 1]) a.hand(s, side, [side * 0.2 * u * 1.3, 0.56, edge(a) - 0.09], [side * 0.3, 0.2, 1], { turn: -0.6, curl: 0.6 });
  }); },
  // One foot up on the seat, an arm round the knee; the other leg dangles.
  'cat-boy': (a) => { const { m } = a; const t = m.calm ? 0 : m.t; return a.from(seated(a), (s) => {
    s.turn = [0.12, -0.1, 0.04]; s.spine = [-0.06, 0, 0]; s.chest = [-0.06, 0.15, 0]; s.head = [0, 0.05, -0.08 + 0.05 * sin(t * 0.8)];
    a.foot(s, 1, [0.11, 0.5 + a.ankle, edge(a) - 0.2], [0.35, 1, -0.6], { yaw: -0.25 }); a.foot(s, -1, [-0.08, 0.3, -0.64 - 0.07 * max(0, sin(t * 3.1))], [-0.15, 0.4, -1], { flat: 0.4, pitch: 0.25 });
    a.hand(s, 1, [0.08, 0.73, edge(a) - 0.31], [1, 0, 0.3], { turn: -0.6, curl: 1.4 }); a.hand(s, -1, [-0.2, 0.57, edge(a)], [-0.5, 0.1, 1], { curl: 0.6, turn: -0.5 });
  }); },
};
/** On the ground. */
const low = (a: Artist, back = 0.1) => (s: Stance) => { s.hips = [0, a.b.joints.hips[1] - a.hip + 0.085 * a.u, back * a.u]; };
const GROUND: Ways = {
  // Her legs folded to one side, leaning on a hand.
  'cat-woman': (a) => { const t = a.m.calm ? 0 : a.m.t; return a.from(low(a, 0.06), (s) => {
    s.turn = [0, -0.25, -0.1]; s.spine = [0, 0.1, -0.06]; s.chest = [0.02, 0.15, 0.1]; s.head = [0.02 * sin(t), 0.05, 0.1];
    a.foot(s, -1, [0.2, 0.06, -0.24], [-0.75, 0.16, -1], { flat: 0, pitch: -0.5 }); a.foot(s, 1, [0.37, 0.06, 0.02], [0.2, 0.3, -1], { flat: 0, pitch: -0.5 });
    a.hand(s, 1, [0.36, 0.05, 0.16], [0.5, 0, 1], { turn: -1, curl: 0.3 }); a.hand(s, -1, [-0.08, 0.27, -0.28], [-1, 0, 0.5], { turn: -1, curl: 1.2 });
  }); },
  // Cross-legged, straight up, a hand on each knee.
  'cat-man': (a) => { const t = a.m.calm ? 0 : a.m.t; return a.from(low(a, 0.08), (s) => {
    s.turn = [-0.06, 0, 0]; s.spine = [-0.04, 0, 0.02 * sin(t * 0.6)]; s.chest = [-0.05, 0, 0]; s.head = [0.04 + 0.02 * sin(t * 0.9), 0, 0];
    a.foot(s, -1, [0.13, 0.08, -0.27], [-1, 0.35, -0.55], { flat: 0, pitch: -0.5 }); a.foot(s, 1, [-0.13, 0.08, -0.35], [1, 0.35, -0.55], { flat: 0, pitch: -0.5 });
    for (const side of [-1, 1]) a.hand(s, side, [side * 0.31, 0.33, -0.2], [side, -0.2, 0.7], { curl: 1.3, turn: -1 });
  }); },
  // Her arms round her knees, rocking a little.
  'cat-girl': (a) => { const t = a.m.calm ? 0 : a.m.t; const r = 0.05 * sin(t * 1.6); return a.from(low(a, 0.1), (s) => {
    s.turn = [0.1 + r, 0, 0]; s.spine = [-0.3, 0, 0]; s.chest = [-0.24, 0, 0]; s.neck = [0.14, 0, 0]; s.head = [0.24, 0.12 * sin(t * 0.5), 0.08];
    for (const side of [-1, 1]) a.foot(s, side, [side * 0.05, a.ankle + max(0, r) * 0.5, -0.22], [side * 0.08, 1, -0.9], { pitch: r * 2 });
    a.hand(s, 1, [0.055, 0.25, -0.34], [1, 0.1, 0.2], { turn: -0.3, curl: 1.8 }); a.hand(s, -1, [-0.055, 0.22, -0.33], [-1, 0.1, 0.2], { turn: -0.3, curl: 1.8 });
  }); },
  // Leaning back on his hands, one leg over the other, his foot wagging.
  'cat-boy': (a) => { const t = a.m.calm ? 0 : a.m.t; return a.from(low(a, 0.06), (s) => {
    s.turn = [0.34, 0, 0]; s.spine = [0.04, 0, 0]; s.chest = [0, 0, 0]; s.neck = [-0.1, 0, 0]; s.head = [-0.14, 0.1 * sin(t * 0.6), 0.1 * sin(t * 0.45)];
    a.foot(s, -1, [-0.03, 0.07, -0.47], [-0.1, 1, -0.3], { flat: 0, pitch: 0.1 }); a.foot(s, 1, [0.01, 0.17, -0.5], [0.15, 1, -0.3], { flat: 0, pitch: 0.1 + 0.28 * (floor(t * 3) % 2), yaw: -0.2 });
    for (const side of [-1, 1]) a.hand(s, side, [side * 0.2, 0.04, 0.27], [side * 0.5, 0.1, 1], { curl: 0.3, turn: -1.2 });
  }); },
};

const STRETCH: Ways = {
  // Both hands clasped over her head, up on her toes, then over to each side.
  'cat-woman': (a) => a.keys(stand(a), [
    [5, (s) => { a.lower(s, 0.05); s.spine = [-0.12, 0, 0]; s.head = [-0.2, 0, 0]; a.hand(s, 1, [0.06, 0.95, -0.26], [1, 0, 0.4]); a.hand(s, -1, [-0.06, 0.95, -0.26], [-1, 0, 0.4]); s.gaze = 'shut'; }],
    [14, (s) => { rise(s, 0.05); s.turn = [0, 0, 0]; s.spine = [0.1, 0, 0]; s.chest = [0.16, 0, 0]; s.head = [0.24, 0, 0]; over(a, s, 0); s.gaze = 'shut'; }],
    [14, (s) => { s.turn = [0, 0, -0.08]; s.hips[0] = 0.07; s.spine = [0.05, 0, 0.3]; s.chest = [0.05, 0, 0.26]; s.head = [0.1, 0, 0.2]; over(a, s, -0.1); s.gaze = 'shut'; s.mouth = 'grin'; }],
    [14, (s) => { s.turn = [0, 0, 0.08]; s.hips[0] = -0.07; s.spine = [0.05, 0, -0.3]; s.chest = [0.05, 0, -0.26]; s.head = [0.1, 0, -0.2]; over(a, s, 0.1); s.gaze = 'shut'; s.mouth = 'grin'; }],
    [11, (s) => { s.spine = [-0.05, 0, 0]; s.head = [-0.08, 0, 0]; for (const side of [-1, 1]) a.hand(s, side, [side * 0.36, 0.86, -0.06], [side * 0.4, 0, 1], { turn: -0.6, curl: 0.5 }); s.gaze = 'half'; }],
  ]),
  // Hands in the small of his back, and back he goes; then his arms wide, and a shoulder rolled.
  'cat-man': (a) => a.keys(stand(a), [
    [6, (s) => { s.spine = [-0.14, 0, 0]; s.chest = [-0.14, 0, 0]; s.head = [-0.1, 0, 0]; back(a, s); }],
    [16, (s) => { s.hips[2] = -0.07; s.turn = [0.14, 0, 0]; s.spine = [0.26, 0, 0]; s.chest = [0.22, 0, 0]; s.neck = [0.1, 0, 0]; s.head = [0.28, 0, 0]; back(a, s); s.gaze = 'shut'; s.mouth = 'grin'; }],
    [5, (s) => { s.spine = [-0.1, 0, 0]; s.chest = [-0.18, 0, 0]; for (const side of [-1, 1]) a.hand(s, side, [-side * 0.03, 1.28, -0.3], [side, 0.1, 0.2], { curl: 1.5 }); }],
    [15, (s) => { s.spine = [0.1, 0, 0]; s.chest = [0.2, 0, 0]; s.head = [0.12, 0, 0.1]; for (const side of [-1, 1]) a.hand(s, side, [side * 0.66, 1.5, 0.12], [side * 0.2, -0.4, 1], { turn: -0.5, curl: 2.2 }); s.gaze = 'shut'; s.mouth = 'wide'; }],
    [7, (s) => { s.spine = [0, 0.3, 0]; s.chest = [0, 0.3, 0]; s.head = [0, -0.4, 0]; }],
    [7, (s) => { s.spine = [0, -0.3, 0]; s.chest = [0, -0.3, 0]; s.head = [0, 0.4, 0]; }],
  ]),
  // Reaching for something nobody else can see, first with one hand, then the other, then as wide as she goes.
  'cat-girl': (a) => a.keys(stand(a), [
    [4, (s) => { a.lower(s, 0.1); s.spine = [-0.2, 0, 0]; s.chest = [-0.15, 0, 0]; s.head = [0.3, 0, 0]; for (const side of [-1, 1]) a.hand(s, side, [side * 0.16, 0.62, 0.06], [side * 0.6, 0, 1]); }],
    [10, (s) => { rise(s, 0.05); s.spine = [0.05, 0, 0.12]; s.chest = [0.1, 0, 0.16]; s.head = [0.42, 0, 0]; a.hand(s, 1, [0.06, 1.42, -0.1], [1, 0, 0.3], { curl: 0.2 }); a.hand(s, -1, [-0.2, 0.68, 0.05], [-0.6, 0, 1]); }],
    [10, (s) => { rise(s, 0.05); s.spine = [0.05, 0, -0.12]; s.chest = [0.1, 0, -0.16]; s.head = [0.42, 0, 0]; a.hand(s, -1, [-0.06, 1.42, -0.1], [-1, 0, 0.3], { curl: 0.2 }); a.hand(s, 1, [0.2, 0.68, 0.05], [0.6, 0, 1]); }],
    [14, (s) => { s.hips[1] -= 0.03; s.spine = [0.1, 0, 0]; s.chest = [0.16, 0, 0]; s.head = [0.2, 0, 0]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.36, 1.26, 0], [side * 0.2, -0.5, 1], { curl: 0, turn: -0.4 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.16; } s.gaze = 'glad'; s.mouth = 'wide'; }],
    [8, (s) => { s.spine = [-0.08, 0, 0]; s.head = [0, 0, 0.16]; s.gaze = 'glad'; s.mouth = 'grin'; }],
  ]),
  // Fists up beside his ears and his elbows back, a twist each way, and down to his toes.
  'cat-boy': (a) => a.keys(stand(a), [
    [5, (s) => { a.lower(s, 0.05); s.spine = [-0.15, 0, 0]; s.head = [-0.1, 0, 0]; for (const side of [-1, 1]) a.hand(s, side, [side * 0.09, 0.84, -0.17], [side, 0, 0.3], { curl: 2.3 }); }],
    [13, (s) => { rise(s, 0.03); s.spine = [0.16, 0, 0]; s.chest = [0.18, 0, 0]; s.head = [0.3, 0, 0.12]; a.hand(s, 1, [0.16, 1.28, 0.03], [1, 0.5, 0.5], { curl: 2.3 }); a.hand(s, -1, [-0.24, 1.36, 0.05], [-1, 0.2, 0.6], { curl: 2.3 }); s.gaze = 'shut'; s.mouth = 'wide'; }],
    [7, (s) => { s.spine = [0, 0.35, 0]; s.chest = [0, 0.4, 0]; s.head = [0, -0.3, 0]; elbows(a, s); }],
    [7, (s) => { s.spine = [0, -0.35, 0]; s.chest = [0, -0.4, 0]; s.head = [0, 0.3, 0]; elbows(a, s); }],
    [10, (s) => { s.hips[2] = 0.07; s.hips[1] -= 0.01; s.turn = [-0.75, 0, 0]; s.spine = [-0.5, 0, 0]; s.chest = [-0.4, 0, 0]; s.head = [0.3, 0, 0]; for (const side of [-1, 1]) a.hand(s, side, [side * 0.1, 0.2, -0.2], [side, 0, 0.1], { curl: 0.4 }); }],
  ]),
};
const rise = (s: Stance, by: number): void => { s.hips[1] += by; for (const l of s.legs) { l.at[1] += by + 0.008; l.at[2] -= by * 0.5; l.pitch = -by * 11; } };
const over = (a: Artist, s: Stance, x: number): void => { for (const side of [-1, 1]) a.hand(s, side, [side * 0.045 + x * 0.4, 0.6, 0.0], [side, 0.1, 0.15], { on: 'chest', curl: 1.2, turn: 0.8 }); };
const back = (a: Artist, s: Stance): void => { for (const side of [-1, 1]) a.hand(s, side, [side * 0.16, 0.12, 0.1], [side, 0, 0.6], { on: 'hips', turn: 1.4 }); };
const elbows = (a: Artist, s: Stance): void => { for (const side of [-1, 1]) a.hand(s, side, [side * 0.06, 0.1, -0.16], [side, 0.2, 0.25], { on: 'chest', curl: 2.2 }); };

const breathIn = (s: Stance) => { s.spine = [0.06, 0, 0]; s.chest = [0.1, 0, 0]; s.head = [0.12, 0, 0]; s.gaze = 'half'; s.mouth = 'little'; s.ears = [0.2, 0.2]; };
const YAWN: Ways = {
  // Behind the back of her hand, as one does.
  'cat-woman': (a) => a.keys(stand(a), [
    [6, (s) => { breathIn(s); a.atFace(s, 1, [0.5, -0.9, -0.2], [1, -0.4, 0.2], { turn: 0.8 }); }],
    [22, (s) => { s.spine = [0.06, 0, 0.03]; s.chest = [0.12, 0.05, 0]; s.head = [0.2, 0.12, 0.06]; a.atFace(s, 1, [0.38, -0.36, -0.3], [1, -0.7, 0.1], { turn: 1, curl: 0.5 }); s.gaze = 'shut'; s.mouth = 'wide'; s.ears = [0.5, 0.5]; }],
    [8, (s) => { s.head = [-0.14, 0, 0]; s.chest = [-0.03, 0, 0]; a.atFace(s, 1, [0.42, -0.6, -0.25], [1, -0.7, 0.1], { turn: 1 }); s.gaze = 'half'; s.mouth = 'round'; }],
    [12, (s) => { s.head = [-0.03, 0, -0.08]; s.gaze = 'half'; }],
  ]),
  // With his whole body, a fist at his mouth and the other arm out behind.
  'cat-man': (a) => a.keys(stand(a), [
    [7, (s) => { breathIn(s); a.atFace(s, -1, [-0.5, -0.9, -0.2], [-1, -0.2, 0.3], { curl: 2.2 }); }],
    [24, (s) => { s.turn = [0.08, 0, 0]; s.spine = [0.18, 0, 0]; s.chest = [0.2, 0.1, 0]; s.head = [0.34, 0, 0.05]; a.atFace(s, -1, [-0.42, -0.4, -0.16], [-1, 0.1, 0.2], { curl: 2.3, turn: 0.6 }); a.hand(s, 1, [0.5, 1.72, 0.16], [0.7, -0.3, 1], { curl: 2.3 }); s.gaze = 'shut'; s.mouth = 'wide'; s.ears = [0.7, 0.7]; }],
    [7, (s) => { s.spine = [-0.1, 0, 0]; s.head = [-0.2, 0, 0]; s.gaze = 'shut'; s.mouth = 'little'; }],
    [10, (s) => { s.head = [0, 0, 0.1]; a.hand(s, 1, [0.1, 0.06, 0.13], [1, 0.4, 0.4], { on: 'head', curl: 1.2 }); s.gaze = 'half'; }],
  ]),
  // Both hands, and her shoulders go up to her ears.
  'cat-girl': (a) => a.keys(stand(a), [
    [5, (s) => { breathIn(s); for (const side of [-1, 1]) a.atFace(s, side, [side * 0.35, -0.8, -0.2], [side, -0.3, 0.2]); }],
    [20, (s) => { rise(s, 0.02); s.chest = [0.14, 0, 0]; s.head = [0.26, 0, -0.08]; for (const side of [-1, 1]) a.atFace(s, side, [side * 0.3, -0.34, -0.2], [side, -0.2, 0.2], { turn: 0.9, curl: 0.7 }); s.gaze = 'shut'; s.mouth = 'wide'; s.ears = [0.6, 0.6]; }],
    [3, (s) => { s.head = [-0.1, 0.4, 0]; s.gaze = 'shut'; }], [3, (s) => { s.head = [-0.1, -0.4, 0]; s.gaze = 'shut'; }], [3, (s) => { s.head = [-0.1, 0.25, 0]; s.gaze = 'shut'; }],
    [14, (s) => { s.head = [0, 0, 0.12]; a.atFace(s, -1, [-0.42, -0.02, -0.04], [-1, -0.4, 0.2], { curl: 2.2, turn: 0.4 }); s.gaze = 'half'; }],
  ]),
  // As wide as it goes, with a hand that comes too late.
  'cat-boy': (a) => a.keys(stand(a), [
    [5, (s) => { breathIn(s); }],
    [10, (s) => { s.spine = [0.12, 0, 0]; s.chest = [0.16, 0, 0]; s.head = [0.36, 0, 0.12]; a.hand(s, 1, [0.36, 1.05, 0.1], [0.6, -0.2, 1], { curl: 2.2 }); s.gaze = 'shut'; s.mouth = 'wide'; s.ears = [0.6, 0.6]; }],
    [12, (s) => { s.spine = [0.1, 0, 0]; s.chest = [0.12, 0, 0]; s.head = [0.28, 0, 0.1]; a.atFace(s, -1, [-0.36, -0.3, -0.2], [-1, 0.1, 0.2], { curl: 0.2, turn: 0.8 }); a.hand(s, 1, [0.3, 1.18, 0.1], [0.6, -0.2, 1], { curl: 2.2 }); s.gaze = 'shut'; s.mouth = 'wide'; s.ears = [0.6, 0.6]; }],
    [6, (s) => { s.spine = [-0.1, 0, 0]; s.head = [-0.16, 0, 0]; s.gaze = 'shut'; s.mouth = 'little'; }],
    [14, (s) => { s.head = [0, 0.1, 0]; s.gaze = 'half'; s.mouth = 'grin'; }],
  ]),
};

/** All the way round on the spot, over so many drawings. */
const spin = (s: Stance, n: number, from: number, long: number, way = 1): void => { const k = clamp((n - from) / long); s.round = k < 1 ? way * 2 * PI * (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2) : 0; };
const DANCE: Ways = {
  // Slow arms and a long skirt: two steps each way, and a turn that lets it fly.
  'cat-woman': (a) => {
    const n = a.m.n % 48;
    const step = (way: number) => (s: Stance) => {
      s.hips = [way * 0.09, s.hips[1] - 0.05, 0]; s.turn = [0, -way * 0.25, -way * 0.09]; s.spine = [0.04, way * 0.12, way * 0.14]; s.chest = [0.08, way * 0.15, way * 0.12]; s.head = [0.05, way * 0.25, -way * 0.16];
      a.foot(s, way, [way * 0.17, a.ankle, -0.02], [way * 0.3, 0, -1]); a.foot(s, -way, [-way * 0.2, a.ankle + 0.035, 0.1], [-way * 0.2, 0, -1], { pitch: -0.55 });
      a.hand(s, way, [way * 0.3, 0.42, -0.06], [way, -0.2, 0.4], { on: 'chest', turn: -0.7, curl: 0.4 }); a.hand(s, -way, [-way * 0.5, 0.06, -0.14], [-way * 0.3, -0.6, 0.7], { on: 'chest', turn: -0.9, curl: 0.3 });
      s.gaze = way > 0 ? 'shut' : 'ahead';
    };
    const round = (s: Stance) => { rise(s, 0.035); s.chest = [0.1, 0, 0]; s.head = [0.1, 0.1, 0.1]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.52, 1.28, -0.1], [side * 0.3, -1, 0.5], { turn: -0.8, curl: 0.3 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.05; } s.gaze = 'glad'; s.mouth = 'grin'; };
    const s = a.keys(stand(a), [[8, step(1)], [8, step(-1)], [8, step(1)], [6, (q) => { step(-1)(q); a.lower(q, 0.04); q.spine[1] += 0.35; }], [18, round]]);
    spin(s, n, 30, 13);
    return s;
  },
  // A dance of the boat yard: heels out, knees bent, and a clap.
  'cat-man': (a) => {
    const heel = (way: number) => (s: Stance) => {
      a.lower(s, 0.085); s.hips[0] = -way * 0.06; s.turn = [0.03, way * 0.1, way * 0.05]; s.spine = [0.05, 0, -way * 0.06]; s.chest = [0.08, -way * 0.12, 0]; s.head = [0.04, 0, -way * 0.12];
      a.foot(s, -way, [-way * 0.11, a.ankle, 0.03], [-way * 0.5, 0, -1], { yaw: way * 0.3 }); a.foot(s, way, [way * 0.21, a.ankle + 0.03, -0.32], [way * 0.3, 0, -1], { pitch: 0.55, yaw: -way * 0.3 });
      for (const side of [-1, 1]) a.hand(s, side, [side * 0.19, 0.16, -0.05], [side, 0, 0.5], { on: 'hips', turn: 1.2 });
      s.gaze = 'glad'; s.mouth = 'grin';
    };
    const clap = (apart: number, up: number) => (s: Stance) => {
      a.lower(s, up > 0 ? 0.01 : 0.07); s.spine = [0.06, 0, 0]; s.chest = [0.08, 0, up * 0.1]; s.head = [0.1, 0, up * 0.12];
      for (const side of [-1, 1]) { a.hand(s, side, [side * (0.045 + apart), 0.17, -0.42 + apart * 0.4], [side, -0.4, 0.1], { on: 'chest', curl: 0.1, turn: 0.2 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.14; }
      s.gaze = 'glad'; s.mouth = 'open';
    };
    return a.keys(stand(a), [[6, heel(1)], [6, heel(-1)], [6, heel(1)], [6, heel(-1)], [4, clap(0.2, 0)], [5, clap(0, 1)], [4, clap(0.2, 0)], [5, clap(0, -1)], [6, (s) => { heel(1)(s); s.turn[1] = 0.5; }]]);
  },
  // Hops and a whirl, arms out, hair everywhere.
  'cat-girl': (a) => {
    const n = a.m.n % 36;
    const kick = (way: number) => (s: Stance) => {
      s.hips[1] += 0.05; s.turn = [0.04, way * 0.2, way * 0.1]; s.chest = [0.06, -way * 0.2, 0]; s.head = [0.04, 0, -way * 0.18];
      a.foot(s, -way, [-way * 0.03, a.ankle + 0.06, 0.02], [-way * 0.2, 0, -1], { pitch: -0.7 }); a.foot(s, way, [way * 0.1, a.ankle + 0.13, -0.3], [way * 0.2, 0.3, -1], { flat: 0, pitch: -0.3 });
      a.hand(s, way, [way * 0.3, 1.18, -0.03], [way * 0.4, -0.5, 0.6], { curl: 0.2, turn: -0.5 }); a.hand(s, -way, [-way * 0.34, 0.84, 0.03], [-way * 0.4, 0.2, 1], { curl: 0.2, turn: -0.7 });
      s.gaze = 'glad'; s.mouth = 'grin';
    };
    const down = (s: Stance) => { a.lower(s, 0.1); s.spine = [-0.08, 0, 0]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.25, 0.72, 0.04], [side * 0.6, 0, 1], { curl: 0.4 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.08; } s.gaze = 'glad'; s.mouth = 'open'; };
    const round = (s: Stance) => { rise(s, 0.05); s.chest = [0.12, 0, 0]; s.head = [0.18, 0, 0]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.37, 1.03, 0], [side * 0.2, -1, 0.3], { curl: 0, turn: -1 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.035; } s.gaze = 'glad'; s.mouth = 'wide'; };
    const s = a.keys(stand(a), [[3, down], [4, kick(1)], [3, down], [4, kick(-1)], [3, down], [4, kick(1)], [4, down], [11, round]]);
    spin(s, n, 24, 10, -1);
    return s;
  },
  // Elbows and knees, a jump with both fists up, and a pose for whoever is looking.
  'cat-boy': (a) => {
    const jig = (way: number) => (s: Stance) => {
      a.lower(s, 0.07); s.hips[0] = way * 0.05; s.turn = [-0.06, -way * 0.3, 0]; s.spine = [-0.08, 0, -way * 0.1]; s.chest = [0, way * 0.45, 0]; s.head = [0.08, 0, way * 0.16];
      a.foot(s, way, [way * 0.12, a.ankle, 0.02], [way * 0.6, 0, -1]); a.foot(s, -way, [-way * 0.1, 0.27, -0.13], [-way * 0.8, 0.5, -1], { flat: 0.2, pitch: -0.2 });
      a.hand(s, way, [way * 0.13, 0.13, -0.2], [way, 0.2, 0.3], { on: 'chest', curl: 2.3 }); a.hand(s, -way, [-way * 0.22, -0.1, 0.06], [-way, 0.1, 0.8], { on: 'chest', curl: 2.3 });
      s.mouth = 'grin';
    };
    const crouch = (s: Stance) => { a.lower(s, 0.2); s.turn = [-0.25, 0, 0]; s.spine = [-0.2, 0, 0]; s.head = [0.35, 0, 0]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.22, 0.52, 0.18], [side * 0.5, 0, 1], { curl: 2.2 }); s.legs[side < 0 ? 0 : 1].at[0] = side * 0.13; } s.mouth = 'little'; };
    const jump = (s: Stance) => { s.hips[1] += 0.17; s.spine = [0.1, 0, 0]; s.chest = [0.14, 0, 0]; s.head = [0.16, 0, 0]; for (const side of [-1, 1]) { a.hand(s, side, [side * 0.2, 1.52, -0.04], [side, 0, 0.2], { curl: 2.3 }); a.foot(s, side, [side * 0.16, 0.27 + 0.05 * side, 0.12], [side * 0.7, 0.2, -1], { flat: 0, pitch: -0.5 }); } s.gaze = 'glad'; s.mouth = 'wide'; };
    const there = (s: Stance) => { a.lower(s, 0.06); s.hips[0] = -0.05; s.turn = [0, 0.3, 0.06]; s.chest = [0.1, -0.2, -0.1]; s.head = [0.06, -0.1, 0.16]; a.foot(s, 1, [0.24, a.ankle, -0.1], [0.4, 0, -1], { yaw: -0.5 }); a.hand(s, 1, [0.36, 1.25, -0.12], [0.6, -0.6, 0.5], { curl: 1.5 }); a.hand(s, -1, [-0.14, 0.1, -0.04], [-1, 0, 0.5], { on: 'hips', turn: 1.2 }); s.gaze = 'glad'; s.mouth = 'grin'; };
    return a.keys(stand(a), [[4, jig(1)], [4, jig(-1)], [4, jig(1)], [4, jig(-1)], [4, crouch], [5, jump], [3, crouch], [14, there]]);
  },
};

/** Down to the ground and up again, in 1.2 seconds. */
const REACH: Ways = (() => {
  const deep = (way: 'knees' | 'back' | 'lunge' | 'squat') => (a: Artist): Stance => {
    const { u } = a;
    const grab = (s: Stance, y: number, z: number) => { for (const side of [-1, 1]) a.hand(s, side, [side * (a.m.holds === 'basket' ? 0.16 : 0.07) * u, y, z * u], [side, 0, 0.5], { curl: 0.7, turn: 0.3 }); };
    const bottom = (s: Stance) => {
      if (way === 'knees') { s.hips = [0, 0.5 * u, 0.14 * u]; s.turn = [-0.35, 0, 0]; s.spine = [-0.35, 0, 0]; s.chest = [-0.25, 0, 0]; s.head = [0.3, 0, 0]; a.foot(s, -1, [-0.1 * u, a.ankle, -0.14 * u], [-0.12, 0.3, -1]); a.foot(s, 1, [0.08 * u, a.ankle + 0.07, 0.18 * u], [0.1, -0.1, -1], { pitch: -0.9 }); }
      if (way === 'back') { s.hips = [0, a.b.joints.hips[1] - 0.26, 0.2]; s.turn = [-0.9, 0, 0]; s.spine = [-0.45, 0, 0]; s.chest = [-0.3, 0, 0]; s.neck = [0.2, 0, 0]; s.head = [0.3, 0, 0]; for (const side of [-1, 1]) a.foot(s, side, [side * 0.15, a.ankle, side * 0.05], [side * 0.4, 0, -1], { yaw: -side * 0.3 }); }
      if (way === 'squat') { s.hips = [0, a.ankle + 0.25, 0.14]; s.turn = [-0.3, 0, 0]; s.spine = [-0.2, 0, 0]; s.chest = [-0.2, 0, 0]; s.head = [0.25, 0, 0]; for (const side of [-1, 1]) a.foot(s, side, [side * 0.065, a.ankle + 0.035, -0.03 + side * 0.03], [side * 0.15, 0.4, -1], { yaw: -side * 0.1, pitch: -0.35 }); }
      if (way === 'lunge') { s.hips = [0, a.hip * 0.66, 0.02]; s.turn = [-0.7, 0, 0]; s.spine = [-0.4, 0.1, 0]; s.chest = [-0.3, 0.1, 0]; s.head = [0.45, 0, 0]; a.foot(s, -1, [-0.07, a.ankle, -0.17], [-0.3, 0.2, -1]); a.foot(s, 1, [0.09, a.ankle + 0.1, 0.33], [0.2, -0.2, -1], { pitch: -1 }); }
      grab(s, 0.13 * u + 0.02, way === 'back' ? -0.3 : -0.42);
    };
    return a.keys(stand(a), [
      [2, (s) => { s.spine = [0.1, 0, 0]; s.head = [-0.12, 0, 0]; }],
      [7, bottom],
      [5, (s) => { s.spine = [0.06, 0, 0]; grab(s, (a.small ? 0.98 : 1.02) * u, -0.34); }],
    ], true);
  };
  return { 'cat-woman': deep('knees'), 'cat-man': deep('back'), 'cat-girl': deep('squat'), 'cat-boy': deep('lunge') };
})();

/** Something held out in front with both hands, and the body leans back against the weight. */
const CARRY: Record<CatId, { y: number; z: number; x: number; back: number }> = {
  'cat-woman': { y: 1.03, z: -0.33, x: 0.16, back: 0.05 }, 'cat-man': { y: 1.0, z: -0.37, x: 0.185, back: 0.03 }, 'cat-girl': { y: 0.72, z: -0.25, x: 0.13, back: 0.16 }, 'cat-boy': { y: 0.86, z: -0.25, x: 0.13, back: 0.08 },
};
function carry(a: Artist): (s: Stance) => void {
  const c = CARRY[a.b.who];
  const w = a.m.walk * sin(a.m.gait * 4 * PI) * 0.008;
  return (s) => {
    s.turn[0] += c.back * 0.4; s.spine = [c.back * 0.7, s.spine[1] * 0.4, s.spine[2] * 0.5]; s.chest = [c.back * 0.4, s.chest[1] * 0.3, 0]; s.head[0] -= c.back * 0.9;
    for (const side of [-1, 1]) a.hand(s, side, [side * c.x, c.y + w, c.z], [side * 0.9, -0.5, 0.6], { turn: 0.35, curl: 1.2 });
    if (a.b.who === 'cat-boy') s.head[2] = 0.1;
  };
}

/** Curled up on their side on the ground, the tail drawn round. */
const nap = (way: number, tight: number, draw: (a: Artist, s: Stance) => void): Draw => (a) => {
  const { u, m } = a;
  const breath = m.calm ? 0 : sin((floor(m.n / 3) * 3 / 46) * 2 * PI);
  return a.from((s) => {
    s.hips = [way * 0.2 * u, 0.165 * u, 0.1 * u]; s.turn = [-0.1, 0, way * (PI / 2 - 0.1)];
    s.spine = [-0.34 * tight + 0.012 * breath, 0, -way * 0.05]; s.chest = [-0.36 * tight + 0.02 * breath, 0, -way * 0.04]; s.neck = [-0.2 * tight, 0, way * 0.1]; s.head = [-0.22 * tight, 0, way * 0.12];
    const shin = a.b.joints.thighL[1] - a.b.joints.shinL[1];
    for (const side of [-1, 1]) a.foot(s, side, [side * 0.07 * u, -shin * (0.78 - 0.1 * tight) + (side === way ? 0.05 : 0) * u, (-0.06 - 0.06 * tight + (side === way ? -0.07 : 0)) * u], [side * 0.1, 0.5, -1], { on: 'hips', flat: 0, pitch: -0.5 });
    s.tail = [0.58, 0, 0.15]; s.slack = 0.25; s.ears = [0.35, 0.35]; s.gaze = 'shut'; s.mouth = 'rest';
    draw(a, s);
  });
};
const NAP: Ways = {
  'cat-woman': nap(1, 1, (a, s) => { a.atFace(s, -1, [-0.36, -0.42, 0.06], [-0.3, -1, -0.4], { turn: 0.4, curl: 0.5 }); a.atFace(s, 1, [-0.06, -0.72, -0.3], [0.8, -1, -0.3], { curl: 1.2 }); }),
  // On his other side, an arm for a pillow and the other across himself.
  'cat-man': nap(1, 0.72, (a, s) => { a.hand(s, -1, [-0.17, 0.03, -0.02], [-0.3, -0.4, -1], { on: 'head', curl: 0.6 }); a.hand(s, 1, [-0.06, -0.06, -0.24], [1, -0.4, -0.2], { on: 'chest', curl: 1.2, turn: -0.5 }); s.mouth = a.m.n % 46 < 23 ? 'little' : 'rest'; }),
  // As small as she can be, her knees at her chin.
  'cat-girl': nap(-1, 1.3, (a, s) => { for (const side of [-1, 1]) a.atFace(s, side, [side * 0.2, -0.42, -0.14], [side * 0.5, -1, -0.3], { curl: 1.5, turn: 0.5 }); s.tail = [0.66, 0, 0.15]; }),
  'cat-boy': nap(-1, 0.9, (a, s) => { a.hand(s, 1, [0.13, 0.16, -0.2], [0.3, 0, -1], { on: 'head', curl: 0.3 }); a.atFace(s, -1, [0.05, -0.75, -0.3], [-0.8, -1, -0.2], { curl: 1.2 }); s.legs[1].at[1] -= 0.08; s.legs[1].at[2] += 0.05; s.mouth = 'little'; }),
};

/** Sat on the edge of something, or on the ground, with a rod. Now and then there is a pull at the line. */
const FISH: Ways = (() => {
  const angler = (knees: (a: Artist, s: Stance, bite: number) => void): Draw => (a) => {
    const { m, u } = a;
    const q = m.n % 96;
    const bite = q >= 70 && q < 84 ? [0.4, 0, 0.5, 0, 1, 1, 0.8, 1, 0.9, 1, 0.8, 0.5, 0.2, 0][q - 70] : 0;
    return a.from(low(a, 0.08), (s) => {
      s.turn = [-0.04 + 0.1 * bite, 0, 0]; s.spine = [-0.12 + 0.2 * bite, 0, 0]; s.chest = [-0.08 + 0.12 * bite, 0.08, 0]; s.head = [0.08, 0, 0];
      a.hand(s, 1, [0.1 * u, (0.44 + 0.13 * bite) * u, (-0.34 + 0.07 * bite) * u], [1, -0.2, 0.6], { curl: 2.3 });
      a.hand(s, -1, [0.0, (0.37 + 0.12 * bite) * u, (-0.24 + 0.05 * bite) * u], [-1, -0.2, 0.5], { curl: 2.3, turn: 0.4 });
      if (bite > 0.6) { s.ears = [-0.2, -0.2]; s.mouth = 'open'; }
      knees(a, s, bite);
    });
  };
  const kneesUp = (wide: number) => (a: Artist, s: Stance) => { for (const side of [-1, 1]) a.foot(s, side, [side * 0.15 * a.u * wide, a.ankle, (-0.38 + side * 0.04) * a.u], [side * 0.5 * wide, 1, -0.4], { yaw: -side * 0.25 }); };
  return {
    'cat-woman': angler((a, s) => { kneesUp(0.3)(a, s); s.head[2] = 0.06; }),
    'cat-man': angler((a, s) => { a.foot(s, -1, [0.13, 0.08, -0.27], [-1, 0.35, -0.55], { flat: 0, pitch: -0.5 }); a.foot(s, 1, [-0.13, 0.08, -0.35], [1, 0.35, -0.55], { flat: 0, pitch: -0.5 }); s.gaze = a.m.n % 96 < 50 && a.m.n % 96 > 8 ? 'half' : undefined; }),
    'cat-girl': angler((a, s) => { kneesUp(0.3)(a, s); s.head[2] = 0.14 * sin(a.m.t * 0.9); }),
    'cat-boy': angler((a, s, bite) => { kneesUp(1.2)(a, s); s.spine[0] -= 0.14 * (1 - bite); s.head[0] += 0.14; if (bite > 0.6) { s.hips[1] += 0.03; s.mouth = 'wide'; } }),
  };
})();

/** Her flute lies across, to her right; the others' points down in front. */
export const ACROSS: Partial<Record<CatId, boolean>> = { 'cat-woman': true };
const FLUTE: Ways = (() => {
  const play: Draw = (a) => {
    const { m, b: { who } } = a;
    const t = m.calm ? 0 : m.t;
    const note = floor(m.n / 3);
    const finger = (i: number) => 0.7 + 0.75 * (sin(note * 2.4 + i * 1.9) > 0 ? 1 : 0);
    const sway = sin(t * 1.3);
    return a.from(stand(a), (s) => {
      const lively = { 'cat-woman': 0.8, 'cat-man': 0.6, 'cat-girl': 1.4, 'cat-boy': 1.2 }[who];
      s.spine = [0.03, 0.06 * sway * lively, 0.04 * sway * lively]; s.chest = [0.02, 0.06 * sway * lively, 0.03 * sway * lively];
      if (ACROSS[who]) {
        s.head = [-0.02 + 0.03 * sin(t * 2.1), 0.14, -0.1 + 0.03 * sway];
        a.atFace(s, -1, [0.42, -0.34, -0.3], [-0.9, -1, -0.2], { turn: 0.6, curl: finger(0) }); a.atFace(s, 1, [1.15, -0.38, -0.02], [0.7, -1, 0.3], { turn: 0.2, curl: finger(1) });
      } else {
        s.head = [-0.1 + 0.05 * sin(t * 2.1), 0, 0.05 * sway * lively];
        a.atFace(s, -1, [-0.16, -0.62, -0.46], [-1, -0.4, 0.2], { turn: 0.3, curl: finger(0) }); a.atFace(s, 1, [0.16, -1.02, -0.66], [1, -0.4, 0.2], { turn: 0.3, curl: finger(1) });
      }
      // A foot keeps the time.
      const tap = m.n % 8 < 3 ? 0.3 : 0;
      s.legs[lively > 1 ? 1 : 0].pitch = tap;
      if (who === 'cat-girl') s.hips[1] -= 0.03 * (m.n % 8 < 4 ? 1 : 0);
      s.gaze = sin(t * 0.5) > -0.4 ? 'shut' : 'half'; s.mouth = 'round';
    });
  };
  return { 'cat-woman': play, 'cat-man': play, 'cat-girl': play, 'cat-boy': play };
})();

/** Low to the ground, one hand before the other. */
const stalk: Draw = (a) => {
  const { m, u, b: { who } } = a;
  const w = m.gait * 2 * PI * 1.6;
  const k = m.walk > 0.05 ? 1 : 0;
  const wiggle = k ? 0 : sin(m.n * 1.9);
  return a.from((s) => {
    s.slack = 0.35; s.hips = [0.02 * sin(w) * u, a.ankle + a.leg * (who === 'cat-man' ? 0.62 : 0.52), 0.2 * u];
    s.turn = [-0.85, 0.1 * sin(w) + 0.16 * wiggle, 0.05 * sin(w)]; s.spine = [-0.2, 0, 0]; s.chest = [-0.06, -0.1 * sin(w), 0]; s.neck = [0.34, 0, 0]; s.head = [0.55, 0, 0];
    for (const side of [-1, 1]) {
      const p = sin(w + (side < 0 ? 0 : PI));
      const up = max(0, cos(w + (side < 0 ? 0 : PI))) * k;
      a.foot(s, side, [side * 0.12 * u, a.ankle + 0.05 * u * up, (0.02 - 0.15 * p * k + (k ? 0 : side * 0.07)) * u], [side * (who === 'cat-boy' ? 0.5 : 0.12), 0.2, -1], { pitch: -0.25 * up });
      a.hand(s, side, [side * 0.13 * u, (who === 'cat-man' ? 0.5 : 0.36) * u + 0.1 * u * max(0, -cos(w + (side < 0 ? 0 : PI))) * k, (-0.42 + 0.12 * p * k) * u], [side, -0.2, 0.5], { curl: 1.35, turn: 0.2 });
    }
    s.tail = [-0.22, 0, 1.6]; s.ears = [-0.25, -0.25]; s.mouth = 'rest';
  });
};
/** Wind up, fly, and land on all fours: 0.8 seconds. */
const pounce: Draw = (a) => {
  const { u } = a;
  const coil = (s: Stance) => { s.hips = [0, a.ankle + a.leg * 0.34, 0.24 * u]; s.turn = [-0.7, 0, 0]; s.spine = [-0.3, 0, 0]; s.neck = [0.3, 0, 0]; s.head = [0.5, 0, 0]; for (const side of [-1, 1]) { a.foot(s, side, [side * 0.12 * u, a.ankle, 0.04 * u], [side * 0.6, 0.3, -1]); a.hand(s, side, [side * 0.18 * u, 0.34 * u, -0.1 * u], [side, 0.2, 1], { curl: 1.3 }); } s.tail = [-0.3, 0, 0.5]; s.ears = [0.3, 0.3]; };
  const fly = (s: Stance) => { s.hips = [0, a.hip * 0.95 + 0.14 * u, -0.02]; s.turn = [-1.0, 0, 0]; s.spine = [0.12, 0, 0]; s.chest = [0.12, 0, 0]; s.neck = [0.3, 0, 0]; s.head = [0.45, 0, 0]; for (const side of [-1, 1]) { a.foot(s, side, [side * 0.13 * u, a.ankle + 0.26 * u + side * 0.04, 0.5 * u], [side * 0.3, -0.3, -1], { flat: 0, pitch: -0.7 }); a.hand(s, side, [side * 0.2 * u, a.hip + 0.42 * u, -0.72 * u], [side, 0.2, 0.3], { curl: 0.1 }); } s.tail = [-0.1, 0, 0.3]; s.ears = [0.7, 0.7]; s.mouth = 'wide'; };
  const land = (s: Stance) => { s.hips = [0, a.ankle + a.leg * 0.44, 0.12 * u]; s.turn = [-0.95, 0, 0]; s.spine = [-0.34, 0, 0]; s.chest = [-0.2, 0, 0]; s.neck = [0.2, 0, 0]; s.head = [0.4, 0, 0]; a.foot(s, -1, [-0.12 * u, a.ankle, -0.02 * u], [-0.6, 0.3, -1]); a.foot(s, 1, [0.13 * u, a.ankle + 0.06, 0.24 * u], [0.6, 0.1, -1], { pitch: -0.7 }); for (const side of [-1, 1]) a.hand(s, side, [side * 0.1 * u, 0.1 * u, -0.42 * u], [side, 0.1, 0.5], { curl: 0.2, turn: 0.2 }); s.tail = [-0.34, 0.2, 1]; s.mouth = 'little'; };
  return a.keys(() => {}, [[2, coil], [4, fly], [6, land]], true);
};

/** Long strokes of a broom, from their right to their left. */
const SWEEP: Record<CatId, { far: number; low: number; slow: number }> = { 'cat-woman': { far: 1, low: 0.1, slow: 1 }, 'cat-man': { far: 0.85, low: 0.16, slow: 1.3 }, 'cat-girl': { far: 1.3, low: 0.06, slow: 0.7 }, 'cat-boy': { far: 1.5, low: 0.2, slow: 0.8 } };
const sweep: Draw = (a) => {
  const { u, b: { who } } = a;
  const c = SWEEP[who];
  const at = (x: number, lift: number) => (s: Stance) => {
    const q = x * c.far;
    a.lower(s, c.low * (1 - lift)); s.turn = [-0.1, -q * 0.2, 0]; s.spine = [-0.14 - c.low * 0.6, -q * 0.22, 0]; s.chest = [-0.08, -q * 0.25, q * 0.05]; s.head = [-0.05, q * 0.15, 0];
    a.foot(s, -1, [-0.12 * u, a.ankle, -0.12 * u], [-0.3, 0, -1]); a.foot(s, 1, [0.13 * u, a.ankle, 0.13 * u], [0.3, 0, -1], { yaw: -0.5 });
    a.hand(s, 1, [(0.13 - q * 0.02) * u, (a.small ? 1.04 : 1.12 + 0.05 * lift) * u, -0.22 * u], [1, -0.5, 0.4], { curl: 2.3, turn: 0.3 });
    a.hand(s, -1, [(-0.02 + q * 0.14) * u, (0.84 + 0.07 * lift) * u, -0.35 * u], [-1, -0.3, 0.3], { curl: 2.3, turn: 0.3 });
  };
  const d = (n: number) => max(3, Math.round(n * c.slow));
  return a.keys(stand(a), [[d(4), at(1, 0.6)], [d(5), at(0.5, 0)], [d(7), at(-1, 0)], [d(4), at(-0.9, 1)]]);
};
const all = (d: Draw): Ways => ({ 'cat-woman': d, 'cat-man': d, 'cat-girl': d, 'cat-boy': d });

const DO: Record<Exclude<CatPose, 'stand' | 'walk' | 'carry'>, Ways> = { sit: SIT, ground: GROUND, stretch: STRETCH, yawn: YAWN, dance: DANCE, reach: REACH, nap: NAP, fish: FISH, flute: FLUTE, stalk: all(stalk), pounce: all(pounce), sweep: all(sweep) };
/** Poses in which a hand must not come up for talking. */
export const BUSY: readonly (CatPose | undefined)[] = ['stretch', 'yawn', 'dance', 'reach', 'nap', 'flute', 'stalk', 'pounce', 'sweep'];

/** The drawing of what they do now. */
export function drawn(pose: CatPose, b: Build, m: Moment): Stance {
  const a = new Artist(b, m);
  if (pose !== 'stand' && pose !== 'walk' && pose !== 'carry') return DO[pose][b.who](a);
  const loaded = pose === 'carry' || m.holds === 'basket' ? [carry(a)] : [];
  const still = a.from(stand(a), ...loaded);
  const s = m.walk > 0.02 ? mix(still, a.from(walk(a, GAIT[b.who]), ...loaded), clamp(m.walk)) : still;
  // Something long in hand goes along at their side.
  if (m.holds && m.holds !== 'basket') {
    const { u } = a;
    if (m.holds === 'flute') s.arms[1] = copyArm({ ...s.arms[1], curl: 2.2 });
    else s.arms[1] = { at: [0.25 * u, 0.98 * u, -0.16 * u], pole: [0.6, -0.4, 1], turn: 0, curl: 2.3 };
  }
  return s;
}
export const copy = (s: Stance): Stance => ({ ...s, hips: [...s.hips], turn: [...s.turn], spine: [...s.spine], chest: [...s.chest], neck: [...s.neck], head: [...s.head], legs: [copyLeg(s.legs[0]), copyLeg(s.legs[1])], arms: [copyArm(s.arms[0]), copyArm(s.arms[1])], tail: [...s.tail], ears: [...s.ears] });
