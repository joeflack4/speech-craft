/**
 * The page the watercolour cat people are painted on: every part of them has its own piece of one picture, painted in
 * code as it would be by hand. A wash first, darker where it dried last, then thin coloured pencil. Without a browser to
 * draw in (the tests) the pieces are only laid out.
 */
import * as THREE from 'three';
import type { Rect } from './paint-shape';

export type P = readonly [number, number];
const { PI, sin, cos, max, min, floor, hypot } = Math;
/** Chance that is the same every time, so that somebody always looks the same. */
export function chance(seed: number): () => number {
  let s = seed * 7919 + 17;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
const rgb = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
/** A colour lighter or darker, and see-through. */
export const shaded = (c: string, k: number, alpha = 1): string => `rgba(${rgb(c).map((n) => Math.round(max(0, min(255, n * k)))).join()},${alpha})`;
export const between = (a: string, b: string, k: number): string => `#${rgb(a).map((n, i) => Math.round(n + (rgb(b)[i] - n) * k).toString(16).padStart(2, '0')).join('')}`;

/** A brush and a pencil for one piece, in its own dots from the top left corner. */
export class Brush {
  constructor(readonly ctx: CanvasRenderingContext2D, readonly w: number, readonly h: number, readonly any: () => number) {}

  /** The first coat: uneven, and into `low` towards the bottom. */
  wash(top: string, low = top): this {
    const { ctx, w, h } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top);
    g.addColorStop(1, low);
    ctx.fillStyle = g;
    ctx.fillRect(-9, -9, w + 18, h + 18);
    for (let i = 0; i < 9; i++) this.cloud(this.any() * w, this.any() * h, (0.14 + this.any() * 0.2) * max(w, h), top, 0.2, 1, this.any() < 0.5 ? 0.8 : 1.15);
    return this;
  }
  /** Colour let into wet paper: no edge at all. */
  cloud(x: number, y: number, r: number, colour: string, alpha = 0.4, flat = 1, k = 1): this {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, flat);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, shaded(colour, k, alpha));
    g.addColorStop(0.55, shaded(colour, k, alpha * 0.5));
    g.addColorStop(1, shaded(colour, k, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
    return this;
  }
  /** Paint gathers along an edge of the piece and dries darker. */
  pool(edge: 'top' | 'bottom', colour: string, wide: number, alpha = 0.5): this {
    const { ctx, w, h } = this;
    const [from, to] = edge === 'top' ? [0, wide] : [h, h - wide];
    const g = ctx.createLinearGradient(0, from, 0, to);
    g.addColorStop(0, shaded(colour, 1, alpha));
    g.addColorStop(0.3, shaded(colour, 1, alpha * 0.4));
    g.addColorStop(1, shaded(colour, 1, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-9, edge === 'top' ? -9 : h - wide, w + 18, wide + 9);
    return this;
  }
  shape(points: readonly P[], closed = true): Path2D {
    const path = new Path2D();
    const n = points.length;
    const at = (i: number) => (closed ? points[(i + n) % n] : points[max(0, min(n - 1, i))]);
    path.moveTo(...at(0));
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      path.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
    if (closed) path.closePath();
    return path;
  }
  /** One touch of the brush: see-through, with the darker rim that watercolour dries with. */
  blot(path: Path2D, colour: string, alpha = 0.85, rim = 2): this {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.fill(path);
    ctx.clip(path);
    ctx.globalAlpha = alpha * 0.45;
    ctx.strokeStyle = shaded(colour, 0.62);
    ctx.lineWidth = rim * 2;
    ctx.stroke(path);
    ctx.restore();
    return this;
  }
  spot(x: number, y: number, rx: number, ry: number, colour: string, alpha = 0.85, rim = 2): this {
    const turn = this.any() * 6;
    return this.blot(this.shape(Array.from({ length: 9 }, (_, i): P => { const a = turn + (i / 9) * PI * 2; const k = 0.9 + this.any() * 0.2; return [x + cos(a) * rx * k, y + sin(a) * ry * k]; })), colour, alpha, rim);
  }
  /** A pencil line: thin where it starts and ends, and never quite even. */
  line(points: readonly P[], wide: number, colour: string, alpha = 0.8): this {
    const { ctx } = this;
    const at = (t: number): P => {
      const k = t * (points.length - 1);
      const i = min(points.length - 2, floor(k));
      const f = k - i;
      const [b, c] = [points[i], points[i + 1]];
      const [a, d] = [points[i - 1] ?? b, points[i + 2] ?? c];
      const on = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * f ** 3);
      return [on(0), on(1)];
    };
    let long = 0;
    for (let i = 1; i < points.length; i++) long += hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    const n = max(8, Math.ceil(long / 5));
    const [left, right]: P[][] = [[], []];
    const beat = this.any() * 9;
    for (let i = 0; i <= n; i++) {
      const [[x0, y0], [x1, y1], [x, y]] = [at(max(0, i - 0.5) / n), at(min(n, i + 0.5) / n), at(i / n)];
      const l = hypot(x1 - x0, y1 - y0) || 1;
      const r = (wide / 2) * (0.18 + 0.82 * max(0, sin((PI * i) / n)) ** 0.6) * (0.85 + 0.25 * sin(beat + i * 0.55));
      left.push([x - ((y1 - y0) / l) * r, y + ((x1 - x0) / l) * r]);
      right.unshift([x + ((y1 - y0) / l) * r, y - ((x1 - x0) / l) * r]);
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.fill(this.shape([...left, ...right]));
    ctx.globalAlpha = 1;
    return this;
  }
}

/** Pieces of one picture, each put in the first place it fits. */
export class Page {
  private readonly pieces = new Map<string, { rect: Rect; x: number; y: number; w: number; h: number; paint: (b: Brush) => void }>();
  constructor(readonly size: number, private readonly high = size) {}

  /** A piece of `w` by `h` dots. Those that ask for a name again get the same piece. */
  piece(name: string, w: number, h: number, paint: (b: Brush) => void): Rect {
    const had = this.pieces.get(name);
    if (had) return had.rect;
    const gap = 8;
    const put = [...this.pieces.values()];
    const clear = (x: number, y: number) => put.find((p) => x < p.x + p.w + gap && x + w + gap * 2 > p.x - gap && y < p.y + p.h + gap && y + h + gap * 2 > p.y - gap);
    let [x, y] = [0, 0];
    for (let other = clear(x, y); other; other = clear(x, y)) {
      x = other.x + other.w + gap;
      if (x + w + gap * 2 > this.size) { x = 0; y += gap; }
      if (y + h + gap * 2 > this.high) throw new Error(`no room on the page for ${name}`);
    }
    x += gap;
    y += gap;
    const rect = { x: x / this.size, y: y / this.high, w: w / this.size, h: h / this.high };
    this.pieces.set(name, { rect, x, y, w, h, paint });
    return rect;
  }

  /** Paints it all. `scale` below 1 makes the picture smaller. */
  finish(scale = 1): THREE.Texture {
    if (typeof document === 'undefined') {
      const plain = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      plain.needsUpdate = true;
      return plain;
    }
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [this.size * scale, this.high * scale];
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    let seed = 3;
    for (const { x, y, w, h, paint } of this.pieces.values()) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 7, y - 7, w + 14, h + 14);
      ctx.clip();
      ctx.translate(x, y);
      paint(new Brush(ctx, w, h, chance(seed++)));
      ctx.restore();
    }
    const t = new THREE.CanvasTexture(canvas);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
}
