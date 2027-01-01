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
}

/** 0 is the right arm or leg, 1 the left. */
export type Two<T> = [T, T];
export interface ArmPose { /** Forwards from hanging. */ lift: number; /** Away from the body. */ out: number; bend: number; /** The forearm, towards the middle. */ inward: number; hand?: HandSet }
export interface LegPose { lift: number; out: number; bend: number }
export interface Pose {
  /** The hips, from where they are when standing. */
  hips: { up: number; ahead: number; lean: number; roll: number };
  chest: { lean: number; roll: number; breath: number };
  head: { yaw: number; nod: number; roll: number };
  arms: Two<ArmPose>; legs: Two<LegPose>;
  /** Cloth and hair that lag behind: sideways, as a share of their length. */
  sway: number; swing: number;
  /** How the tail curls: the way it leaves, how much it turns along its length, and where its wave is. */
  tail: { from: number; curl: number; wave: number };
  ears: number;
}
export type HandSet = 'rest' | 'open' | 'hold';

export const standing = (): Pose => ({
  hips: { up: 0, ahead: 0, lean: 0, roll: 0 }, chest: { lean: 0, roll: 0, breath: 0 }, head: { yaw: 0, nod: 0, roll: 0 },
  arms: [{ lift: 2, out: 9, bend: 12, inward: 2 }, { lift: 2, out: 9, bend: 12, inward: 2 }],
  legs: [{ lift: 0, out: 2.5, bend: 0 }, { lift: 0, out: 2.5, bend: 0 }],
  sway: 0, swing: 0, tail: { from: 0, curl: 0, wave: 0 }, ears: 0,
});

/** The sides there are drawings for. Negative: the viewer sees the right side, and the figure looks to the right. */
export const VIEWS = [0, -45, -90, -135, 180, 135, 90, 45] as const;
export type View = (typeof VIEWS)[number];
export const headSide = (v: View) => (({ 0: 'front', 45: 'q', 90: 'side', 135: 'back', 180: 'back' }) as const)[Math.abs(v) as 0 | 45 | 90 | 135 | 180];

export type BoneName = 'hips' | 'chest' | `${'upper' | 'fore' | 'hand' | 'thigh' | 'shin' | 'foot'}${0 | 1}`;
/** `at` is where a bone begins on the flat figure, `turn` how far it is turned from hanging down, `long` how much of its length shows. */
interface Bone { at: P; turn: number; long: number; rest: P }
export interface Flat { bones: Record<BoneName, Bone>; head: { at: P; turn: number; yaw: number; nod: number }; /** How near each arm's hand is, against the trunk. */ near: Two<number>; off: number; pose: Pose; build: Build; view: View }

const SIDE = [-1, 1] as const;

/** The pose as it looks for a drawing of `view` with the viewer `off` degrees further round. */
export function flatten(b: Build, pose: Pose, view: View, off = 0): Flat {
  const v = (view + off) * RAD;
  const see = ([x, y, z]: readonly number[]): P => [x * cos(v) - z * sin(v), y];
  const restAt = (x: number, y: number): P => [x * cos(view * RAD), y];
  const bones = {} as Record<BoneName, Bone>;
  const { hips, chest } = pose;
  const middle: number[] = [0, b.hip[1] + hips.up, hips.ahead];
  const lean = (deg: number, roll: number) => deg * sin(v) + roll * cos(v);
  const hipTurn = lean(hips.lean, hips.roll);
  const chestTurn = hipTurn + lean(chest.lean, chest.roll);
  const turned = ([x, y]: P, deg: number): P => { const [c, s] = [cos(deg * RAD), sin(deg * RAD)]; return [x * c - y * s, x * s + y * c]; };
  const pelvis = see(middle);
  bones.hips = { at: pelvis, turn: hipTurn, long: 1, rest: [0, b.hip[1]] };
  const up = turned([0, b.waist - b.hip[1]], hipTurn);
  const waist: P = [pelvis[0] + up[0], pelvis[1] + up[1]];
  bones.chest = { at: waist, turn: chestTurn, long: 1 + chest.breath, rest: [0, b.waist] };
  const near: Two<number> = [0, 0];
  const onChest = (x: number, y: number, z: number): P => { const [p, q] = turned([x * cos(v) - z * sin(v), (y - b.waist) * (1 + chest.breath)], chestTurn); return [waist[0] + p, waist[1] + q]; };

  const bone = (from: P, dir: readonly number[], len: number, rest: P): [Bone, P] => {
    const d = see(dir);
    const long = hypot(...d);
    const end: P = [from[0] + d[0] * len, from[1] + d[1] * len];
    return [{ at: from, turn: long < 0.12 ? 0 : atan2(d[0], -d[1]) / RAD, long: max(0.3, long), rest }, end];
  };
  for (const i of [0, 1] as const) {
    const s = SIDE[i];
    const arm = pose.arms[i];
    const body = chest.lean + hips.lean;
    const [l, o] = [(arm.lift + body * 0.6) * RAD, arm.out * RAD];
    const shoulder = onChest(s * b.shoulder[0], b.shoulder[1], 0);
    const [upper, elbow] = bone(shoulder, [s * sin(o), -cos(l) * cos(o), sin(l) * cos(o)], b.arm[0], [0, 0]);
    const [e, n] = [l + arm.bend * RAD, arm.inward * RAD];
    const across = s * (sin(o) * max(0, cos(arm.bend * RAD)) * 0.8 - sin(n));
    const rest = Math.sqrt(max(0, 1 - across * across));
    const fore3 = [across, -cos(e) * rest, sin(e) * rest];
    const [fore, wrist] = bone(elbow, fore3, b.arm[1], [0, -b.arm[0]]);
    bones[`upper${i}`] = upper;
    bones[`fore${i}`] = fore;
    bones[`hand${i}`] = { at: wrist, turn: fore.turn * 0.94, long: max(0.72, fore.long), rest: [0, 0] };
    near[i] = (sin(l) * b.arm[0] + fore3[2] * b.arm[1]) * cos(v) + s * b.shoulder[0] * sin(v);

    const leg = pose.legs[i];
    const [p, q] = [leg.lift * RAD, leg.out * RAD];
    const socket = turned([see([s * b.hip[0], 0, 0])[0], 0], hipTurn);
    const top: P = [pelvis[0] + socket[0], pelvis[1] + socket[1]];
    const at = restAt(s * b.hip[0], b.hip[1]);
    const [thigh, knee] = bone(top, [s * sin(q), -cos(p) * cos(q), sin(p) * cos(q)], b.leg[0], at);
    const k = p - leg.bend * RAD;
    const [shin, ankle] = bone(knee, [s * sin(q) * 0.4, -cos(k), sin(k)], b.leg[1], [at[0], b.hip[1] - b.leg[0]]);
    bones[`thigh${i}`] = thigh;
    bones[`shin${i}`] = shin;
    // A foot stays flat unless the shin lies well back.
    bones[`foot${i}`] = { at: ankle, turn: -Math.sign(sin(v) || 1) * max(0, -k / RAD - 12) * Math.abs(sin(v)) * 0.8, long: 1, rest: [0, 0] };
  }
  const neck = onChest(0, b.chin + 3, 1);
  const { yaw, nod, roll } = pose.head;
  return { bones, head: { at: neck, turn: chestTurn * 0.55 + lean(nod, roll), yaw: clamp(off + yaw, -24, 24), nod: nod * cos(v) }, near, off, pose, build: b, view };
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
  | { on: 'tail' };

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

const move = (b: Bone, x: number, y: number): P => {
  const [dx, dy] = [x - b.rest[0], (y - b.rest[1]) * b.long];
  const [c, s] = [cos(b.turn * RAD), sin(b.turn * RAD)];
  return [b.at[0] + dx * c - dy * s, b.at[1] + dx * s + dy * c];
};
const blend = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

/** How far the tail's line has come after `s` of its length, and which way it goes there. */
function tailLine(f: Flat): { at: P; way: number }[] {
  const { build: b, view, pose } = f;
  const v = (view + f.off) * RAD;
  // It leaves at the back; seen from in front or behind it goes off to its own left.
  const out = Math.abs(sin(v)) > 0.3 ? (sin(v) < 0 ? -1 : 1) : cos(v) > 0 ? 1 : -1;
  const root = move(f.bones.hips, 0, b.hip[1] + 5);
  let at: P = [root[0] + 9 * sin(v), root[1]];
  const all: { at: P; way: number }[] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const deg = -58 + pose.tail.from + (150 + pose.tail.curl) * smooth(0.12, 1.05, t) - 28 * sin(t * 3.1) + 15 * sin(t * 5 - pose.tail.wave) * t;
    const way = out > 0 ? deg : 180 - deg;
    all.push({ at, way });
    at = [at[0] + (cos(way * RAD) * b.tail) / n, at[1] + (sin(way * RAD) * b.tail) / n];
  }
  return all;
}

/** Where a point of a piece is on the flat figure. */
export function follow(f: Flat, hold: Hold): (x: number, y: number) => P {
  const { bones, build: b } = f;
  const v = (f.view + f.off) * RAD;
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
      return (x, y) => {
        const [u, w] = blend(move(p, x, y), move(q, x, y), smooth(-len + r, -len - r, y));
        if (!hold.hem) return [u, w];
        const k = smooth(-len * 0.8, -hold.hem, y);
        // The under side of a wide sleeve hangs down from a raised arm.
        const low = clamp(-(x * sin(q.turn * RAD)) / 7);
        return [u + sway * k * k * 9, w - low * k * 9];
      };
    }
    case 'skirt': {
      // The cloth's left edge as seen goes with whichever leg is further left just now.
      const knees = ([0, 1] as const).map((i) => bones[`shin${i}`].at[0]);
      const order: Two<0 | 1> = knees[0] < knees[1] ? [0, 1] : [1, 0];
      const r = b.hip[0] * 1.5;
      const follows = hold.tight ?? 0.85;
      return (x, y) => {
        const t = clamp((b.waist - y) / (b.waist - hold.hem));
        const still = blend(move(bones.hips, x, y), move(bones.chest, x, y), smooth(b.waist - 5, b.waist + 6, y));
        const legs = order.map((i) => blend(move(bones[`thigh${i}`], x, y), move(bones[`shin${i}`], x, y), smooth(b.hip[1] - b.leg[0] + 7, b.hip[1] - b.leg[0] - 7, y)));
        const side = clamp(0.5 + (x / r) * 0.5);
        const with_ = blend(legs[0], legs[1], side);
        const [px, py] = blend(still, with_, smooth(0.06, 0.5, t) * follows);
        return [px + (f.pose.sway * 10 + f.pose.swing * 5) * t * t, py];
      };
    }
    case 'head': {
      const { at: [hx, hy], turn, yaw, nod } = f.head;
      const k = b.head / 100;
      const [dx, dy] = [-hold.depth * sin(yaw * RAD), hold.depth * sin(nod * RAD) * 0.9];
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
        return [rx + dx * cos(a) - dy * sin(a), ry + dx * sin(a) + dy * cos(a)];
      };
    }
    case 'tail': {
      const line = tailLine(f);
      return (x, y) => {
        const s = clamp(x / b.tail, 0, 0.9999) * (line.length - 1);
        const [p, q] = [line[Math.floor(s)], line[Math.ceil(s)] ?? line[line.length - 1]];
        const t = s - Math.floor(s);
        const [at, way] = [blend(p.at, q.at, t), lerp(p.way, q.way, t) * RAD];
        const past = Math.max(0, x - b.tail) + Math.min(0, x);
        return [at[0] + cos(way) * past - sin(way) * y, at[1] + sin(way) * past + cos(way) * y];
      };
    }
  }
}
