/**
 * The pen the paper people are drawn with. A drawing is a list of filled shapes in centimetres, y up, so the same list
 * can be measured, tested and put on a canvas at any size. Lines are shapes too: that is how they get thick and thin.
 */
export type P = [number, number];
/** A shape to fill. More than one ring: where they overlap an even number of times stays empty. */
export interface Op { fill: string; alpha: number; rings: P[][]; clips: P[][] }
/** Points through which a smooth line goes: 'x y, x y!, x y'. `!` is a sharp corner. Or the line itself. */
export type Path = string | readonly P[];

const { hypot, min, max, sin, cos, PI, atan2 } = Math;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (n: number, a = 0, b = 1): number => min(b, max(a, n));
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const RAD = PI / 180;

/** The line through the points of a path. */
export function trace(path: Path, closed = false): P[] {
  if (typeof path !== 'string') return path as P[];
  const sharp: boolean[] = [];
  const at = path.split(',').map((s) => { sharp.push(s.includes('!')); const [x, y] = s.replace('!', '').trim().split(/\s+/).map(Number); return [x, y] as P; });
  const n = at.length;
  const out: P[] = [];
  const pick = (i: number) => (closed ? at[(i + n) % n] : at[clamp(i, 0, n - 1)]);
  const isSharp = (i: number) => (closed ? sharp[(i + n) % n] : i <= 0 || i >= n - 1 || sharp[i]);
  const way = (i: number, a: P, b: P, len: number): P => {
    // A corner's line sets off towards the next point, all others along the line through their neighbours.
    const [p, q] = isSharp(i) ? [a, b] : [pick(i - 1), pick(i + 1)];
    const l = hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [((q[0] - p[0]) / l) * len, ((q[1] - p[1]) / l) * len];
  };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b] = [pick(i), pick(i + 1)];
    const len = hypot(b[0] - a[0], b[1] - a[1]);
    const [s, e] = [way(i, a, b, len), way(i + 1, a, b, len)];
    const steps = isSharp(i) && isSharp(i + 1) ? 1 : 9;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const [t2, t3] = [t * t, t * t * t];
      const [h1, h2, h3, h4] = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, -2 * t3 + 3 * t2, t3 - t2];
      out.push([h1 * a[0] + h2 * s[0] + h3 * b[0] + h4 * e[0], h1 * a[1] + h2 * s[1] + h3 * b[1] + h4 * e[1]]);
    }
  }
  if (!closed) out.push(at[n - 1]);
  return out;
}

const area = (ring: readonly P[]) => ring.reduce((n, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return n + x * v - u * y; }, 0) / 2;

/** Each point moved outwards by so much, which may differ by the way the edge looks there. */
function grow(ring: readonly P[], much: (nx: number, ny: number, i: number) => number): P[] {
  const turn = area(ring) < 0 ? -1 : 1;
  const n = ring.length;
  return ring.map(([x, y], i) => {
    const [a, b] = [ring[(i - 1 + n) % n], ring[(i + 1) % n]];
    const unit = (u: number, v: number): P => { const l = hypot(u, v) || 1; return [u / l, v / l]; };
    const [d, e] = [unit(x - a[0], y - a[1]), unit(b[0] - x, b[1] - y)];
    const [nx, ny] = unit((d[1] + e[1]) * turn, -(d[0] + e[0]) * turn);
    // The pen goes a little past a sharp corner.
    const reach = min(1.9, 1 / max(0.35, nx * d[1] * turn - ny * d[0] * turn));
    const w = much(nx, ny, i) * reach;
    return [x + nx * w, y + ny * w];
  });
}

// ---------- colour ----------

const parse = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (v: number[]): string => `#${v.map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: string, b: string, t: number): string => { const [p, q] = [parse(a), parse(b)]; return hex(p.map((n, i) => lerp(n, q[i], t))); };
/** A colour in shadow: darker, and towards violet. */
export const dim = (c: string, much = 1): string => hex(parse(c).map((n, i) => n * lerp(1, [0.7, 0.62, 0.73][i], much)));
export const INK = '#2a1c22';

/** The light in every drawing comes from the upper left. */
const LIGHT: P = [-0.55, 0.83];

export interface Form { line?: number; /** How wide the shadow along the far edge is. */ shade?: number; dark?: string; ink?: string; lit?: number }

export class Pen {
  readonly ops: Op[] = [];
  private m = [1, 0, 0, 1, 0, 0];
  private clips: P[][] = [];

  private put(path: Path, closed = true): P[] {
    const [a, b, c, d, e, f] = this.m;
    return trace(path, closed).map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  }

  /** Draws with the sheet moved, turned (degrees) and scaled. A negative `sx` is a mirror: the light stays where it is. */
  at(x: number, y: number, turn: number, sx: number, sy: number, draw: () => void): void {
    const [a, b, c, d, e, f] = this.m;
    const [k, s] = [cos(turn * RAD), sin(turn * RAD)];
    const [A, B, C, D] = [k * sx, s * sx, -s * sy, k * sy];
    this.m = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * x + c * y + e, b * x + d * y + f];
    draw();
    this.m = [a, b, c, d, e, f];
  }

  private push(fill: string, rings: P[][], alpha = 1): void { if (rings[0].length > 2) this.ops.push({ fill, alpha, rings, clips: [...this.clips] }); }

  fill(path: Path, colour: string, alpha = 1): void { this.push(colour, [this.put(path)], alpha); }

  /** Everything drawn in here stays inside the shape. */
  within(path: Path, draw: () => void): void {
    this.clips.push(this.put(path));
    draw();
    this.clips.pop();
  }

  /** A flat shape with its ink line round it, heavier on the side away from the light, and one shadow along that side. */
  form(path: Path, colour: string, { line = 0.5, shade = 0, dark = dim(colour), ink = INK, lit = 0 }: Form = {}, inside?: () => void): void {
    const ring = this.put(path);
    if (line) this.push(ink, [grow(ring, (nx, ny, i) => line * (0.62 - 0.55 * (nx * LIGHT[0] + ny * LIGHT[1])) * (1 + 0.16 * sin(i * 0.43)))]);
    this.push(colour, [ring]);
    this.clips.push(ring);
    const around: P[] = [[-999, -999], [999, -999], [999, 999], [-999, 999]];
    if (shade) this.push(dark, [around, ring.map(([x, y]) => [x + LIGHT[0] * shade, y + LIGHT[1] * shade])]);
    if (lit) this.push(mix(colour, '#fff3d8', 0.35), [around, ring.map(([x, y]) => [x - LIGHT[0] * lit, y - LIGHT[1] * lit])]);
    inside?.();
    this.clips.pop();
  }

  /** A pen stroke. `from` and `to` are how wide it is at its ends, of its widest. */
  ink(path: Path, w: number, { ink = INK, from = 0.1, to = 0.1, alpha = 1 }: { ink?: string; from?: number; to?: number; alpha?: number } = {}): void {
    const line = this.put(path, false);
    const n = line.length - 1;
    if (n < 1) return;
    const sides: [P[], P[]] = [[], []];
    line.forEach(([x, y], i) => {
      const [a, b] = [line[max(0, i - 1)], line[min(n, i + 1)]];
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      const t = i / n;
      const wide = (w / 2) * (t < 0.5 ? lerp(from, 1, sin(t * PI)) : lerp(to, 1, sin(t * PI)));
      sides[0].push([x + nx * wide, y + ny * wide]);
      sides[1].push([x - nx * wide, y - ny * wide]);
    });
    this.push(ink, [[...sides[0], ...sides[1].reverse()]], alpha);
  }
}

/** A band of even width along a line, such as a strap, as a shape. */
export function band(path: Path, w: number): P[] {
  const line = trace(path);
  const n = line.length - 1;
  const sides: [P[], P[]] = [[], []];
  line.forEach(([x, y], i) => {
    const [a, b] = [line[max(0, i - 1)], line[min(n, i + 1)]];
    const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [(-(b[1] - a[1]) / l) * (w / 2), ((b[0] - a[0]) / l) * (w / 2)];
    sides[0].push([x + nx, y + ny]);
    sides[1].push([x - nx, y - ny]);
  });
  return [...sides[0], ...sides[1].reverse()];
}

export const oval = (x: number, y: number, rx: number, ry = rx, turn = 0, n = 28): P[] => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * 2 * PI;
  const [u, v] = [cos(t) * rx, sin(t) * ry];
  const [c, s] = [cos(turn * RAD), sin(turn * RAD)];
  return [x + u * c - v * s, y + u * s + v * c];
});

// ---------- round things, so that what is on them sits in the same place from every side ----------

/** A height, how far it reaches to the side and to the front, and how far forward its middle is. Lowest first. */
export type Row = readonly [h: number, side: number, front: number, ahead?: number];
type At = number | ((angle: number) => number);
const value = (v: At, x: number) => (typeof v === 'number' ? v : v(x));

/**
 * A trunk or limb: ovals one above the other, seen from `view`. Angles are degrees round it: 0 is its front, 90 its own
 * left. Seen from in front its left is on the right of the picture.
 */
export class Tube {
  /** `tilt`: how far round edges sink towards the viewer, who looks a little down on them. */
  constructor(readonly rows: readonly Row[], readonly view: number, readonly tilt: At = 0.1) {}

  size(h: number): [number, number, number] {
    const r = this.rows;
    let i = 0;
    while (i < r.length - 2 && h > r[i + 1][0]) i++;
    const [a, b] = [r[i], r[i + 1]];
    const t = clamp((h - a[0]) / (b[0] - a[0]));
    const [p, q] = [r[max(0, i - 1)], r[min(r.length - 1, i + 2)]];
    return [1, 2, 3].map((k) => {
      const get = (row: Row) => row[k] ?? 0;
      const slope = (x: Row, y: Row) => (x === y ? 0 : ((get(y) - get(x)) / (y[0] - x[0])) * (b[0] - a[0]));
      const [m, n] = [slope(p, b), slope(a, q)];
      const [t2, t3] = [t * t, t * t * t];
      return (2 * t3 - 3 * t2 + 1) * get(a) + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * get(b) + (t3 - t2) * n;
    }) as [number, number, number];
  }

  at(angle: number, h: number, more = 0): P {
    const [a, b, c] = this.size(h);
    const [t, v] = [angle * RAD, this.view * RAD];
    const [x, z] = [(a + more) * sin(t), (b + more) * cos(t)];
    const near = z * cos(v) + x * sin(v);
    return [x * cos(v) - (z + c) * sin(v), h - near * value(this.tilt, h)];
  }

  /** The angles of the left and right edge as seen. */
  edges(h: number): [number, number] {
    const [a, b] = this.size(h);
    const v = this.view * RAD;
    // Where going round no longer goes sideways in the picture.
    const t = atan2(a * cos(v), -b * sin(v)) / RAD;
    const near = (n: number) => { while (n < this.view - 180) n += 360; while (n > this.view + 180) n -= 360; return n; };
    const [p, q] = [near(t), near(t + 180)];
    return p < q ? [p, q] : [q, p];
  }

  /** The parts of a piece of cloth that are seen: from `lo` to `hi` round it, and from `top` to `bottom`. */
  patch({ top, bottom, lo = -999, hi = 999, more = 0 }: { top: At; bottom: At; lo?: At; hi?: At; more?: At }): P[][] {
    const out: P[][] = [];
    const thick = (h: number) => value(more, h);
    const whole = lo === -999 && hi === 999;
    for (const shift of whole ? [0] : [-360, 0, 360]) {
      const left = (h: number) => max(this.edges(h)[0], value(lo, h) + shift);
      const right = (h: number) => min(this.edges(h)[1], value(hi, h) + shift);
      const mid = (value(top, this.view) + value(bottom, this.view)) / 2;
      if (right(mid) - left(mid) < 1) continue;
      const ring: P[] = [];
      const across = (edge: At, back: boolean) => {
        const start = value(edge, (left(mid) + right(mid)) / 2);
        const [l, r] = [left(start), right(start)];
        for (let i = 0; i <= 16; i++) { const t = lerp(l, r, back ? 1 - i / 16 : i / 16); const h = value(edge, t); ring.push(this.at(t, h, thick(h))); }
      };
      const down = (edge: (h: number) => number, from: number, to: number) => { for (let i = 1; i < 14; i++) { const h = lerp(from, to, i / 14); ring.push(this.at(edge(h), h, thick(h))); } };
      across(top, false);
      down(right, value(top, right(mid)), value(bottom, right(mid)));
      across(bottom, true);
      down(left, value(bottom, left(mid)), value(top, left(mid)));
      out.push(ring);
    }
    return out;
  }

  /** A line over the surface, through points of angle and height: the runs of it that are seen. */
  runs(points: Path, more = 0): P[][] {
    const out: P[][] = [];
    let run: P[] = [];
    for (const [t, h] of trace(points)) {
      const off = ((((t - this.view) % 360) + 540) % 360) - 180;
      const [l, r] = this.edges(h);
      if (off + this.view >= l - 1 && off + this.view <= r + 1) run.push(this.at(t, h, more));
      else { if (run.length > 1) out.push(run); run = []; }
    }
    if (run.length > 1) out.push(run);
    return out;
  }

  /** How squarely a spot faces the viewer: 1 straight on, 0 at the edge, less behind. */
  facing(angle: number): number { return cos((angle - this.view) * RAD); }
}
