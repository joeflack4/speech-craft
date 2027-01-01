/**
 * What the `semi` cat people can have in their hands: a basket of split reeds, a fish, a reed flute, a broom, and a rod with
 * its line. They are shaped and coloured here, without pictures. Everybody shares one set, kept while anybody is there.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, cross, mix, unit, type V } from './semi-rig';

export const THINGS = ['basket', 'fish', 'flute', 'broom', 'rod', 'line'] as const;
export type Thing = (typeof THINGS)[number];
const { PI, sin, cos, abs, floor, max } = Math;
type Paint = (u: number, v: number) => number;

const colour = new THREE.Color();
/** A grid of points made into a surface. `paint` is the colour at each, `shade` how light. */
function surface(nu: number, nv: number, at: (u: number, v: number) => V, paint: Paint, shade: (u: number, v: number) => number = () => 1): THREE.BufferGeometry {
  const [points, colours, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const [u, v] = [i / nu, j / nv];
    points.push(...at(u, v));
    colour.set(paint(u, v)).multiplyScalar(shade(u, v));
    colours.push(colour.r, colour.g, colour.b);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i; index.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** A round thing along a line. */
function tube(line: readonly V[], thick: (v: number) => number | [number, number], paint: Paint, nu = 8, shade?: (u: number, v: number) => number): THREE.BufferGeometry {
  const last = line.length - 1;
  return surface(nu, last, (u, v) => {
    const i = Math.round(v * last);
    const way = unit([line[Math.min(i + 1, last)][0] - line[max(i - 1, 0)][0], line[Math.min(i + 1, last)][1] - line[max(i - 1, 0)][1], line[Math.min(i + 1, last)][2] - line[max(i - 1, 0)][2]]);
    const x = unit(cross(way, abs(way[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
    const y = cross(way, x);
    const r = thick(v);
    const [a, b] = typeof r === 'number' ? [r, r] : r;
    return add(add(line[i], x, cos(u * 2 * PI) * a), y, sin(u * 2 * PI) * b);
  }, paint, shade);
}
const path = (n: number, at: (k: number) => V): V[] => Array.from({ length: n + 1 }, (_, i) => at(i / n));
const ball = (c: V, r: V, paint: Paint, n = 8): THREE.BufferGeometry => surface(n, Math.ceil(n * 0.7), (u, v) => [c[0] + r[0] * sin(v * PI) * cos(u * 2 * PI), c[1] - r[1] * cos(v * PI), c[2] + r[2] * sin(v * PI) * sin(u * 2 * PI)], paint);
const one = (...parts: THREE.BufferGeometry[]): THREE.BufferGeometry => { const g = mergeGeometries(parts)!; for (const p of parts) p.dispose(); return g; };

/** Half as wide, as high and as deep as the basket is. */
export const BASKET: V = [0.165, 0.08, 0.12];
const [REED, STRAW, BARK, RUST, TEAL, CREAM, OCHRE] = [0xa87f3c, 0xe2bf72, 0x5b3a26, 0xb4472e, 0x1f6468, 0xefe4cd, 0xd59a35];

const MADE: Record<Thing, () => THREE.BufferGeometry> = {
  basket: () => {
    const [w, h, d] = BASKET;
    const wide = (v: number) => mix(0.8, 1, sin(Math.min(1, v * 1.25) * PI / 2));
    // Woven: each strand goes over and under in turn.
    const over = (u: number, v: number) => ((floor(u * 24) + floor(v * 7)) & 1 ? 1 : 0);
    const wall = surface(48, 14, (u, v) => { const a = u * 2 * PI; const r = wide(v) + 0.03 * sin(u * 24 * PI) * cos(v * 7 * PI); return [cos(a) * w * r, (v * 2 - 1) * h, sin(a) * d * r]; }, (u, v) => (over(u, v) ? STRAW : REED), (u, v) => (over(u, v) ? 0.95 : 0.85) * mix(0.7, 1, v));
    const inside = surface(24, 1, (u, v) => { const a = -u * 2 * PI; const r = mix(0.9, 0, v); return [cos(a) * w * r, h * mix(0.9, 0.55, v), sin(a) * d * r]; }, () => 0xe8dcc0, (u, v) => mix(0.6, 0.95, v));
    const rim = tube(path(24, (k) => [cos(k * 2 * PI) * w, h, sin(k * 2 * PI) * d]), () => 0.012, (_, v) => (floor(v * 24) & 1 ? BARK : REED), 6);
    const handle = tube(path(14, (k) => [cos(k * PI) * w * 0.98, h + sin(k * PI) * 0.17, 0]), () => 0.011, (_, v) => (floor(v * 14) % 4 ? REED : RUST), 6);
    const found = ([[-0.06, -0.03, 0.045, RUST], [0.03, -0.05, 0.04, OCHRE], [0.07, 0.03, 0.043, RUST], [-0.02, 0.045, 0.04, 0x8a9a4a]] as const).map(([x, z, r, c]) => ball([x, h * 0.95, z], [r, r * 0.92, r], () => c));
    return one(wall, inside, rim, handle, ...found);
  },
  // It hangs by its mouth from where it is held.
  fish: () => {
    const wide = (v: number): [number, number] => [0.019 * sin(Math.min(1, v * 1.02 + 0.1) * PI) ** 0.7 + 0.004, 0.044 * sin(Math.min(1, v * 0.98 + 0.08) * PI) ** 0.75 + 0.006];
    const body = tube(path(14, (k) => [0.004 * sin(k * 4), -0.02 - 0.25 * k, 0]), wide, (u, v) => (v < 0.2 ? 0x7e98a3 : abs(u - 0.75) < 0.17 ? 0xe9eee6 : (floor(u * 12) + floor(v * 14)) & 1 ? 0x7ba3b4 : 0x9cc0c8), 12);
    const fin = (a: V, b: V, c: V) => surface(1, 3, (u, v) => between3(a, b, c, u, v), () => 0x5f8798);
    const eyes = [-1, 1].map((k) => ball([k * 0.016, -0.05, 0.012], [0.004, 0.007, 0.007], () => 0x1a2126, 6));
    return one(body, fin([0, -0.255, 0], [0, -0.34, -0.05], [0, -0.31, 0]), fin([0, -0.255, 0], [0, -0.34, 0.05], [0, -0.31, 0]), fin([0, -0.1, -0.035], [0, -0.16, -0.08], [0, -0.2, -0.03]), fin([0.016, -0.1, 0.01], [0.05, -0.14, 0.02], [0.018, -0.13, 0.016]), fin([-0.016, -0.1, 0.01], [-0.05, -0.14, 0.02], [-0.018, -0.13, 0.016]), ...eyes);
  },
  // It runs from the lips, away along -z.
  flute: () => {
    const rings = (v: number) => (v < 0.04 || (v > 0.18 && v < 0.24) || v > 0.94);
    const pipe = tube(path(34, (k) => [0, 0, 0.012 - 0.4 * k]), (v) => (rings(v) ? 0.0135 : 0.0115), (_, v) => (rings(v) ? RUST : v > 0.9 ? TEAL : 0xd6b071), 10);
    const holes = [0.4, 0.47, 0.54, 0.64, 0.71, 0.78].map((v) => ball([0, 0.0095, 0.012 - 0.4 * v], [0.0042, 0.003, 0.0052], () => 0x3a2618, 6));
    const tassel = tube(path(5, (k) => [0.014 + 0.012 * k, -0.01 - 0.1 * k, -0.36]), (v) => 0.003 + 0.007 * ease01(v), (_, v) => (v < 0.45 ? CREAM : RUST), 5);
    return one(pipe, ...holes, tassel);
  },
  // Held at 0; the brush is at the lower end.
  broom: () => {
    const stick = tube(path(10, (k) => [0.005 * sin(k * 7), 0.62 - 1.06 * k, 0]), () => 0.0125, (u, v) => (floor(v * 30 + u * 3) % 3 ? 0x8a6844 : 0x7a5a38), 7);
    const brush = surface(26, 6, (u, v) => { const a = u * 2 * PI; const r = mix(0.018, 0.085, v ** 0.8) * (1 + 0.09 * sin(a * 13) * v); return [cos(a) * r, -0.38 - 0.3 * v - 0.015 * sin(a * 7) * v, sin(a) * r * 0.55]; }, (u) => (floor(u * 26) & 1 ? 0xc9a050 : 0xa67c34), (_, v) => mix(1.05, 0.8, v));
    const under = surface(13, 1, (u, v) => { const a = -u * 2 * PI; const r = 0.08 * (1 - v); return [cos(a) * r, -0.675 + 0.03 * v, sin(a) * r * 0.55]; }, () => 0x6e5022);
    const ties = [-0.4, -0.44].map((y, i) => tube(path(12, (k) => [cos(k * 2 * PI) * (0.03 + 0.012 * i), y, sin(k * 2 * PI) * (0.018 + 0.006 * i)]), () => 0.006, () => (i ? TEAL : RUST), 5));
    return one(stick, brush, under, ...ties);
  },
  // Held at 0, away along -z, and a little bent at the far end.
  rod: () => one(
    tube(path(16, (k) => [0, 0.06 * k ** 3, 0.14 - 1.32 * k]), (v) => mix(0.0125, 0.0035, v), (_, v) => (floor(v * 16) % 4 === 0 ? BARK : 0xc49a58), 7),
    tube(path(8, (k) => [0, 0, 0.13 - 0.24 * k]), () => 0.0165, (_, v) => (floor(v * 8) & 1 ? RUST : 0x8a3a26), 8),
  ),
  // One block long, down from the end of the rod, and drawn as long as is needed.
  line: () => one(tube(path(2, (k) => [0, -k, 0]), () => 0.0016, () => CREAM, 4), ball([0, -0.94, 0], [0.014, 0.026, 0.014], (_, v) => (v < 0.5 ? RUST : CREAM), 8)),
};
const ease01 = (x: number) => x * x * (3 - 2 * x);
const between3 = (a: V, b: V, c: V, u: number, v: number): V => add(a, [mix(b[0], c[0], u) - a[0], mix(b[1], c[1], u) - a[1], mix(b[2], c[2], u) - a[2]], v);

let kept: { shapes: Record<Thing, THREE.BufferGeometry>; users: number } | undefined;
export function takeThings(): Record<Thing, THREE.BufferGeometry> {
  kept ??= { shapes: Object.fromEntries(THINGS.map((t) => [t, MADE[t]()])) as Record<Thing, THREE.BufferGeometry>, users: 0 };
  kept.users++;
  return kept.shapes;
}
export function giveBackThings(): void {
  if (!kept || --kept.users) return;
  for (const g of Object.values(kept.shapes)) g.dispose();
  kept = undefined;
}
export const thingsKept = (): boolean => !!kept;
