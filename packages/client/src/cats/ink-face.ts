/** The drawn faces of the inked cat people: eyes that look about, half shut and shut, and mouths, each a small drawing of its own. */
import type * as THREE from 'three';
import { INK, Pen, dice, picture } from './ink-paint';

type P = [number, number];
export const GAZES = ['ahead', 'left', 'right', 'half', 'shut', 'glad'] as const;
export const MOUTHS = ['rest', 'little', 'open', 'wide', 'round', 'grin'] as const;
export type Gaze = (typeof GAZES)[number];
export type Mouth = (typeof MOUTHS)[number];

/** Places on a face are in heads: 0 is the chin and the middle, 1 the crown. */
export const EYES = { x: 0.4, y0: 0.2, y1: 0.66 };
export const LIPS = { x: 0.24, y0: 0.045, y1: 0.245 };
const TILE = { eyes: [640, 368] as P, lips: [384, 160] as P };
/** Right of this on the sheet are the mouths, and that far to a side a mouth can slide. */
export const MOUTHS_FROM = (2 * 640) / (2 * 640 + 384);
export const SLIDE = (0.075 / 0.48) * (1 - MOUTHS_FROM);
const SIZE: P = [2 * TILE.eyes[0] + TILE.lips[0], Math.max(3 * TILE.eyes[1], 6 * TILE.lips[1])];
/** Where a drawing is on the sheet of faces. */
export const placeOf = (what: 'eyes' | 'lips', n: number): { x: number; y: number; w: number; h: number } => {
  const [w, h] = TILE[what];
  const [x, y] = what === 'eyes' ? [(n % 2) * w, Math.floor(n / 2) * h] : [2 * TILE.eyes[0], n * h];
  return { x: (x + 2) / SIZE[0], y: 1 - (y + 2) / SIZE[1], w: (w - 4) / SIZE[0], h: (h - 4) / SIZE[1] };
};

export interface FaceLook {
  skin: string; deep: string;
  iris: string; irisDeep: string; irisLight: string;
  brow: string;
  /** Eyes: how far out, how high, how wide, how tall, and how much the outer corner stands up. */
  eye: { out: number; at: number; wide: number; tall: number; tilt: number; lash: number };
  /** Of the brow: how high over the eye, how thick, and how much it slopes to the nose. */
  brows: { up: number; thick: number; slope: number; long: number };
  mouth: { wide: number; smile: number; at: number; lip?: string };
  nose: number;
  marks?: (pen: Pen) => void;
}

/** Draws in heads instead of parts of a spot. `mm` are thousandths of a head. */
class FacePen extends Pen {
  constructor(ctx: CanvasRenderingContext2D, private readonly box: { x: number; y0: number; y1: number }, private readonly px: number, private readonly py: number, pw: number, ph: number, seed: number) { super(ctx, px, py, pw, ph, dice(seed), ph / (box.y1 - box.y0) / 1000); }
  // The one who looks sees their right side on the left.
  override at([x, y]: P): P { return [this.px + ((this.box.x - x) / (2 * this.box.x)) * this.w, this.py + ((this.box.y1 - y) / (this.box.y1 - this.box.y0)) * this.h]; }
  clipTo(points: P[], draw: () => void): void {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(...this.at(p)) : ctx.moveTo(...this.at(p))));
    ctx.clip();
    draw();
    ctx.restore();
  }
}
/** A smooth closed way through a few places. */
function round(points: P[], steps = 8): P[] {
  const n = points.length;
  return points.flatMap((_, i) => Array.from({ length: steps }, (_, j) => {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    const k = j / steps;
    return [0, 1].map((q) => b[q] + 0.5 * k * (c[q] - a[q] + k * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + k * (3 * (b[q] - c[q]) + d[q] - a[q])))) as P;
  }));
}

function eyes(pen: FacePen, f: FaceLook, gaze: Gaze): void {
  f.marks?.(pen);
  const { eye: e, brows: b } = f;
  for (const side of [1, -1]) {
    // `a` goes out from the nose, `c` goes up, both from the middle of the eye.
    const at = (a: number, c: number): P => [side * (e.out + a * e.wide), e.at + c * e.tall + a * e.tilt];
    const shut = gaze === 'shut' || gaze === 'glad';
    const top = gaze === 'half' ? 0.1 : 0.5;
    const bend = gaze === 'glad' ? 0.42 : -0.3;
    if (!shut) {
      const white = round([at(-0.5, -0.12), at(-0.33, top * 0.72), at(0, top), at(0.32, top * 0.82), at(0.5, 0.1), at(0.3, -0.38), at(0, -0.5), at(-0.3, -0.42)]);
      pen.shape(white, '#f3ece0');
      pen.clipTo(white, () => {
        const look = gaze === 'left' ? 0.15 : gaze === 'right' ? -0.15 : 0;
        const a = (q: number) => q + side * look - 0.02;
        const r = 0.3;
        const ball = (k: number, up = 0) => round([at(a(-r * k), up), at(a(-r * 0.7 * k), 0.4 * k + up), at(a(0), 0.56 * k + up), at(a(r * 0.7 * k), 0.4 * k + up), at(a(r * k), up), at(a(r * 0.7 * k), -0.4 * k + up), at(a(0), -0.54 * k + up), at(a(-r * 0.7 * k), -0.4 * k + up)]);
        pen.shape(ball(1.13), INK).shape(ball(0.96), f.iris);
        pen.clipTo(ball(0.96), () => {
          pen.shape([at(-1, 1), at(1, 1), at(1, 0.1), at(a(0.1), 0), at(a(-0.1), 0), at(-1, 0.1)], f.irisDeep);
          pen.shape(round([at(a(-0.17), -0.28), at(a(0), -0.2), at(a(0.17), -0.28), at(a(0), -0.47)]), f.irisLight);
        });
        pen.shape(round([at(a(-0.085), 0.02), at(a(0), 0.34), at(a(0.085), 0.02), at(a(0), -0.28)]), INK);
        // The shadow of the lid, and the light in the eye, which is on the same side in both.
        pen.shape([at(-0.7, 0.8), at(0.7, 0.8), at(0.6, top - 0.24), at(0, top - 0.13), at(-0.6, top - 0.34)], 'rgba(40,26,44,0.5)');
        const shine = a(side * 0.12);
        pen.shape(round([at(shine - 0.07, 0.2), at(shine, 0.34), at(shine + 0.07, 0.2), at(shine, 0.07)]), '#fffdf6');
        pen.shape(round([at(shine - side * 0.22 - 0.028, -0.24), at(shine - side * 0.22, -0.18), at(shine - side * 0.22 + 0.028, -0.24), at(shine - side * 0.22, -0.3)]), '#fffdf6');
      });
      // The heavy upper lid, drawn as one dark shape that is thickest outside.
      const lid = 0.15 * e.lash;
      pen.shape(round([at(-0.55, -0.16), at(-0.36, top * 0.72 + 0.02), at(0, top + 0.03), at(0.34, top * 0.86 + 0.04), at(0.53, 0.14), at(0.68, 0.2), at(0.47, top * 0.8 + lid * 1.3), at(0.05, top + lid * 1.25), at(-0.36, top * 0.8 + lid * 0.7)], 6), INK);
      if (e.lash > 0.8) pen.brush([at(0.46, top * 0.7), at(0.62, top * 0.9), at(0.72, top * 1.25)], 13 * e.lash, INK, { from: 1, belly: 0.05 });
      pen.brush([at(-0.3, top + 0.24), at(0.05, top + 0.38), at(0.46, top + 0.2)], 4.5);
      // Below, only the outer part of the line.
      pen.brush([at(0.53, 0.05), at(0.33, -0.39), at(0.03, -0.53), at(-0.2, -0.49)], 8, INK, { from: 0.9, belly: 0.2 });
    } else {
      const line: P[] = [at(-0.5, -0.1), at(-0.25, -0.1 + bend * 0.75), at(0.05, -0.1 + bend), at(0.32, -0.1 + bend * 0.7), at(0.56, -0.05)];
      pen.brush(line, 24 * (0.6 + 0.4 * e.lash), INK, { from: 0.25, to: 0.35, belly: 0.65 });
      if (gaze === 'shut' && e.lash > 0.8) for (const k of [0.2, 0.42]) pen.brush([at(k, -0.1 + bend * 0.8), at(k + 0.1, -0.32 + bend * 0.6)], 9, INK, { from: 1, belly: 0.05 });
      pen.brush([at(-0.28, 0.3), at(0.05, 0.4), at(0.42, 0.26)], 4);
    }
    const lift = gaze === 'glad' ? 0.02 : gaze === 'half' || gaze === 'shut' ? -0.01 : 0;
    const brow = (k: number): P => [side * (e.out + (-0.55 + 1.15 * k * b.long) * e.wide), e.at + b.up + lift + b.slope * k + 0.022 * Math.sin(k * Math.PI) - (k > 0.7 ? (k - 0.7) * 0.07 : 0)];
    pen.brush([0, 0.25, 0.5, 0.75, 1].map(brow), b.thick + 6, INK, { from: 0.7, belly: 0.25 });
    pen.brush([0.06, 0.25, 0.5, 0.75].map(brow), b.thick - 2, f.brow, { from: 0.7, belly: 0.25 });
  }
  // A nose is a small shadow and one tick of the brush.
  const n = f.nose;
  pen.shape([[0.004, 0.3], [-0.03 * n, 0.262], [-0.012 * n, 0.25], [0.014 * n, 0.254]], f.deep);
  pen.brush([[0.016 * n, 0.256], [-0.004, 0.25], [-0.022 * n, 0.258]], 8, INK, { from: 0.3, to: 0.3 });
  pen.brush([[-0.016 * n, 0.3], [-0.024 * n, 0.35]], 4, INK);
}

function lips(pen: FacePen, f: FaceLook, mouth: Mouth): void {
  const { wide: w, smile: s, at } = f.mouth;
  const [up, low] = ({ rest: [0, 0], little: [0.008, 0.026], open: [0.012, 0.056], wide: [0.016, 0.088], round: [0.02, 0.05], grin: [0.006, 0.05] } as Record<Mouth, P>)[mouth];
  const half = w * ({ rest: 1, little: 0.72, open: 0.85, wide: 1, round: 0.5, grin: 1.2 } as Record<Mouth, number>)[mouth];
  const corner = mouth === 'grin' ? s + 0.014 : mouth === 'round' ? 0 : s;
  if (mouth === 'rest') {
    pen.brush([[half, at + corner], [half * 0.45, at - 0.002], [0, at + 0.003], [-half * 0.45, at - 0.002], [-half, at + corner]], 10, INK, { from: 0.35, to: 0.35, belly: 0.5 });
    pen.brush([[half, at + corner - 0.004], [half + 0.008, at + corner + 0.008]], 7);
    pen.brush([[0.022, at - 0.036], [0, at - 0.04], [-0.024, at - 0.035]], 5, INK);
    return;
  }
  const hole = round([[half, at + corner], [half * 0.5, at + up + corner * 0.3], [0, at + up * 0.8], [-half * 0.5, at + up + corner * 0.3], [-half, at + corner], [-half * 0.62, at - low * 0.72], [0, at - low], [half * 0.62, at - low * 0.72]]);
  pen.shape(hole, '#4a1719');
  pen.clipTo(hole, () => {
    if (mouth !== 'little') pen.shape(round([[half * 0.7, at - low], [0, at - low * 0.45], [-half * 0.7, at - low], [0, at - low * 1.7]]), '#c8645c');
    if (mouth !== 'round') {
      const t = mouth === 'little' ? 0.01 : 0.017;
      pen.shape([[0.2, at + 0.06], [-0.2, at + 0.06], [-0.2, at + up - t], [-half * 0.62, at + up - t], [-half * 0.5, at + up - t * 1.75], [-half * 0.38, at + up - t], [half * 0.38, at + up - t], [half * 0.5, at + up - t * 1.75], [half * 0.62, at + up - t], [0.2, at + up - t]], '#f6efe2');
    }
  });
  pen.brush([[half * 1.06, at + corner], [half * 0.5, at + up + corner * 0.3], [0, at + up * 0.8], [-half * 0.5, at + up + corner * 0.3], [-half * 1.06, at + corner]], 12, INK, { from: 0.4, to: 0.4, belly: 0.5 });
  pen.brush([[half * 0.97, at + corner * 0.5], [half * 0.62, at - low * 0.74], [0, at - low], [-half * 0.62, at - low * 0.74], [-half * 0.97, at + corner * 0.5]], 7, INK, { from: 0.4, to: 0.4, belly: 0.5 });
  pen.brush([[0.02, at - low - 0.022], [-0.022, at - low - 0.021]], 4);
}

export function faces(f: FaceLook): THREE.Texture {
  return picture(...SIZE, (ctx) => {
    const tile = (what: 'eyes' | 'lips', n: number, draw: (pen: FacePen) => void) => {
      const [w, h] = TILE[what];
      const [x, y] = what === 'eyes' ? [(n % 2) * w, Math.floor(n / 2) * h] : [2 * TILE.eyes[0], n * h];
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      draw(new FacePen(ctx, what === 'eyes' ? EYES : LIPS, x, y, w, h, n * 31 + 3));
      ctx.restore();
    };
    GAZES.forEach((g, n) => tile('eyes', n, (pen) => eyes(pen, f, g)));
    MOUTHS.forEach((m, n) => tile('lips', n, (pen) => lips(pen, f, m)));
  });
}
