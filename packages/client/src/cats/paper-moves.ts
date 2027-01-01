/**
 * How the paper people move. Each move is a pose at a time: a function that changes the pose they would stand in. It
 * gives places for hands and feet, and the puppet finds elbows and knees. Everybody has a way of their own: the girl
 * bounces, the woman flows, the boy overdoes it, the man takes it easy.
 */
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import { before, type Build, type Pose, type V3 } from './paper-body';
import type { EyeSet, MouthSet } from './paper-face';
import { clamp, lerp, smooth } from './paper-pen';

const { sin, cos, max, abs, PI } = Math;

export interface Scene {
  b: Build; id: CatId;
  /** Their own clock, seconds in this pose, and how fast they go. */
  t: number; since: number; speed: number;
  /** Steps taken, as an angle, and how long they are, 0 to 1. */
  phase: number; wide: number;
  /** How much they are in the middle of saying something, and how far each hand is up to make a point. */
  say: number; points: [number, number];
  holds?: CatHold; calm: boolean;
}
/** What a move asks of the face, where it has a say in that. */
export interface Look { eyes?: EyeSet; mouth?: MouthSet }
type Move = (q: Pose, s: Scene) => Look | void;

const SIDES = [[0, -1], [1, 1]] as const;
/** Up and down again: from `a` to `b`, held till `c`, over at `d`. */
const hill = (a: number, b: number, c: number, d: number, t: number) => smooth(a, b, t) * (1 - smooth(c, d, t));
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** A length of a grown woman's, in theirs. */
const unit = (b: Build) => (b.arm[0] + b.arm[1]) / 49;

/** Hands that rest somewhere, but leave it to make a point. */
function rest(q: Pose, s: Scene, i: 0 | 1, to: V3, pole?: V3, hand: 'rest' | 'open' | 'hold' = 'rest'): void {
  const u = unit(s.b);
  const side = i ? 1 : -1;
  const k = s.points[i];
  const up = s.b.shoulder[1] + q.hips.up;
  const point: V3 = [side * 27 * u, up - 8 * u + sin(s.t * 5.1) * 2.5 * u, 22 * u + q.chest.lean * 0.3];
  q.arms[i] = { ...q.arms[i], to: mix(to, point, k), pole: pole && k < 0.5 ? pole : undefined, hand: k > 0.45 ? 'open' : hand };
}
const feet = (q: Pose, i: 0 | 1, to: V3, pole?: V3, toe = 0) => { q.legs[i] = { ...q.legs[i], to, pole, toe }; };
/** Both feet where they stand, whatever the hips do. */
const planted = (q: Pose, { b }: Scene, out = 1.1, ahead = 0) => { for (const [i, s] of SIDES) feet(q, i, [s * b.hip[0] * out, b.ankle, i ? ahead : -ahead]); };

/** Something is held out in both hands. */
function carrying(q: Pose, s: Scene, holds: CatHold, at?: V3): void {
  const { b } = s;
  const u = unit(b);
  const mid: V3 = at ?? [0, b.waist + q.hips.up + 1 + (s.wide ? abs(sin(s.phase)) * 1.5 : sin(s.t * 1.9) * 0.3), 25 * u + q.chest.lean * 0.5];
  if (holds === 'basket') {
    q.props = [{ kind: 'basket', at: [mid[0], mid[1] + 1, mid[2]], way: [0, -1, 0] }];
    for (const [i, x] of SIDES) q.arms[i] = { ...q.arms[i], to: [mid[0] + x * 16.4, mid[1] + 9.6, mid[2] - 1], hand: 'hold', pole: [x, -0.8, -0.5] };
  } else if (holds === 'fish') {
    // Across both hands, as something to be shown.
    q.props = [{ kind: 'fish', at: [mid[0] - 21, mid[1] + 8, mid[2] + 3], way: [1, -0.06 + sin(s.t * 3) * 0.02, 0] }];
    for (const [i, x] of SIDES) q.arms[i] = { ...q.arms[i], to: [mid[0] + x * 12 - 2, mid[1] + 12, mid[2]], hand: 'hold', pole: [x, -0.8, -0.5] };
  } else if (holds === 'broom') {
    // Stood on its end beside them.
    const x = -(b.shoulder[0] + 13 * u);
    q.props = [{ kind: 'broom', at: [x, 126, 10 * u], way: [0, -1, 0] }];
    q.arms[0] = { ...q.arms[0], to: [x, b.waist + 9 * u + 9, 9 * u], hand: 'hold', pole: [-1, -0.5, -0.6] };
  } else {
    q.props = [{ kind: 'flute', at: [-(b.shoulder[0] + 8 * u), b.hip[1] + 14 * u, 6 * u], way: [0.12, -1, 0.3] }];
    q.arms[0] = { ...q.arms[0], to: [-(b.shoulder[0] + 7.4 * u), b.hip[1] + 11 * u, 5 * u], hand: 'hold' };
  }
}

/** Sitting on the ground: each has a way of their own. Gives the height of the lap. */
function onGround(q: Pose, s: Scene): void {
  const { b, id } = s;
  q.hips.roll = q.chest.roll = 0;
  q.tail.from = 20; q.tail.curl = -40 + sin(s.t * 0.9) * 26;
  const low = (h: number, ahead: number) => { q.hips.up = h - b.hip[1]; q.hips.ahead = ahead; };
  if (id === 'cat-woman') {
    // On her heels, skirt spread round her.
    low(21, -8);
    for (const [i, x] of SIDES) feet(q, i, [x * 7, 14, -28], [x * 0.06, -0.1, 1], -48);
    rest(q, s, 0, [-5, 37, 23], [-1, 0, -0.3]);
    rest(q, s, 1, [6, 36, 22], [1, 0, -0.3]);
  } else if (id === 'cat-girl') {
    // Arms round her knees, rocking.
    const rock = s.calm ? 0 : sin(s.t * 1.6) * 3;
    low(9, -12);
    q.hips.lean = -4 + rock; q.chest.lean = 14;
    for (const [i, x] of SIDES) feet(q, i, [x * 5, b.ankle + max(0, -rock) * 0.5, 17], [x * 0.22, 1, 0.3], max(0, -rock) * 3);
    rest(q, s, 0, [-3, 24, 17], [-1, -0.2, 0]);
    rest(q, s, 1, [5, 27, 16], [1, -0.2, 0]);
  } else if (id === 'cat-boy') {
    // Leaning back on his hands, legs out, toes wagging.
    low(9, -14);
    q.hips.lean = -14; q.chest.lean = -6; q.head.nod += 8;
    for (const [i, x] of SIDES) feet(q, i, [x * 14, b.ankle, 36], [x * 0.3, 1, 0], 52 + sin(s.t * 3 + i * 1.3) * 16);
    for (const [i, x] of SIDES) rest(q, s, i, [x * 21, 7, -27], [x * 0.3, 0.2, -1], 'open');
  } else {
    // Cross-legged.
    low(12, -8);
    q.chest.lean = 5;
    feet(q, 0, [13, 10, 15], [-1, 0.4, 0.5], 8);
    feet(q, 1, [-13, 10, 21], [1, 0.4, 0.5], 8);
    rest(q, s, 0, [-25, 27, 17], [-1, -0.3, -0.5]);
    rest(q, s, 1, [25, 27, 17], [1, -0.3, -0.5]);
  }
}

// ---------- dances ----------

const DANCES: Record<CatId, Move> = {
  // Hops from foot to foot, arms and bunches flying.
  'cat-girl'(q, { b, since }) {
    const ph = since * 2 * PI * 1.35;
    const u = unit(b);
    const beat = sin(ph);
    const hop = abs(sin(ph));
    q.hips.up = -4 + hop * 11;
    q.hips.roll = beat * 7; q.chest.roll = -beat * 10; q.head.roll = beat * 11; q.head.nod = (1 - hop) * 8 - 5;
    for (const [i, x] of SIDES) {
      const mine = max(0, x * beat);
      feet(q, i, [x * (5 + mine * 9), b.ankle + max(0, hop * 11 - 3) + mine * 11, mine * 13], undefined, mine > 0.3 ? 20 : -18 * hop);
      const up = 0.5 + 0.5 * sin(ph + (i ? 0.5 : PI + 0.5));
      q.arms[i] = { ...q.arms[i], to: [x * (35 + 5 * sin(ph * 2)) * u, b.shoulder[1] + q.hips.up + lerp(-18, 36, up) * u, 2 * u], hand: 'open', pole: [x, -0.6, 0.1] };
    }
    q.swing = cos(ph) * 1.1; q.sway = -beat * 0.4;
    q.tail = { from: 30 + beat * 26, curl: 20 - hop * 46, wave: ph };
    // Once round on her toes, every third bar.
    q.spin = 360 * smooth(0.64, 0.98, (since / 4.44) % 1);
    return { eyes: (since / 2.2) % 1 > 0.6 ? 'glad' : undefined, mouth: hop > 0.55 ? 'open' : 'teeth' };
  },
  // Long arcs, sleeves and hem drawn after them, and a slow turn.
  'cat-woman'(q, { b, since }) {
    const ph = since * 2 * PI * 0.42;
    const u = unit(b);
    const beat = sin(ph);
    q.hips.up = -3.5 + 2.5 * cos(ph * 2); q.hips.ahead = 0;
    q.hips.roll = beat * 7; q.chest.roll = -beat * 9 - 2; q.chest.twist = beat * 16; q.head.roll = beat * 9; q.head.nod = -3 + 4 * cos(ph);
    for (const [i, x] of SIDES) {
      const light = smooth(0.15, 0.9, -x * beat);
      feet(q, i, [x * (8 + light * 15), b.ankle + light * 3.5, light * 12], undefined, -light * 34);
      // The right hand leads and the left follows it round.
      const a = ph - i * 1.9;
      q.arms[i] = { ...q.arms[i], to: [x * (34 + 11 * cos(a)) * u, b.shoulder[1] + q.hips.up + (8 + 33 * sin(a)) * u, (7 + 5 * cos(a)) * u], hand: 'open', pole: [x, -0.9 - 0.2 * sin(a), -0.1] };
    }
    q.sway = -sin(ph - 0.9) * 0.75; q.swing = cos(ph) * 0.5;
    q.tail = { from: 26 * sin(ph - 1), curl: 26 * cos(ph - 1.5), wave: ph * 1.5 };
    const bar = (since * 0.42 / 3) % 1;
    const turn = smooth(0.6, 0.86, bar);
    q.spin = 360 * turn;
    if (turn > 0 && turn < 1) { q.sway = 0.25; q.hips.up = 2; for (const [i, x] of SIDES) { feet(q, i, [x * 5, b.ankle + 4, i ? 3 : -3], undefined, -36); q.arms[i] = { ...q.arms[i], to: [x * (11 + 20 * sin(turn * PI)) * u, b.shoulder[1] + 2 + 34 * sin(turn * PI) * u, 14 * u], hand: 'open' }; } }
    return { eyes: cos(ph * 0.5) > 0.5 ? 'glad' : 'half' };
  },
  // Everything at once, and a star jump to end on.
  'cat-boy'(q, { b, since }) {
    const bar = (since / 3.4) % 1;
    const u = unit(b);
    const ph = since * 2 * PI * 1.18;
    const beat = sin(ph);
    q.chest.lean = 7; q.hips.up = -7 + 4 * abs(cos(ph));
    q.hips.roll = beat * 8; q.chest.roll = beat * 13; q.head.roll = -beat * 14; q.head.nod = abs(cos(ph)) * 12 - 4; q.chest.twist = beat * 22;
    for (const [i, x] of SIDES) {
      const knee = smooth(0.1, 0.9, x * beat);
      feet(q, i, [x * 13, b.ankle + knee * 23, knee * 11], [x * 0.9, 0.2, 0.8], knee * 26);
      // A fist in the air over the foot that stamps.
      const up = smooth(-0.5, 0.6, -x * beat);
      q.arms[i] = { ...q.arms[i], to: [x * lerp(28, 33, up) * u, b.shoulder[1] + q.hips.up + lerp(-17, 39, up) * u, lerp(12, 1, up) * u], hand: up > 0.6 ? 'hold' : 'open', pole: [x, -0.5, -0.2] };
    }
    q.swing = cos(ph) * 0.9; q.sway = beat * 0.3;
    q.tail = { from: 34 + beat * 30, curl: 30 * cos(ph), wave: ph * 1.4 };
    if (bar > 0.72) {
      // Down, up like a star, round in the air, and down again.
      const j = (bar - 0.72) / 0.28;
      const crouch = hill(0, 0.18, 0.2, 0.3, j) + hill(0.74, 0.84, 0.88, 1, j);
      const fly = sin(clamp((j - 0.24) / 0.52) * PI);
      q.hips.up = -20 * crouch + 30 * fly; q.chest.lean = 30 * crouch - 6 * fly; q.hips.roll = q.chest.roll = q.chest.twist = 0; q.head.nod = -12 * fly; q.head.roll = 0;
      q.spin = 360 * smooth(0.26, 0.74, j);
      for (const [i, x] of SIDES) {
        feet(q, i, [x * lerp(9, 25, fly), b.ankle + fly * 32, 0], undefined, fly * 10);
        q.arms[i] = { ...q.arms[i], to: [x * lerp(14, 33, fly) * u, b.shoulder[1] + q.hips.up + lerp(-24, 30, fly) * u, lerp(-14, 5, fly) * u], hand: 'open' };
      }
      q.sway = 0; q.swing = fly * 0.6; q.tail = { from: 60 * fly, curl: -60 * fly, wave: 0 };
      return { eyes: fly > 0.2 ? 'glad' : 'open', mouth: fly > 0.1 ? 'wide' : 'teeth' };
    }
    return { mouth: abs(beat) > 0.6 ? 'open' : 'teeth' };
  },
  // Heel, toe, and a clap. He hardly leaves the spot.
  'cat-man'(q, { b, since }) {
    const ph = since * 2 * PI * 0.8;
    const u = unit(b);
    const beat = sin(ph);
    const bob = abs(cos(ph));
    q.hips.up = -7 + 6 * bob; q.hips.roll = beat * 7; q.chest.roll = -beat * 8; q.chest.twist = beat * 12; q.head.roll = -beat * 9; q.head.nod = (1 - bob) * 7;
    for (const [i, x] of SIDES) {
      const tap = smooth(0.1, 0.8, x * beat);
      feet(q, i, [x * (10 + tap * 11), b.ankle + tap * 2, tap * 24], [x * 0.6, 0.1, 1], tap * 30);
    }
    const bar = Math.floor(since * 0.8) % 4;
    const clap = bar % 2 ? smooth(0.55, 1, abs(sin(ph * 2))) : 0;
    for (const [i, x] of SIDES) {
      const free: V3 = [x * (27 + 7 * beat * x) * u, b.waist + q.hips.up + (13 + 14 * sin(ph * 2 + i * PI)) * u, 17 * u];
      const meet: V3 = [x * 3.5, b.shoulder[1] + q.hips.up - 9, 31 * u];
      q.arms[i] = { ...q.arms[i], to: mix(free, meet, clap), hand: clap > 0.4 ? 'open' : 'hold', pole: [x, -0.8, -0.3] };
    }
    q.sway = -sin(ph - 0.8) * 0.3; q.swing = cos(ph) * 0.35;
    q.tail = { from: 12 * sin(ph - 0.7), curl: 18 * cos(ph - 0.9), wave: ph };
    return { eyes: bar === 3 ? 'glad' : undefined };
  },
};

// ---------- stretches, each about five seconds ----------

const STRETCHES: Record<CatId, (q: Pose, s: Scene, k: number, c: number) => Look | void> = {
  // One arm up as high as it goes, on her toes, then the other.
  'cat-girl'(q, { b, t }, k, c) {
    const u = unit(b);
    const other = smooth(2.3, 2.7, c);
    planted(q, { b } as Scene, 1);
    const way = lerp(1, -1, other);
    q.hips.up = 6 * k; q.hips.roll = 5 * k * way; q.chest.roll = -9 * k * way; q.head.roll = 6 * k * way; q.head.nod = -9 * k;
    for (const [i, x] of SIDES) {
      const up = i ? other : 1 - other;
      feet(q, i, [x * 5, b.ankle + 6 * k, 0], undefined, -40 * k);
      const low: V3 = [x * 15 * u, b.waist + 8, -6];
      const high: V3 = [x * 21 * u, b.shoulder[1] + 46 * u + sin(t * 9) * 0.6, -5];
      q.arms[i] = { ...q.arms[i], to: mix([x * 17 * u, b.hip[1] + 8, 3], mix(low, high, up), k), hand: k > 0.5 ? (up > 0.5 ? 'open' : 'hold') : 'rest', pole: [x, -0.1, -0.3] };
    }
    q.tail = { from: 20 * k, curl: 20 - 90 * k, wave: t };
    return { eyes: k > 0.6 ? 'glad' : undefined, mouth: k > 0.6 ? 'teeth' : undefined };
  },
  // Palms together over her head, and a long slow bend to each side.
  'cat-woman'(q, { b, t }, k, c) {
    const u = unit(b);
    const bend = sin(clamp((c - 1.3) / 2.9) * 2 * PI) * k;
    planted(q, { b } as Scene, 0.9);
    q.hips.up = 4 * k; q.hips.roll = -bend * 5; q.chest.roll = bend * 21; q.head.roll = bend * 6; q.head.nod = -7 * k;
    for (const [i, x] of SIDES) {
      feet(q, i, [x * 6.5, b.ankle + 4 * k, 0], undefined, -32 * k);
      const high: V3 = [x * 2.5 - bend * 32, b.shoulder[1] + 4 + (45 - abs(bend) * 9) * u, 2];
      const round: V3 = [x * 38 * u, b.shoulder[1] + 4, 10];
      const from: V3 = [x * 20 * u, b.hip[1] + 4, 6];
      q.arms[i] = { ...q.arms[i], to: k < 0.5 ? mix(from, round, k * 2) : mix(round, high, k * 2 - 1), hand: 'open', pole: [x, 0.1, -0.2] };
    }
    q.sway = -bend * 0.5; q.tail = { from: 16 * k, curl: bend * 50, wave: t };
    return { eyes: k > 0.5 ? 'shut' : 'half' };
  },
  // As a cat does it: front down, tail end up, and a shake at the end.
  'cat-boy'(q, { b, t }, k, c) {
    const u = unit(b);
    const shake = hill(4.2, 4.4, 4.7, 5, c) * sin(t * 34);
    planted(q, { b } as Scene, 1.3);
    q.hips.up = -15 * k; q.hips.ahead = -17 * k; q.hips.lean = 74 * k; q.chest.lean = 14 * k; q.hips.roll = sin(t * 2.2) * 5 * k; q.chest.roll = shake * 8; q.head.nod = -46 * k; q.head.roll = shake * 14;
    for (const [i, x] of SIDES) {
      feet(q, i, [x * 9, b.ankle, -15 * k], [x * 0.3, 0, 1]);
      const knead = max(0, sin(t * 4 + i * PI)) * 4;
      const down: V3 = [x * 13, 7 * b.hand + knead, 58 * u + 10];
      q.arms[i] = { ...q.arms[i], to: mix([x * 17, b.hip[1] + 6, 10 + 30 * sin(k * PI) * u], down, k), hand: k > 0.4 ? 'open' : 'rest', pole: [x * 0.6, 0.6, -0.4] };
    }
    q.tail = { from: 70 * k, curl: 46 * k + sin(t * 5) * 22, wave: t * 2 };
    q.swing = shake;
    return { eyes: k > 0.6 ? 'shut' : undefined, mouth: k > 0.8 && c < 3 ? 'open' : undefined };
  },
  // Fists in the small of his back, chest out; then the elbows wide and high.
  'cat-man'(q, { b, t }, k, c) {
    const wide = smooth(2.2, 3, c) * k;
    planted(q, { b } as Scene, 1.35);
    q.hips.up = -1.5 * k; q.hips.ahead = 5 * k * (1 - wide); q.chest.lean = -13 * k; q.head.nod = -9 * k + 4 * wide; q.head.roll = sin(t * 1.1) * 5 * k; q.hips.roll = 0; q.chest.roll = sin(t * 1.1) * 4 * k;
    for (const [i, x] of SIDES) {
      const back: V3 = [x * 11, b.waist - 2, -11];
      const nape: V3 = [x * 11, b.chin + 7, -9];
      q.arms[i] = { ...q.arms[i], to: mix([x * 22, b.hip[1] + 6, 5], mix(back, nape, wide), k), hand: 'hold', pole: mix([x, -0.1, -0.7], [x, 0.35, 0.1], wide) };
    }
    q.tail = { from: 8 * k, curl: -36 * k, wave: t };
    return { eyes: k > 0.5 ? 'shut' : undefined, mouth: wide > 0.6 ? 'little' : undefined };
  },
};

// ---------- everything they do ----------

const MOVES: Partial<Record<CatPose, Move>> = {
  sit(q, s) {
    const { b, id, t } = s;
    const u = unit(b);
    const seat = 50 + 7 * u;
    q.hips.up = seat - b.hip[1]; q.hips.ahead = -4; q.hips.roll = q.chest.roll = 0;
    const knee = b.leg[0] * 0.97;
    for (const [i, x] of SIDES) {
      // Short legs don't reach the ground, so they swing.
      const hang = seat - b.leg[1] - 1;
      const short = hang > b.ankle + 2;
      const go = short && !s.calm ? sin(t * 2.3 + i * 1.9) : 0;
      feet(q, i, [x * b.hip[0] * 1.15, max(b.ankle, hang) + abs(go) * 2, knee + 3 + go * 10], [x * 0.1, 1, 0.6], go * 12);
      if (id === 'cat-man') feet(q, i, [x * 13, b.ankle, knee - (i ? 6 : -4)], [x * 0.6, 1, 0.5]);
    }
    const lap = seat + 8 * u;
    if (id === 'cat-woman') { q.chest.lean = -2; rest(q, s, 0, [-4, lap + 2, 22], [-1, -0.3, -0.4]); rest(q, s, 1, [5, lap + 1, 20], [1, -0.3, -0.4]); } else if (id === 'cat-man') { q.chest.lean = 12; rest(q, s, 0, [-15, lap + 3, 34], [-1, -0.2, 0]); rest(q, s, 1, [15, lap + 3, 32], [1, -0.2, 0]); } else if (id === 'cat-girl') { q.chest.lean = 4; for (const [i, x] of SIDES) rest(q, s, i, [x * 15, seat + 1, 6], [x, -0.1, -0.7]); } else { q.chest.lean = -8; rest(q, s, 0, [-20, seat + 1, -14], [-0.6, 0, -1]); rest(q, s, 1, [9, lap + 3, 20], [1, -0.3, 0]); }
    q.tail = { from: 4 + sin(t * 0.8) * 6, curl: -30 + sin(t * 1.1) * 24, wave: t * 1.5 };
  },
  ground: onGround,
  stretch(q, s) {
    const c = s.since % 5.4;
    // A little down before it goes up.
    const k = hill(0.35, 1.35, 3.9, 4.9, c) - hill(0, 0.18, 0.2, 0.42, c) * 0.1;
    return STRETCHES[s.id](q, s, s.calm ? k * 0.7 : k, c);
  },
  yawn(q, s) {
    const { b, id, t, say } = s;
    const u = unit(b);
    const c = s.since % 4.6;
    const k = hill(0.25, 1.1, 2.7, 3.6, c) * (1 - say);
    q.hips.up = -2 * k; q.chest.lean = -7 * k; q.head.nod = -13 * k + hill(3, 3.4, 3.7, 4.2, c) * 7; q.head.roll = (id === 'cat-woman' ? 7 : 3) * k;
    planted(q, s, 1.1);
    const hang = (x: number): V3 => [x * (b.shoulder[0] + 6 * u), b.hip[1] + 7 * u, 4];
    const lips = before(b, q, -3 + b.head * 0.06, 14 * (b.head / 25.4));
    // The right hand goes to the mouth, a moment late in his case.
    const cover = id === 'cat-boy' ? hill(1.5, 1.9, 2.8, 3.5, c) * (1 - say) : k;
    q.arms[0] = { ...q.arms[0], to: mix(hang(-1), [lips[0] - 5 * u, lips[1] - 9 * u, lips[2] + 3], cover), hand: cover > 0.5 ? 'open' : 'rest', pole: [-1, -0.7, 0.2] };
    const left: Record<CatId, V3> = {
      'cat-girl': [5 * u, lips[1] + 2, lips[2] + 1], 'cat-woman': [-4, b.waist + 9, 17], 'cat-boy': [25 * u, b.shoulder[1] + 37 * u, -2], 'cat-man': [b.shoulder[0] - 3, b.chin + 8, -6],
    };
    q.arms[1] = { ...q.arms[1], to: mix(hang(1), left[id], k), hand: k > 0.5 ? 'hold' : 'rest', pole: id === 'cat-man' ? [1, 0.3, -0.7] : [1, -0.6, 0] };
    q.tail = { from: 10 * k, curl: -30 * k + sin(t) * 12, wave: t };
    return { eyes: k > 0.45 ? 'shut' : k > 0.15 ? 'half' : undefined, mouth: k > 0.55 ? 'wide' : k > 0.2 ? 'round' : undefined };
  },
  dance(q, s) {
    if (s.calm) { const look = DANCES[s.id](q, { ...s, since: s.since * 0.5 }); q.spin = 0; return look; }
    return DANCES[s.id](q, s);
  },
  reach(q, s) {
    const { b, id } = s;
    const u = unit(b);
    const c = s.since;
    const k = hill(0.12, 0.52, 0.66, 1.16, c);
    const lift = hill(0, 0.08, 0.1, 0.22, c);
    planted(q, s, id === 'cat-boy' ? 1.9 : 1.3, id === 'cat-woman' ? 9 * k : 0);
    const squat = { 'cat-girl': 0.16, 'cat-woman': 0.46, 'cat-boy': 0.5, 'cat-man': 0.3 }[id];
    q.hips.up = -b.hip[1] * squat * k + lift * 2; q.hips.ahead = (id === 'cat-girl' ? -13 : -10) * k; q.hips.roll = q.chest.roll = 0;
    q.hips.lean = (id === 'cat-girl' ? 52 : id === 'cat-man' ? 44 : 24) * k; q.chest.lean = (id === 'cat-girl' ? 30 : 26) * k - lift * 5; q.head.nod = 12 * k;
    // She kicks one leg out behind her.
    if (id === 'cat-girl') feet(q, 1, [6, b.ankle + 26 * k, -38 * k], undefined, -20 * k);
    if (id === 'cat-boy') for (const [i, x] of SIDES) feet(q, i, [x * 11, b.ankle, 0], [x * 0.9, 0.1, 1]);
    const held = s.holds === 'basket' || s.holds === 'fish';
    const low: V3 = [0, held ? 13 : 9, 34 * u + 6];
    const high: V3 = [0, b.waist + 1, 25 * u];
    if (held) carrying(q, s, s.holds!, mix(high, low, k)); else for (const [i, x] of SIDES) q.arms[i] = { ...q.arms[i], to: mix([x * 16 * u, b.hip[1] + 12 * u, 12 * u], [x * 8, low[1] + 4, low[2]], k), hand: k > 0.2 ? 'open' : 'rest' };
    q.tail = { from: 46 * k, curl: -20 * k, wave: s.t };
    q.swing = (k - hill(0.2, 0.6, 0.7, 1.24, c)) * 1.4;
  },
  carry(q, s) { carrying(q, s, s.holds ?? 'basket'); q.chest.lean -= 3; },
  /** On the way down to sleep and up from it; the sleeper has a drawing of his own. */
  nap(q, s) {
    const { b } = s;
    q.hips.up = 14 - b.hip[1]; q.hips.ahead = -8; q.hips.lean = 14; q.chest.lean = 34; q.head.nod = 22; q.hips.roll = q.chest.roll = 0;
    for (const [i, x] of SIDES) { feet(q, i, [x * 8, b.ankle, 12], [x * 0.5, 1, 0.4]); q.arms[i] = { ...q.arms[i], to: [x * 9, 14, 26], hand: 'rest' }; }
    q.tail = { from: 20, curl: -40, wave: 0 };
    return { eyes: 'shut', mouth: 'rest' };
  },
  fish(q, s) {
    const { b, t } = s;
    const u = unit(b);
    onGround(q, { ...s, points: [0, 0] });
    q.hips.lean = 0; if (s.id === 'cat-boy') { q.chest.lean = 8; for (const [i, x] of SIDES) feet(q, i, [x * 12, b.ankle, 22], [x * 0.9, 1, 0.2]); }
    const waist = b.waist + q.hips.up;
    // Now and then something nibbles.
    const bite = s.calm ? 0 : hill(0, 0.12, 0.2, 0.7, (t % 7) - 5) * sin(t * 26);
    const way: V3 = [-0.1 + sin(t * 0.5) * 0.03, 0.62 + 0.03 * sin(t * 0.9) - bite * 0.05, 1];
    const l = Math.hypot(...way);
    const at: V3 = [-5 * u, waist + 1, 11 * u];
    const on = (d: number): V3 => [at[0] + (way[0] / l) * d, at[1] + (way[1] / l) * d, at[2] + (way[2] / l) * d];
    q.props = [{ kind: 'rod', at, way }, { kind: 'line', at: on(150), way: [0, -1, 0] }];
    for (const [i, x] of SIDES) q.arms[i] = { ...q.arms[i], to: on((i ? 15 : 5) * (0.5 + u / 2)).map((n, k) => n - (k === 1 ? 2 : k === 2 ? 5 : 0)) as unknown as V3, hand: 'hold', pole: [x, -0.7, -0.5] };
    // What was caught lies beside him.
    if (s.holds === 'fish') q.props.push({ kind: 'fish', at: [b.hip[0] + 17, 6, 16], way: [1, 0, 0.8] });
    return { eyes: bite > 0.3 ? 'open' : undefined };
  },
  flute(q, s) {
    const { b, t, say } = s;
    const u = unit(b);
    const ph = t * 2.4;
    planted(q, s, 1.1, 2);
    q.hips.roll = sin(ph * 0.5) * 3.5; q.chest.roll = -sin(ph * 0.5) * 4; q.head.roll = -5 + sin(ph * 0.5 + 0.6) * 4; q.head.nod = 5 + sin(ph) * 2; q.chest.twist = -8; q.hips.up = -1;
    // Down to talk, and back to the lips.
    const play = 1 - smooth(0.15, 0.6, say);
    const lips = before(b, q, -3 + b.head * 0.1, 9.5 * (b.head / 25.4));
    const at = mix([4, b.waist + 12 * u, 20 * u], [lips[0] + 3, lips[1], lips[2] + 1], play);
    const way: V3 = [-1, -0.16 + sin(ph) * 0.03 - 0.4 * (1 - play), 0.14];
    q.props = [{ kind: 'flute', at, way }];
    const on = (d: number): V3 => [at[0] - d, at[1] + way[1] * d - 9 * u, at[2] + way[2] * d + 1];
    const tap = (i: number) => max(0, sin(t * 11 + i * 2)) * 0.8;
    q.arms[1] = { ...q.arms[1], to: on(15 * u), hand: 'hold', pole: [1, -1, 0.2] };
    q.arms[0] = { ...q.arms[0], to: [on(30 * u)[0], on(30 * u)[1] + tap(0), on(30 * u)[2]], hand: 'hold', pole: [-1, -1, 0] };
    feet(q, 1, [b.hip[0] * 1.1, b.ankle, 5], undefined, max(0, sin(ph * 2)) * 20);
    q.tail = { from: 8 * sin(ph * 0.5), curl: 22 * sin(ph * 0.5 - 1), wave: ph };
    return { eyes: play > 0.5 ? (sin(ph * 0.31) > -0.2 ? 'shut' : 'half') : undefined, mouth: play > 0.5 ? 'round' : undefined };
  },
  stalk(q, s) {
    const { b, t, phase, speed } = s;
    const u = unit(b);
    const go = clamp(speed / 0.6);
    // Standing still, it all gathers in the hips.
    const wiggle = (1 - go) * (s.calm ? 0 : sin(t * 11)) * smooth(0.3, 1, s.since);
    q.hips.up = -b.hip[1] * 0.47; q.hips.ahead = -15 * u; q.hips.lean = 50; q.chest.lean = 24; q.hips.roll = wiggle * 7 + sin(phase) * 3 * go; q.chest.roll = -sin(phase) * 4 * go; q.head.nod = -6; q.head.roll = 0;
    for (const [i, x] of SIDES) {
      const a = phase + i * PI;
      feet(q, i, [x * 9 * u, b.ankle + max(0, cos(a)) * 7 * go, -8 + sin(a) * 15 * go + (i ? 5 : -5) * (1 - go)], [x * 0.6, 0.2, 1]);
      const paw = a + PI;
      q.arms[i] = { ...q.arms[i], to: [x * 12 * u, 9 * b.hand + max(0, cos(paw)) * 12 * go, (38 + sin(paw) * 13 * go) * u + 6], hand: 'rest', pole: [x * 0.8, 0.5, -0.8] };
    }
    q.tail = { from: 50, curl: -44 + sin(t * 6) * 14, wave: t * 5 };
    q.ears = -14; q.sway = 0;
  },
  pounce(q, s) {
    const { b, id } = s;
    const u = unit(b);
    const c = s.since;
    const more = id === 'cat-boy' ? 1.3 : id === 'cat-man' ? 0.8 : 1;
    const crouch = hill(0, 0.1, 0.14, 0.26, c);
    const fly = sin(clamp((c - 0.18) / 0.36) * PI) * (c > 0.18 && c < 0.54 ? 1 : 0);
    const land = smooth(0.44, 0.58, c);
    const squash = hill(0.5, 0.58, 0.62, 0.8, c);
    q.hips.up = lerp(-b.hip[1] * (0.5 + 0.1 * crouch), -b.hip[1] * (0.48 + 0.12 * squash), land) + fly * 52 * more * u; q.hips.ahead = lerp(-16, -12, land) * u + fly * 10; q.hips.roll = q.chest.roll = 0;
    q.hips.lean = lerp(54, 56, land) - fly * 16; q.chest.lean = 22 + land * 8 - fly * 20; q.head.nod = -12 * fly + 10 * land;
    for (const [i, x] of SIDES) {
      feet(q, i, [x * 9 * u, b.ankle + fly * 46 * more * u, lerp(-9, -6, land) - fly * 26], [x * 0.6, 0.2, 1], -fly * 40);
      q.arms[i] = { ...q.arms[i], to: [x * lerp(12, 7, land) * u, lerp(9, 7, land) * b.hand + fly * 104 * more * u, lerp(26, 46, max(land, fly)) * u + 5], hand: fly > 0.1 || land > 0.1 ? 'open' : 'rest', pole: [x * 0.8, 0.4, -0.7] };
    }
    q.sway = 0; q.swing = -fly * 0.5; q.ears = -16 * (1 - fly);
    q.tail = { from: lerp(50, 74, fly), curl: lerp(-44, 50, squash) - fly * 60, wave: c * 12 };
    return { eyes: 'open', mouth: fly > 0.2 ? 'open' : land > 0.5 ? 'teeth' : undefined };
  },
  sweep(q, s) {
    const { b, id, t, calm } = s;
    const u = unit(b);
    const big = id === 'cat-boy' ? 1.35 : id === 'cat-man' ? 0.8 : 1;
    const ph = t * (id === 'cat-girl' ? 3 : 2.5);
    // Quick with the stroke and slow on the way back.
    const a = sin(ph + 0.45 * sin(ph)) * (calm ? 0.6 : 1);
    planted(q, s, 1.5, 5);
    q.hips.up = -4 - abs(a) * 1.5; q.hips.roll = a * 3; q.hips.lean = 5; q.chest.lean = 11; q.chest.twist = a * 17 * big; q.chest.roll = -a * 5; q.head.nod = 7; q.head.roll = a * 3;
    const foot: V3 = [a * 27 * big * u, 2 + max(0, -cos(ph)) * 5, 34 * u + 6];
    const over: V3 = [-a * 7 * u - 5, b.waist + 17 * u, 21 * u];
    const l = Math.hypot(over[0] - foot[0], over[1] - foot[1], over[2] - foot[2]);
    const way: V3 = [(foot[0] - over[0]) / l, (foot[1] - over[1]) / l, (foot[2] - over[2]) / l];
    const at: V3 = [foot[0] - way[0] * 125, foot[1] - way[1] * 125, foot[2] - way[2] * 125];
    q.props = [{ kind: 'broom', at, way }];
    const on = (d: number): V3 => [foot[0] - way[0] * d, foot[1] - way[1] * d, foot[2] - way[2] * d - 4];
    q.arms[0] = { ...q.arms[0], to: on(l - 4 * u), hand: 'hold', pole: [-1, -0.4, -0.3] };
    q.arms[1] = { ...q.arms[1], to: on(l - 26 * u), hand: 'hold', pole: [1, -0.7, -0.2] };
    q.sway = -sin(ph - 0.7) * 0.22; q.swing = -cos(ph) * 0.35;
    q.tail = { from: -a * 16, curl: 16 * sin(ph - 0.8), wave: t };
  },
};

/** Changes how they stand into what they are doing. Standing and walking, with something held or not, need little. */
export function act(q: Pose, pose: CatPose | undefined, s: Scene): Look {
  const move = pose && MOVES[pose];
  const look = move?.(q, s) || {};
  const alone = !move || pose === 'sit' || pose === 'ground';
  if (alone && s.holds) {
    if (!move) carrying(q, s, s.holds);
    // In the lap.
    else if (s.holds === 'basket' || s.holds === 'fish') carrying(q, { ...s, wide: 0 }, s.holds, [0, s.b.hip[1] + q.hips.up + 16 * unit(s.b), 24 * unit(s.b)]);
  }
  return look;
}
