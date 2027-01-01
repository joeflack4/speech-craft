/** What the clothes of the inked cat people have in common: folds, hems, borders, shadows, and the things they carry. */
import { Body, PROPS } from './ink-body';
import type { FaceLook } from './ink-face';
import { INK, type Draw, type Pen, type Spot } from './ink-paint';
import { add, tube, type Kind, type Look, type Tube, type V, type Weights } from './ink-shape';
import type { Side } from './ink-body';

const { sin, cos, PI, min } = Math;
export type P = [number, number];

/** How somebody moves: where the hands rest, and how lively they are. Places are from the middle of the hips, in metres. */
export interface Manner {
  /** Each hand, right then left: where it rests (`x` is outward), and which way the elbow points. */
  rest: { at: V; elbow: V; turn?: number; curl?: number }[];
  /** Weight on one leg: how far the hips go over. */
  lean: number;
  pace: number; lively: number;
  feet: [number, number];
  earsBack?: number;
}
export interface Person { body: Body; face: FaceLook; manner: Manner; }

// ---------- brushwork that many clothes share ----------

/** A fold that runs out of a gathered place. */
export const fold = (pen: Pen, a: P, b: P, mm = 2.6, bend = 0.03) => pen.brush([a, [(a[0] + b[0]) / 2 + bend, (a[1] + b[1]) / 2], b], mm * 1.35, INK, { from: 1, belly: 0.08 });
/** Cloth that hangs: long folds from above and from below. */
export const drape = (pen: Pen, count: number, { top = 0, bottom = 1, mm = 2.6, deep = '' } = {}) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.2 + pen.roll() * 0.6) / count;
    const l = 0.35 + 0.45 * pen.roll();
    if (deep && i % 2) pen.shape([[x, bottom], [x + 0.022, bottom], [x + 0.01, bottom - (bottom - top) * l * 1.1]], deep);
    // Every third fold is deep, and the brush fills it with black.
    pen.brush([[x, bottom], [x + 0.006, bottom - (bottom - top) * l * 0.5], [x + 0.014 * (pen.roll() - 0.5), bottom - (bottom - top) * l]], mm * (i % 3 === 1 ? 3.4 : 1.25), INK, { from: 1, belly: 0.02 });
    if (i % 3 === 0) pen.brush([[x + 0.03, top], [x + 0.028, top + (bottom - top) * 0.2], [x + 0.035, top + (bottom - top) * 0.34]], mm * 1.9, INK, { from: 1, belly: 0.05 });
  }
};
/** The wrinkles of a sleeve or a trouser leg round a joint. */
export const wrinkles = (pen: Pen, t: number, count = 5, mm = 2.4) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.3 * pen.roll()) / count;
    const y = t + 0.05 * (pen.roll() - 0.5);
    pen.brush([[x, y - 0.03], [x + 0.07, y + 0.012], [x + 0.17, y - 0.018 + 0.03 * pen.roll()]], mm * (0.7 + 0.5 * pen.roll()), INK, { from: 0.15, belly: 0.3 });
  }
};
/** Our folk's river: a row of curling waves. */
export const waves = (pen: Pen, t: number, high: number, count: number, colour: string, mm: number) => {
  for (let i = 0; i < count; i++) {
    const [a, d] = [i / count, 1 / count];
    pen.brush([[a, t + high / 2], [a + d * 0.35, t + high * 0.3], [a + d * 0.6, t - high / 2], [a + d * 0.86, t - high * 0.28], [a + d * 0.78, t + high * 0.1], [a + d * 0.62, t - high * 0.02]], mm, colour, { from: 0.5, to: 0.3 });
  }
};
export const leaves = (pen: Pen, t: number, high: number, count: number, colour: string) => {
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) / count;
    const d = 0.34 / count;
    pen.shape([[x, t - high / 2], [x + d, t], [x, t + high / 2], [x - d, t]], colour, true);
    pen.brush([[x, t - high * 0.35], [x, t + high * 0.4]], 1.1);
  }
};
/** Painted fish, one after the other. */
export const fish = (pen: Pen, t: number, high: number, count: number, colour: string, from = 0, to = 1) => {
  for (let i = 0; i < count; i++) {
    const d = (to - from) / count;
    const x = from + (i + 0.5) * d;
    const [l, h] = [d * 0.36, high / 2];
    pen.shape([[x - l, t], [x - l * 0.4, t - h * 0.8], [x + l * 0.3, t - h * 0.45], [x + l * 0.62, t], [x + l * 0.3, t + h * 0.45], [x - l * 0.4, t + h * 0.8]], colour, true);
    pen.shape([[x + l * 0.45, t], [x + l * 1.1, t - h * 0.8], [x + l * 0.9, t], [x + l * 1.1, t + h * 0.8]], colour);
    pen.dot(x - l * 0.6, t - h * 0.15, high * 30).brush([[x - l * 0.25, t - h * 0.6], [x - l * 0.1, t], [x - l * 0.25, t + h * 0.6]], 1.8).brush([[x + l * 0.1, t], [x + l * 0.5, t]], 1.4);
  }
};
export const strokesOfFur = (pen: Pen, count: number, to: number) => { for (let i = 0; i < count; i++) { const [x, y] = [pen.roll(), 0.03 + (to - 0.08) * pen.roll()]; pen.brush([[x, y], [x + 0.03, y + 0.025], [x + 0.02, y + 0.06]], 2); } };
/** A border at the foot of a spot, with its seam. */
export const border = (pen: Pen, from: number, to: number, colour: string, mm = 1.8) => { pen.fill(colour, -0.01, from, 1.01, to); pen.seam([[-0.01, from], [0.5, from], [1.01, from]], mm); };
/** The shadow of what lies over the top of a piece: solid, and brushed out below. */
export const shaded = (pen: Pen, t: number, count: number, { colour = 'rgba(38,24,40,0.42)', teeth = 0.06, at = () => 0 }: { colour?: string; teeth?: number; at?: (s: number) => number } = {}) => {
  const edge: P[] = [];
  for (let i = 0; i <= count; i++) { const s = min(1, (i + (i && i < count ? 0.6 * (pen.roll() - 0.5) : 0)) / count); edge.push([s, t + at(s) + teeth * 0.15 * pen.roll()]); if (i < count) edge.push([s + (0.35 + 0.3 * pen.roll()) / count, t + at(s) + teeth * (0.15 + 1.2 * pen.roll() ** 1.6)]); }
  pen.shape([[-0.02, -0.02], ...edge, [1.02, t], [1.02, -0.02]], colour);
};

/** A few looks that only have a colour and some strokes. */
export const flat = (b: Body, colour: string, kind: Kind = 'cloth', line = 1, draw?: Draw, w = 0.05, h = 0.05): Look => ({ kind, line, spot: b.spot(w, h, (pen) => { pen.fill(colour); draw?.(pen); }) });
export const hair = (b: Body, colour: string, dark?: string, shine?: string): Look => ({
  kind: 'hair', spot: b.spot(0.07, 0.24, (pen) => {
    pen.fill(colour);
    if (dark) for (let i = 0; i < 4; i++) { const x = 0.14 + i * 0.24; pen.shape([[x - 0.06, 1.02], [x + 0.06, 1.02], [x + 0.01, 0.45 + 0.2 * pen.roll()]], dark); }
    if (shine) pen.brush([[0.24, 0.16], [0.27, 0.3], [0.33, 0.46]], 3.4, shine).brush([[0.58, 0.12], [0.57, 0.28], [0.54, 0.4]], 4.4, shine).brush([[0.74, 0.3], [0.7, 0.44], [0.66, 0.54]], 2.4, shine);
    pen.brush([[0.32, 0.02], [0.36, 0.3], [0.45, 0.72]], 1.5).brush([[0.66, 0.1], [0.62, 0.5], [0.54, 0.9]], 2.2).brush([[0.5, 0.35], [0.49, 0.65], [0.5, 0.97]], 1.7).brush([[0.86, 0.0], [0.82, 0.16], [0.76, 0.34]], 1.8).brush([[0.16, 0.5], [0.24, 0.72], [0.4, 0.95]], 2);
  }),
});

export const both = (draw: (side: Side) => void) => { draw(-1); draw(1); };

// ---------- things people carry ----------

/** A coil of rope flat against something. */
export function coil(b: Body, spot: Spot, on: Tube, u: number, v: number, big: number, thick: number): void {
  const p = on.surface(u, v, 0.012);
  const o = p.n!;
  const x: V = [-o[2], 0, o[0]];
  for (const [k, out, grow] of [[0, 0, 1], [1, 0.011, 0.9], [2, 0.006, 1.13]] as const) {
    b.shape.sheet(b.shape.n(20, 12), b.shape.n(5, 4), (s, t) => {
      const [a, c] = [s * 2 * PI, t * 2 * PI];
      const r = big * grow + thick * cos(c) + 0.003 * sin(a * 3 + k);
      const at = add(add(add(p.p, x, cos(a) * r), [0, 1, 0], sin(a) * r * 1.15 - big), o, out + thick * sin(c) + 0.008);
      return { p: at, w: p.w };
    }, { spot, kind: 'leather', line: 0.8 });
  }
  b.shape.lump({ p: add(add(p.p, o, 0.014), [0, 1, 0], 0.01), w: p.w }, [0.012, 0.026, 0.016], [x, [0, 1, 0], o], { spot, kind: 'leather' }, { n: 4 });
}
/** A small climbing hook with two points. */
export function hook(b: Body, look: Look, on: Tube, u: number, v: number): void {
  const p = on.surface(u, v, 0.03);
  const o = p.n!;
  const x: V = [-o[2], 0, o[0]];
  const at = (a: number, c: number): V => add(add(add(p.p, x, a), [0, 1, 0], c), o, 0);
  b.shape.lock([at(0, 0.05), at(0, 0), at(0, -0.045)], () => 0.006, () => o, { ...look, line: 0.8 }, () => p.w, { steps: 4, thick: 1 });
  for (const s of [-1, 1]) b.shape.lock([at(0, -0.035), at(s * 0.02, -0.055), at(s * 0.042, -0.035), at(s * 0.046, -0.005)], (t) => 0.007 * (1 - t) ** 0.5, () => o, { ...look, line: 0.8 }, () => p.w, { steps: 7, thick: 1 });
}



/** What they can have in their hands, each on a bone of its own, which is shrunk to nothing while it isn't in use. */
export function held(b: Body, size: number, { wood, cord, straw, band, deep }: { wood: string; cord: string; straw: string; band: string; deep: string }): void {
  const { shape: S } = b;
  const on = (bone: string) => (): Weights => ({ [bone]: 1 });
  const up = (bone: keyof typeof PROPS, rows: readonly (readonly [number, number])[]): Tube => tube(rows.map(([y, r]) => ({ at: [0, PROPS[bone][1] + y, 0], w: r, f: r, bones: { [bone]: 1 } })));
  const stick = flat(b, wood, 'leather', 0.9, (pen) => { pen.brush([[0.3, 0], [0.36, 0.5], [0.3, 1]], 1.6).brush([[0.7, 0.1], [0.66, 0.6]], 1.4); }, 0.04, 0.3);
  const bound = flat(b, cord, 'cloth', 0.9, (pen) => { for (let i = 0; i < 5; i++) pen.brush([[-0.02, 0.1 + i * 0.2], [1.02, 0.16 + i * 0.2]], 1.6); });

  // A round basket of split willow with a hoop over it, and what is in it today.
  const k = size;
  const weave = b.spot(0.62, 0.17, (pen) => {
    pen.fill(straw);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 26; i++) { const x = (i + (j % 2) / 2) / 26; pen.brush([[x, (j + 0.95) / 7], [x + 0.018, (j + 0.2) / 7], [x + 0.036, (j + 0.95) / 7]], 2.6, INK, { from: 0.6, to: 0.6 }); }
    pen.fill(band, 0, 0.42, 1, 0.56).seam([[0, 0.42], [1, 0.42]], 2).seam([[0, 0.56], [1, 0.56]], 2);
    pen.fill(deep, 0, 0, 1, 0.1).seam([[0, 0.1], [1, 0.1]], 2.4);
    shaded(pen, 0.14, 24, { colour: INK, teeth: 0.08 });
  });
  const cup = up('basket', [[0.085 * k, 0.15 * k], [0.03 * k, 0.15 * k], [-0.05 * k, 0.134 * k], [-0.09 * k, 0.11 * k]]);
  S.cloth(cup.surface, 20, 4, (s, t) => [s, t], { spot: weave, kind: 'leather' }, { round: true, out: 0, thick: 0.009 });
  S.lump({ p: [0, 1 - 0.086 * k, 0], w: { basket: 1 } }, [0.11 * k, 0.008, 0.11 * k], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], { spot: weave, kind: 'leather' }, { nu: 16, nv: 4 });
  S.lock((t) => { const a = PI * t; return [cos(a) * 0.15 * k, 1 + (0.06 + 0.17 * sin(a)) * k, 0]; }, () => 0.011, (p) => [p[0], p[1] - 1, 0], { spot: bound.spot, kind: 'leather' }, on('basket'), { steps: 12, thick: 0.8, bow: 0 });
  const pear = flat(b, '#c9a53f', 'cloth', 0.9, (pen) => { pen.fill('#a4563a', 0, 0, 0.45, 1); });
  const green = flat(b, '#6d8445', 'cloth', 0.9);
  for (const [x, z, r, l] of [[0.05, 0.03, 0.05, 0], [-0.055, 0.02, 0.052, 1], [0, -0.065, 0.05, 0], [0.01, 0.075, 0.046, 1]] as const) S.lump({ p: [x * k, 1 + 0.065 * k, z * k], w: { basket: 1 } }, [r * k, r * 0.92 * k, r * k], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], l ? green : pear, { nu: 9, nv: 6 });

  // A rod, its line, and a quill for a float. The line has a bone too, so that it hangs down however the rod is held.
  const rod = up('rod', [[-0.2, 0.011], [0, 0.011], [0.4, 0.008], [1, 0.0055], [1.45, 0.003]]);
  S.tube(rod, 6, 12, stick, { caps: 'both' });
  for (const y of [-0.1, 0.25, 0.7, 1.1]) S.cloth(rod.surface, 6, 1, (s, t) => [s, (y + 0.2 + t * (y < 0 ? 0.16 : 0.022)) / 1.65], bound, { round: true, out: 0, thick: 0.003, inside: false });
  const tip = PROPS.line[1];
  S.lock([[0, tip, 0], [0.01, tip - 0.5, 0], [0, tip - 1.1, 0]], () => 0.0012, () => [0, 0, -1], { ...flat(b, INK, 'leather', 0.35), line: 0.35 }, on('line'), { steps: 6, thick: 1, bow: 0 });
  S.lock([[0, tip - 1.02, 0], [0, tip - 1.1, 0], [0, tip - 1.18, 0]], (t) => 0.011 * sin(PI * (0.1 + 0.85 * t)), () => [0, 0, -1], flat(b, '#e9dfca', 'leather', 0.9, (pen) => { pen.fill('#b8452f', 0, 0, 1, 0.45); }), on('line'), { steps: 7, thick: 1, bow: 0 });

  // A flute of elder wood.
  const pipe = up('flute', [[-0.02, 0.0115], [0.2, 0.0112], [0.38, 0.0125], [0.4, 0.0155]]);
  const holes = b.spot(0.08, 0.42, (pen) => { pen.fill(wood); for (let i = 0; i < 6; i++) pen.dot(0.5, 0.34 + i * 0.085, 7); pen.brush([[0.2, 0], [0.24, 0.5], [0.2, 1]], 1.6); pen.fill(cord, 0, 0.14, 1, 0.2).fill(cord, 0, 0.88, 1, 0.93); });
  S.tube(pipe, 8, 8, { spot: holes, kind: 'leather' }, { caps: 'both' });

  // A broom of birch twigs. Its end is at the bottom.
  S.tube(up('broom', [[1.28, 0.013], [0.5, 0.0125], [-0.02, 0.014]]), 6, 5, stick, { caps: 'both' });
  const twigs = b.spot(0.34, 0.3, (pen) => {
    pen.fill(straw);
    for (let i = 0; i < 34; i++) { const x = (i + pen.roll() * 0.7) / 34; pen.brush([[x, 0.16], [x + 0.01, 0.5], [x + 0.03 * (pen.roll() - 0.5), 1.02]], i % 4 ? 1.8 : 4.4, i % 3 ? INK : deep, { from: 0.4, belly: 0.8, to: 0.8 }); }
    pen.fill(cord, 0, 0.12, 1, 0.2).fill(cord, 0, 0.27, 1, 0.33);
  });
  const brush = up('broom', [[0.04, 0.02], [-0.03, 0.03], [-0.15, 0.062], [-0.27, 0.085]]);
  S.cloth(brush.surface, 14, 6, (s, t) => [s, t * (0.9 + 0.1 * Math.abs(((s * 7) % 1) * 2 - 1))], { spot: twigs, kind: 'leather' }, { round: true, out: 0, thick: 0.006 });
}
