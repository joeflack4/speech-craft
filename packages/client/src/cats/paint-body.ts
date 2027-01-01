/**
 * What the watercolour cat people are made of: head, hair in locks, ears, tail, hands, and clothes in layers. Somebody is
 * a `Build` (their measures) and a run of these parts (paint-folk.ts). Lengths are in blocks; on a head they are in heads,
 * from the chin up.
 */
import type { Page } from './paint-page';
import { KIND, Solid, add, bump, clamp, cross, dot, lerp, run, smooth, sub, through, unit, type Rect, type Surface, type V, type Weights } from './paint-shape';

const { sin, cos, sqrt, abs, max, min, PI, sign, floor } = Math;
const TAU = PI * 2;

const SIDES = ['L', 'R'] as const;
export type Side = (typeof SIDES)[number];
export const TAIL = 7;
/** A skirt or a long coat hangs from this many bones round the hips, each with a second one at the knee. 0 is in front. */
export const HEMS = 8;
/** The joints, and what each hangs from. */
export const PARENTS: Readonly<Record<string, string>> = {
  hips: '', waist: 'hips', chest: 'waist', neck: 'chest', head: 'neck', hat: 'chest', plait: 'chest',
  // Hair swings a little after the head: in front, behind and at each side; and so do two plaits.
  hairF: 'head', hairB: 'head', hairL: 'head', hairR: 'head', braidL: 'head', braidR: 'head',
  ...Object.fromEntries(SIDES.flatMap((s) => [[`ear${s}`, 'head'], [`arm${s}`, 'chest'], [`fore${s}`, `arm${s}`], [`hand${s}`, `fore${s}`], [`grip${s}`, `hand${s}`], [`tip${s}`, `grip${s}`], [`thumb${s}`, `hand${s}`], [`thigh${s}`, 'hips'], [`shin${s}`, `thigh${s}`], [`foot${s}`, `shin${s}`]])),
  ...Object.fromEntries(Array.from({ length: TAIL }, (_, i) => [`tail${i}`, i ? `tail${i - 1}` : 'hips'])),
  ...Object.fromEntries(Array.from({ length: HEMS }, (_, i) => [[`hem${i}`, 'hips'], [`low${i}`, `hem${i}`]]).flat()),
};
export const JOINTS = Object.keys(PARENTS);
/** Which way a hem bone is from the middle. */
export const hemWay = (i: number): V => { const a = (i / HEMS) * TAU; return [-sin(a), 0, -cos(a)]; };

export interface Build {
  height: number;
  /** From the chin to the top of the skull, and where the chin is. */
  head: number; chin: number;
  neck: number;
  shoulder: readonly [number, number];
  /** Lengths of the upper arm, the forearm and the hand. */
  arm: readonly [number, number, number];
  waist: number;
  hip: readonly [number, number];
  knee: number; ankle: number; foot: number;
  /** Half width, and depth to the front and the back, by height. */
  trunk: readonly (readonly [number, number, number, number])[];
  neckThick: number;
  /** How wide the face is at the cheeks and at the chin: 1 is the woman's. */
  cheek?: number; jaw?: number;
  /** How far down the longest skirt or coat bends, and how much it stands out by itself, as an angle. */
  drop: number; flare: number;
  /** How strong the nose and the brow are: 1 is the woman's. */
  nose?: number;
  /** Where the tail goes, from where it joins. */
  tail: readonly V[];
  tailThick: number;
}

/** How far an arm is held out while it is being drawn. */
export const OUT = 0.42;
export const signOf = (s: Side): number => (s === 'L' ? -1 : 1);

export class Figure {
  s: Solid;
  /** Where each joint is. */
  readonly pivots: Record<string, V>;
  private readonly wide: (y: number) => number;
  private readonly front: (y: number) => number;
  private readonly back: (y: number) => number;
  constructor(readonly b: Build, readonly page: Page, readonly less = 1) {
    this.s = new Solid(JOINTS, less);
    const { shoulder, arm, hip } = b;
    this.wide = run(...b.trunk.map(([y, x]) => [y, x] as const));
    this.front = run(...b.trunk.map(([y, , z]) => [y, z] as const));
    this.back = run(...b.trunk.map(([y, , , z]) => [y, z] as const));
    const p: Record<string, V> = {
      hips: [0, hip[1], 0], waist: [0, b.waist, 0], chest: [0, lerp(b.waist, shoulder[1], 0.42), 0], neck: [0, b.neck, 0.012], head: [0, b.chin + b.head * 0.14, 0.02],
      hat: [0, shoulder[1] + 0.02, 0.1], plait: [-0.09, shoulder[1] - 0.02, -0.08],
    };
    for (const n of ['hairF', 'hairB', 'hairL', 'hairR']) p[n] = this.onHead([0, 0.72, 0.03]);
    for (const s of SIDES) p[`braid${s}`] = this.onHead([signOf(s) * 0.42, 0.2, 0.06]);
    for (const s of SIDES) {
      const k = signOf(s);
      p[`ear${s}`] = this.onHead([k * 0.2, 0.9, 0.05]);
      const way = this.armWay(s);
      p[`arm${s}`] = [k * shoulder[0], shoulder[1], 0];
      p[`fore${s}`] = add(p[`arm${s}`], way, arm[0]);
      p[`hand${s}`] = add(p[`fore${s}`], way, arm[1]);
      p[`grip${s}`] = add(p[`hand${s}`], way, arm[2] * 0.5);
      p[`tip${s}`] = add(p[`hand${s}`], way, arm[2] * 0.72);
      p[`thumb${s}`] = add(add(p[`hand${s}`], way, arm[2] * 0.2), [0, 0, -1], arm[2] * 0.18);
      p[`thigh${s}`] = [k * hip[0], hip[1], 0];
      p[`shin${s}`] = [k * hip[0], b.knee, -0.004];
      p[`foot${s}`] = [k * hip[0], b.ankle, 0.01];
    }
    const tail = through(b.tail);
    for (let i = 0; i < TAIL; i++) p[`tail${i}`] = tail(i / TAIL);
    for (let i = 0; i < HEMS; i++) {
      const [x, , z] = hemWay(i);
      // The front ones turn with the thighs, so that a lap is a lap.
      const at = (y: number, k: number): V => [x * this.wide(hip[1]) * k, y, z * this.front(hip[1]) * k];
      p[`hem${i}`] = at(hip[1] + 0.02, 0.45);
      p[`low${i}`] = at(b.drop, 0.9);
    }
    this.pivots = p;
  }

  /** A place on the head, from heads to blocks, and back. */
  onHead([x, y, z]: V): V { const { head, chin } = this.b; return [x * head, chin + y * head, z * head]; }
  head1(p: V): V { const { head, chin } = this.b; return [p[0] / head, (p[1] - chin) / head, p[2] / head]; }
  private forks = 1;
  armWay(s: Side): V { return [signOf(s) * sin(OUT), -cos(OUT), 0]; }
  piece(...a: Parameters<Page['piece']>): Rect { return this.page.piece(...a); }

  // ---------- what follows which bone ----------

  trunkBones = (p: V): Weights => {
    const { waist, shoulder, neck, hip } = this.b;
    const up = smooth(lerp(hip[1], waist, 0.45), waist + 0.02, p[1]);
    const top = smooth(waist + 0.03, lerp(waist, shoulder[1], 0.62), p[1]);
    const n = smooth(neck - 0.02, neck + 0.03, p[1]);
    return [['hips', 1 - up], ['waist', up * (1 - top)], ['chest', top * (1 - n)], ['neck', n]];
  };
  legBones = (s: Side) => ([, y]: V): Weights => {
    const { hip, knee, ankle } = this.b;
    const a = smooth(hip[1] + 0.05, hip[1] - 0.07, y);
    const b = smooth(knee + 0.055, knee - 0.055, y);
    const c = smooth(ankle + 0.03, ankle - 0.02, y);
    return [['hips', 1 - a], [`thigh${s}`, a * (1 - b)], [`shin${s}`, a * b * (1 - c)], [`foot${s}`, c]];
  };
  /** Skirts and long hems: between the two nearest of the bones round the hips. */
  hemBones = (p: V): Weights => {
    const { hip, drop, waist } = this.b;
    const t = smooth(hip[1] + 0.06, hip[1] - 0.06, p[1]);
    const low = smooth(drop + 0.07, drop - 0.07, p[1]);
    const up = smooth(waist - 0.03, waist + 0.03, p[1]);
    const turn = (((Math.atan2(-p[0] / this.wide(hip[1]), -p[2] / this.front(hip[1])) / TAU) * HEMS) % HEMS + HEMS) % HEMS;
    const i = floor(turn) % HEMS;
    const k = turn - floor(turn);
    const j = (i + 1) % HEMS;
    if (t < 1) return [['waist', up], ['hips', (1 - t) * (1 - up)], [`hem${i}`, t * (1 - k)], [`hem${j}`, t * k]];
    return [[`hem${i}`, (1 - k) * (1 - low)], [`low${i}`, (1 - k) * low], [`hem${j}`, k * (1 - low)], [`low${j}`, k * low]];
  };
  armBones = (s: Side) => (p: V): Weights => {
    const [a, b] = this.b.arm;
    const d = dot(sub(p, this.pivots[`arm${s}`]), this.armWay(s));
    const up = smooth(-0.07, 0.01, d);
    const e = smooth(a - 0.05, a + 0.05, d);
    const h = smooth(a + b - 0.012, a + b + 0.012, d);
    return [['chest', 1 - up], [`arm${s}`, up * (1 - e)], [`fore${s}`, e * (1 - h)], [`hand${s}`, h]];
  };
  only = (bone: string) => (): Weights => [[bone, 1]];

  // ---------- head ----------

  /** The bare head. Its picture is laid round it: the middle is the face. */
  head(rect: Rect): void {
    const { cheek = 1, jaw = 1, nose = 1 } = this.b;
    const k = (n: number) => lerp(cheek, 1, smooth(0.4, 0.7, n));
    const w = run([0, 0], [0.012, 0.046 * jaw], [0.04, 0.1 * jaw], [0.1, 0.178 * jaw], [0.17, 0.245], [0.25, 0.292], [0.36, 0.322], [0.5, 0.332], [0.66, 0.342], [0.8, 0.31], [0.9, 0.235], [0.965, 0.14], [1, 0]);
    const f = run([0, 0.292], [0.015, 0.322], [0.05, 0.335], [0.1, 0.333], [0.18, 0.338], [0.28, 0.344], [0.38, 0.342], [0.5, 0.358], [0.64, 0.366], [0.77, 0.345], [0.87, 0.28], [0.95, 0.175], [1, 0]);
    const r = run([0, -0.29], [0.02, -0.2], [0.07, -0.05], [0.15, 0.1], [0.28, 0.25], [0.42, 0.35], [0.6, 0.41], [0.75, 0.4], [0.87, 0.32], [0.95, 0.2], [1, 0]);
    const turn = (u: number) => { const n = u * 2 - 1; return PI * sign(n) * lerp(abs(n), abs(n) ** 1.9, 0.75); };
    const high = (v: number) => 0.5 + 0.5 * cos(PI * v);
    this.s.surface({
      nu: 32, nv: 32, rect, kind: KIND.skin, face: true, uv: (u, v) => [turn(u) / TAU + 0.5, 1 - high(v)],
      at: (u, v) => {
        const a = turn(u);
        const y = high(v);
        const [zf, zb] = [f(y), r(y)];
        const c = cos(a);
        const x = -w(y) * k(y) * sin(a);
        let z = (zb - zf) / 2 - ((zf + zb) / 2) * sign(c) * abs(c) ** (c > 0 ? 0.82 : 1);
        // A small nose, sharper below than above; a hint of lips; and the hollow of the eyes.
        if (c > 0) z -= 0.046 * nose * bump(x, 0, 0.032 + 0.008 * (nose - 1)) * (y < 0.205 ? bump(y, 0.205, 0.024) : bump(y, 0.205, 0.08 * nose)) + 0.02 * (nose - 1) * bump(y, 0.475, 0.05) * bump(x, 0, 0.3) + bump(x, 0, 0.08) * (0.012 * bump(y, 0.108, 0.024) - 0.01 * bump(y, 0.158, 0.02) - 0.011 * bump(y, 0.066, 0.016) + 0.008 * bump(y, 0.03, 0.02)) - 0.012 * bump(abs(x), 0.17, 0.07) * bump(y, 0.36, 0.07);
        return this.onHead([x, y, z]);
      },
      bones: this.only('head'),
      soft: (p, _u, _v, n) => { const h = this.head1(p); return add(unit([h[0] * 1.15, (h[1] - 0.45) * 0.35, h[2] - 0.06]), n, 0.12); },
      // Under the jaw it is always dark; the jaw rises from the chin to below the ear.
      shade: (p) => { const [, y, z] = this.head1(p); return 0.14 - 2.2 * smooth(0.002, 0.03, lerp(0.012, 0.19, smooth(-0.3, 0.12, z)) - y); },
      line: (p) => (this.head1(p)[1] > 0.5 ? 0.3 : 1.2),
    });
  }

  neckPart(rect: Rect): void {
    const { neck, chin, head, neckThick: t } = this.b;
    this.s.tube({
      path: [[0, neck - 0.035, 0.008], [0, (neck + chin) / 2, 0.014], [0, chin + head * 0.2, 0.03]], r: (v) => [t * (1.16 - 0.2 * smooth(0, 0.5, v)), t * (1.1 - 0.14 * v)], nu: 14, nv: 8, rect, kind: KIND.skin,
      bones: (p) => { const k = smooth(chin - 0.02, chin + 0.04, p[1]); const c = smooth(neck + 0.01, neck - 0.03, p[1]); return [['chest', c * (1 - k)], ['neck', (1 - c) * (1 - k)], ['head', k]]; },
      shade: (_p, _u, v) => -2.2 * smooth(0.28, 0.5, v), line: 0.7,
    });
  }

  /** A place in the hair: `az` in degrees round from the middle of the face, towards their left; how high; how far off the skull. */
  hairAt(az: number, y: number, out: number): V {
    const a = (az * PI) / 180;
    const e = clamp((y - 0.6) / (0.42 + out));
    const r = y > 0.6 ? sqrt(1 - e * e) : 1;
    const back = cos(a) < 0 ? 0.43 : 0.385;
    return this.onHead([-(0.36 + out) * sin(a) * r, y, 0.03 - (back + out) * cos(a) * r]);
  }
  /** The light sees the whole head of hair as one ball, and a little of each lock. */
  hairSoft = (p: V, _u: number, _v: number, n: V): V => { const h = this.head1(p); return add(unit([h[0], (h[1] - 0.52) * (h[1] < 0.5 ? 0.25 : 1), h[2] - 0.04]), n, 0.42); };

  /** Hair near the skull goes with the head; the lower it hangs, the more it swings by itself. */
  hairBones = (p: V): Weights => {
    const [x, y, z] = this.head1(p);
    const az = Math.atan2(-x, -z);
    const ahead = smooth(1.15, 0.75, abs(az));
    const back = smooth(1.9, 2.5, abs(az));
    const t = lerp(smooth(0.6, 0.02, y), smooth(0.92, 0.5, y) * 0.7, ahead);
    return [['head', 1 - t], ['hairF', t * ahead], ['hairB', t * back], [az > 0 ? 'hairL' : 'hairR', t * (1 - ahead) * (1 - back)]];
  };

  /** What lies close on the skull, from the brow line to the nape. */
  cap(rect: Rect, o: { out?: number; brow?: number; nape?: number } = {}): void {
    const { out = 0.022, brow = 0.74, nape = 0.12 } = o;
    const low = (az: number) => lerp(brow, nape, smooth(32, 76, abs(az)));
    this.s.surface({
      nu: 36, nv: 16, rect, kind: KIND.hair, bones: this.only('head'), soft: this.hairSoft, line: 0,
      at: (u, v) => { const az = (u - 0.5) * 360; const top = 0.6 + 0.42 + out - 0.002; if (v > 0.999) { const [a, b] = [this.hairAt(0, top, out), this.hairAt(180, top, out)]; return [0, a[1] + 0.03 * this.b.head, (a[2] + b[2]) / 2]; } return this.hairAt(az, lerp(low(az), top, sin(((1 - v) * PI) / 2)), out); },
    });
  }

  /** One lock of hair: flat and round, as wide as `w` heads, to a point. A wide one ends in two, one longer than the other. Its places are `hairAt`s, or `loose` ones anywhere. */
  lock(o: { at: readonly V[]; w: number; thick?: number; rect: Rect; loose?: boolean; bones?: Surface['bones']; nv?: number; blunt?: number; shade?: number; wave?: number; line?: number; kind?: number; fork?: boolean }): void {
    const { head } = this.b;
    if ((o.fork ?? (!o.loose && o.w > 0.17 && !o.shade)) && this.less === 1) {
      const k = (this.forks = -this.forks);
      const n = o.at.length;
      const [[a, y, r], [a0, y0, r0]] = [o.at[n - 1], o.at[n - 2]];
      const mid: V = [lerp(a0, a, 0.25) + k * 3, lerp(y0, y, 0.25), lerp(r0, r, 0.25) - 0.03];
      const far = abs(y0 - y);
      this.lock({ ...o, fork: false, at: [mid, [a + k * 5, lerp(y0, y, 0.72), r + 0.018], [a + k * 13 * clamp(far * 3, 0.5, 1), y + far * 0.05 - 0.02, r + 0.035]], w: o.w * 0.46, nv: 5, line: 0.85 });
    }
    // Round the skull in an arc, not in straight lines from place to place.
    const arc = (y: number) => (y > 0.6 ? 0.6 + 0.42 * Math.asin(min(1, (y - 0.6) / 0.44)) : y);
    const flat = (n: number) => (n > 0.6 ? 0.6 + 0.44 * sin(min(PI / 2, (n - 0.6) / 0.42)) : n);
    const way = through(o.loose ? o.at : o.at.map(([a, y, r]): V => [a / 100, arc(y), r]));
    const path = o.loose ? way : (t: number) => { const [a, n, r] = way(t); return this.hairAt(a * 100, flat(n), r); };
    const middle = this.onHead([0, 0.5, 0.05]);
    const full = o.w * head * 0.5;
    const t = (o.thick ?? 0.32) * full * 2;
    this.s.surface({
      nu: 6, nv: o.nv ?? 9, rect: o.rect, kind: o.kind ?? KIND.hair, uv: (u, v) => [u < 0.5 ? u * 2 : 2 - u * 2, v],
      at: (u, v) => {
        const p = path(v);
        const way = unit(sub(path(min(1, v + 0.02)), path(max(0, v - 0.02))));
        const from = unit(sub(p, [middle[0], min(p[1], middle[1]), middle[2]]));
        const side = unit(cross(way, from));
        const up = cross(side, way);
        const k = lerp(0.62, 1, smooth(0, 0.3, v)) * max(0, 1 - v ** 2) ** (o.blunt ?? 0.8);
        const a = u * TAU;
        return add(add(p, side, cos(a) * full * k + (o.wave ?? 0) * head * sin(v * 7) * v), up, (sin(a) > 0 ? sin(a) : sin(a) * 0.45) * t * k);
      },
      bones: o.bones ?? this.hairBones, soft: this.hairSoft, shade: o.shade ?? 0,
      line: (_p, _u, v) => (o.line ?? 1) * smooth(0.12, 0.4, v) * (1 - 0.5 * smooth(0.8, 1, v)),
    });
  }

  /** Somewhere to put things: an open basket, `tall` from its middle up and down. */
  basket(at: V, size: V, rect: Rect, rim: Rect, bone: string): void {
    const [w, tall, d] = size;
    this.s.surface({
      nu: 14, nv: 10, rect, bones: this.only(bone), uv: (u, v) => [u, clamp((v - 0.25) / 0.7)],
      // From the bottom of the inside, up, over the rim and down the outside.
      at: (u, v) => {
        const a = (u - 0.5) * TAU;
        const [y, r] = v < 0.25 ? [lerp(0.4, 1, v / 0.25), lerp(0, 0.95, min(1, v / 0.12))] : [lerp(1, -1, (v - 0.25) / 0.7), lerp(1, 0.78, (v - 0.25) / 0.7)];
        const shut = v > 0.95 ? (1 - v) / 0.05 : 1;
        const sq = (n: number) => sign(n) * abs(n) ** 0.72;
        return add(at, [-sq(sin(a)) * w * r * shut, max(y, -1) * tall, -sq(cos(a)) * d * r * shut]);
      },
      shade: (_p, _u, v) => (v < 0.24 ? -2 : 0),
    });
    this.cord(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12) * TAU; const sq = (n: number) => sign(n) * abs(n) ** 0.72; return add(at, [sq(sin(a)) * w, tall, sq(cos(a)) * d]); }), 0.007, rim, this.only(bone), { nv: 24 });
  }

  /** A plait along a line: locks that cross over from each side by turns. */
  plait(path: readonly V[], o: { r: (v: number) => number; turns: number; rects: readonly Rect[]; bones: Surface['bones'] }): void {
    const line = through(path);
    const n = o.turns * 2;
    for (let i = 0; i < n; i++) {
      const v = (i + 0.5) / n;
      const k = i % 2 ? 1 : -1;
      const long = 1.25 / n;
      const r = o.r(v);
      const way = unit(sub(line(min(1, v + 0.02)), line(max(0, v - 0.02))));
      const p = line(v);
      // Out from the body, so that the crossing shows.
      const from: V = unit(add([p[0], 0, p[2] - 0.02], way, -dot([p[0], 0, p[2] - 0.02], way)));
      const side = cross(way, from);
      const at = (t: number, x: number, z: number): V => add(add(line(clamp(v + t * long)), side, x * r * k), from, z * r);
      this.s.tube({ path: [at(-0.7, 0.75, -0.1), at(-0.15, 0.78, 0.25), at(0.35, 0.1, 0.42), at(0.8, -0.55, 0.05)], r: (t) => [r * 0.62 * lerp(0.9, 0.7, t), r * 0.56], side, nu: 7, nv: 6, caps: [0.35, 0.4], rect: o.rects[i % o.rects.length], uv: (u, t) => [u, 0.15 + t * 0.6], bones: o.bones, kind: KIND.fur, line: 0.75, soft: (_p, _u, _v, m) => m });
    }
  }

  /** Thin hairs that stand off the rest, each from a place (round, up). */
  strays(from: readonly (readonly [number, number])[], rect: Rect): void {
    if (this.less < 1) return;
    from.forEach(([az, y], i) => { const k = i % 2 ? 1 : -1; this.lock({ at: [[az, y + 0.1, 0.1], [az + k * 5, y - 0.03, 0.155], [az + k * (16 + (i % 3) * 5), y - 0.16 - (i % 3) * 0.03, 0.2 + (i % 3) * 0.03]], w: 0.075 + (i % 3) * 0.02, rect, nv: 5, line: 0.8 }); });
  }
  /** A plait of two that hangs from the head. */
  braidBones = (s: Side) => (p: V): Weights => { const t = smooth(0.01, -0.05, p[1] - this.pivots[`braid${s}`][1]); return [['head', 1 - t], [`braid${s}`, t]]; };

  /** A cat's ear: fur behind, a hollow in front, and long hairs in it. */
  ear(side: Side, o: { rect: Rect; tall?: number; wide?: number; tilt?: number; ahead?: number }): void {
    const k = signOf(side);
    const { head } = this.b;
    const { tall = 0.52, wide = 0.19, tilt = 0.34, ahead = 0.3 } = o;
    const base = this.onHead([k * 0.2, 0.8, 0.03]);
    const up = unit([k * sin(tilt), cos(tilt), -0.05]);
    // The hollow looks ahead and a little outwards.
    const flat: V = [-k * sin(ahead), 0, cos(ahead)];
    const back = unit(add(flat, up, -dot(flat, up)));
    const out = cross(up, back);
    const at = (x: number, y: number, z: number): V => add(add(add(base, out, x * head), up, y * head), back, z * head);
    const w = run([0, wide * 0.8], [0.22, wide], [0.48, wide * 0.88], [0.76, wide * 0.5], [0.93, wide * 0.19], [1, 0]);
    this.s.surface({
      nu: 16, nv: 12, rect: o.rect, kind: KIND.fur, bones: this.only(`ear${side}`),
      // The first half of the picture is the back, the other half the hollow.
      at: (u, v) => {
        const a = u * TAU;
        const r = w(v);
        const deep = r * lerp(1.1, 0.55, v);
        return at(cos(a) * r + k * 0.05 * v * v, v * tall, sin(a) * deep * (sin(a) > 0 ? 1 : -0.74) - 0.02);
      },
      soft: (_p, u, _v, n) => (sin(u * TAU) > 0 ? add(n, back, 0.6) : unit(add([0, 0.3, 0], back, -1))),
      shade: (_p, u, v) => (sin(u * TAU) < 0 ? -0.5 * (1 - v) : 0),
    });
  }

  // ---------- tail ----------

  tail(rect: Rect, o: { thick?: (v: number) => number; tip?: Rect; fluff?: number } = {}): void {
    const { tail, tailThick } = this.b;
    const path = through(tail);
    const thick = o.thick ?? run([0, 0.62], [0.12, 0.8], [0.5, 1], [0.8, 1.08], [0.93, 0.8], [1, 0.5]);
    const bones = (v: number): Weights => { const at = clamp(v * TAIL - 0.5, 0, TAIL - 1); const i = floor(at); return [[`tail${i}`, 1 - (at - i)], [`tail${min(TAIL - 1, i + 1)}`, at - i]]; };
    this.s.tube({
      path: Array.from({ length: 15 }, (_, i) => path(i / 14)), nu: 10, nv: 32, rect, kind: KIND.fur, caps: [0.02, 0.06],
      r: (v, a) => { const r = tailThick * thick(v) * (1 + (o.fluff ?? 0.05) * sin(v * 46 + 2 * sin(a * 2))); return [r, r]; },
      bones: (_p, _u, v) => bones(lerp(v, 0.5 - 0.5 * cos(v * PI), 0.75)),
      soft: (_p, _u, _v, n) => add(n, [0, 0.12, 0]),
    });
    if (!o.tip) return;
    const end = path(1);
    const way = unit(sub(end, path(0.95)));
    const side = unit(cross(way, [1, 0.2, 0]));
    const other = cross(way, side);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const r = add(add([0, 0, 0], side, cos(a)), other, sin(a));
      const from = add(add(end, way, -tailThick * 3.4), r, tailThick * 0.5);
      this.lock({ loose: true, at: [from, add(add(from, way, tailThick * 2), r, tailThick * 0.25), add(add(end, way, tailThick * (0.9 + (i % 3) * 0.5)), r, tailThick * 0.1)], w: (tailThick * 1.5) / this.b.head, rect: o.tip, bones: this.only(`tail${TAIL - 1}`), nv: 6, line: 0.6, kind: KIND.fur });
    }
  }

  // ---------- hands ----------

  hand(s: Side, rect: Rect): void {
    const k = signOf(s);
    const long = this.b.arm[2];
    const wrist = this.pivots[`hand${s}`];
    const along = this.armWay(s);
    // The thumb is in front and the palm looks at the body.
    const ahead: V = [0, 0, -1];
    const palm: V = [-k * cos(OUT), -sin(OUT), 0];
    const at = (l: number, w: number, n: number): V => add(add(add(wrist, along, l * long), ahead, w * long), palm, n * long);
    const common = { rect, kind: KIND.skin, line: 0.75, side: ahead };
    const [pw, pt] = [run([0, 0.14], [0.25, 0.145], [0.62, 0.225], [1, 0.215]), run([0, 0.115], [0.3, 0.105], [1, 0.085])];
    this.s.tube({ ...common, path: [at(-0.16, 0, 0), at(0.02, 0, 0), at(0.28, 0.01, 0), at(0.56, 0, 0.03)], nu: 12, nv: 9, caps: [0, 0.14], r: (v) => [long * pw(v), long * pt(v)], bones: this.only(`hand${s}`) });
    for (const [i, [w, l]] of ([[0.158, 0.4], [0.055, 0.45], [-0.05, 0.42], [-0.15, 0.33]] as const).entries()) {
      const curl = 0.16 + i * 0.035;
      this.s.tube({ ...common, path: [at(0.44, w * 0.92, 0.01), at(0.53 + l * 0.28, w * 1.04, 0.025), at(0.53 + l * 0.66, w, 0.03 + curl * 0.42), at(0.53 + l * 0.93, w * 0.94, 0.03 + curl)], nu: 6, nv: 7, caps: [0.1, 0.22], r: (v) => [long * lerp(0.056, 0.04, v), long * lerp(0.056, 0.038, v)], bones: (_p, _u, v) => { const t = smooth(0.38, 0.62, v); return [[`grip${s}`, 1 - t], [`tip${s}`, t]]; }, soft: (_p, _u, _v, n) => add(n, palm, -0.7) });
    }
    this.s.tube({ ...common, path: [at(0.06, 0.07, 0.02), at(0.24, 0.235, 0.06), at(0.43, 0.3, 0.1), at(0.6, 0.285, 0.15)], nu: 8, nv: 8, caps: [0.1, 0.2], r: (v) => [long * lerp(0.085, 0.045, v), long * lerp(0.075, 0.042, v)], bones: (_p, _u, v) => { const t = smooth(0.15, 0.45, v); return [[`hand${s}`, 1 - t], [`thumb${s}`, t]]; }, soft: (_p, _u, _v, n) => add(n, palm, -0.7) });
  }

  // ---------- clothes ----------

  /** Round the body at a height: `a` is 0 in front and goes round by their left. */
  round(a: number, y: number, out: number, flare = 0): V {
    const [w, f, b] = [this.wide(y), this.front(y), this.back(y)];
    const c = cos(a);
    return [-(w + out + flare) * sin(a), y, -(c > 0 ? f : b) * sign(c) * abs(c) ** 0.9 - (out + flare * 0.8) * c];
  }
  trunkSoft = (p: V, _u: number, _v: number, n: V): V => add(unit([p[0] * 0.9, 0.04, p[2]]), n, 0.5);

  /** Something worn round the trunk, from one height down to another. */
  trunk(o: { rect: Rect; top: number; low: number; out?: number | ((y: number, a: number) => number); nv?: number; nu?: number; shade?: Surface['shade']; line?: Surface['line']; bones?: Surface['bones']; shut?: boolean }): void {
    const out = (y: number, a: number) => (typeof o.out === 'function' ? o.out(y, a) : o.out ?? 0.006);
    this.s.surface({
      nu: o.nu ?? 26, nv: o.nv ?? 12, rect: o.rect, bones: o.bones ?? this.trunkBones, soft: this.trunkSoft, shade: o.shade, line: o.line,
      at: (u, v) => { const a = (u - 0.5) * TAU; const y = lerp(o.top, o.low, v); return o.shut && v === 1 ? [0, y - 0.01, 0] : this.round(a, y, out(y, a)); },
    });
  }

  /** A skirt all the way round. `flare` is how far it stands out by how far down; the folds deepen towards the hem, which turns in. */
  skirt(o: { rect: Rect; top: number; low: number; out?: number; flare: (v: number) => number; folds?: number; deep?: number; wave?: number; nu?: number; nv?: number; shade?: number }): void {
    const { hip } = this.b;
    const n = o.folds ?? 11;
    this.s.surface({
      nu: o.nu ?? 56, nv: o.nv ?? 14, rect: o.rect, uv: (u, v) => [u, min(1, v / 0.95)],
      at: (u, v0) => {
        const a = (u - 0.5) * TAU;
        const inside = smooth(0.95, 1, v0);
        const v = min(1, v0 / 0.95) - inside * 0.02;
        const y = lerp(o.top, o.low, v) + (o.wave ?? 0.008) * v * sin(a * 3 + 1);
        // Uneven folds: some run together.
        const f = sin(a * n + 1.4 * sin(a * 2 + 1) + 0.8 * sin(v * 2));
        const fold = (o.deep ?? 0.016) * (0.25 + 0.75 * v) * smooth(0, 0.12, v) * (f > 0 ? f : f * 0.6);
        const p = this.round(a, max(y, hip[1]), (o.out ?? 0.008) + fold - inside * 0.012, o.flare(v));
        return [p[0], y, p[2]];
      },
      bones: this.hemBones,
      soft: (p, _u, _v, m) => add(unit([p[0], 0.05, p[2]]), [m[0], m[1] * 0.3, m[2]], 0.95),
      shade: (_p, _u, v) => (v > 0.97 ? -2 : (o.shade ?? 0) - 0.9 * smooth(0.1, 0, v)),
    });
  }

  /** A hanging piece of cloth with two sides and a little thickness, between two angles. It widens as it falls. */
  panel(o: { rect: Rect; from: number; to: number; top: number; low: number | ((k: number) => number); out?: number; flare: number; folds?: number; deep?: number; bones?: Surface['bones']; nu?: number; nv?: number; shade?: number; thick?: number }): void {
    const n = o.nu ?? 10;
    const low = (k: number) => (typeof o.low === 'function' ? o.low(k) : o.low);
    const { hip } = this.b;
    this.s.surface({
      nu: n * 2, nv: o.nv ?? 10, rect: o.rect, uv: (u, v) => [u < 0.5 ? u * 2 : 2 - u * 2, v],
      at: (u, v) => {
        const k = u < 0.5 ? u * 2 : 2 - u * 2;
        const a = lerp(o.from, o.to, k);
        const y = lerp(o.top, low(k), v);
        const inner = u > 0.5 && u < 1 ? -(o.thick ?? 0.006) : 0;
        const fold = (o.deep ?? 0.008) * v * sin(k * PI * (o.folds ?? 4) + a);
        // Below the hips it falls straight, and doesn't follow the legs in.
        const p = this.round(a, max(y, hip[1]), (o.out ?? 0.012) + inner + fold, o.flare * v ** 1.2);
        return [p[0], y, p[2]];
      },
      bones: o.bones ?? this.hemBones,
      soft: (p, u, _v, m) => (u > 0.5 && u < 1 ? [-p[0], 0, -p[2]] : this.trunkSoft(p, 0, 0, m)),
      shade: (_p, u, v) => (u > 0.52 && u < 0.98 ? -2 : (o.shade ?? 0) - 1.2 * smooth(0.14, 0, v)),
    });
  }

  /** A sleeve: how wide it is by how far down the arm, 0 at the shoulder and 1 at its end. */
  sleeve(s: Side, o: { rect: Rect; r: (v: number) => number; to?: number; from?: number; folds?: number; nv?: number; shade?: Surface['shade']; kind?: number }): void {
    const [a, b] = this.b.arm;
    const from = this.pivots[`arm${s}`];
    const way = this.armWay(s);
    const to = (o.to ?? 1) * (a + b);
    const start = o.from ?? -0.035;
    this.s.tube({
      path: [0, 0.25, 0.5, 0.75, 1].map((t) => add(from, way, lerp(start, to, t))), nu: 12, nv: o.nv ?? 16, rect: o.rect, side: [0, 0, 1], caps: [o.from === undefined ? 0.13 : 0, 0],
      r: (v, ang) => { const r = o.r(v) * (1 + (o.folds ?? 0.05) * sin(v * 21 + 1.3 * sin(ang + 1)) * smooth(0.12, 0.4, v)); return [r, r * 0.94]; },
      bones: this.armBones(s), shade: o.shade, kind: o.kind,
    });
  }
  /** A ring of cloth or leather round the arm, between two places down it. */
  cuff(s: Side, rect: Rect, at: readonly [number, number], r: number): void {
    const [a, b] = this.b.arm;
    this.s.tube({ path: at.map((d) => add(this.pivots[`arm${s}`], this.armWay(s), d * (a + b))), nu: 14, nv: 5, rect, side: [0, 0, 1], r: (v) => [r * (1 + 0.08 * sin(v * PI)), r * (0.94 + 0.08 * sin(v * PI))], bones: this.armBones(s), line: 0.8 });
  }

  /** One leg of a pair of trousers: how wide by height, from the hip down. */
  leg(s: Side, o: { rect: Rect; r: (y: number) => number; low: number; folds?: number; nv?: number; line?: number }): void {
    const k = signOf(s);
    const { hip, knee } = this.b;
    const top = hip[1] + 0.05;
    this.s.surface({
      nu: 14, nv: o.nv ?? 18, rect: o.rect, bones: this.legBones(s), line: o.line,
      at: (u, v) => {
        const a = (u - 0.5) * TAU;
        const y = lerp(top, o.low, v);
        const r = o.r(y) * (1 + (o.folds ?? 0.05) * sin(v * 17 + 1.5 * sin(a + k)) * smooth(0.1, 0.5, v));
        return [k * (hip[0] + 0.012 * smooth(hip[1], knee, y)) - r * sin(a), y, -r * cos(a) * 1.04 + 0.004];
      },
      // The inside of a leg is in the other's shadow.
      shade: (p) => -0.5 * smooth(0.02, -0.03, k * p[0] - hip[0]),
    });
  }

  /** A soft boot or shoe: the shaft, a turned-down top, and the foot with its sole. */
  boot(s: Side, o: { shaft: Rect; foot: Rect; sole: Rect; top: number; r: (v: number) => number; cuff?: Rect; toe?: number }): void {
    const k = signOf(s);
    const { hip, ankle, foot } = this.b;
    const x = k * (hip[0] + 0.012);
    const bones = this.legBones(s);
    this.s.tube({ path: [[x, o.top, 0.006], [x, lerp(o.top, ankle, 0.5), 0.008], [x, ankle * 0.55, 0.012]], nu: 12, nv: 10, rect: o.shaft, r: (v, a) => { const r = o.r(v) * (1 + 0.045 * sin(v * 24 + 1.3 * sin(a)) * smooth(0.35, 0.8, v)); return [r, r * 1.06]; }, bones });
    if (o.cuff) this.s.tube({ path: [[x, o.top + 0.012, 0.006], [x, o.top - 0.022, 0.006], [x, o.top - 0.055, 0.006]], nu: 14, nv: 6, rect: o.cuff, r: (v) => { const r = o.r(0) * (1.06 + 0.16 * smooth(0, 0.5, v)); return [r, r * 1.06]; }, bones });
    const w = run([0, 0.55], [0.12, 0.8], [0.35, 0.78], [0.68, 1], [0.88, 0.82], [1, 0.3]);
    const h = run([0, 0.75], [0.15, 1], [0.35, 1], [0.6, 0.7], [0.85, 0.52], [1, 0.3]);
    for (const sole of [false, true]) this.s.surface({
      nu: 12, nv: 11, rect: sole ? o.sole : o.foot, line: sole ? 0.9 : 0.8,
      at: (u, v) => {
        const a = (u - 0.5) * TAU;
        const t = 0.5 - 0.5 * cos(PI * v);
        const end = sqrt(max(0, 1 - (2 * t - 1) ** 8));
        const z = lerp(foot * 0.3, -foot * 0.7, t) * (sole ? 1.02 : 1);
        const wide = foot * 0.2 * w(t) * end * (sole ? 1.1 : 1);
        // The toes point out a little, and turn up.
        const turn = k * (0.02 - z * 0.14);
        const up = (o.toe ?? 0.012) * smooth(0.72, 1, t);
        return [x + turn - wide * sin(a), (sole ? clamp(0.009 + 0.018 * cos(a), 0, 0.016) : max(0.01, 0.014 + ankle * 1.02 * h(t) * end * max(0, cos(a)) ** 0.8)) + up, z];
      },
      bones: ([, y]) => { const t = smooth(ankle * 0.8, ankle * 1.3, y); return [[`foot${s}`, 1 - t], [`shin${s}`, t]]; },
      soft: (p, _u, _v, n) => add(unit([p[0] - x, p[1] * 2, (p[2] + foot * 0.2) * 0.5]), n, 0.5),
    });
  }

  /** A woven reed hat, hung on the back by its cord: a wide low cone with a brim. */
  reedHat(rect: Rect, o: { r: number; at: V; tip: number; deep?: number; bone?: string; crown?: number }): void {
    const n: V = [0, sin(o.tip), cos(o.tip)];
    const up = unit(cross(n, [1, 0, 0]));
    const deep = o.deep ?? 0.09;
    const rise = (t: number) => deep * (1 - smooth(0, o.crown ?? 0.62, t) * 0.86 - 0.14 * t) + 0.012 * smooth(0.85, 1, t);
    // Out along the top and back along the underside.
    const from = (v: number) => (v < 0.55 ? v / 0.55 : v < 0.6 ? 1 : 1 - (v - 0.6) / 0.4);
    this.s.surface({
      nu: 24, nv: 12, rect, looks: n, bones: this.only(o.bone ?? 'hat'), uv: (u, v) => [u, from(v)],
      at: (u, v) => {
        const t = from(v);
        const a = u * TAU;
        const r = o.r * t * (1 + 0.012 * sin(a * 7));
        return add(add(add(o.at, [1, 0, 0], r * cos(a)), up, r * sin(a)), n, rise(t) - (v >= 0.58 ? 0.007 : 0));
      },
      soft: (p, _u, v, m) => (v >= 0.58 ? m : add(unit(add(sub(p, o.at), n, 0.1)), m, 0.6)),
      shade: (_p, _u, v) => (v >= 0.58 ? -2 : 0),
    });
  }

  /** A cord, strap or tie. */
  cord(path: readonly V[], r: number | readonly [number, number], rect: Rect, bones: Surface['bones'] = this.trunkBones, o: { nv?: number; side?: V; line?: number; shade?: number; nu?: number } = {}): void {
    const [a, b] = typeof r === 'number' ? [r, r] : r;
    this.s.tube({ path, r: () => [a, b], nu: o.nu ?? 6, nv: o.nv ?? 14, rect, bones, side: o.side, line: o.line ?? 0.6, shade: o.shade, caps: [0.02, 0.02] });
  }
  /** A bead, a bag, a toggle: something round of three sizes. `square` below 1 makes it boxy. */
  ball(at: V, size: V, rect: Rect, bone: string, o: { nu?: number; nv?: number; line?: number; square?: number; kind?: number; turn?: number } = {}): void {
    const pow = (n: number) => sign(n) * abs(n) ** (o.square ?? 1);
    const [ct, st] = [cos(o.turn ?? 0), sin(o.turn ?? 0)];
    this.s.surface({
      nu: o.nu ?? 10, nv: o.nv ?? 8, rect, line: o.line ?? 0.7, kind: o.kind, bones: this.only(bone),
      at: (u, v) => { const a = (u - 0.5) * TAU; const e = PI * v; const [x, y] = [-pow(sin(a)) * pow(max(0, sin(e))) * size[0], pow(cos(e)) * size[1]]; return add(at, [x * ct - y * st, x * st + y * ct, -pow(cos(a)) * pow(max(0, sin(e))) * size[2]]); },
    });
  }
}
