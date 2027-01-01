/**
 * The solid shapes of the watercolour cat people: surfaces worked out from a formula, all in one mesh that follows the
 * bones. Each corner carries two normals: the true one, for the pencil line, and a simpler one for the light, so that a
 * shadow is one clean shape and not every dent of the surface. No DOM here. Feet at the origin, facing -z, the right hand
 * at +x.
 */
import * as THREE from 'three';

export type V = [number, number, number];
/** Where a part's picture is on the page (paint-page.ts), from 0 to 1. */
export interface Rect { x: number; y: number; w: number; h: number }
export type Weights = readonly (readonly [string, number])[];

const { sin, cos, sqrt, hypot, max, min, PI, floor } = Math;
export const clamp = (n: number, a = 0, b = 1): number => min(b, max(a, n));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (a: number, b: number, n: number): number => { const k = clamp((n - a) / (b - a)); return k * k * (3 - 2 * k); };
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A bump of height 1 at `at`. */
export const bump = (n: number, at: number, wide: number): number => Math.exp(-(((n - at) / wide) ** 2));

/** A smooth run through points [where, value], for the width of something along its length. */
export function run(...keys: readonly (readonly [number, number])[]): (n: number) => number {
  const slope = keys.map((_, i) => {
    const [a, b] = [keys[max(0, i - 1)], keys[min(keys.length - 1, i + 1)]];
    if (i > 0 && i < keys.length - 1 && (keys[i][1] - a[1]) * (b[1] - keys[i][1]) <= 0) return 0;
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (n) => {
    if (n <= keys[0][0]) return keys[0][1];
    if (n >= keys[keys.length - 1][0]) return keys[keys.length - 1][1];
    let i = 0;
    while (i < keys.length - 2 && n > keys[i + 1][0]) i++;
    const [[x0, y0], [x1, y1]] = [keys[i], keys[i + 1]];
    const d = x1 - x0;
    const t = (n - x0) / d;
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + slope[i] * d * t * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) - slope[i + 1] * d * t * t * (1 - t);
  };
}

/** A smooth line through points, by how far along it, 0 to 1. */
export function through(points: readonly V[]): (t: number) => V {
  const last = points.length - 1;
  return (t) => {
    const at = clamp(t) * last;
    const i = min(last - 1, floor(at));
    const k = at - i;
    const [b, c] = [points[i], points[i + 1]];
    const a = points[i - 1] ?? add(b, sub(c, b), -1);
    const d = points[i + 2] ?? add(c, sub(c, b));
    return [0, 1, 2].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3)) as V;
  };
}

/** What a surface is painted as. */
export const KIND = { cloth: 0, skin: 0.5, /** Hair has a band of light round the head; fur and plaits have none. */ hair: 1, fur: 0.85 } as const;
type Of<T> = T | ((p: V, u: number, v: number) => T);
export interface Surface {
  /** How many steps round and along. */
  nu: number; nv: number;
  at: (u: number, v: number) => V;
  rect: Rect;
  /** Where on the picture, when not simply (u, v). */
  uv?: (u: number, v: number) => [number, number];
  bones: (p: V, u: number, v: number) => Weights;
  /** The normal the light sees. Else it points away from the middle of each ring. */
  soft?: (p: V, u: number, v: number, normal: V) => V;
  /** Below 0 it is in shadow sooner; -2 always is. */
  shade?: Of<number>;
  /** How thick the pencil line is there. */
  line?: Of<number>;
  kind?: number;
  /** The features are drawn here. */
  face?: boolean;
  /** Which way its first half looks, for a flat thing whose rings don't tell inside from outside. */
  looks?: V;
}

export class Solid {
  readonly pos: number[] = [];
  readonly normal: number[] = [];
  readonly soft: number[] = [];
  readonly uv: number[] = [];
  readonly paint: number[] = [];
  readonly bone: number[] = [];
  readonly weight: number[] = [];
  readonly index: number[] = [];
  /** Those with a pencil line round them. */
  readonly lined: number[] = [];
  /** `less` below 1 makes everything of fewer corners, for the light ones. */
  constructor(private readonly names: readonly string[], private readonly less = 1) {}

  get corners(): number { return this.pos.length / 3; }

  surface(s: Surface): void {
    const { rect } = s;
    const nu = Math.max(Math.min(s.nu, 5), Math.round(s.nu * this.less));
    const nv = Math.max(Math.min(s.nv, 3), Math.round(s.nv * this.less));
    const row = nu + 1;
    const first = this.corners;
    const points: V[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) points.push(s.at(i / nu, j / nv));
    const middles = Array.from({ length: nv + 1 }, (_, j) => points.slice(j * row, j * row + nu).reduce<V>((m, p) => add(m, p, 1 / nu), [0, 0, 0]));
    const sums = points.map((): V => [0, 0, 0]);
    const faces: [number, number, number][] = [];
    let out = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const [a, b, c, d] = [j * row + i, j * row + i + 1, (j + 1) * row + i, (j + 1) * row + i + 1];
      for (const t of [[a, b, c], [b, d, c]] as [number, number, number][]) {
        const n = cross(sub(points[t[1]], points[t[0]]), sub(points[t[2]], points[t[0]]));
        if (hypot(...n) < 1e-12) continue;
        faces.push(t);
        for (const k of t) sums[k] = add(sums[k], n);
        if (!s.looks) out += dot(n, sub(points[t[0]], middles[floor(t[0] / row)]));
        else if (j < nv / 2) out += dot(n, s.looks);
      }
    }
    // The two ends of a ring, and all of a ring that is one point, are one place.
    for (let j = 0; j <= nv; j++) {
      const [a, b] = [j * row, j * row + nu];
      sums[a] = sums[b] = add(sums[a], sums[b]);
      if (hypot(...sub(points[a], points[a + (nu >> 1)])) < 1e-6 && hypot(...sub(points[a], points[a + (nu >> 2)])) < 1e-6) {
        const all = sums.slice(a, a + nu).reduce<V>((m, n) => add(m, n), [0, 0, 0]);
        for (let i = 0; i <= nu; i++) sums[a + i] = all;
      }
    }
    const way = out < 0 ? -1 : 1;
    const of = (what: Of<number> | undefined, none: number, p: V, u: number, v: number) => (typeof what === 'function' ? what(p, u, v) : what ?? none);
    points.forEach((p, k) => {
      const [u, v] = [(k % row) / nu, floor(k / row) / nv];
      const n = unit([sums[k][0] * way, sums[k][1] * way, sums[k][2] * way]);
      const round = s.soft ? s.soft(p, u, v, n) : add(unit(sub(p, middles[floor(k / row)])), n, 0.35);
      const [x, y] = s.uv ? s.uv(u, v) : [u, v];
      this.pos.push(...p);
      this.normal.push(...n);
      this.soft.push(...unit(round));
      this.uv.push(rect.x + rect.w * x, rect.y + rect.h * y);
      this.paint.push(of(s.shade, 0, p, u, v), of(s.line, 1, p, u, v), s.kind ?? KIND.cloth, s.face ? 1 : 0);
      const held = s.bones(p, u, v).filter(([, w]) => w > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const whole = held.reduce((m, [, w]) => m + w, 0);
      for (let i = 0; i < 4; i++) {
        const bone = held[i] ? this.names.indexOf(held[i][0]) : 0;
        if (bone < 0) throw new Error(`no bone called ${held[i][0]}`);
        this.bone.push(bone);
        this.weight.push(held[i] ? held[i][1] / whole : 0);
      }
    });
    for (const [a, b, c] of faces) {
      const face = [first + a, ...(way > 0 ? [first + b, first + c] : [first + c, first + b])];
      this.index.push(...face);
      if (s.line !== 0) this.lined.push(...face);
    }
  }

  /** A round shape along a line. `r` gives its half width along `side` and the other way, by how far along and the angle. */
  tube(t: Omit<Surface, 'at' | 'nu' | 'nv'> & { nu?: number; nv?: number; path: readonly V[]; r: (v: number, angle: number) => readonly [number, number]; side?: V; caps?: readonly [number, number] }): void {
    const line = through(t.path);
    const side = t.side ?? [1, 0, 0];
    const [from, to] = t.caps ?? [0, 0];
    const nv = t.nv ?? 12;
    // Closer together in the rounded ends.
    const along = (v: number) => (from || to ? lerp(v, 0.5 - 0.5 * cos(v * PI), 0.75) : v);
    const at = (u: number, v0: number): V => {
      const v = along(v0);
      const p = line(v);
      const way = unit(sub(line(min(1, v + 0.01)), line(max(0, v - 0.01))));
      const x = unit(add(side, way, -dot(side, way)));
      const z = cross(way, x);
      const end = (from && v < from ? sqrt(max(0, 1 - (1 - v / from) ** 2)) : 1) * (to && v > 1 - to ? sqrt(max(0, 1 - ((v - 1 + to) / to) ** 2)) : 1);
      const a = 2 * PI * (u - 0.5);
      const [rx, rz] = t.r(v, a);
      return add(add(p, x, -rx * sin(a) * end), z, rz * cos(a) * end);
    };
    this.surface({ ...t, nu: t.nu ?? 12, nv, at, uv: t.uv ?? ((u, v) => [u, along(v)]) });
  }

  /** The solid, and what of it the pencil goes round. They share their corners. */
  geometry(): [THREE.BufferGeometry, THREE.BufferGeometry] {
    const g = new THREE.BufferGeometry();
    const put = (name: string, list: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    put('position', this.pos, 3);
    put('normal', this.normal, 3);
    put('soft', this.soft, 3);
    put('uv', this.uv, 2);
    put('paint', this.paint, 4);
    put('skinWeight', this.weight, 4);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bone, 4));
    g.setIndex(this.index);
    const line = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) line.setAttribute(name, a);
    line.setIndex(this.lined);
    return [g, line];
  }
}
