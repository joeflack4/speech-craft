/**
 * What the watercolour cat people do (CAT_POSES), each in their own way: the scout gracefully, the boat maker easily, the
 * girl with a bounce and the boy with far too much of everything. Each move sets the joints for one drawing and says where
 * the things held are, so that the hands are on them and not near them. Lengths are in blocks; `h` fits them to somebody.
 */
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import { across, euler, onto, turned, type Place, type Rig } from './paint-rig';
import type { Side } from './paint-body';
import { add, bump, clamp, lerp, run, smooth, sub, unit, type V } from './paint-shape';

const { sin, cos, abs, max, min, PI, floor, hypot } = Math;
export type Prop = CatHold | 'rod' | 'line';
/** One moment to draw. */
export interface Moment {
  pose: CatPose;
  /** Seconds in it. */
  since: number;
  /** Their own clock, faster for the lively. */
  t: number;
  /** How much they are in the middle of saying something, and how hard they are walking, 0 to 1. */
  say: number; go: number;
  /** The sine and cosine of the step. */
  step: readonly [number, number];
  /** How far a leg swings. */
  wide: number;
  holds?: CatHold;
  /** 1, or less with Less movement. */
  calm: number;
}
/** What a move leaves to the rest: the cloth, the tail, the face, and where things held are. */
export interface Shown {
  props: Partial<Record<Prop, Place & { long?: number }>>;
  /** Cloth lies flat on the ground below this height. 0: nobody is that low. */
  ground: number;
  /** The same for a seat, at this height. */
  seat?: number;
  /** Cloth goes round drawn up legs. */
  wrap?: boolean;
  /** How far a skirt lies out behind, and all round. */
  back: number; round: number;
  /** Where the tail goes from where it joins, when it lies somewhere; else it waves. */
  tail?: V[];
  lift: number; wag: number;
  lid?: number; mouth?: number; brow?: number;
  /** How much of looking about is left. */
  about: number;
  ears: number;
}
type Move = (r: Rig, m: Moment, s: Shown) => void;
type Who = 'girl' | 'woman' | 'boy' | 'man';
const BOTH = [['L', -1], ['R', 1]] as const;
const FORWARD: V = [0, 0, -1];
const UP: V = [0, 1, 0];

/** From one value to the next at set times, easing between. */
const keys = (...k: readonly (readonly [number, number])[]) => run(...k);
/** A hit and a slow fall, for something on the beat. */
const beatOf = (b: number, sharp = 3) => { const k = b - floor(b); return Math.exp(-k * sharp) * smooth(0, 0.12, k); };
const spin = ([x, y, z]: V, a: number): V => [x * cos(a) + z * sin(a), y, -x * sin(a) + z * cos(a)];

interface Kit { h: number; leg: number; waist: number; chest: number; front: number; mouth: V }
const kits = new WeakMap<Rig, Kit>();
function kitOf(r: Rig): Kit {
  let k = kits.get(r);
  if (!k) {
    const { b } = r;
    const front = b.trunk.find(([y]) => y >= b.waist)![2];
    kits.set(r, (k = { h: b.height / 1.7, leg: b.hip[1], waist: b.waist, chest: lerp(b.waist, b.shoulder[1], 0.6), front, mouth: [0, b.chin + 0.075 * b.head, -0.345 * b.head] }));
  }
  return k;
}
/** Where the hips are and how they are turned. */
function hips(r: Rig, at: V, pitch = 0, yaw = 0, roll = 0): void {
  r.bones.hips.position.set(...at);
  r.bones.hips.quaternion.copy(euler(0, yaw).multiply(euler(pitch, 0, roll)));
}
/** Bends the back: below 0 is forward. */
function spine(r: Rig, pitch: number, yaw = 0, roll = 0): void {
  r.turn('waist', pitch * 0.5, yaw * 0.45, roll * 0.5);
  r.turn('chest', pitch * 0.5, yaw * 0.55, roll * 0.5);
}
function headTo(r: Rig, pitch: number, yaw = 0, roll = 0): void {
  r.turn('neck', pitch * 0.4, yaw * 0.4, roll * 0.3);
  r.turn('head', pitch * 0.6, yaw * 0.6, roll * 0.7);
}
/** An arm that just hangs: how far ahead, out, and bent. */
function hang(r: Rig, s: Side, ahead = 0.06, out = 0.2, bent = 0.28): void {
  const k = s === 'L' ? -1 : 1;
  r.turn(`arm${s}`, ahead, 0, k * (out - 0.42));
  r.turn(`fore${s}`, bent, 0, 0);
  r.turn(`hand${s}`, 0.05);
  r.fist(s, 0.1);
}
/** Both feet on the ground, side by side or one ahead. */
function stand(r: Rig, o: { wide?: number; ahead?: number; yaw?: number; x?: number; z?: number; lift?: readonly [number, number]; toes?: number } = {}): void {
  const { b } = r;
  for (const [s, k] of BOTH) {
    const up = o.lift?.[k < 0 ? 0 : 1] ?? 0;
    const at = spin([k * (b.hip[0] + (o.wide ?? 0.02)), 0, -k * (o.ahead ?? 0)], o.yaw ?? 0);
    const toes = (o.toes ?? 0) - up * 2.2;
    r.leg(s, [at[0] + (o.x ?? 0), b.ankle + up + max(0, -sin(toes)) * b.foot * 0.55, at[2] + (o.z ?? 0)], spin([k * 0.18, 0, -1], o.yaw ?? 0), toes, 0.14 - k * (o.yaw ?? 0));
  }
}
/** Hands on either side of a basket, or under it. */
function around(r: Rig, at: V, half: V, sink = 0): void {
  for (const [s, k] of BOTH) r.lay(s, [at[0] + k * (half[0] + 0.004), at[1] - half[1] * 0.35 - sink, at[2] + half[2] * 0.1], [-k * 0.25, -0.2, -1], [-k, 0.25, 0], [k * 0.9, -1, 0.5], 0.3);
}
/** How big things are for somebody. */
export const sizeOf = (r: Rig): number => lerp(0.72, 1, clamp((r.b.height - 1.3) / 0.4));
const BASKET: V = [0.155, 0.075, 0.115];

/** What is in the hands while they stand about or walk. */
function bring(r: Rig, m: Moment, s: Shown, who: Who): void {
  const { h, waist, chest, front } = kitOf(r);
  const size = sizeOf(r);
  const [sn, cs] = m.step;
  const bob = abs(cs) * m.go * 0.02;
  if (m.holds === 'basket') {
    // He shows how high he can, she hugs it, the grown ones carry it at the waist.
    const y = { girl: chest - 0.07, woman: waist + 0.03, boy: r.b.chin - 0.08 + 0.02 * sin(m.t * 2.2), man: waist + 0.02 }[who] - bob;
    const local: V = [0, y, -(front + BASKET[2] * size + { girl: 0.035, woman: 0.07, boy: 0.1, man: 0.06 }[who])];
    const at = r.on('chest', local);
    at[0] += -sn * m.go * 0.012;
    s.props.basket = { p: at, q: euler(0.05 + bob, 0, sn * m.go * 0.05 + (who === 'boy' ? 0.09 * sin(m.t * 1.9) : 0)) };
    around(r, at, [BASKET[0] * size, BASKET[1] * size, BASKET[2] * size]);
  } else if (m.holds === 'fish') {
    const proud = who === 'boy' || who === 'girl';
    const at = r.on('chest', [0.16 * h, proud ? r.b.chin - 0.02 : waist + 0.02, -(front + (proud ? 0.2 : 0.16) * h)]);
    r.hold('R', at, [0, 0.35, -1], [-0.9, 0.25, -0.2], [0.8, -1, 0.3], 0.95);
    s.props.fish = { p: [at[0], at[1] - 0.012, at[2]], q: euler(0.1 * sin(m.t * 2.1) + sn * m.go * 0.15, 0.5, 0.12 * sin(m.t * 1.7)) };
  } else if (m.holds === 'flute') {
    const at = r.on('chest', [0.19 * h, waist - 0.05 * h, -0.17 * h]);
    const up = unit([0.1, 0.35, -1]);
    r.hold('R', at, up, [-0.9, -0.3, -0.3], [0.5, -1, 0.5], 0.9);
    s.props.flute = { p: add(at, up, 0.12 * size), q: onto(FORWARD, UP, [-up[0], -up[1], -up[2]], UP) };
  } else if (m.holds === 'broom') {
    // Over the shoulder, the brush up behind.
    const at = r.on('chest', [0.13 * h, waist + 0.08 * h, -(front + 0.1 * h)]);
    const shoulder = r.on('chest', [r.b.shoulder[0] * 0.9, r.b.shoulder[1] + 0.075 * h, 0.01]);
    const up = unit(sub(shoulder, at));
    r.hold('R', at, up, [-0.8, 0.2, -0.5], [0.8, -1, 0.1], 0.95);
    s.props.broom = { p: add(at, up, 0.42 * size), q: onto([0, -1, 0], FORWARD, up, [1, 0, 0]) };
  }
}

// ---------- sitting ----------

const SEAT = 0.5;
const sit = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const [thigh, shin] = [b.hip[1] - b.knee, b.knee - b.ankle];
  const y = SEAT + b.hip[0] * 1.08;
  // Near the edge of the seat, so that the knees are past it.
  const z = -(0.61 - thigh);
  const breath = sin(m.t * 1.6) * 0.01 * m.calm;
  const lean = { girl: 0.05, woman: -0.02, boy: 0.24, man: -0.22 }[who];
  hips(r, [0, y, z], lean * 0.3 + 0.04, 0, 0);
  spine(r, lean * 0.7 + breath, 0.05 * sin(m.t * 0.5) * m.calm, 0.02 * sin(m.t * 0.4));
  headTo(r, -lean * 0.8, 0, { girl: 0.1, woman: -0.06, boy: -0.12, man: 0.03 }[who]);
  const low = max(b.ankle, y - shin + 0.015);
  for (const [side, k] of BOTH) {
    const kick = who === 'girl' ? sin(m.t * 2.6 + k * PI / 2) * 0.11 * m.calm : who === 'boy' ? (k > 0 ? sin(m.t * 3.1) * 0.08 * m.calm : 0) : 0;
    const apart = { girl: 0.01, woman: 0, boy: 0.09, man: 0.07 }[who];
    const tucked = who === 'woman' ? k * -0.03 : 0;
    r.leg(side, [k * (b.hip[0] + apart * 0.7) + tucked, low + abs(kick) * 0.5, z - thigh + 0.02 + (who === 'woman' ? 0.03 * k : 0) - kick - (who === 'man' ? 0.05 * k : 0)], [k * apart * 2, 0.55, -1], low > b.ankle + 0.03 ? -0.3 - kick : 0);
  }
  s.back = 1.6; s.ground = 0.02; s.seat = SEAT;
  const lap = y + b.hip[0] * 0.95 + (who === 'woman' ? 0.035 : 0.012);
  if (who === 'woman') {
    r.lay('L', [0.0, lap, z - 0.19], [0.75, -0.1, -0.5], [0, -1, 0], [-1, -0.6, 0.5]);
    r.lay('R', [0.015, lap + 0.026, z - 0.2], [-0.75, -0.1, -0.5], [0, -1, 0], [1, -0.6, 0.5]);
  } else if (who === 'man') {
    for (const [side, k] of BOTH) r.lay(side, [k * 0.115, lap + 0.012, z - thigh * 0.86], [-k * 0.3, -0.45, -1], [0, -1, 0.1], [k, -0.2, 0.5], 0.3);
  } else if (who === 'girl') {
    for (const [side, k] of BOTH) r.lay(side, [k * 0.17, SEAT + 0.012, z - 0.07], [k * 0.25, -0.05, -1], [0, -1, 0], [k, 0.1, 1], 0.1);
  } else {
    r.lay('L', [-0.19, SEAT + 0.012, z + 0.2], [-0.5, 0, 0.9], [0, -1, 0], [-0.7, 0.2, 1], 0.05);
    r.lay('R', [0.1, lap + 0.01, z - thigh * 0.75], [-0.25, -0.2, -1], [0, -1, 0], [1, 0, 0.4], 0.25);
  }
  help(r, m, who);
  // It hangs down behind the seat, or lies beside them on it.
  s.tail = who === 'boy' ? [[0, 0.1, 1], [0.1, 0.3, 1], [0.3, 1, 0.4], [0.1, 1, -0.1]] : [[0.2, -0.15, 1], [0.7, -0.05, 0.9], [1, 0, 0.1], [0.9, 0.05, -0.6], [0.3, 0.3, -1]];
  s.wag = 0.6;
};
/** While they talk sitting down, one hand leaves what it was doing. */
function help(r: Rig, m: Moment, who: Who): void {
  const k = m.say * smooth(0.1, 0.8, sin(m.t * 1.3));
  if (k < 0.15) return;
  const { h } = kitOf(r);
  const was = r.place('handR').p;
  const to = r.on('chest', [0.2 * h, kitOf(r).waist + 0.13 * h, -0.3 * h]);
  to[1] += sin(m.t * 5.2) * 0.02;
  const at: V = [lerp(was[0], to[0], k), lerp(was[1], to[1], k) + sin(k * PI) * 0.03, lerp(was[2], to[2], k)];
  r.arm('R', at, [1, -1, 0.3], [0.15, 0.75, -0.65], [-0.5, who === 'boy' ? 0.2 : 0.6, 0.35]);
  r.fist('R', 0.2);
}

/** Legs crossed on the ground. */
function crossed(r: Rig): void {
  for (const [s, k] of BOTH) { r.turn(`thigh${s}`, 1.54 - (k > 0 ? 0.04 : 0), -k * 1.35, k * 0.78); r.turn(`shin${s}`, -2.1); r.turn(`foot${s}`, -0.5); }
}
/** On the knees, sitting on the heels. */
function kneel(r: Rig, z: number): void {
  for (const [s, k] of BOTH) { r.leg(s, [k * 0.055, 0.062, z + 0.06], [k * 0.12, 0, -1]); r.bones[`foot${s}`].quaternion.copy(euler(-1.45)); }
}
const ground = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const breath = sin(m.t * 1.5) * 0.012 * m.calm;
  s.ground = 0.025;
  s.wag = 0.5;
  if (who === 'woman') {
    hips(r, [0, 0.205, 0.1], 0.05);
    spine(r, 0.02 + breath, 0.05 * sin(m.t * 0.4));
    headTo(r, 0.02, 0, -0.07);
    kneel(r, 0.1);
    s.round = 0.75;
    r.lay('L', [-0.02, 0.325, -0.12], [0.7, -0.2, -0.6], [0, -1, -0.1], [-1, -0.5, 0.4]);
    r.lay('R', [0.01, 0.35, -0.13], [-0.7, -0.2, -0.6], [0, -1, -0.1], [1, -0.5, 0.4]);
    s.tail = [[0.1, -0.3, 1], [0.7, -0.1, 0.9], [1, 0, 0], [0.7, 0, -1], [-0.2, 0.1, -1]];
  } else if (who === 'man') {
    hips(r, [0, 0.12, 0.1], 0.2);
    spine(r, 0.04 + breath, 0.06, 0);
    headTo(r, -0.16, 0, 0.05);
    crossed(r);
    s.round = 0.9;
    r.lay('L', [-0.27, 0.02, 0.3], [-0.5, 0, 0.9], [0, -1, 0], [-0.6, 0.3, 1], 0.05);
    r.lay('R', [0.22, 0.215, -0.16], [-0.2, -0.5, -1], [0, -1, 0], [1, -0.2, 0.3], 0.25);
    s.tail = [[-0.2, -0.3, 1], [-0.8, 0, 0.8], [-1, 0, 0.1], [-0.8, 0.1, -0.7], [-0.4, 0.5, -0.7]];
  } else if (who === 'girl') {
    // Her knees up, and her arms round them.
    const rock = 0.05 * sin(m.t * 1.3) * m.calm;
    hips(r, [0, 0.078, 0.09], 0.02 + rock);
    spine(r, -0.3 + breath);
    headTo(r, 0.18, 0, 0.12);
    for (const [side, k] of BOTH) r.leg(side, [k * 0.045, b.ankle + 0.003, -0.15], [k * 0.05, 1, -0.5], 0.0, 0.08);
    for (const [side, k] of BOTH) r.lay(side, [k * 0.015, 0.205 + (k > 0 ? 0.028 : 0), -0.235], [-k, -0.15, -0.1], [0, 0, 1], [k, -0.1, -0.1], 0.35);
    s.tail = [[0, -0.3, 1], [-0.6, 0, 1], [-1, 0, 0.1], [-0.6, 0, -1], [0.3, 0.3, -1]];
  } else {
    hips(r, [0, 0.085, 0.13], 0.3);
    spine(r, 0.12 + breath);
    headTo(r, -0.3, 0, -0.12);
    for (const [side, k] of BOTH) { r.leg(side, [k * (0.17 + (k > 0 ? 0.03 : 0)), b.ankle * 0.9 + (k < 0 ? 0 : 0.01), -0.37 + (k < 0 ? 0.13 : 0)], [k * 0.5, 1, -0.2], 1.05 + 0.25 * sin(m.t * 2.7 + k) * m.calm, 0.35); }
    for (const [side, k] of BOTH) r.lay(side, [k * 0.17, 0.014, 0.33], [k * 0.5, 0, 0.9], [0, -1, 0], [k * 0.5, 0.3, 1], 0.05);
    s.tail = [[0.1, -0.1, 1], [0.7, 0, 0.8], [1, 0.1, 0.1], [0.6, 0.7, -0.1], [0.1, 1, 0]];
  }
  help(r, m, who);
};

const fish = (who: Who): Move => (r, m, s) => {
  const { h, waist } = kitOf(r);
  const { b } = r;
  const size = sizeOf(r);
  // Now and then something pulls: down, a start, and a pull back.
  const at = m.since % 11;
  const tug = bump(at, 7.15, 0.13) + 0.7 * bump(at, 7.55, 0.12);
  const pull = smooth(7.7, 8.05, at) * smooth(10.6, 9.9, at);
  const caught = pull * (m.holds === 'fish' ? 1 : 0);
  const over = { girl: 1.1, woman: 0.8, boy: 1.7, man: 0.7 }[who];
  s.ground = 0.025; s.wag = 0.5;
  const low = who === 'woman' ? 0.205 : who === 'man' ? 0.1 : 0.115;
  hips(r, [0, low, 0.1], (who === 'woman' ? 0.03 : 0.13) + pull * 0.16 * over);
  spine(r, (who === 'woman' ? -0.1 : -0.2) - tug * 0.12 * over + pull * 0.16 * over + sin(m.t * 1.3) * 0.01);
  headTo(r, 0.02 + tug * 0.1, 0, { girl: 0.1, woman: -0.05, boy: -0.08, man: 0.05 }[who]);
  if (who === 'woman') { kneel(r, 0.1); s.round = 0.75; } else if (who === 'man') {
    crossed(r);
    // One knee up, to lean on.
    r.leg('R', [0.13, b.ankle, -0.3], [0.25, 1, -0.5]);
    s.round = 0.8;
  } else { crossed(r); s.round = 1.1; }
  const grip = r.on('chest', [0.05 * h, waist + 0.03 * h, -0.27 * h]);
  const way = unit([0.05, 0.34 - tug * 0.3 + pull * 0.55 * over + 0.02 * sin(m.t * 1.1), -1]);
  r.hold('R', grip, way, [-0.8, -0.3, -0.2], [1, -0.8, 0.5], 0.95);
  r.hold('L', add(grip, way, 0.14 * h), way, [0.85, -0.3, -0.1], [-1, -0.8, 0.2], 0.95);
  const long = 1.15 * size;
  const q = onto(FORWARD, UP, way, UP);
  s.props.rod = { p: add(grip, way, -0.12 * size), q };
  // The far end is a little bent, more when it pulls.
  const tip = add(add(grip, way, long - 0.12 * size), unit(across([0, 1, 0], way)), 0.05 * size);
  const drop = lerp(tip[1] + 0.3, 0.42 * size, caught);
  const swing = caught * 0.22 * sin(m.t * 4);
  s.props.line = { p: tip, q: euler(0, 0, swing), long: drop };
  if (caught > 0.02) s.props.fish = { p: [tip[0] + sin(swing) * drop, tip[1] - cos(swing) * drop, tip[2]], q: euler(0.3 * sin(m.t * 9) * caught, m.t, swing) };
  s.brow = tug + pull;
  s.ears = tug * 0.4;
  s.tail = [[0, -0.3, 1], [0.6, 0, 1], [1, 0, 0.2], [0.8, 0.1 + tug, -0.5], [0.3, 0.5 + tug, -0.6]];
  if (!caught && pull < 0.1 && tug < 0.1) help(r, m, who);
};

// ---------- on their feet ----------

const stretch = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h, leg } = kitOf(r);
  const P = 5;
  const a = m.since % P;
  s.about = 0.2;
  if (who === 'boy') {
    // As a cat does it: hands far out, and everything else up.
    const down = keys([0, 0], [0.35, -0.12], [1, 1], [3.1, 1.06], [3.9, 0.1], [4.25, -0.06], [5, 0])(a);
    const k = clamp(down);
    const shake = k * sin(a * 26) * 0.008 * smooth(1.2, 2, a) * m.calm;
    hips(r, [shake, leg * (1 - 0.34 * k), lerp(0, 0.2, k)], -1.85 * down, 0, shake * 2);
    spine(r, 0.34 * k);
    headTo(r, 1.15 * k);
    stand(r, { wide: 0.05, z: 0.16 * k });
    for (const [side, j] of BOTH) if (down > 0.25) r.lay(side, [j * 0.12, lerp(0.5, 0.02, smooth(0.25, 0.95, k)), lerp(-0.25, -0.56, k)], [j * 0.1, 0, -1], [0, -1, 0], [j, 0.4, 0.3], 0); else hang(r, side, 0.1 - down, 0.25);
    s.lid = k > 0.6 ? 2 : undefined; s.ground = 0.02 * k; s.lift = 1.3 * k; s.ears = -0.6 * k;
    s.mouth = bump(a, 2.2, 0.55) > 0.5 ? 13 : undefined;
    return;
  }
  const up = keys([0, 0], [0.45, -0.25], [1.25, 1], [3.2, 1.05], [3.9, 0.1], [4.3, -0.08], [5, 0])(a);
  const k = clamp(up);
  const side = who === 'man' ? 0.28 * k : 0.2 * k * sin((a - 1.2) * 1.5);
  const tremble = k * sin(a * 31) * (who === 'girl' ? 0.006 : 0.003) * smooth(1.4, 2.2, a) * m.calm;
  const tip = who === 'man' ? 0 : k * (who === 'girl' ? 0.055 : 0.035) * h;
  hips(r, [side * 0.12 + tremble, leg + tip + min(0, up) * 0.14 * h, 0.01], 0.05 * k, 0, side * 0.3);
  spine(r, 0.22 * k + min(0, up) * 0.9, 0, side);
  headTo(r, 0.3 * k + min(0, up) * 0.5, 0, who === 'man' ? -0.1 * k : side * 0.5);
  stand(r, { wide: who === 'man' ? 0.06 : 0.01, toes: -tip * 9 });
  const top = b.shoulder[1] + (b.arm[0] + b.arm[1]) * 0.985;
  if (who === 'man') {
    // Both arms up, one hand pulling the other by its wrist, over to the side.
    if (up < 0.12) for (const [sd] of BOTH) hang(r, sd, 0.3 * -min(0, up) * 3, 0.24, 0.5);
    else {
      const wrist = r.on('chest', [lerp(0.28, 0.06, k) * h, lerp(b.waist, top, k), lerp(-0.18, -0.04, k)]);
      r.arm('R', wrist, [1, 0.1, 0.3], [0.05, 1, -0.1], [-0.2, 0, -1]);
      r.fist('R', 0.35);
      const at = add(wrist, turnedFrom(r, 'chest', [0, -1, 0]), 0.045 * h);
      const from = r.on('chest', [-0.28 * h, b.waist, -0.18]);
      const g = smooth(0.35, 0.9, k);
      const pull = turnedFrom(r, 'chest', [0, 1, 0]);
      r.hold('L', [lerp(from[0], at[0], g), lerp(from[1], at[1], g), lerp(from[2], at[2], g)], pull, turnedFrom(r, 'chest', [1, 0.35, -0.2]), [-1, 0.1, 0.3], 0.2 + 0.65 * g);
    }
  } else for (const [sd, j] of BOTH) {
    if (up < 0.12) { hang(r, sd, 0.3 * -min(0, up) * 3, 0.24, 0.5); continue; }
    const wrist = r.on('chest', [j * lerp(0.26, who === 'girl' ? 0.19 : 0.05, k) * h, lerp(b.waist, top, k), lerp(-0.18, -0.03, k)]);
    // The woman locks her fingers and turns the palms to the sky; the girl opens her hands as far as they go.
    if (who === 'woman') r.arm(sd, wrist, [j, 0.2, 0.15], [-j, 0.25 + 0.2 * (1 - k), 0], [0, 1, 0]); else r.arm(sd, wrist, [j, 0, 0.2], [j * 0.35, 1, 0.1], [0, 0.1, -1]);
    r.fist(sd, who === 'woman' ? 0.3 : 0);
  }
  s.lid = k > 0.75 ? 2 : k > 0.5 ? 1 : undefined;
  s.lift = 0.8 * k; s.ears = -0.35 * k; s.wag = 1 + k * 0.3;
};

const yawn = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h, leg, mouth } = kitOf(r);
  const P = 3.6;
  const a = m.since % P;
  const over = { girl: 1, woman: 0.75, boy: 1.6, man: 1.1 }[who];
  const open = keys([0, 0], [0.5, 0.12], [1.15, 1], [1.9, 1], [2.35, 0.15], [3, 0])(a);
  const arm = keys([0, 0], [0.15, -0.06], [0.75, 1], [2.4, 1], [2.95, 0])(a);
  const shake = bump(a, 2.75, 0.22) * sin(a * 34) * 0.07 * over * m.calm;
  hips(r, [0.02, leg - 0.006 * open, 0.01], 0, 0, 0.02);
  spine(r, 0.1 * open * over - 0.05 * bump(a, 2.6, 0.3), 0, -0.03);
  headTo(r, 0.24 * open * over - 0.1 * bump(a, 2.6, 0.3), shake, 0.1 * open);
  stand(r, { wide: 0.02, ahead: 0.02 });
  const k = clamp(arm);
  // The back of the fingers, held just off the lips.
  const at = add(r.on('head', mouth), turnedFrom(r, 'head', [0, -0.012, -0.03 - 0.012 * open]));
  const rest = r.on('chest', [0.24 * h, b.waist - 0.16 * h, -0.05]);
  const wristUp = add(at, [0.78, -0.55, -0.12], b.arm[2] * 0.62);
  r.arm('R', [lerp(rest[0], wristUp[0], k), lerp(rest[1], wristUp[1], k), lerp(rest[2], wristUp[2], k) - sin(k * PI) * 0.12 * h], [0.9, -1, -0.1 * k + 0.3], unit([lerp(0.1, -0.82, k), lerp(-1, 0.55, k), 0.02]), [lerp(-1, 0.05, k), 0.1 * k, lerp(0, 1, k)]);
  r.fist('R', 0.16);
  const wide = clamp(open * (who === 'boy' ? 1.2 : who === 'girl' ? 0.8 : who === 'man' ? 0.5 : 0));
  if (wide > 0.15) { const to = r.on('chest', [-(0.2 + 0.24 * wide) * h, b.shoulder[1] + (0.22 * wide - 0.12) * h, 0.04]); r.arm('L', to, [-1, -0.3, 0.4], [-0.5, 1, 0.1], [0.2, 0, -1]); r.fist('L', who === 'boy' ? 0.7 : 0.35); } else hang(r, 'L', 0.06, 0.22);
  s.mouth = open > 0.55 ? 13 : open > 0.3 ? 10 : open > 0.1 ? 9 : undefined;
  s.lid = open > 0.5 || a > 2.5 && a < 2.9 ? 2 : open > 0.15 ? 1 : undefined;
  s.brow = open * 1.6; s.ears = -0.5 * open * over; s.lift = 0.5 * open; s.about = 0.25;
};
/** A direction on somebody, as they were drawn, now that `bone` has turned. */
const turnedFrom = (r: Rig, bone: string, a: V): V => turned(r.place(bone).q, a);

const reach = (who: Who): Move => (r, m, s) => {
  const { h, leg } = kitOf(r);
  const { b } = r;
  const size = sizeOf(r);
  // Up a little, down, a hand closes, and up again past where they stop.
  const d = keys([0, 0], [0.13, -0.14], [0.5, 1], [0.68, 1.02], [0.98, 0.0], [1.08, -0.07], [1.2, 0])(m.since);
  const k = clamp(d);
  const deep = { girl: 1.05, woman: 1, boy: 1.05, man: 1 }[who];
  // He bends from the hips with straight legs; the rest go down on their knees a little.
  const y = leg * (1 - (who === 'boy' ? 0.3 : 0.5) * k * deep) - min(0, d) * 0.1 * h;
  hips(r, [0, y, 0.15 * h * k], (who === 'boy' ? -1.05 : -0.55) * d);
  spine(r, (who === 'boy' ? -0.5 : -0.62) * d, 0, 0);
  headTo(r, 0.45 * k);
  stand(r, { wide: 0.05, ahead: who === 'woman' ? 0.07 * k : 0.02, toes: who === 'boy' ? 0 : -0.25 * k });
  s.ground = 0.02 * k; s.lift = k * 0.9; s.about = 0.2;
  if (m.holds === 'basket') {
    const half: V = [BASKET[0] * size, BASKET[1] * size, BASKET[2] * size];
    const up = r.on('chest', [0, b.waist + 0.03 * h, -(0.26 * h)]);
    const g = smooth(0.1, 0.95, k);
    const at: V = [0, lerp(up[1], half[1] + 0.005, g), lerp(up[2], -0.34 * h, g)];
    s.props.basket = { p: at, q: euler(0) };
    around(r, at, half);
    return;
  }
  const g = smooth(0.08, 0.95, k);
  const rest = r.on('chest', [0.22 * h, b.waist - 0.12 * h, -0.1]);
  const at: V = [lerp(rest[0], 0.06, g), lerp(rest[1], 0.1 * h, g), lerp(rest[2], -0.33 * h, g)];
  const holds = m.holds && m.holds !== 'broom';
  r.hold('R', at, [0, 0.1, -1], [lerp(0, -0.35, g), -1, -0.2], [0.8, 0.1, 0.9], holds ? 0.9 : m.since > 0.55 ? 0.85 : 0.1);
  if (m.holds === 'fish') s.props.fish = { p: [at[0], at[1] - 0.01, at[2]], q: euler(0, 0.5) };
  if (m.holds === 'flute') s.props.flute = { p: add(at, [0, 0, -1], 0.1), q: euler(0, PI) };
  if (k > 0.15) r.lay('L', r.on('thighL', [-b.hip[0] - 0.01, lerp(b.hip[1], b.knee, 0.72), -b.hip[0] * 1.15]), [0.3, -0.8, -0.5], [0.1, -0.3, 1], [-1, 0.2, 0.6], 0.25); else hang(r, 'L', 0.06 - d, 0.22);
};

const flute = (who: Who): Move => (r, m, s) => {
  const { h, leg, mouth } = kitOf(r);
  const size = sizeOf(r);
  const b = m.since * 2;
  const sway = sin(b * PI / 2) * m.calm;
  const big = { girl: 1.3, woman: 0.9, boy: 1.8, man: 0.7 }[who];
  const bounce = who === 'girl' || who === 'boy' ? abs(sin(b * PI / 2)) * 0.018 * m.calm : 0;
  hips(r, [sway * 0.022 * big, leg - 0.008 * h + bounce - 0.01, 0], 0, sway * 0.06 * big, -sway * 0.03 * big);
  // The boy bends right back for the high notes.
  const high = who === 'boy' ? smooth(0.55, 0.95, sin(b * PI / 8)) * 0.32 * m.calm : 0;
  spine(r, high + 0.03, sway * 0.07 * big, sway * 0.06 * big);
  headTo(r, 0.02 + high * 0.3, sway * 0.05, -sway * 0.06 * big);
  // A foot keeps time.
  const tap = (0.5 + 0.5 * sin(b * PI * 2)) * 0.03 * m.calm;
  stand(r, { wide: 0.02, ahead: 0.03 });
  const foot = r.bones.footR.rotation;
  foot.x += tap * 7;
  const talk = smooth(0.2, 0.7, m.say);
  const lips = add(r.on('head', mouth), turnedFrom(r, 'head', [0, -0.07 * talk * h, -0.004 - 0.07 * talk * h]));
  const way = unit(turnedFrom(r, 'head', [0, -0.72 - 0.3 * talk, -0.72]));
  const up: V = [-way[0], -way[1], -way[2]];
  for (const [side, k] of BOTH) {
    const at = add(lips, way, (k < 0 ? 0.125 : 0.225) * size);
    r.hold(side, at, up, [-k, 0.05, -0.35], [k * 0.7, -1, 0.1], 0.66 + 0.1 * sin(m.since * 13 + k));
  }
  s.props.flute = { p: lips, q: onto(FORWARD, UP, way, UP) };
  s.lid = talk > 0.3 ? undefined : sin(m.since * 0.9) > -0.3 ? 2 : 1;
  s.brow = 0.5 + 0.5 * sway; s.about = 0.15; s.wag = 1.3;
  if (talk < 0.3) s.mouth = 8;
};

const sweep = (who: Who): Move => (r, m, s) => {
  const { h, leg, chest } = kitOf(r);
  const size = sizeOf(r);
  const [T, much] = ({ girl: [0.95, 1], woman: [1.45, 1], boy: [0.8, 1.55], man: [1.7, 0.85] } as const)[who];
  const p = (m.since / T) % 1;
  // A slow draw back and a quick push.
  const w = p < 0.58 ? lerp(-1, 1, smooth(0, 0.58, p)) : lerp(1, -1, smooth(0.58, 1, p));
  const lifted = p > 0.58 ? sin(((p - 0.58) / 0.42) * PI) * 0.05 * much : 0;
  const x = -w * 0.2 * much * h;
  hips(r, [-x * 0.14, leg - 0.035 * h, 0.03], -0.08, x * 0.5, 0);
  spine(r, -0.2, x * 0.9, -x * 0.25);
  headTo(r, 0.04, -x * 0.4 - 0.05);
  stand(r, { wide: 0.05, ahead: 0.08 * h });
  const low: V = [x + 0.06 * h, 0.03 + lifted, -0.44 * h];
  const shoulder = r.on('chest', [0.0, chest, -0.25 * h]);
  const top: V = [shoulder[0] - x * 0.35 - 0.03, shoulder[1] + 0.13 * h, shoulder[2] + 0.02];
  const up = unit(sub(top, low));
  const long = 1.2 * size;
  const middle = add(low, up, long * 0.5);
  s.props.broom = { p: middle, q: onto([0, 1, 0], FORWARD, up, [0.3, 0, -1]) };
  const d = hypot(...sub(top, low));
  r.hold('L', add(low, up, min(d, long * 0.9)), up, [0.8, -0.1, -0.6], [-1, -0.2, 0.3], 0.95);
  r.hold('R', add(low, up, min(d, long * 0.9) - 0.27 * h), up, [-0.8, -0.1, -0.6], [1, -0.8, 0.3], 0.95);
  s.about = 0.3; s.wag = 1.1;
};

const carry = (who: Who): Move => (r, m, s) => {
  walk(r, m, { girl: 1.15, woman: 0.9, boy: 1.2, man: 1 }[who], m.holds === 'basket' ? 0.05 : 0);
  for (const [side] of BOTH) hang(r, side, 0.05, 0.22);
  const k = m.step[0] * m.go * m.wide;
  if (m.holds !== 'basket') { r.turn('armL', k * 0.8, 0, 0.2); r.turn('foreL', 0.35); if (!m.holds) r.turn('armR', -k * 0.8, 0, -0.2); }
  bring(r, m, s, who);
};
/** The legs of a walk, or of standing. */
function walk(r: Rig, m: Moment, bounce: number, back = 0): void {
  const { leg } = kitOf(r);
  const [s, c] = m.step;
  const w = m.wide;
  const rest = 1 - m.go;
  hips(r, [sin(m.t * 0.6) * 0.008 * rest, leg + (abs(c) - 0.6) * w * 0.07 * bounce - 0.004, 0], 0, s * w * 0.14, -c * 0.02 * m.go);
  spine(r, back - 0.03 * m.go + sin(m.t * 1.7) * 0.01, -s * w * 0.1);
  headTo(r, -back * 0.5, 0, 0);
  for (const [side, k] of BOTH) {
    const [swing, coming] = [s * k, max(0, c * k)];
    const thigh = swing * w + coming * w * 0.4;
    const knee = coming * w * 1.5 + w * 0.1;
    r.turn(`thigh${side}`, thigh, 0, k * 0.02);
    r.turn(`shin${side}`, -knee);
    r.turn(`foot${side}`, -thigh * 0.75 + knee * 0.75);
  }
}

// ---------- dancing ----------

const dance = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h, leg } = kitOf(r);
  const T = { girl: 0.42, woman: 0.62, boy: 0.4, man: 0.56 }[who];
  const beat = m.since / T;
  const c = m.calm;
  const at = beat % 8;
  s.about = 0.1; s.wag = 1.8; s.lift = 0.5;
  const arm = (side: Side, x: number, y: number, z: number, elbow: V, fingers: V, palm: V, curl = 0.1, bone = 'chest') => { const k = side === 'L' ? -1 : 1; r.arm(side, r.on(bone, [k * x * h, b.shoulder[1] + y * h, z * h]), elbow, fingers, palm); r.fist(side, curl); };
  if (who === 'woman') {
    // Two slow bars swaying, then once right round on her toes, with the skirt flying.
    const round = smooth(4.6, 7.4, at);
    const ready = bump(at, 4.35, 0.35);
    const turning = smooth(4.5, 5, at) * smooth(7.9, 7.2, at);
    const yaw = -round * PI * 2 + ready * 0.4;
    const sway = sin((beat * PI) / 2) * (1 - turning) * c;
    const tip = turning * 0.05 * h;
    hips(r, [sway * 0.05, leg + tip - 0.03 * h * ready - 0.01 * abs(cos((beat * PI) / 2)), 0], 0, yaw + sway * 0.16, -sway * 0.05);
    spine(r, 0.08 * turning - 0.08 * ready, sway * 0.18 + ready * 0.25, sway * 0.16);
    headTo(r, 0.06, sway * -0.2 + turning * -0.25, -sway * 0.12);
    const step = at < 4.5 ? sway : 0;
    stand(r, { wide: 0.02, yaw, toes: -tip * 9, lift: [max(0, step) * 0.05, max(0, -step) * 0.05], ahead: turning * 0.03 });
    for (const [side, k] of BOTH) {
      // One arm follows the other up and over.
      const u = clamp(0.5 + 0.5 * sin((beat * PI) / 2 * k - 0.5 * k)) * (1 - turning) + turning * (k > 0 ? 1 : 0.55);
      const d: V = [k * (1 - u * 0.6), lerp(-0.25, 0.9, u), -0.3];
      arm(side, lerp(0.42, 0.24, u), lerp(-0.16, 0.34, u), lerp(-0.16, -0.05, u), [k, lerp(-0.5, 0.1, u), 0.3], turnedFrom(r, 'chest', d), turnedFrom(r, 'chest', [-k * 0.5, -0.4, -0.3]));
    }
    s.lid = turning > 0.3 || sway > 0.8 ? 2 : undefined;
    return;
  }
  if (who === 'man') {
    // Two steps to each side with a tap, and a clap between.
    const side = sin((beat * PI) / 2);
    const dip = beatOf(beat);
    hips(r, [side * 0.1 * c, leg - 0.03 * h - dip * 0.034 * h, 0], 0, side * 0.3, -side * 0.06);
    spine(r, -0.04 - dip * 0.03, side * 0.05, side * 0.1);
    headTo(r, -0.05 * dip, -side * 0.1, side * 0.08);
    const up = abs(side) > 0.55 ? (abs(side) - 0.55) * 0.3 : 0;
    stand(r, { wide: 0.05, lift: [side > 0 ? up : 0, side < 0 ? up : 0], x: side * 0.02 });
    const clap = 0.5 - 0.5 * cos(beat * PI * 2 + PI);
    const wide = lerp(0.012, 0.2, clap);
    for (const [sd, k] of BOTH) { const p = r.on('chest', [k * wide * h, b.waist + 0.17 * h + side * k * 0.02, -0.31 * h]); r.lay(sd, p, [-k * 0.15, 0.55, -0.8], [-k, 0, 0], [k, -0.8, 0.3], 0.12); }
    s.lid = dip > 0.6 && floor(beat) % 4 === 0 ? 2 : undefined;
    return;
  }
  if (who === 'girl') {
    // Skips from foot to foot, and every second bar hops right round.
    const hop = abs(sin(beat * PI)) ** 0.8;
    const foot = floor(beat) % 2 ? 1 : -1;
    const round = smooth(6, 7.8, at);
    const spinning = at > 6 && at < 7.8;
    const yaw = round * PI * 2;
    hips(r, [foot * -0.03 * hop, leg + hop * 0.065 * c - (1 - hop) * 0.045, 0], 0, yaw + foot * 0.12 * hop, foot * 0.06 * hop);
    spine(r, 0.03 - (1 - hop) * 0.08, 0, -foot * 0.13 * hop);
    headTo(r, 0.05, 0, foot * 0.2 * hop);
    for (const [side, k] of BOTH) {
      const free = k === foot ? 1 : 0;
      const p = spin([k * (b.hip[0] + 0.02 + free * hop * 0.1), 0, free * hop * 0.12], yaw);
      r.leg(side, [p[0], b.ankle + hop * 0.065 * c + free * hop * 0.09, p[2]], spin([k * 0.4, 0, -1], yaw), -0.35 * hop - free * hop * 0.5, 0.14 - k * yaw);
      const wave = sin(beat * PI + (k > 0 ? 0 : 1.1));
      arm(side, 0.3 + 0.06 * wave, 0.25 + 0.07 * wave, -0.1, [k, -0.6, 0.3], turnedFrom(r, 'chest', [k * 0.4 + 0.45 * wave, 1, -0.1]), turnedFrom(r, 'chest', [0, 0.1, -1]), 0.05);
    }
    s.lid = spinning ? 2 : undefined; s.mouth = at > 5.8 ? 10 : undefined;
    return;
  }
  // The boy: stamps, punches the air, kicks, and then jumps with everything out.
  const k4 = beat % 4;
  const jump = k4 > 2.9 ? sin(clamp((k4 - 2.9) / 1.05) * PI) : 0;
  const ready = bump(k4, 2.72, 0.2);
  const foot = floor(beat) % 2 ? 1 : -1;
  const hit = beatOf(beat, 4);
  const kick = jump > 0 ? 0 : sin((beat % 1) * PI);
  hips(r, [foot * -0.045 * kick, leg - 0.05 - hit * 0.035 - ready * 0.1 + jump * 0.24 * c, 0.02], 0.1 * kick - 0.25 * ready, foot * 0.32 * kick, foot * 0.05 * kick);
  spine(r, 0.16 * kick - 0.25 * ready + 0.2 * jump, foot * -0.3 * kick, 0);
  headTo(r, -0.3 * hit + 0.25 * jump, 0, foot * 0.22 * kick);
  for (const [side, k] of BOTH) {
    const free = k === foot ? kick : 0;
    const lift = jump * 0.24 * c;
    r.leg(side, [k * (b.hip[0] + 0.035 + jump * 0.17), b.ankle + lift + free * 0.2 + jump * 0.09, -free * 0.3 + jump * 0.05], [k * (0.4 + jump), 0.2, -1], free * 0.6 - jump * 0.5, 0.2 + jump * 0.3);
    const punch = k !== foot ? kick : 0;
    const u = max(punch, jump);
    arm(side, lerp(0.3, jump > 0 ? 0.4 : 0.15, u), lerp(-0.18, 0.36, u), lerp(-0.14, -0.08, u), [k, lerp(-1, 0, u), 0.5], turnedFrom(r, 'chest', jump > 0 ? [k * 0.8, 1, 0] : [0, 1, -0.3 * (1 - u)]), turnedFrom(r, 'chest', [jump > 0 ? 0 : -k, 0, jump > 0 ? -1 : -0.3]), jump > 0 ? 0 : 0.9);
  }
  s.mouth = jump > 0.2 ? 11 : ready > 0.4 ? 9 : hit > 0.5 ? 10 : undefined; s.lid = ready > 0.4 ? 2 : undefined; s.brow = 1;
};

// ---------- as cats ----------

/** On hands and feet, close to the ground, looking ahead. */
function creep(r: Rig, o: { y: number; z: number; pitch: number; yaw?: number; x?: number }): void {
  hips(r, [o.x ?? 0, o.y, o.z], o.pitch, o.yaw ?? 0);
  spine(r, 0.12);
  headTo(r, -o.pitch * 0.82 - 0.1);
}
const stalk = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h, leg } = kitOf(r);
  const low = { girl: 0.47, woman: 0.45, boy: 0.37, man: 0.5 }[who];
  const into = smooth(0, 0.35, m.since);
  const [sn, cs] = m.step;
  const still = 1 - m.go;
  // Before the leap, a wiggle at the back.
  const ready = still * smooth(0.55, 0.9, sin(m.since * 0.9)) * m.calm;
  const wiggle = sin(m.since * 17) * ready * (who === 'boy' ? 0.2 : 0.1);
  const y = leg * lerp(0.95, low, into) + abs(sn) * m.go * 0.008;
  creep(r, { y, z: 0.17 * h * into, pitch: lerp(-0.2, -1.2, into), yaw: sn * 0.1 * m.go + wiggle, x: wiggle * 0.12 });
  for (const [side, k] of BOTH) {
    const go = sn * k * m.go;
    const up = max(0, cs * k) * m.go;
    r.leg(side, [k * (b.hip[0] + 0.07 * h), b.ankle + 0.035 + up * 0.05, 0.2 * h - go * 0.13 * h], [k * 0.9, 0.35, -1], -0.45, 0.35);
    const shoulder = r.place(`arm${side}`).p;
    r.lay(side, [shoulder[0] + k * 0.015, 0.016 + max(0, -cs * k) * m.go * 0.07, shoulder[2] - 0.1 * h + go * 0.15 * h], [k * 0.12, 0, -1], [0, -1, 0], [k, 0.25, 0.9], max(0, -cs * k) * m.go * 0.5);
  }
  s.ground = 0.02; s.about = 0.15; s.ears = -0.25; s.brow = -0.4; s.wag = 0.4;
  const flick = 0.35 * sin(m.t * 3.4) * (0.4 + ready);
  s.tail = [[0, -0.1, 1], [0, -0.12, 1], [flick * 0.4, 0.05, 1], [flick, 0.35, 0.8], [flick * 1.6, 0.9, 0.3]];
};
const pounce = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h, leg } = kitOf(r);
  const a = m.since;
  const over = { girl: 1.1, woman: 1, boy: 1.45, man: 0.8 }[who];
  const y = keys([0, 0.45], [0.2, 0.34], [0.34, 0.8 + 0.1 * over], [0.44, 0.84 + 0.22 * over], [0.6, 0.44], [0.68, 0.36], [0.8, 0.43])(a) * leg;
  const z = keys([0, 0.17], [0.2, 0.25], [0.44, 0.02], [0.6, 0.06], [0.8, 0.14])(a) * h;
  const pitch = keys([0, -1.2], [0.2, -1.05], [0.32, -0.45], [0.46, -1.25], [0.6, -1.55], [0.8, -1.25])(a);
  const fly = smooth(0.24, 0.36, a) * smooth(0.6, 0.5, a);
  const wiggle = sin(a * 32) * 0.1 * smooth(0.24, 0.12, a) * m.calm;
  creep(r, { y, z, pitch, yaw: wiggle });
  spine(r, lerp(0.05, 0.3, fly) - 0.3 * bump(a, 0.64, 0.08));
  const hand = smooth(0.26, 0.4, a);
  const landed = smooth(0.46, 0.58, a);
  for (const [side, k] of BOTH) {
    // The feet push, trail behind, and come down after the hands.
    const down: V = [k * (b.hip[0] + 0.07 * h), b.ankle + 0.03, lerp(0.22, 0.17, landed) * h];
    const behind: V = [k * 0.08 * h, y - 0.33 * h, z + 0.48 * h];
    r.leg(side, [lerp(down[0], behind[0], fly), lerp(down[1], max(b.ankle, behind[1]), fly), lerp(down[2], behind[2], fly)], [k * lerp(0.9, 0.2, fly), 0.2, -1], lerp(-0.45, -1.25, fly), 0.3);
    const sh = r.place(`arm${side}`).p;
    const back: V = [sh[0] + k * 0.03, max(0.05, sh[1] - 0.4 * h), sh[2] + 0.06 * h];
    const out: V = [sh[0] * 0.75, sh[1] - 0.02 * h, sh[2] - 0.42 * h];
    const caught: V = [k * 0.05 * h, 0.03, -0.36 * h];
    const to = (i: 0 | 1 | 2) => lerp(lerp(back[i], out[i], hand), caught[i], landed);
    r.lay(side, [to(0), to(1), to(2)], [-k * 0.25 * landed, 0.25 * fly * (1 - landed), -1], [-k * 0.35 * landed, -1, -0.5 * fly], [k, 0.35, 0.5], lerp(0.05, 0.45, landed));
  }
  s.ground = 0.02 * (1 - fly); s.about = 0; s.brow = 1; s.ears = -0.5 * fly;
  s.mouth = fly > 0.3 ? 10 : undefined;
  s.tail = [[0, lerp(-0.1, 0.25, fly), 1], [0, lerp(0, 0.5, fly), 1], [0, lerp(0.2, 0.1, fly), 1], [0, lerp(0.8, -0.3, fly), 0.8]];
};

const nap = (who: Who): Move => (r, m, s) => {
  const { b } = r;
  const { h } = kitOf(r);
  const breath = sin(m.since * 1.25);
  const wide = b.trunk[1][1];
  // On one side, bent into a ring: the nose to the knees and the tail round to meet it.
  hips(r, [0.2 * h, wide * 0.93, 0.14 * h], 0, 0.5, 1.5);
  spine(r, -1.15 + breath * 0.012, 0, -0.04);
  r.turn('neck', -0.12, 0, -0.05);
  r.turn('head', -0.14 - 0.012 * breath, -0.55, -0.1);
  r.bones.chest.scale.set(1 + breath * 0.012, 1, 1 + breath * 0.02);
  for (const [side, k] of BOTH) { r.turn(`thigh${side}`, k > 0 ? 2.0 : 2.15, 0, k > 0 ? -0.08 : 0.02); r.turn(`shin${side}`, k > 0 ? -2.15 : -2.3); r.turn(`foot${side}`, -0.45); }
  // One hand under the cheek, and the other before the face.
  const cheek = r.on('head', [-0.05, b.chin + 0.12 * b.head, -0.4 * b.head]);
  r.lay('L', [cheek[0] + 0.01, 0.02, cheek[2] - 0.02], turnedFrom(r, 'head', [-0.2, 1, -0.3]), [0, 1, 0], [0.5, 0, -1], 0.2);
  r.lay('R', [cheek[0] + 0.06 * h, 0.05 + (who === 'boy' ? 0.02 : 0), cheek[2] - 0.05 * h], turnedFrom(r, 'head', [-0.3, 1, -0.2]), [0, -1, 0], [0.6, 0.4, -0.8], 0.35);
  s.ground = 0.03; s.lid = 2; s.mouth = who === 'boy' && breath > 0.3 ? 9 : 8; s.about = 0; s.wag = 0.12; s.ears = -0.15 + bump(m.since % 7, 5, 0.12) * 0.5;
  s.wrap = true;
  s.tail = [[1, -0.25, 0.3], [1, -0.1, -0.5], [0.5, 0, -1], [-0.35, 0, -1], [-1, 0, -0.45], [-1, 0.06, 0.25]];
};

const OWN = (who: Who): Record<CatPose, Move> => ({
  stand: carry(who), walk: carry(who), carry: carry(who), sit: sit(who), ground: ground(who), stretch: stretch(who), yawn: yawn(who), dance: dance(who), reach: reach(who), nap: nap(who), fish: fish(who), flute: flute(who), stalk: stalk(who), pounce: pounce(who), sweep: sweep(who),
});
export const MOVES: Record<CatId, Record<CatPose, Move>> = { 'cat-girl': OWN('girl'), 'cat-woman': OWN('woman'), 'cat-boy': OWN('boy'), 'cat-man': OWN('man') };
export const nothing = (): Shown => ({ props: {}, ground: 0, back: 0, round: 0, lift: 0, wag: 1, about: 1, ears: 0 });
