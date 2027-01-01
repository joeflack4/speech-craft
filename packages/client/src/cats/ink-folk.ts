/** The four inked cat people of the river and the forest: what each of them looks like, wears and carries. */
import type { CatId } from '@speech-craft/shared';
import { Body, end, type Frame, type Side } from './ink-body';
import type { FaceLook } from './ink-face';
import { INK, type Draw, type Pen, type Spot } from './ink-paint';
import { add, lerp, smooth, type Kind, type Look, type V } from './ink-shape';

const { sin, cos, PI, abs, max } = Math;
type P = [number, number];

/** How somebody moves: where the hands rest, and how lively they are. Places are from the middle of the hips, in metres. */
export interface Manner {
  /** Each hand, right then left: where it rests (`x` is outward), and which way the elbow points. */
  rest: { at: V; elbow: V; turn?: number }[];
  /** Weight on one leg: how far the hips go over. */
  lean: number;
  pace: number; lively: number;
  feet: [number, number];
  earsBack?: number;
}
export interface Person { body: Body; face: FaceLook; manner: Manner; }

// ---------- brushwork that many clothes share ----------

/** A fold that runs out of a gathered place. */
const fold = (pen: Pen, a: P, b: P, mm = 2.6, bend = 0.03) => pen.brush([a, [(a[0] + b[0]) / 2 + bend, (a[1] + b[1]) / 2], b], mm, INK, { from: 0.9, belly: 0.08 });
/** Cloth that hangs: long folds from above and from below. */
const drape = (pen: Pen, count: number, { top = 0, bottom = 1, mm = 2.6, deep = '' } = {}) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.2 + pen.roll() * 0.6) / count;
    const l = 0.35 + 0.45 * pen.roll();
    if (deep && i % 2) pen.shape([[x, bottom], [x + 0.022, bottom], [x + 0.01, bottom - (bottom - top) * l * 1.1]], deep);
    pen.brush([[x, bottom], [x + 0.006, bottom - (bottom - top) * l * 0.5], [x + 0.014 * (pen.roll() - 0.5), bottom - (bottom - top) * l]], mm, INK, { from: 1, belly: 0.05 });
    if (i % 3 === 0) pen.brush([[x + 0.03, top], [x + 0.028, top + (bottom - top) * 0.2], [x + 0.035, top + (bottom - top) * 0.34]], mm * 0.8, INK, { from: 1, belly: 0.05 });
  }
};
/** The wrinkles of a sleeve or a trouser leg round a joint. */
const wrinkles = (pen: Pen, t: number, count = 5, mm = 2.4) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.3 * pen.roll()) / count;
    const y = t + 0.05 * (pen.roll() - 0.5);
    pen.brush([[x, y - 0.03], [x + 0.07, y + 0.012], [x + 0.17, y - 0.018 + 0.03 * pen.roll()]], mm * (0.7 + 0.5 * pen.roll()), INK, { from: 0.15, belly: 0.3 });
  }
};
/** Our folk's river: a row of curling waves. */
const waves = (pen: Pen, t: number, high: number, count: number, colour: string, mm: number) => {
  for (let i = 0; i < count; i++) {
    const [a, d] = [i / count, 1 / count];
    pen.brush([[a, t + high / 2], [a + d * 0.35, t + high * 0.3], [a + d * 0.6, t - high / 2], [a + d * 0.86, t - high * 0.28], [a + d * 0.78, t + high * 0.1], [a + d * 0.62, t - high * 0.02]], mm, colour, { from: 0.5, to: 0.3 });
  }
};
const leaves = (pen: Pen, t: number, high: number, count: number, colour: string) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) / count;
    const d = 0.34 / count;
    pen.shape([[x, t - high / 2], [x + d, t], [x, t + high / 2], [x - d, t]], colour, true);
    pen.brush([[x, t - high * 0.35], [x, t + high * 0.4]], 1.1);
  }
};
/** A border at the foot of a spot, with its seam. */
const border = (pen: Pen, from: number, to: number, colour: string, mm = 1.8) => { pen.fill(colour, -0.01, from, 1.01, to); pen.seam([[-0.01, from], [0.5, from], [1.01, from]], mm); };
const worn = (pen: Pen, count: number, colour: string) => { for (let i = 0; i < count; i++) { const [x, y] = [pen.roll(), pen.roll()]; pen.brush([[x, y], [x + 0.05 * (pen.roll() - 0.5), y + 0.07 * pen.roll()]], 1.2, colour); } };
const strands = (pen: Pen, count: number, mm = 2.2) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.2 + 0.6 * pen.roll()) / count;
    pen.brush([[x, 1], [lerp(x, 0.5, 0.05), 0.75], [lerp(x, 0.5, 0.1), 0.35 + 0.4 * pen.roll()]], mm * (0.6 + 0.8 * pen.roll()), INK, { from: 1, belly: 0.1 });
    if (i % 2) pen.brush([[x, 0], [x, 0.14], [x + 0.01, 0.22 + 0.2 * pen.roll()]], mm * 0.8, INK, { from: 1, belly: 0.1 });
  }
};

/** A few looks that only have a colour and some strokes. */
const flat = (b: Body, colour: string, kind: Kind = 'cloth', line = 1, draw?: Draw, w = 0.05, h = 0.05): Look => ({ kind, line, spot: b.spot(w, h, (pen) => { pen.fill(colour); draw?.(pen); }) });
const hair = (b: Body, colour: string, dark?: string): Look => ({
  kind: 'hair', spot: b.spot(0.07, 0.24, (pen) => {
    pen.fill(colour);
    if (dark) for (let i = 0; i < 4; i++) { const x = 0.14 + i * 0.24; pen.shape([[x - 0.06, 1.02], [x + 0.06, 1.02], [x + 0.01, 0.45 + 0.2 * pen.roll()]], dark); }
    pen.brush([[0.32, 0.02], [0.36, 0.3], [0.45, 0.72]], 1.5).brush([[0.66, 0.1], [0.62, 0.5], [0.54, 0.9]], 2.2).brush([[0.5, 0.35], [0.49, 0.65], [0.5, 0.97]], 1.7).brush([[0.86, 0.0], [0.82, 0.16], [0.76, 0.34]], 1.8).brush([[0.16, 0.5], [0.24, 0.72], [0.4, 0.95]], 2);
  }),
});

const both = (draw: (side: Side) => void) => { draw(-1); draw(1); };

// ---------- the woman ----------

const DUSK = '#54667a';
function woman(): Person {
  const [SKIN, SKIN2] = ['#dca57a', '#a86a52'];
  const [MOSS, MOSS2, LINEN, RUST, LEATHER, LEATHER2, STRAW, BARK, OCHRE] = ['#76814d', '#4c5636', '#dccfae', '#a4492f', '#6b4a33', '#40291f', '#cba862', '#4a3c38', '#c68f3d'];
  const frame: Frame = {
    head: 0.232, chin: 1.45, neck: { y: 1.4, w: 0.041, z: 0.012 },
    shoulder: [0.138, 1.352], upper: 0.262, fore: 0.232, hip: [0.074, 0.875], knee: 0.475, ankle: 0.085, waist: 1.09,
    torso: [[1.425, 0.05, 0.045, 0.05, 0.012], [1.395, 0.098, 0.056, 0.064, 0.01], [1.365, 0.142, 0.072, 0.078, 0.006], [1.32, 0.15, 0.09, 0.086, 0.003], [1.26, 0.142, 0.106, 0.084, 0], [1.19, 0.126, 0.098, 0.076, 0], [1.09, 0.105, 0.078, 0.066, 0], [1.0, 0.125, 0.084, 0.082, 0], [0.92, 0.147, 0.09, 0.1, 0], [0.86, 0.149, 0.088, 0.1, 0], [0.8, 0.13, 0.07, 0.08, 0]],
    foot: 0.232,
    tail: [[0, 0.96, 0.085], [0.015, 0.9, 0.17], [0.05, 0.76, 0.235], [0.1, 0.58, 0.25], [0.155, 0.41, 0.265], [0.2, 0.29, 0.33], [0.215, 0.245, 0.41]],
    earAt: { az: 42, h: 0.92, long: 0.5, wide: 0.145, lean: 0.34, turn: 0.35 },
    hair: [[-0.085, 1.47, 0.045], [-0.115, 1.36, -0.045], [-0.118, 1.22, -0.1]],
  };
  const b = new Body(frame);
  const { shape: S, torso } = b;
  const v = torso.v;

  b.head(SKIN, SKIN2);
  b.neck(SKIN, SKIN2);

  // ---- leggings, knee wraps and boots
  const legging = b.spot(0.5, 0.56, (pen) => { pen.fill(BARK); wrinkles(pen, 0.52, 6); wrinkles(pen, 0.66, 5); wrinkles(pen, 0.9, 6, 3); pen.seam([[0.25, 0], [0.25, 0.5], [0.25, 1]], 1.6); });
  const wrap = b.spot(0.4, 0.12, (pen) => { pen.fill(LINEN); for (let i = 0; i < 5; i++) pen.brush([[-0.02, 0.1 + i * 0.2], [0.5, 0.2 + i * 0.19], [1.02, 0.02 + i * 0.2]], 2, INK, { from: 0.7, to: 0.7 }); pen.shape([[0.46, 0.2], [0.56, 0.2], [0.6, 0.9], [0.52, 0.8], [0.44, 0.92]], RUST); pen.seam([[0.46, 0.2], [0.44, 0.92]], 1.6).seam([[0.56, 0.2], [0.6, 0.9]], 1.6); });
  const boot = b.spot(0.36, 0.34, (pen) => {
    pen.fill(LEATHER);
    pen.fill(LEATHER2, 0, 0.9, 1, 1);
    // Laces up the front.
    pen.shape([[0.455, 0.1], [0.545, 0.1], [0.535, 1], [0.465, 1]], LEATHER2);
    for (let i = 0; i < 8; i++) { const y = 0.14 + i * 0.1; pen.brush([[0.44, y], [0.56, y + 0.055]], 2.6, LINEN, { from: 0.8, to: 0.8 }).brush([[0.56, y], [0.44, y + 0.055]], 2.6, LINEN, { from: 0.8, to: 0.8 }); }
    pen.seam([[0.45, 0.05], [0.46, 1]], 1.7).seam([[0.55, 0.05], [0.54, 1]], 1.7);
    wrinkles(pen, 0.8, 5, 3); wrinkles(pen, 0.68, 4, 2.4);
    pen.hatch([0.8, 0.3], [0.8, 0.75], [0.1, 0.02], 7, 1.8);
    pen.stitches([[0.02, 0.1], [0.02, 0.9]], 1, 5, OCHRE);
  });
  const foot = b.spot(0.3, 0.3, (pen) => {
    pen.fill(LEATHER);
    // Round the foot: its top is the middle.
    pen.fill(LEATHER2, 0, 0.74, 1, 1);
    pen.brush([[0.1, 0.74], [0.35, 0.72], [0.5, 0.68], [0.65, 0.72], [0.9, 0.74]], 2.6);
    pen.stitches([[0.15, 0.71], [0.5, 0.65], [0.85, 0.71]], 1, 5, OCHRE);
    for (const t of [0.4, 0.46, 0.52]) pen.brush([[0.3, t + 0.03], [0.5, t], [0.7, t + 0.035]], 2.2);
  });
  const sole = flat(b, LEATHER2, 'leather', 0.9);
  const cuff = b.spot(0.44, 0.07, (pen) => { pen.fill(MOSS2); waves(pen, 0.5, 0.5, 9, STRAW, 2.4); pen.seam([[0, 0.1], [1, 0.1]], 1.3); });
  const strapLook: Look = { kind: 'leather', spot: b.spot(0.03, 0.3, (pen) => { pen.fill(LEATHER2); pen.stitches([[0.5, 0], [0.5, 1]], 1, 7, OCHRE); }) };
  const brass = flat(b, '#d1a24a', 'leather', 0.9);
  const wood = flat(b, '#b97b45', 'leather', 0.9, (pen) => { pen.brush([[0.1, 0.5], [0.9, 0.45]], 3, RUST, { from: 1, to: 1 }); });
  both((side) => {
    S.tube(b.limb('leg', side, [[-0.06, 0.08, 0.083, 0.09], [0.15, 0.076, 0.08, 0.08], [0.5, 0.06, 0.064, 0.066], [0.9, 0.045, 0.051, 0.046], [1.05, 0.042, 0.049, 0.045], [1.4, 0.045, 0.043, 0.055]]), 16, 16, { spot: legging }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('leg', side, [[0.86, 0.048, 0.054, 0.048], [1, 0.045, 0.053, 0.046], [1.18, 0.044, 0.048, 0.051]]).surface, 16, 3, (s, t) => [s, t], { spot: wrap }, { round: true, out: 0.001, thick: 0.006 });
    const shaft = b.limb('leg', side, [[1.28, 0.054, 0.054, 0.063], [1.45, 0.051, 0.05, 0.063], [1.75, 0.039, 0.041, 0.046], [1.95, 0.035, 0.044, 0.041], [2.1, 0.036, 0.05, 0.044], [2.25, 0.032, 0.046, 0.044]]);
    S.tube(shaft, 16, 14, { spot: boot, kind: 'leather' }, { mirrorPaint: side < 0 });
    S.cloth(shaft.surface, 16, 2, (s, t) => [s, 0.0 + t * (0.19 + 0.035 * cos(s * 2 * PI))], { spot: cuff }, { round: true, out: 0.003, thick: 0.006, lift: (_, t) => 0.005 * t });
    b.foot(side, { spot: foot, kind: 'leather' }, sole, { wide: 0.9 });
    for (const y of [0.52, 0.75]) {
      b.strap(shaft, [[0, y], [0.25, y + 0.01], [0.5, y + 0.02], [0.75, y + 0.01], [1, y]], 0.013, { ...strapLook, line: 0.8 }, { out: 0.003, thick: 0.004 });
      b.stud(shaft, side > 0 ? 0.3 : 0.7, y + 0.012, [0.011, 0.01, 0.004], brass, { n: 5, out: 0.008 });
    }
  });

  // ---- the dress: bodice, skirt, split overskirt
  const bodice = b.spot(0.86, 0.66, (pen) => {
    pen.fill(MOSS);
    // It wraps over from their left shoulder, with a broad edge.
    const edge: P[] = [[0.6, -0.02], [0.575, 0.18], [0.5, 0.36], [0.42, 0.52], [0.4, 1.02]];
    pen.brush(edge, 21, RUST, { from: 1, to: 1, shake: 0 });
    pen.brush(edge.map(([x, y]) => [x - 0.012, y]), 2.6, INK, { from: 1, to: 0.8 }).brush(edge.map(([x, y]) => [x + 0.013, y]), 1.6, INK, { from: 1, to: 0.8 });
    pen.stitches(edge.map(([x, y]) => [x + 0.004, y]), 1.3, 6, STRAW);
    for (const [x, y, a, c] of [[0.3, 0.2, 0.06, 0.1], [0.28, 0.3, 0.1, 0.06], [0.72, 0.22, -0.06, 0.1], [0.74, 0.32, -0.1, 0.05], [0.33, 0.58, 0.05, -0.08], [0.67, 0.56, -0.05, -0.08], [0.45, 0.58, 0.02, -0.1], [0.56, 0.58, -0.015, -0.12], [0.2, 0.56, 0.03, -0.1], [0.8, 0.56, -0.03, -0.1]] as const) fold(pen, [x, y], [x + a, y + c], 3);
    pen.seam([[0.02, 0.05], [0.015, 0.6]], 1.6).seam([[0.25, 0.3], [0.27, 0.45], [0.26, 0.62]], 1.6).seam([[0.75, 0.3], [0.73, 0.45], [0.74, 0.62]], 1.6);
    for (const x of [0.1, 0.9]) { fold(pen, [x, 0.56], [x + 0.02, 0.38], 2.6); fold(pen, [x + 0.04, 0.3], [x - 0.02, 0.42], 2.4); }
  });
  S.tube(torso, 28, 20, { spot: bodice }, { out: 0.004, caps: 'end' });
  const collar = b.spot(0.34, 0.1, (pen) => { pen.fill(LINEN); pen.brush([[0.62, 0], [0.55, 0.5], [0.42, 1]], 3, INK, { from: 0.8, to: 0.7 }); pen.seam([[0, 0.16], [0.5, 0.2], [1, 0.16]], 1.3); wrinkles(pen, 0.5, 5, 2); wrinkles(pen, 0.75, 6, 2.2); });
  const neckTube = { surface: (u: number, t: number, out = 0) => { const q = sin(u * 2 * PI); const r = lerp(0.05, 0.064, t) + out; const y = lerp(1.448, 1.385, t) + 0.012 * cos(u * 2 * PI); return { p: [q * r, y, lerp(0.008, 0.01, t) - -cos(u * 2 * PI) * r * 0.98] as V, w: { neck: 0.6 * (1 - t) + 0.1, chest: 0.3 + 0.6 * t }, n: [q, 0, cos(u * 2 * PI)] as V }; } };
  S.cloth(neckTube.surface, 20, 4, (s, t) => [s, t], { spot: collar }, { round: true, out: 0, thick: 0.007, lift: (_, t) => 0.005 * sin(t * PI * 2.2) ** 2 });

  const under = b.skirt([[1.06, 0.108, 0.082, 0.072, 0], [0.98, 0.136, 0.098, 0.098, 0], [0.88, 0.162, 0.118, 0.125, 0], [0.74, 0.182, 0.142, 0.15, 0], [0.6, 0.2, 0.16, 0.168, 0]]);
  const skirt = b.spot(1.16, 0.46, (pen) => {
    pen.fill(LINEN);
    border(pen, 0.72, 0.95, MOSS2, 2);
    waves(pen, 0.84, 0.13, 22, STRAW, 3);
    border(pen, 0.95, 1, RUST, 1.6);
    drape(pen, 16, { top: 0.15, bottom: 1, mm: 3, deep: 'rgba(70,50,50,0.35)' });
  });
  S.cloth(under.surface, 36, 9, (s, t) => [s, 0.1 + 0.9 * t], { spot: skirt }, { round: true, out: 0, thick: 0.005, lift: (s, t) => 0.008 * t * t * sin(s * 2 * PI * 8) });

  const over = b.skirt([[1.1, 0.108, 0.082, 0.07, 0], [0.99, 0.142, 0.104, 0.103, 0], [0.88, 0.172, 0.128, 0.136, 0], [0.7, 0.208, 0.168, 0.182, 0], [0.5, 0.24, 0.196, 0.224, 0], [0.34, 0.262, 0.21, 0.25, 0]]);
  const flap = (side: Side) => b.spot(0.56, 0.72, (pen) => {
    pen.fill(MOSS);
    drape(pen, 9, { top: 0.02, bottom: 0.93, mm: 3.4, deep: MOSS2 });
    pen.brush([[0.035, 0], [0.035, 0.5], [0.035, 1]], 22, RUST, { from: 1, to: 1, shake: 0 }).seam([[0.07, 0], [0.07, 1]], 2).stitches([[0.035, 0.02], [0.035, 0.98]], 1.4, 6, STRAW);
    border(pen, 0.93, 1, RUST, 2.2);
    leaves(pen, 0.87, 0.05, 11, STRAW);
    if (side > 0) { pen.shape([[0.3, 0.52], [0.47, 0.5], [0.48, 0.64], [0.31, 0.65]], MOSS2).stitches([[0.31, 0.53], [0.46, 0.515], [0.47, 0.63], [0.32, 0.64], [0.31, 0.53]], 1.3, 5, LINEN); }
  });
  // Each half starts beside the middle in front, where it is cut away in a curve, and ends at the tail behind.
  both((side) => {
    const spot = flap(side);
    S.cloth(over.surface, 18, 11, (s, t) => {
      const open = 0.045 + 0.1 * t ** 1.4 + (side < 0 ? 0.0 : 0.02);
      const u = lerp(0.5 - open, 0.012 + 0.03 * smooth(0.25, 1, t), s);
      return [side > 0 ? u : 1 - u, 0.06 + t * lerp(0.56, 0.94, smooth(0, 0.75, s))];
    }, { spot }, { out: 0.002, thick: 0.006, lift: (s, t) => 0.014 * t * t * sin(s * PI * 7 + 1) + 0.006 * t });
  });

  // ---- sash, belt and what hangs on it
  const sash = b.spot(0.72, 0.1, (pen) => { pen.fill(RUST); for (let i = 0; i < 16; i++) { const x = pen.roll(); const y = 0.12 + 0.76 * pen.roll(); pen.brush([[x, y], [x + 0.07, y + 0.05 * (pen.roll() - 0.5)], [x + 0.15, y + 0.1 * (pen.roll() - 0.5)]], 2.2); } pen.seam([[0, 0.5], [0.5, 0.44], [1, 0.5]], 1.8); });
  S.cloth(torso.surface, 28, 4, (s, t) => [s, lerp(v(1.135), v(1.045), t)], { spot: sash }, { round: true, out: 0.007, thick: 0.008, lift: (_, t) => 0.004 * sin(t * PI) });
  const beltV = (u: number) => v(1.035) + 0.05 * (1 - cos((u - 0.2) * 2 * PI)) / 2;
  const belt = Array.from({ length: 13 }, (_, i): P => [i / 12, beltV(i / 12)]);
  b.strap({ ...over, surface: (u, t, out) => torso.surface(u, t, out) } as typeof torso, belt, 0.026, strapLook, { out: 0.018, thick: 0.006, steps: 40 });
  b.stud(torso, 0.47, beltV(0.47), [0.021, 0.019, 0.006], brass, { n: 5, out: 0.024 });
  b.stud(torso, 0.47, beltV(0.47), [0.012, 0.011, 0.007], flat(b, LEATHER2, 'leather', 0.3), { n: 5, out: 0.025 });
  // The knot of the sash and its two ends, on their left.
  const knot = flat(b, RUST, 'cloth', 1, (pen) => { pen.brush([[0.2, 0.1], [0.45, 0.5], [0.3, 0.9]], 3).brush([[0.7, 0.1], [0.6, 0.6]], 2.4); });
  b.stud(torso, 0.63, v(1.085), [0.024, 0.02, 0.016], knot, { out: 0.018, turn: 0.4 });
  const tails = b.spot(0.06, 0.3, (pen) => { pen.fill(RUST); pen.brush([[0.3, 0], [0.36, 0.5], [0.3, 0.9]], 2.6).brush([[0.7, 0.1], [0.62, 0.6]], 2.2); pen.fill(STRAW, 0, 0.86, 1, 0.91).seam([[0, 0.86], [1, 0.86]], 1.5).seam([[0, 0.91], [1, 0.91]], 1.5); for (let i = 0; i < 6; i++) pen.brush([[0.1 + i * 0.16, 1], [0.1 + i * 0.16, 0.92]], 2); });
  for (const [u, l, w] of [[0.625, 0.44, 0.022], [0.655, 0.34, 0.02]] as const) S.cloth(over.surface, 3, 12, (s, t) => [u + (s - 0.5) * w * 2 * (0.6 + 0.5 * t) + 0.012 * sin(t * 4), 0.04 + t * l], { spot: tails }, { out: 0.02, thick: 0.004 });
  // A coil of climbing rope with its hook: the one thing she never leaves behind.
  const rope = b.spot(0.5, 0.04, (pen) => { pen.fill(STRAW); for (let i = 0; i < 44; i++) pen.brush([[i / 44, 0], [(i + 0.9) / 44, 1]], 1.7, INK, { from: 0.9, to: 0.9 }); });
  coil(b, rope, over, 0.2, 0.2, 0.058, 0.0075);
  hook(b, flat(b, '#7d8790', 'leather', 0.9), over, 0.235, 0.42);
  // A pouch on the other hip.
  const pouch = flat(b, LEATHER, 'leather', 1, (pen) => { pen.hatch([0.1, 0.9], [0.9, 0.9], [0, -0.3], 6, 2); });
  b.stud(over, 0.79, 0.15, [0.036, 0.042, 0.02], pouch, { n: 4, out: 0.03 });
  b.stud(over, 0.79, 0.118, [0.039, 0.024, 0.022], flat(b, LEATHER2, 'leather', 1, (pen) => { pen.stitches([[0.1, 0.8], [0.9, 0.8]], 1.3, 5, OCHRE); }), { n: 4, out: 0.032 });
  b.stud(over, 0.79, 0.15, [0.006, 0.014, 0.006], wood, { out: 0.055 });

  // ---- the collar of woven reeds
  const yoke = (): { surface: typeof torso.surface } => ({ surface: (u, t, out = 0) => {
    const q = sin(u * 2 * PI); const fr = -cos(u * 2 * PI);
    const r = lerp(0.066, 0.212, t ** 0.9) + out * 0.6;
    const d = (fr > 0 ? lerp(0.062, 0.118, t) : lerp(0.068, 0.118, t)) + out * 0.8;
    const y = 1.412 - 0.012 * t - 0.092 * t ** 2.4 - 0.032 * t * abs(fr) + out * 0.6;
    const arm = 0.6 * smooth(0.45, 1, t) * smooth(0.45, 0.95, abs(q));
    return { p: [q * r, y, 0.008 - fr * d] as V, w: { chest: 1 - arm, [`upper${end(q < 0 ? -1 : 1)}`]: arm }, n: [q * 0.6, 0.7, -fr * 0.6] as V };
  } });
  const reeds = b.spot(0.92, 0.17, (pen) => {
    pen.fill(STRAW);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 46; i++) if ((i + j) % 2) pen.shape([[i / 46, 0.1 + j * 0.155], [(i + 1) / 46, 0.1 + j * 0.155], [(i + 1) / 46, 0.1 + (j + 1) * 0.155], [i / 46, 0.1 + (j + 1) * 0.155]], '#a9823f');
    for (let j = 0; j <= 5; j++) pen.seam([[0, 0.1 + j * 0.155], [0.5, 0.1 + j * 0.155], [1, 0.1 + j * 0.155]], 1.3);
    for (let i = 0; i < 46; i++) pen.brush([[i / 46, 0.1], [i / 46, 0.9]], 0.9, INK, { from: 0.6, to: 0.6 });
    pen.fill(RUST, 0, 0, 1, 0.1).seam([[0, 0.1], [1, 0.1]], 1.8);
    pen.fill(MOSS2, 0, 0.41, 1, 0.565).seam([[0, 0.41], [1, 0.41]], 1.8).seam([[0, 0.565], [1, 0.565]], 1.8);
    for (let i = 0; i < 22; i++) pen.shape([[(i + 0.1) / 22, 0.55], [(i + 0.5) / 22, 0.425], [(i + 0.9) / 22, 0.55]], STRAW);
  });
  // Its lower edge is the ends of the reeds, cut in points.
  S.cloth(yoke().surface, 48, 6, (s, t) => [s, t * (0.9 + 0.1 * abs(((s * 16) % 1) * 2 - 1))], { spot: reeds }, { round: true, out: 0.006, thick: 0.006 });
  b.stud({ ...torso, ...yoke() }, 0.56, 0.35, [0.02, 0.008, 0.007], wood, { out: 0.018, turn: -0.5 });
  b.stud({ ...torso, ...yoke() }, 0.545, 0.72, [0.02, 0.008, 0.007], wood, { out: 0.018, turn: -0.5 });

  // ---- sleeves, bracers and hands
  const sleeve = b.spot(0.3, 0.42, (pen) => { pen.fill(LINEN); wrinkles(pen, 0.62, 6, 3); wrinkles(pen, 0.76, 5, 2.6); wrinkles(pen, 0.93, 7, 3); fold(pen, [0.3, 0.2], [0.36, 0.5], 2.4); fold(pen, [0.72, 0.24], [0.66, 0.5], 2.4); pen.fill(MOSS, 0, 0.3, 1, 0.345).seam([[0, 0.3], [1, 0.3]], 1.5).seam([[0, 0.345], [1, 0.345]], 1.5); });
  const bracer = b.spot(0.24, 0.17, (pen) => {
    pen.fill(LEATHER);
    border(pen, 0.88, 1, LEATHER2); pen.fill(LEATHER2, 0, 0, 1, 0.12).seam([[0, 0.12], [1, 0.12]], 1.8);
    for (let i = 0; i < 5; i++) { const y = 0.2 + i * 0.14; pen.brush([[0.06, y], [-0.06, y + 0.1]], 2.4, LINEN, { from: 1, to: 1 }).brush([[0.94, y], [1.06, y + 0.1]], 2.4, LINEN, { from: 1, to: 1 }); }
    pen.shape([[0.5, 0.2], [0.62, 0.5], [0.5, 0.8], [0.38, 0.5]], MOSS2).brush([[0.5, 0.24], [0.5, 0.76]], 2, STRAW).brush([[0.44, 0.44], [0.5, 0.52], [0.56, 0.44]], 2, STRAW);
    pen.seam([[0.5, 0.2], [0.62, 0.5], [0.5, 0.8], [0.38, 0.5], [0.5, 0.2]], 1.5);
  });
  both((side) => {
    S.tube(b.limb('arm', side, [[-0.3, 0.04, 0.05, 0.05], [-0.05, 0.05, 0.056, 0.056], [0.15, 0.05, 0.054, 0.054], [0.6, 0.043, 0.045, 0.045], [1, 0.041, 0.044, 0.046], [1.22, 0.05, 0.052, 0.05], [1.38, 0.044, 0.046, 0.044]]), 16, 20, { spot: sleeve }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('arm', side, [[1.28, 0.042, 0.044, 0.042], [1.6, 0.035, 0.038, 0.036], [1.98, 0.027, 0.03, 0.029]]).surface, 14, 4, (s, t) => [s, t], { spot: bracer, kind: 'leather' }, { round: true, out: 0, thick: 0.006, mirrorPaint: side < 0 });
    b.hand(side, SKIN, SKIN2, 1);
  });

  // ---- ears, tail, hair
  const dusk = hair(b, DUSK, '#34414f');
  const night = flat(b, '#1d2027', 'hair', 0.8);
  const pale = flat(b, '#e9dcc2', 'hair', 0.7);
  both((side) => b.ear(side, { fur: DUSK, inside: '#d79a86', tuft: night, pale, tip: '#15161b' }));
  const tail = b.spot(0.16, 0.95, (pen) => { pen.fill(DUSK); pen.fill('#1d2027', 0, 0.9, 1, 1); for (let i = 0; i < 14; i++) { const x = (i + 0.5) / 14; pen.brush([[x, 0.92], [x + 0.02, 0.86], [x - 0.01, 0.8 + 0.06 * pen.roll()]], 7, '#1d2027', { from: 1, belly: 0.1 }); } for (let i = 0; i < 30; i++) { const [x, y] = [pen.roll(), 0.03 + 0.8 * pen.roll()]; pen.brush([[x, y], [x + 0.03, y + 0.02], [x + 0.02, y + 0.05]], 1.8); } });
  b.tail({ spot: tail, kind: 'hair' }, (t) => lerp(0.021, 0.019, t) + 0.007 * smooth(0.5, 0.95, t), { look: night, long: 0.13, wide: 0.021, count: 7 });

  b.scalp((az) => lerp(0.62, 0.16, smooth(38, 105, abs(az))), dusk, 1.07);
  // Long hair parted on one side: a deep fringe that sweeps over, side locks, and the back gathered in a braid over one shoulder.
  const lock = (path: V[], wide: number, more = {}) => b.lock(path, wide, dusk, more);
  lock([[20, 0.985, 1.05], [14, 0.86, 1.14], [2, 0.68, 1.15], [-9, 0.5, 1.12]], 0.1);
  lock([[20, 0.98, 1.06], [-4, 0.88, 1.15], [-22, 0.68, 1.16], [-31, 0.44, 1.12]], 0.115);
  lock([[16, 0.98, 1.06], [-28, 0.9, 1.14], [-46, 0.68, 1.15], [-50, 0.36, 1.13], [-46, 0.12, 1.1]], 0.12);
  lock([[24, 0.985, 1.05], [30, 0.87, 1.14], [29, 0.66, 1.15], [20, 0.47, 1.12]], 0.105);
  lock([[28, 0.98, 1.05], [48, 0.87, 1.14], [50, 0.64, 1.15], [42, 0.37, 1.12]], 0.11);
  lock([[34, 0.97, 1.05], [64, 0.84, 1.14], [66, 0.55, 1.15], [60, 0.2, 1.14], [52, -0.08, 1.06]], 0.115);
  lock([[14, 0.985, 1.07], [-50, 0.9, 1.13], [-72, 0.66, 1.15], [-72, 0.32, 1.14], [-62, 0.02, 1.06]], 0.13);
  // Round the sides and the back, all drawn towards the braid at their left.
  for (const [a, h, w] of [[88, 0.0, 0.14], [112, 0.06, 0.15], [136, 0.08, 0.15], [160, 0.06, 0.15], [-176, 0.02, 0.15], [-152, -0.02, 0.15], [-128, -0.05, 0.14], [-102, -0.03, 0.14], [-84, 0.06, 0.12]] as const) {
    const to = lerp(a < 0 ? a + 360 : a, 232, 0.42);
    lock([[a * 0.4, 1, 1.04], [a * 0.96, 0.86, 1.14], [lerp(a < 0 ? a + 360 : a, to, 0.35), 0.5, 1.16], [lerp(a < 0 ? a + 360 : a, to, 0.75), 0.22, 1.08], [to, h, 0.86]], w, { belly: 0.5 });
  }
  // The braid: plaits that lie over each other, left and right, down over her left shoulder.
  const plait = [[-0.07, 1.475, 0.06], [-0.092, 1.43, 0.012], [-0.108, 1.38, -0.05], [-0.113, 1.31, -0.098], [-0.11, 1.24, -0.118], [-0.104, 1.17, -0.12], [-0.1, 1.12, -0.112]] as V[];
  braid(b, dusk, plait, 9, 0.034);
  const last = plait[plait.length - 1];
  b.shape.lump({ p: last, w: { hair3: 1 } }, [0.016, 0.014, 0.016], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], flat(b, RUST, 'cloth', 0.9));
  for (const [x, z, l] of [[0, -0.012, 0.09], [-0.014, 0, 0.075], [0.014, 0.002, 0.07], [0, 0.012, 0.08]] as const) S.lock([add(last, [0, -0.006, 0]), add(last, [x, -l * 0.45, z]), add(last, [x * 0.6, -l, z * 0.5])], (t) => 0.014 * (t < 0.35 ? lerp(0.6, 1, t / 0.35) : cos(((t - 0.35) / 0.65) * PI / 2)), () => [x || 0.1, 0, z || -1], dusk, () => ({ hair3: 1 }), { steps: 6, thick: 0.6 });
  // A heron's feather and a red cord behind the ear on the other side.
  feather(b, [[58, 0.78, 1.16], [80, 0.72, 1.24], [104, 0.6, 1.32]], LINEN, INK);

  return {
    body: b,
    face: {
      skin: SKIN, deep: SKIN2, iris: '#d6932f', irisDeep: '#8a4a1d', irisLight: '#f4cf6a', brow: '#34414f',
      eye: { out: 0.163, at: 0.425, wide: 0.178, tall: 0.108, tilt: 0.026, lash: 1 }, brows: { up: 0.105, thick: 12, slope: 0.022, long: 1 },
      mouth: { wide: 0.062, smile: 0.009, at: 0.142 }, nose: 1,
      marks: (pen) => { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pen.brush([[s * (0.185 + i * 0.022), 0.315], [s * (0.172 + i * 0.022), 0.285]], 5, '#b5573f', { from: 0.5 }); },
    },
    manner: { rest: [{ at: [0.205, -0.03, -0.01], elbow: [0.3, 0, 1], turn: 0 }, { at: [0.205, 0.145, -0.055], elbow: [1, 0, 0.9], turn: 1 }], lean: 1, pace: 1, lively: 0.9, feet: [0.14, 0.24] },
  };
}

// ---------- things people carry ----------

/** A coil of rope flat against something. */
function coil(b: Body, spot: Spot, on: Parameters<Body['stud']>[0], u: number, v: number, big: number, thick: number): void {
  const p = on.surface(u, v, 0.012);
  const o = p.n!;
  const x: V = [-o[2], 0, o[0]];
  for (const [k, out, grow] of [[0, 0, 1], [1, 0.011, 0.9], [2, 0.006, 1.13]] as const) {
    b.shape.sheet(20, 5, (s, t) => {
      const [a, c] = [s * 2 * PI, t * 2 * PI];
      const r = big * grow + thick * cos(c) + 0.003 * sin(a * 3 + k);
      const at = add(add(add(p.p, x, cos(a) * r), [0, 1, 0], sin(a) * r * 1.15 - big), o, out + thick * sin(c) + 0.008);
      return { p: at, w: p.w };
    }, { spot, kind: 'leather', line: 0.8 });
  }
  b.shape.lump({ p: add(add(p.p, o, 0.014), [0, 1, 0], 0.01), w: p.w }, [0.012, 0.026, 0.016], [x, [0, 1, 0], o], { spot, kind: 'leather' }, { n: 4 });
}
/** A small climbing hook with two points. */
function hook(b: Body, look: Look, on: Parameters<Body['stud']>[0], u: number, v: number): void {
  const p = on.surface(u, v, 0.03);
  const o = p.n!;
  const x: V = [-o[2], 0, o[0]];
  const at = (a: number, c: number): V => add(add(add(p.p, x, a), [0, 1, 0], c), o, 0);
  b.shape.lock([at(0, 0.05), at(0, 0), at(0, -0.045)], () => 0.006, () => o, { ...look, line: 0.8 }, () => p.w, { steps: 4, thick: 1 });
  for (const s of [-1, 1]) b.shape.lock([at(0, -0.035), at(s * 0.02, -0.055), at(s * 0.042, -0.035), at(s * 0.046, -0.005)], (t) => 0.007 * (1 - t) ** 0.5, () => o, { ...look, line: 0.8 }, () => p.w, { steps: 7, thick: 1 });
}
function braid(b: Body, look: Look, path: V[], count: number, wide: number): void {
  const last = path.length - 1;
  const at = (t: number): V => { const k = Math.min(last - 1e-4, max(0, t * last)); const i = Math.floor(k); return [0, 1, 2].map((c) => lerp(path[i][c], path[i + 1][c], k - i)) as V; };
  const bones = (t: number) => (t < 0.33 ? { hair1: 1 - t * 1.5, hair2: t * 1.5 } : t < 0.66 ? { hair2: 1 - (t - 0.33) * 1.5, hair3: (t - 0.33) * 1.5 } : { hair3: 1 }) as Record<string, number>;
  for (let i = 0; i < count; i++) for (const s of [-1, 1]) {
    const t = (i + (s > 0 ? 0.5 : 0)) / count;
    const [a, m, c] = [at(t - 0.02), at(t + 0.07), at(t + 0.17)];
    const w = wide * (1 - 0.35 * t);
    // Which way is out: away from the body, forward and to their left.
    const out: V = t < 0.25 ? [-0.9, 0.1, 0.3] : [-0.45, 0.1, -0.9];
    const side: V = [out[2], 0, -out[0]];
    b.shape.lock([add(add(a, side, s * w * 0.95), out, -0.004), add(add(m, side, s * w * 0.5), out, w * 0.42), add(add(c, side, -s * w * 0.3), out, w * 0.1)], (k) => w * 0.72 * sin(PI * (0.14 + 0.8 * k)) ** 0.7, () => out, look, () => bones(t + 0.05), { steps: 6, thick: 0.75 });
  }
  void cos;
}
function feather(b: Body, path: V[], pale: string, dark: string): void {
  const spot = b.spot(0.05, 0.16, (pen) => { pen.fill(pale); pen.fill(dark, 0, 0.72, 1, 1).brush([[0.5, 0], [0.5, 1]], 1.6); for (let i = 0; i < 12; i++) { const y = 0.1 + i * 0.07; pen.brush([[0.5, y], [0.1, y + 0.08]], 0.9).brush([[0.5, y], [0.9, y + 0.08]], 0.9); } });
  b.lock(path, 0.045, { spot, kind: 'cloth', line: 0.8 }, { thick: 0.12, belly: 0.6, root: 0.3 });
}

export const FOLK: Record<CatId, () => Person> = { 'cat-woman': woman, 'cat-man': woman, 'cat-girl': woman, 'cat-boy': woman };
