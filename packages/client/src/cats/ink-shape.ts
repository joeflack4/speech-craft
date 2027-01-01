/**
 * Shapes for the inked cat people (ink.ts): tubes drawn through rings, sheets that lie on them, and sharp locks of hair.
 * Every corner knows its place in the painted sheet (ink-paint.ts), how thick the line round it is, and how it takes the
 * shadow, which can be simpler than its real shape.
 */
import * as THREE from 'three';
import type { Spot } from './ink-paint';

export type V = [number, number, number];
export type Weights = Record<string, number>;
const { sin, cos, abs, min, max, PI, hypot, sign } = Math;
export const clamp = (x: number, a = 0, b = 1): number => min(b, max(a, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number): number => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => add(a, b, -1);
export const times = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => { const l = hypot(...a) || 1; return times(a, 1 / l); };
export const mixV = (a: V, b: V, k: number): V => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const mixW = (a: Weights, b: Weights, k: number): Weights => {
  const out: Weights = {};
  for (const [n, w] of Object.entries(a)) out[n] = w * (1 - k);
  for (const [n, w] of Object.entries(b)) out[n] = (out[n] ?? 0) + w * k;
  return out;
};
/** A smooth way through numbers that stand at 0, 1, 2 and so on. */
function through(list: readonly number[], at: number): number {
  const i = min(list.length - 2, max(0, Math.floor(at)));
  const k = at - i;
  const [p1, p2] = [list[i], list[i + 1]];
  const p0 = list[i - 1] ?? 2 * p1 - p2;
  const p3 = list[i + 2] ?? 2 * p2 - p1;
  return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0)));
}
export const throughV = (list: readonly V[], at: number): V => [0, 1, 2].map((i) => through(list.map((p) => p[i]), at)) as V;

/** What kind of thing a corner belongs to: it decides how the shadow is inked. */
export const KIND = { cloth: 0, hair: 1, skin: 2, leather: 3, inner: 4 } as const;
export type Kind = keyof typeof KIND;

export interface Point { p: V; w: Weights; n?: V }
/** `u` goes round from the back by the right side to the front, `v` from the first ring to the last; `out` stands off it. */
export type Surface = (u: number, v: number, out?: number) => Point;
export interface Ring { at: V; w: number; f: number; b?: number; bones: Weights; /** 2 is an ellipse, more is boxier. */ n?: number }
export interface Tube { surface: Surface; /** Where along it the height `y` is, for a tube that stands. */ v(y: number): number; long: number; round: number }

export function tube(rings: readonly Ring[], front: V = [0, 0, -1]): Tube {
  const many = 48;
  const col = (f: (r: Ring) => number) => rings.map(f);
  const [X, Y, Z, W, F, B, N] = [col((r) => r.at[0]), col((r) => r.at[1]), col((r) => r.at[2]), col((r) => r.w), col((r) => r.f), col((r) => r.b ?? r.f), col((r) => r.n ?? 2)];
  const at = (k: number): V => [through(X, k), through(Y, k), through(Z, k)];
  const last = rings.length - 1;
  // Even steps along the middle, with a frame carried along it so that nothing twists.
  const long = [0];
  for (let i = 1; i <= many; i++) long.push(long[i - 1] + hypot(...sub(at((i / many) * last), at(((i - 1) / many) * last))));
  const all = long[many];
  const frames: { k: number; c: V; f: V; r: V }[] = [];
  let f = front;
  for (let i = 0; i <= many; i++) {
    const to = (i / many) * all;
    let j = 1;
    while (j < many && long[j] < to) j++;
    const k = ((j - 1 + clamp((to - long[j - 1]) / (long[j] - long[j - 1] || 1))) / many) * last;
    const t = unit(sub(at(min(last, k + 0.02)), at(max(0, k - 0.02))));
    f = unit(sub(f, times(t, dot(f, t))));
    frames.push({ k, c: at(k), f, r: cross(t, f) });
  }
  const surface: Surface = (u, v, out = 0) => {
    const s = clamp(v) * many;
    const i = min(many - 1, Math.floor(s));
    const [a, b] = [frames[i], frames[i + 1]];
    const k = lerp(a.k, b.k, s - i);
    const [c, ff, rr] = [mixV(a.c, b.c, s - i), mixV(a.f, b.f, s - i), mixV(a.r, b.r, s - i)];
    const [x, y] = [sin(u * 2 * PI), -cos(u * 2 * PI)];
    const e = 2 / max(1.2, through(N, k));
    const [px, py] = [sign(x) * abs(x) ** e, sign(y) * abs(y) ** e];
    const deep = max(0, through(y > 0 ? F : B, k));
    const wide = max(0, through(W, k));
    const j = min(last - 1, Math.floor(k));
    const n = unit(add(times(rr, px * (deep + 0.001)), ff, py * (wide + 0.001)));
    const p = add(add(add(c, rr, px * wide), ff, py * deep), n, out);
    return { p, w: mixW(rings[j].bones, rings[j + 1].bones, smooth(0, 1, k - j)), n };
  };
  const round = rings.reduce((m, r) => max(m, PI * (r.w + (r.f + (r.b ?? r.f)) / 2)), 0);
  return { surface, long: all, round, v: (y) => { let [a, b] = [0, 1]; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (surface(0.5, m).p[1] > y) a = m; else b = m; } return (a + b) / 2; } };
}

export interface Look { spot: Spot; line?: number | ((s: number, t: number) => number); kind?: Kind; /** How it takes the shadow, if not by its own shape. */ shade?: (p: V, n: V) => V }

/** Everything of one person: one list of corners, for the body and again for the line round it. */
export class Shape {
  readonly pos: number[] = [];
  readonly normal: number[] = [];
  readonly shade: number[] = [];
  readonly uv: number[] = [];
  readonly ink: number[] = [];
  readonly bones: number[] = [];
  readonly weights: number[] = [];
  readonly index: number[] = [];
  /** The faces that have a line round them: not the insides of clothes. */
  readonly lined: number[] = [];
  constructor(readonly names: readonly string[], readonly detail = 1) {}
  /** So many faces at this detail, but never under `least`. */
  n(many: number, least: number): number { return Math.round(max(min(many, least), many * this.detail)); }

  /** A sheet of `nu` by `nv` faces. `s` and `t` go over it, and over its spot on the painted sheet. */
  sheet(nu: number, nv: number, point: (s: number, t: number) => Point, look: Look, { flip = false, mirrorPaint = false } = {}): void {
    const from = this.pos.length / 3;
    const points: Point[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [s, t] = [i / nu, j / nv];
      const p = point(s, t);
      points.push(p);
      this.pos.push(...p.p);
      this.uv.push(...look.spot.uv(mirrorPaint ? 1 - s : s, t));
      const line = typeof look.line === 'function' ? look.line(s, t) : look.line ?? 1;
      this.ink.push(line, KIND[look.kind ?? 'cloth']);
      const four = Object.entries(p.w).filter(([, w]) => w > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = four.reduce((n, [, w]) => n + w, 0);
      for (let k = 0; k < 4; k++) {
        const bone = four[k] ? this.names.indexOf(four[k][0]) : 0;
        if (bone < 0) throw new Error(`no bone ${four[k][0]}`);
        this.bones.push(bone);
        this.weights.push(four[k] ? four[k][1] / sum : 0);
      }
    }
    // Corners in the same place share a normal, so that no seam shows and no line breaks.
    const key = points.map(({ p }) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`);
    const sums = new Map<string, V>();
    const tri = (a: number, b: number, c: number) => {
      if (key[a] === key[b] || key[b] === key[c] || key[a] === key[c]) return;
      if (flip) [b, c] = [c, b];
      const n = cross(sub(points[b].p, points[a].p), sub(points[c].p, points[a].p));
      for (const i of [a, b, c]) sums.set(key[i], add(sums.get(key[i]) ?? [0, 0, 0], n));
      this.index.push(from + a, from + b, from + c);
      if (look.line !== 0) this.lined.push(from + a, from + b, from + c);
    };
    const row = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * row + i;
      tri(a, a + 1, a + row);
      tri(a + 1, a + row + 1, a + row);
    }
    points.forEach((p, i) => {
      const n = unit(sums.get(key[i]) ?? [0, 1, 0]);
      this.normal.push(...n);
      this.shade.push(...(look.shade ? unit(look.shade(p.p, n)) : n));
    });
  }

  /** A tube as it is, from `v0` to `v1`, closed at the ends that are asked for. */
  tube(t: Tube, nu: number, nv: number, look: Look, { v0 = 0, v1 = 1, out = 0, caps = '', mirrorPaint = false }: { v0?: number; v1?: number; out?: number; caps?: '' | 'top' | 'end' | 'both'; mirrorPaint?: boolean } = {}): void {
    [nu, nv] = [this.n(nu, 5), this.n(nv, 4)];
    const top = caps === 'top' || caps === 'both' ? 1 : 0;
    const end = caps === 'end' || caps === 'both' ? 1 : 0;
    const rows = nv + top + end;
    const middle = (v: number): Point => { const [a, b] = [t.surface(0, v), t.surface(0.5, v)]; return { p: mixV(a.p, b.p, 0.5), w: a.w }; };
    this.sheet(nu, rows, (s, q) => {
      const j = Math.round(q * rows) - top;
      if (j < 0) return middle(v0);
      if (j > nv) return middle(v1);
      return t.surface(s, lerp(v0, v1, j / nv), out);
    }, look, { flip: true, mirrorPaint });
  }

  /** A sheet with a thickness, lying on a surface: `where` says what place each part of it is over. */
  cloth(on: Surface, nu: number, nv: number, where: (s: number, t: number) => [number, number], look: Look, { out = 0.004, thick = 0.006, mirrorPaint = false, round = false, inside = true, lift }: { out?: number; thick?: number; mirrorPaint?: boolean; /** It goes all the way round. */ round?: boolean; /** Its inner side can be seen. */ inside?: boolean; lift?: (s: number, t: number) => number } = {}): void {
    [nu, nv] = [this.n(nu, round ? 9 : 2), this.n(nv, 1)];
    // The front, and then round the rim to the back, in one sheet: its first and last rows and columns fold under.
    const [mu, mv] = [nu + (round ? 0 : 2), nv + 2];
    const place = (s: number, t: number, side: number): Point => { const [u, v] = where(s, t); return on(u, v, out + (lift?.(s, t) ?? 0) + side * thick); };
    const spot: Spot = { uv: (s, t) => look.spot.uv(round ? s : clamp((s * mu - 1) / nu), clamp((t * mv - 1) / nv)) };
    // A cloth that is laid out from right to left has its front on the other side.
    const [c, du, dv] = [where(0.5, 0.5), where(0.51, 0.5), where(0.5, 0.51)];
    const back = (du[0] - c[0]) * (dv[1] - c[1]) - (du[1] - c[1]) * (dv[0] - c[0]) < 0;
    this.sheet(mu, mv, (s, t) => {
      const i = Math.round(s * mu) - (round ? 0 : 1);
      const j = Math.round(t * mv) - 1;
      const edge = (!round && (i < 0 || i > nu)) || j < 0 || j > nv;
      return place(clamp(i / nu), clamp(j / nv), edge ? 0 : 1);
    }, { ...look, spot }, { flip: !back, mirrorPaint });
    if (inside) this.sheet(nu, nv, (s, t) => place(s, t, 0), { ...look, kind: 'inner', line: 0 }, { flip: back, mirrorPaint });
  }

  /** A sharp lock: a blade that is thickest in its middle and ends in a point. `outward` is the way its flat side looks. */
  lock(path: readonly V[] | ((t: number) => V), wide: (t: number) => number, outward: (p: V) => V, look: Look, bones: (t: number, p: V) => Weights, { steps = 9, thick = 0.42, bow = 0.2 }: { steps?: number; thick?: number; bow?: number } = {}): void {
    const at = typeof path === 'function' ? (t: number) => path(clamp(t)) : (t: number) => throughV(path, clamp(t) * (path.length - 1));
    // The corners of a slice: a flat back and a rounded front.
    const slice: [number, number][] = this.detail < 0.8 ? [[-1, -0.15], [0, 1], [1, -0.15], [-1, -0.15]] : [[-1, -0.1], [-0.42, 0.85], [0.42, 0.85], [1, -0.1], [0, -0.45], [-1, -0.1]];
    const sides = slice.length - 1;
    this.sheet(sides, this.n(steps, 5), (s, t) => {
      const c = at(t);
      const dir = unit(sub(at(t + 0.03), at(t - 0.03)));
      const o = outward(c);
      const up = unit(sub(o, times(dir, dot(o, dir))));
      const side = cross(dir, up);
      const w = t >= 0.999 ? 0 : wide(t);
      const [x, y] = slice[Math.round(s * sides)];
      return { p: add(add(c, side, x * w), up, y * w * thick - x * x * w * bow), w: bones(t, c) };
    }, { line: (_, t) => 1 - 0.75 * t ** 3, kind: 'hair', ...look });
  }

  /** A small smooth lump, such as a button, a bead or a buckle. */
  lump(at: Point, size: V, axes: [V, V, V], look: Look, { nu = 10, nv = 6, n = 2 } = {}): void {
    [nu, nv] = [this.n(nu, 6), this.n(nv, 4)];
    const e = 2 / n;
    const pow = (x: number) => sign(x) * abs(x) ** e;
    this.sheet(nu, nv, (s, t) => {
      const [a, b] = [s * 2 * PI, t * PI];
      const q: V = [pow(sin(b)) * pow(cos(a)) * size[0], pow(cos(b)) * size[1], pow(sin(b)) * pow(sin(a)) * size[2]];
      return { p: add(add(add(at.p, axes[0], q[0]), axes[1], q[1]), axes[2], q[2]), w: at.w };
    }, look);
  }

  get triangles(): number { return (this.index.length + this.lined.length) / 3; }
  /** Both the faces and, after them, those for the line: two groups of one shape. */
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const put = (name: string, list: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    put('position', this.pos, 3); put('normal', this.normal, 3); put('shadeN', this.shade, 3); put('uv', this.uv, 2); put('ink', this.ink, 2); put('skinWeight', this.weights, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bones, 4));
    g.setIndex([...this.index, ...this.lined]);
    g.addGroup(0, this.index.length, 0);
    g.addGroup(this.index.length, this.lined.length, 1);
    return g;
  }
}
