/** The painted sheet of an inked cat person: every piece of them has a spot on it, drawn here with a brush that swells and thins. */
import * as THREE from 'three';

type P = [number, number];
/** Dots to a metre of cloth. */
export const DOTS = 760;
export const INK = '#14110f';
const { sin, cos, max, min, hypot, PI } = Math;

/** Chance that comes out the same each time, so that a person always looks the same. */
export function dice(seed: number): () => number {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface Spot { uv(s: number, t: number): P }
export type Draw = (pen: Pen) => void;

/** Draws in one spot. Places go from 0 to 1 over it, thicknesses are in millimetres of the real thing. */
export class Pen {
  constructor(readonly ctx: CanvasRenderingContext2D, readonly x: number, readonly y: number, readonly w: number, readonly h: number, readonly roll: () => number, readonly mm = DOTS / 1000) {}
  at([s, t]: P): P { return [this.x + s * this.w, this.y + t * this.h]; }

  fill(colour: string, s0 = 0, t0 = 0, s1 = 1, t1 = 1): this {
    this.ctx.fillStyle = colour;
    const [a, b] = this.at([s0, t0]);
    // The whole spot goes a little over its edge, so that nothing shines through a seam.
    const m = s0 === 0 && t0 === 0 && s1 === 1 && t1 === 1 ? 5 : 0;
    this.ctx.fillRect(a - m, b - m, (s1 - s0) * this.w + 2 * m, (t1 - t0) * this.h + 2 * m);
    return this;
  }

  private way(points: readonly P[], steps: number): P[] {
    const q = points.map((p) => this.at(p));
    const out: P[] = [];
    for (let i = 0; i < q.length - 1; i++) {
      const [a, b, c, d] = [q[i - 1] ?? q[i], q[i], q[i + 1], q[i + 2] ?? q[i + 1]];
      for (let j = 0; j < steps; j++) {
        const k = j / steps;
        out.push([0, 1].map((n) => b[n] + 0.5 * k * (c[n] - a[n] + k * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] + k * (3 * (b[n] - c[n]) + d[n] - a[n])))) as P);
      }
    }
    out.push(q[q.length - 1]);
    return out;
  }

  /** A stroke of the brush. `from` and `to` are how thick it is at its ends, next to its belly. */
  brush(points: readonly P[], mm: number, colour = INK, { from = 0.1, to = 0.05, belly = 0.4, shake = 0.12 } = {}): this {
    const way = this.way(points, points.length > 2 ? 12 : 20);
    const n = way.length - 1;
    const [left, right]: [P[], P[]] = [[], []];
    const [f1, f2] = [5 + this.roll() * 9, this.roll() * 6];
    way.forEach(([x, y], i) => {
      const k = i / n;
      const [a, b] = [way[max(0, i - 1)], way[min(n, i + 1)]];
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const swell = k < belly ? from + (1 - from) * sin((k / belly) * PI / 2) : to + (1 - to) * cos(((k - belly) / (1 - belly)) * PI / 2);
      const half = max(0.16, (mm * (colour === INK ? 1.2 : 1) * this.mm * swell * (1 + shake * sin(k * f1 * 3 + f2))) / 2);
      const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      left.push([x + nx * half, y + ny * half]);
      right.push([x - nx * half, y - ny * half]);
    });
    return this.outline([...left, ...right.reverse()], colour);
  }
  private outline(all: readonly P[], colour: string): this {
    const { ctx } = this;
    ctx.fillStyle = colour;
    ctx.beginPath();
    all.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
    return this;
  }
  /** A filled shape: straight-edged, or `soft` with a smooth edge. */
  shape(points: readonly P[], colour: string, soft = false): this {
    return this.outline(soft ? this.way([...points, points[0]], 10) : points.map((p) => this.at(p)), colour);
  }
  dot(s: number, t: number, mm: number, colour = INK, tall = 1): this {
    const [x, y] = this.at([s, t]);
    this.ctx.fillStyle = colour;
    this.ctx.beginPath();
    this.ctx.ellipse(x, y, mm * this.mm / 2, (mm * tall * this.mm) / 2, 0, 0, 2 * PI);
    this.ctx.fill();
    return this;
  }
  /** A line that runs beside an edge, as an inked seam does: now and then the brush leaves the cloth. */
  seam(points: readonly P[], mm: number, colour = INK): this { return this.brush(points, mm, colour, { from: 0.6, to: 0.5, shake: 0.3 }); }
  /** Small even stitches along a way. */
  stitches(points: readonly P[], mm: number, every: number, colour: string): this {
    const way = this.way(points, 30);
    let gone = 0;
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]];
      gone += hypot(b[0] - a[0], b[1] - a[1]);
      if (gone < every * this.mm) continue;
      gone = 0;
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d = (every * 0.55 * this.mm) / l;
      this.ctx.strokeStyle = colour;
      this.ctx.lineWidth = mm * this.mm;
      this.ctx.beginPath(); this.ctx.moveTo(...b); this.ctx.lineTo(b[0] + (b[0] - a[0]) * d, b[1] + (b[1] - a[1]) * d); this.ctx.stroke();
    }
    return this;
  }
  /** A fan of short strokes that grow out of one dark edge, for a deep fold or a rubbed place. */
  hatch(from: P, to: P, reach: P, count: number, mm: number, colour = INK): this {
    for (let i = 0; i < count; i++) {
      const k = (i + 0.3 + this.roll() * 0.4) / count;
      const far = (0.55 + this.roll() * 0.6) * sin((0.12 + 0.76 * k) * PI);
      const [s, t] = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      this.brush([[s, t], [s + reach[0] * far * 0.5, t + reach[1] * far * 0.45], [s + reach[0] * far, t + reach[1] * far]], mm, colour, { from: 1, belly: 0.05 });
    }
    return this;
  }
}

/** Gives every piece a spot, and then paints them all onto one picture. */
export class Sheet {
  private readonly spots: { x: number; y: number; w: number; h: number; draw: Draw; seed: number }[] = [];
  private packed = false;
  /** How far down the sheet is used. */
  used = 0;
  constructor(readonly width = 2048, readonly height = 2048) {}

  /** `w` and `h` are in metres; the spot is that many dots. Where it ends up is only known once all are there: see `settle`. */
  spot(w: number, h: number, draw: Draw): Spot {
    const n = this.spots.length;
    this.spots.push({ x: 0, y: 0, w: Math.ceil(w * DOTS), h: Math.ceil(h * DOTS), draw, seed: n * 77 + 5 });
    return { uv: (s, t) => [n * 4 + s, t] };
  }

  /** Packs the spots, the tallest first, and puts the real places on the sheet in a list made with `uv`. */
  settle(uv: number[]): void {
    if (!this.packed) {
      const shelves: { x: number; y: number; tall: number }[] = [];
      for (const spot of [...this.spots].sort((a, b) => b.h - a.h || b.w - a.w)) {
        let shelf = shelves.find((l) => l.x + spot.w + 12 <= this.width);
        if (!shelf) { shelves.push((shelf = { x: 6, y: this.used + 6, tall: spot.h })); this.used += spot.h + 12; }
        [spot.x, spot.y] = [shelf.x, shelf.y];
        shelf.x += spot.w + 12;
      }
      if (this.used > this.height) throw new Error(`the painted sheet is full: ${this.used}`);
      this.packed = true;
    }
    for (let i = 0; i < uv.length; i += 2) {
      const n = Math.floor((uv[i] + 1) / 4);
      const { x, y, w, h } = this.spots[n];
      uv[i] = (x + 0.5 + (uv[i] - n * 4) * (w - 1)) / this.width;
      uv[i + 1] = 1 - (y + 0.5 + uv[i + 1] * (h - 1)) / this.height;
    }
  }

  paint(): THREE.Texture {
    return picture(this.width, this.height, (ctx) => {
      for (const { x, y, w, h, draw, seed } of this.spots) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - 5, y - 5, w + 10, h + 10);
        ctx.clip();
        draw(new Pen(ctx, x, y, w, h, dice(seed)));
        ctx.restore();
      }
    });
  }
}

/** A picture drawn by code. Where there is nothing to draw on, as in the tests, it stays empty. */
export function picture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture {
  if (typeof document === 'undefined') return new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // The picture isn't needed here once the graphics card has it.
  texture.onUpdate = () => { canvas.width = canvas.height = 1; texture.onUpdate = null; };
  return texture;
}
