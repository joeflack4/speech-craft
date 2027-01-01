/**
 * The puppet under the drawings. A pose is given in the round, as joints that bend forwards and sideways, and is then
 * laid flat as it looks from where the viewer stands. Each piece of paper follows one or more bones of that flat figure,
 * so the same pose works for the drawings of every side. Lengths are in centimetres, angles in degrees.
 */
import { RAD, clamp, lerp, smooth, type P, type Pen } from './paper-pen';

const { sin, cos, atan2, hypot, max } = Math;

/** Where the joints of somebody who stands straight are. */
export interface Build {
  /** Chin to crown, without hair, and how high the chin is. */
  head: number; chin: number;
  shoulder: P; waist: number; hip: P;
  arm: [upper: number, fore: number]; leg: [thigh: number, shin: number]; ankle: number;
  /** Size of hands and feet; 1 is a grown woman's. */
  hand: number; foot: number;
  tail: number;
  /** Trousers: when they sit on the ground, the legs are seen in front of whatever hangs over them. */
  trousers?: boolean;
}

/** 0 is the right arm or leg, 1 the left. */
export type Two<T> = [T, T];
/** A place round somebody at 0 0 0: to their left, up, and forward. */
export type V3 = readonly [left: number, up: number, ahead: number];
export interface ArmPose {
  /** Forwards from hanging. */ lift: number; /** Away from the body. */ out: number; bend: number; /** The forearm, towards the middle. */ inward: number;
  hand?: HandSet;
  /** Where the wrist is to be, instead of the angles, and which way the elbow points then. */
  to?: V3; pole?: V3;
}
export interface LegPose { lift: number; out: number; bend: number; /** Where the ankle is to be, instead of the angles. */ to?: V3; pole?: V3; /** Toes up, or down if less than 0. */ toe?: number }
/** What is held: where its middle or its upper end is, and which way it goes from there. */
export interface PropPose { kind: PropKind; at: V3; way: V3 }
export type PropKind = 'basket' | 'fish' | 'flute' | 'broom' | 'rod' | 'line';
export interface Pose {
  /** The hips, from where they are when standing. */
  hips: { up: number; ahead: number; lean: number; roll: number };
  chest: { lean: number; roll: number; breath: number; /** Turned to their left. */ twist: number };
  /** `nod` is down. */
  head: { yaw: number; nod: number; roll: number };
  arms: Two<ArmPose>; legs: Two<LegPose>;
  props: PropPose[];
  /** All of them turned to their left, as in a twirl. */
  spin: number;
  /** Cloth and hair that lag behind: sideways, as a share of their length. */
  sway: number; swing: number;
  /** How the tail curls: the way it leaves, how much it turns along its length, and where its wave is. */
  tail: { from: number; curl: number; wave: number };
  ears: number;
}
export type HandSet = 'rest' | 'open' | 'hold';

export const standing = (): Pose => ({
  hips: { up: 0, ahead: 0, lean: 0, roll: 0 }, chest: { lean: 0, roll: 0, breath: 0, twist: 0 }, head: { yaw: 0, nod: 0, roll: 0 },
  arms: [{ lift: 2, out: 9, bend: 12, inward: 2 }, { lift: 2, out: 9, bend: 12, inward: 2 }],
  legs: [{ lift: 0, out: 2.5, bend: 0 }, { lift: 0, out: 2.5, bend: 0 }],
  props: [], spin: 0, sway: 0, swing: 0, tail: { from: 0, curl: 0, wave: 0 }, ears: 0,
});

/** The sides there are drawings for. Negative: the viewer sees the right side, and the figure looks to the right. */
export const VIEWS = [0, -45, -90, -135, 180, 135, 90, 45] as const;
export type View = (typeof VIEWS)[number];
export const headSide = (v: View) => (({ 0: 'front', 45: 'q', 90: 'side', 135: 'back', 180: 'back' }) as const)[Math.abs(v) as 0 | 45 | 90 | 135 | 180];

export type BoneName = 'hips' | 'chest' | `${'upper' | 'fore' | 'hand' | 'thigh' | 'shin' | 'foot'}${0 | 1}`;
/** `at` is where a bone begins on the flat figure, `turn` how far it is turned from hanging down, `long` and `wide` how much of its size shows. */
interface Bone { at: P; turn: number; long: number; wide: number; rest: P }
export interface Flat {
  bones: Record<BoneName, Bone>; head: { at: P; turn: number; yaw: number; nod: number };
  /** How far forward of the shoulder each hand is, how high, and whether it is in front of the chest; and how far the head is ahead of the hips. */
  ahead: Two<number>; across: Two<boolean>; high: Two<number>; bow: number;
  props: { kind: PropKind; at: P; turn: number; long: number }[];
  /** A line for the tail to lie along, if it does not curl by itself. */
  tail?: P[];
  off: number; pose: Pose; build: Build; view: View;
}

const SIDE = [-1, 1] as const;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const less = (a: V3, b: V3): V3 => add(a, b, -1);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: V3) => hypot(...a);
const unit = (a: V3): V3 => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** A pose with its joints found: middle joints and ends of arms and legs, in the round. */
export interface Solved { pose: Pose; arms: Two<[elbow: V3, wrist: V3]>; legs: Two<[knee: V3, ankle: V3]>; props: PropPose[] }

/** Which way is up along a part of the trunk, and which way is its left. */
function frame(lean: number, roll: number, twist: number): { up: V3; left: V3 } {
  const [l, r, t] = [clamp(lean, -40, 88) * RAD, roll * RAD, twist * RAD];
  return { up: [-sin(r) * cos(l), cos(r) * cos(l), sin(l)], left: [cos(r) * cos(t), sin(r), -sin(t)] };
}
function trunkOf(b: Build, { hips, chest }: Pose) {
  const pelvis: V3 = [0, b.hip[1] + hips.up, hips.ahead];
  const low = frame(hips.lean, hips.roll, 0);
  const high = frame(hips.lean + chest.lean, hips.roll + chest.roll, chest.twist);
  const waist = add(pelvis, low.up, b.waist - b.hip[1]);
  const on = (x: number, y: number): V3 => add(add(waist, high.up, y - b.waist), high.left, x);
  return { pelvis, waist, low, high, shoulders: SIDE.map((s) => on(s * b.shoulder[0], b.shoulder[1])) as unknown as Two<V3>, neck: on(0, b.chin + 3), sockets: SIDE.map((s) => add(pelvis, low.left, s * b.hip[0])) as unknown as Two<V3> };
}
/** Where a place in front of the face is, such as the lips. */
export const before = (b: Build, pose: Pose, up: number, ahead: number): V3 => { const { neck } = trunkOf(b, pose); return [neck[0], neck[1] + up, neck[2] + ahead]; };

/** The middle joint and the end of a limb that reaches for a place. */
function reach(from: V3, to: V3, a: number, c: number, pole: V3): [V3, V3] {
  const way = less(to, from);
  const d = clamp(size(way), Math.abs(a - c) + 1, a + c - 0.2);
  const u = unit(way);
  const bent = unit(add(pole, u, -dot(pole, u)));
  const k = clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1);
  return [add(add(from, u, a * k), bent, a * Math.sqrt(1 - k * k)), add(from, u, d)];
}

export function solve(b: Build, pose: Pose): Solved {
  const t = trunkOf(b, pose);
  const body = pose.chest.lean + pose.hips.lean;
  const arms = SIDE.map((s, i): [V3, V3] => {
    const arm = pose.arms[i];
    const from = t.shoulders[i];
    if (arm.to) return reach(from, arm.to, b.arm[0], b.arm[1], arm.pole ?? [s * 0.9, -0.6, -0.5]);
    const [l, o, n] = [(arm.lift + body * 0.6) * RAD, arm.out * RAD, arm.inward * RAD];
    const elbow = add(from, [s * sin(o), -cos(l) * cos(o), sin(l) * cos(o)], b.arm[0]);
    const e = l + arm.bend * RAD;
    const across = s * (sin(o) * max(0, cos(arm.bend * RAD)) * 0.8 - sin(n));
    const rest = Math.sqrt(max(0, 1 - across * across));
    return [elbow, add(elbow, [across, -cos(e) * rest, sin(e) * rest], b.arm[1])];
  }) as Solved['arms'];
  const legs = SIDE.map((s, i): [V3, V3] => {
    const leg = pose.legs[i];
    const from = t.sockets[i];
    if (leg.to) return reach(from, leg.to, b.leg[0], b.leg[1], leg.pole ?? [s * 0.25, 0.1, 1]);
    const [p, q] = [leg.lift * RAD, leg.out * RAD];
    const knee = add(from, [s * sin(q), -cos(p) * cos(q), sin(p) * cos(q)], b.leg[0]);
    const k = p - leg.bend * RAD;
    return [knee, add(knee, [s * sin(q) * 0.4, -cos(k), sin(k)], b.leg[1])];
  }) as Solved['legs'];
  return { pose, arms, legs, props: pose.props };
}

/** Part of the way from one pose to another. What is held, and the hands, change halfway. */
export function between(a: Solved, b: Solved, t: number): Solved {
  if (t >= 1) return b;
  const late = t < 0.5 ? a : b;
  const num = <T extends object>(p: T, q: T): T => Object.fromEntries(Object.entries(q).map(([k, v]) => { const was = (p as Record<string, unknown>)[k]; return [k, typeof v === 'number' && typeof was === 'number' ? lerp(was, v, t) : v]; })) as T;
  const [p, q] = [a.pose, b.pose];
  const two = (x: Two<[V3, V3]>, y: Two<[V3, V3]>) => x.map((l, i) => l.map((v, k) => mix3(v, y[i][k], t))) as unknown as Two<[V3, V3]>;
  // A twirl goes on the short way.
  const spin = q.spin + ((((p.spin - q.spin) % 360) + 540) % 360 - 180) * (1 - t);
  return {
    pose: { ...q, hips: num(p.hips, q.hips), chest: num(p.chest, q.chest), head: num(p.head, q.head), tail: num(p.tail, q.tail), sway: lerp(p.sway, q.sway, t), swing: lerp(p.swing, q.swing, t), ears: lerp(p.ears, q.ears, t), spin, arms: late.pose.arms, legs: q.legs },
    arms: two(a.arms, b.arms), legs: two(a.legs, b.legs),
    props: late.props.map((prop) => { const [m, n] = [a, b].map((o) => o.props.find((x) => x.kind === prop.kind)); return m && n ? { kind: prop.kind, at: mix3(m.at, n.at, t), way: mix3(m.way, n.way, t) } : prop; }),
  };
}

/** The pose as it looks for a drawing of `view` with the viewer `off` degrees further round. */
export function flatten(b: Build, given: Pose | Solved, view: View, off = 0): Flat {
  const solved = 'pose' in given ? given : solve(b, given);
  const { pose } = solved;
  const v = (view + off) * RAD;
  const see = ([x, y, z]: V3): P => [x * cos(v) - z * sin(v), y];
  const toward = ([x, , z]: V3) => z * cos(v) + x * sin(v);
  const restAt = (x: number, y: number): P => [x * cos(view * RAD), y];
  const bones = {} as Record<BoneName, Bone>;
  const t = trunkOf(b, pose);
  // A trunk that leans to the viewer looks shorter, but never like a button.
  const along = (up: V3) => { const [x, y] = see(up); return { turn: atan2(-x, max(y, 0.05)) / RAD, long: max(0.5, hypot(x, y)) }; };
  const low = along(t.low.up);
  const high = along(t.high.up);
  const pelvis = see(t.pelvis);
  bones.hips = { at: pelvis, ...low, wide: 1, rest: [0, b.hip[1]] };
  bones.chest = { at: move(bones.hips, 0, b.waist), turn: high.turn, long: high.long * (1 + pose.chest.breath), wide: 1, rest: [0, b.waist] };

  /** How strongly it is foreshortened, where that looks wrong: seen from in front or behind. */
  const square = Math.abs(cos(v));
  const limb = (from: P, to: P, len: number, rest: P, near = 0): Bone => {
    const d: P = [to[0] - from[0], to[1] - from[1]];
    const long = hypot(...d) / len;
    return { at: from, turn: long < 0.08 ? 0 : atan2(d[0], -d[1]) / RAD, long: clamp(long, 0.35, 1.25), wide: 1 + 0.16 * clamp(near), rest };
  };
  for (const i of [0, 1] as const) {
    const s = SIDE[i];
    const shown = s * Math.sign(cos(v) || 1);
    const [elbow3, wrist3] = solved.arms[i];
    const from3 = t.shoulders[i];
    const twist = see(t.high.left)[0] - cos(v) * cos((pose.hips.roll + pose.chest.roll) * RAD);
    const S = move(bones.chest, s * b.shoulder[0] * (cos(v) + twist), b.shoulder[1]);
    const [u, w] = [less(elbow3, from3), less(wrist3, elbow3)];
    // An arm held out to the viewer would be a stump. As in drawn films, its elbow is put further out and the forearm
    // shown longer than it can be seen, and it gets a little bigger as it comes nearer.
    const [nu, nw] = [toward(u) / b.arm[0], toward(w) / b.arm[1]];
    const [cu, cw] = [max(0, Math.abs(nu) - 0.3) * square, max(0, Math.abs(nw) - 0.3) * square];
    const held = !!pose.arms[i].to;
    const flat = see(u);
    const E: P = [S[0] + flat[0] + shown * b.arm[0] * (cu * 0.42 + cw * 0.3), S[1] + flat[1] - b.arm[0] * (cu * 0.3 + cw * 0.12)];
    const end = see(w);
    const W: P = held ? (() => { const p = see(wrist3); const o = see(from3); return [S[0] + p[0] - o[0], S[1] + p[1] - o[1]]; })() : [E[0] + end[0] - shown * b.arm[1] * cw * 0.35, E[1] + end[1] + b.arm[1] * cw * 0.45];
    W[1] = max(W[1], 4 * b.hand);
    bones[`upper${i}`] = limb(S, E, b.arm[0], [0, 0], nu);
    bones[`fore${i}`] = limb(E, W, b.arm[1], [0, -b.arm[0]], nw);
    const fore = bones[`fore${i}`];
    const big = 1 + 0.2 * clamp((toward(wrist3) - toward(t.waist)) / (b.arm[0] + b.arm[1])) * square;
    const wrist = move(fore, 0, -b.arm[0] - b.arm[1]);
    // On the ground a hand is put down flat, the way they look.
    const tip = 16.5 * b.hand * big;
    const down = cos(fore.turn * RAD) * tip > wrist[1] - 1 ? Math.acos(clamp((wrist[1] - 1) / tip, 0.05, 1)) / RAD * (Math.abs(sin(v)) > 0.3 ? -Math.sign(sin(v)) * Math.sign(wrist3[2] - from3[2] + 0.01) : shown) : fore.turn * 0.94;
    bones[`hand${i}`] = { at: wrist, turn: down, long: big, wide: big, rest: [0, 0] };

    const [knee3, ankle3] = solved.legs[i];
    const at = restAt(s * b.hip[0], b.hip[1]);
    const top = move(bones.hips, at[0] * (Math.abs(cos(view * RAD)) < 0.01 ? 1 : cos(v) / cos(view * RAD)), b.hip[1]);
    const [K, A] = [see(knee3), see(ankle3)];
    const near = toward(less(knee3, t.sockets[i])) / b.leg[0];
    bones[`thigh${i}`] = limb(top, K, b.leg[0], at, near);
    bones[`shin${i}`] = limb(K, A, b.leg[1], [at[0], b.hip[1] - b.leg[0]]);
    // A foot in the air goes with the shin; on the ground it is flat.
    const back = atan2(knee3[2] - ankle3[2], knee3[1] - ankle3[1]) / RAD;
    const free = clamp((ankle3[1] - b.ankle) / 5);
    bones[`foot${i}`] = { at: move(bones[`shin${i}`], at[0], b.hip[1] - b.leg[0] - b.leg[1]), turn: sin(v) * (max(0, back - 12) * 0.8 * free - (pose.legs[i].toe ?? 0)), long: 1, wide: 1, rest: [0, 0] };
  }
  const neck = move(bones.chest, 0, b.chin + 3);
  const { yaw, nod, roll } = pose.head;
  const side = (deg: number, r: number) => deg * sin(v) + r * cos(v);
  const props = solved.props.map(({ kind, at, way }) => {
    const [d, p] = [see(unit(way)), see(at)];
    return { kind, at: p, turn: hypot(...d) < 0.05 ? 0 : atan2(d[0], -d[1]) / RAD, long: max(0.3, hypot(...d)) };
  });
  return {
    bones, head: { at: neck, turn: clamp(high.turn, -16, 16) * 0.55 + side(nod, roll), yaw: clamp(off + yaw, -24, 24), nod: nod * cos(v) },
    ahead: [0, 1].map((i) => solved.arms[i][1][2] - t.shoulders[i][2]) as Two<number>,
    across: [0, 1].map((i) => Math.abs(solved.arms[i][1][0]) < b.shoulder[0] * 0.75) as Two<boolean>, high: [0, 1].map((i) => solved.arms[i][1][1] - t.neck[1]) as Two<number>, bow: t.neck[2] - t.pelvis[2],
    props, off, pose, build: b, view,
  };
}

// ---------- pieces of paper ----------

export type Hold =
  | { on: 'trunk' }
  | { on: 'head'; /** In front of the face, in centimetres: moves over it as the head turns. */ depth: number; ear?: P; hang?: number; blink?: boolean }
  | { on: 'arm' | 'leg'; i: 0 | 1; hem?: number }
  | { on: 'hand' | 'foot'; i: 0 | 1 }
  | { on: 'skirt'; hem: number; tight?: number }
  /** Something that hangs from a place on the trunk or the head, and swings. */
  | { on: 'hang'; from: P; long: number; of: 'chest' | 'hips' | 'head'; loose?: number }
  | { on: 'tail' }
  /** Something held: its own 0 0 is where `PropPose.at` is, and it goes down from there. */
  | { on: 'prop'; kind: PropKind; upright?: boolean }
  /** Lies on the ground where it is drawn, and breathes. */
  | { on: 'ground' };

export interface Piece {
  name: string;
  hold: Hold;
  /** Higher lies over lower. */
  over: number;
  /** Drawings that are swapped: only the one in use is shown. */
  set?: string;
  /** Dots to a centimetre, against the body's. */
  fine?: number;
  draw(p: Pen): void;
}

function move(b: Bone, x: number, y: number): P {
  const [dx, dy] = [(x - b.rest[0]) * b.wide, (y - b.rest[1]) * b.long];
  const [c, s] = [cos(b.turn * RAD), sin(b.turn * RAD)];
  return [b.at[0] + dx * c - dy * s, b.at[1] + dx * s + dy * c];
}
const nearTurn = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
/** Nothing goes into the ground: what would is laid along it. */
const above = ([x, y]: P, floor: number, spread = 0.35): P => (y >= floor ? [x, y] : [x + Math.sign(x) * (floor - y) * spread, floor + (y - floor) * 0.06]);
const blend = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** How far the tail's line has come after `s` of its length, and which way it goes there. */
function tailLine(f: Flat): { at: P; way: number }[] {
  const { build: b, view, pose } = f;
  if (f.tail) {
    const line = f.tail;
    return line.map((at, i) => { const [p, q] = [line[max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]]; return { at, way: atan2(q[1] - p[1], q[0] - p[0]) / RAD }; });
  }
  const v = (view + f.off) * RAD;
  // It leaves at the back; seen from in front or behind it goes off to its own left.
  const out = Math.abs(sin(v)) > 0.3 ? (sin(v) < 0 ? -1 : 1) : cos(v) > 0 ? 1 : -1;
  const root = move(f.bones.hips, (9 * b.tail / 78) * sin(v), b.hip[1] + 5);
  let at = root;
  const all: { at: P; way: number }[] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const deg = -58 + pose.tail.from + (150 + pose.tail.curl) * smooth(0.12, 1.05, t) - 28 * sin(t * 3.1) + 15 * sin(t * 5 - pose.tail.wave) * t;
    const way = out > 0 ? deg : 180 - deg;
    all.push({ at, way });
    at = above([at[0] + (cos(way * RAD) * b.tail) / n, at[1] + (sin(way * RAD) * b.tail) / n], 3, 0);
  }
  return all;
}

/** Where a point of a piece is on the flat figure. */
export function follow(f: Flat, hold: Hold): (x: number, y: number) => P {
  const { bones, build: b } = f;
  switch (hold.on) {
    case 'trunk': return (x, y) => blend(move(bones.hips, x, y), move(bones.chest, x, y), smooth(b.waist - 5, b.waist + 6, y));
    case 'hand': case 'foot': { const bone = bones[`${hold.on}${hold.i}`]; return (x, y) => move(bone, x, y); }
    case 'arm': case 'leg': {
      const [top, low] = hold.on === 'arm' ? [bones[`upper${hold.i}`], bones[`fore${hold.i}`]] : [bones[`thigh${hold.i}`], bones[`shin${hold.i}`]];
      const len = hold.on === 'arm' ? b.arm[0] : b.leg[0];
      // Limbs are drawn hanging from 0 0.
      const at = (o: Bone, y: number): Bone => ({ ...o, rest: [0, y] });
      const [p, q] = [at(top, 0), at(low, -len)];
      const r = hold.on === 'arm' ? 4 : 6;
      const sway = f.pose.sway + f.pose.swing * 0.5;
      // The shoulder turns with the arm only in part, so that the sleeve slopes off the body like one.
      const chest = bones.chest.turn;
      const cap = hold.on === 'arm' ? { ...p, turn: chest + nearTurn(p.turn - chest) * 0.42, long: 1 } : p;
      return (x, y) => {
        let [u, w] = blend(move(p, x, y), move(q, x, y), smooth(-len + r, -len - r, y));
        if (hold.on === 'arm') [u, w] = blend([u, w], move(cap, x, y), smooth(-len * 0.34, len * 0.06, y));
        if (!hold.hem) return hold.on === 'arm' ? [u, w] : above([u, w], 0);
        const k = smooth(-len * 0.8, -hold.hem, y);
        // The under side of a wide sleeve hangs down from a raised arm.
        const low = clamp(-(x * sin(q.turn * RAD)) / 7);
        return above([u + sway * k * k * 9, w - low * k * 9], 0.6);
      };
    }
    case 'skirt': {
      // The cloth's left edge as seen goes with whichever leg is further left just now.
      const knees = ([0, 1] as const).map((i) => bones[`shin${i}`].at[0]);
      const order: Two<0 | 1> = knees[0] < knees[1] ? [0, 1] : [1, 0];
      const r = b.hip[0] * 1.5;
      const follows = hold.tight ?? 0.85;
      const belt = move(bones.hips, 0, b.waist)[1];
      const raw = (x: number, y: number): P => {
        const t = clamp((b.waist - y) / (b.waist - hold.hem));
        const still = blend(move(bones.hips, x, y), move(bones.chest, x, y), smooth(b.waist - 5, b.waist + 6, y));
        const legs = order.map((i) => blend(move(bones[`thigh${i}`], x, y), move(bones[`shin${i}`], x, y), smooth(b.hip[1] - b.leg[0] + 7, b.hip[1] - b.leg[0] - 7, y)));
        const side = clamp(0.5 + (x / r) * 0.5);
        const with_ = blend(legs[0], legs[1], side);
        const [px, py] = blend(still, with_, smooth(0.06, 0.5, t) * follows);
        return [px + (f.pose.sway * 10 + f.pose.swing * 5) * t * t, py];
      };
      // Too long for where it is, it settles on the ground in folds: all of it gets shorter, and spreads a little.
      const all = [0, 0.3, 0.6, 0.8, 1].flatMap((k) => [-2, 0, 2].map((w) => raw(w * r * 0.7, lerp(b.waist, hold.hem - 4, k))[1]));
      const lowest = Math.min(...all);
      const fit = lowest < 1 ? clamp((belt - 1) / (belt - lowest), 0.15, 1) : 1;
      if (fit === 1) return raw;
      const [mid] = move(bones.hips, 0, b.hip[1]);
      return (x, y) => { const [u, w] = raw(x, y); const k = w < belt ? 1 : 0; return k ? [mid + (u - mid) * (1 + (1 - fit) * 0.3 * clamp((belt - w) / (belt - lowest))), belt - (belt - w) * fit] : [u, w]; };
    }
    case 'head': {
      const { at: [hx, hy], turn, yaw, nod } = f.head;
      const k = b.head / 100;
      const [dx, dy] = [-hold.depth * sin(yaw * RAD), -hold.depth * sin(nod * RAD) * 0.9];
      const [c, s] = [cos(turn * RAD), sin(turn * RAD)];
      const ear = hold.ear && ([hold.ear[0] * k, hold.ear[1] * k] as P);
      const flick = f.pose.ears * RAD * (ear && ear[0] < 0 ? 1 : -1);
      return (x0, y0) => {
        let [x, y] = [x0, y0];
        if (ear) { const [p, q] = [x - ear[0], y - ear[1]]; const [e, g] = [cos(flick), sin(flick)]; [x, y] = [ear[0] + p * e - q * g, ear[1] + p * g + q * e]; }
        if (hold.hang) { const t = clamp((hold.hang * k - y) / (hold.hang * k)); x += f.pose.sway * 7 * t * t; }
        x += dx; y += dy - 3;
        return [hx + x * c - y * s, hy + x * s + y * c];
      };
    }
    case 'hang': {
      const [fx, fy] = hold.from;
      const root: (x: number, y: number) => P = hold.of === 'head' ? follow(f, { on: 'head', depth: 0 }) : (x, y) => move(hold.of === 'chest' ? bones.chest : bones.hips, x, y);
      const [rx, ry] = root(fx, fy);
      const loose = hold.loose ?? 1;
      return (x, y) => {
        const t = clamp((fy - y) / hold.long);
        const a = (f.pose.sway * 26 + f.pose.swing * 20) * loose * RAD * (0.4 + 0.6 * t);
        const [dx, dy] = [x - fx, y - fy];
        return above([rx + dx * cos(a) - dy * sin(a), ry + dx * sin(a) + dy * cos(a)], 1);
      };
    }
    case 'prop': {
      const p = f.props.find((o) => o.kind === hold.kind);
      if (!p) return () => [0, 0];
      const bone: Bone = { at: p.at, turn: hold.upright ? (f.pose.sway * 14) : p.turn, long: hold.upright ? 1 : p.long, wide: 1, rest: [0, 0] };
      return (x, y) => move(bone, x, y);
    }
    case 'ground': return (x, y) => [x * (1 + f.pose.chest.breath), y * (1 + f.pose.chest.breath * 2.4)];
    case 'tail': {
      const line = tailLine(f);
      return (x, y) => {
        const s = clamp(x / b.tail, 0, 0.9999) * (line.length - 1);
        const [p, q] = [line[Math.floor(s)], line[Math.ceil(s)] ?? line[line.length - 1]];
        const t = s - Math.floor(s);
        const [at, way] = [blend(p.at, q.at, t), (p.way + nearTurn(q.way - p.way) * t) * RAD];
        const past = Math.max(0, x - b.tail) + Math.min(0, x);
        return [at[0] + cos(way) * past - sin(way) * y, at[1] + sin(way) * past + cos(way) * y];
      };
    }
  }
}

/**
 * The pieces that are up, from the back to the front: one of each set, and only what is held. What is nearer in this
 * pose comes over what is further: a hand at the lips over the face, arms held out in front under the back.
 */
export function layers<T extends Pick<Piece, 'name' | 'set' | 'over'>>(all: readonly T[], f: Flat, shown: Record<string, string>): T[] {
  const u = (f.build.arm[0] + f.build.arm[1]) / 49;
  const behind = Math.abs(f.view) > 100;
  const over = ({ name, over: o }: T): number => {
    const arm = /^(?:hand|cuff|sleeve)(\d)/.exec(name);
    if (arm) {
      const i = Number(arm[1]);
      if (behind) return f.ahead[i] > (f.across[i] ? 1 : 8 * u) ? o - 25 : o;
      // The far hand too, when it is up at the face.
      return f.high[i] > -12 * u && f.ahead[i] > 9 * u ? (o < 30 ? o + 50 : o + 28) : o;
    }
    // Knees and feet of somebody who sits on the ground.
    if (f.build.trousers && !behind && f.pose.hips.up < -0.6 * f.build.hip[1] && /^(leg|foot)/.test(name)) return o + 21;
    if (name.startsWith('prop:')) return behind ? o - 25 : name === 'prop:flute' && f.props.some((p) => p.kind === 'flute' && p.at[1] > f.head.at[1] - 6 * u) ? o + 27.5 : o;
    if (f.bow > 26 * u) {
      if (f.view === 180 && /^(ear|face|hair|brows|eyes|mouth)/.test(name)) return o - 46;
      if (!behind && Math.abs(f.view) < 30 && name === 'skirt') return o - 7;
    }
    return o;
  };
  return all.filter((s) => (!s.set || s.name === `${s.set}:${shown[s.set]}`) && (!s.name.startsWith('prop:') || f.props.some((p) => s.name === `prop:${p.kind}`))).sort((a, b) => over(a) - over(b));
}
