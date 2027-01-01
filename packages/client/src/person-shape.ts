/**
 * The solid shape of a person: every part is added to one mesh, coloured by its corners, and each corner follows one
 * bone. So a whole person is one draw call, whatever they wear. No DOM here. Feet at the origin, facing -z, the right
 * hand at +x. A head is worked out about its own middle, `HEAD` above the ground.
 */
import * as THREE from 'three';
import { ARMOR_MATERIALS, LOOK_PARTS, itemDef, type ArmorSlot, type Look } from '@speech-craft/shared';

type V = [number, number, number];
export const BONES = ['body', 'head', 'armL', 'armR', 'legL', 'legR', 'eyes', 'lids'] as const;
export type Bone = (typeof BONES)[number];
/** Something carried that moves by itself, such as a walking stick. Players have none, so `Person` leaves it out. */
export const ALL_BONES = [...BONES, 'prop'] as const;
export type AnyBone = (typeof ALL_BONES)[number];

export const HEAD = 1.27;
/** The head's own half width, height and depth. */
export const HEAD_SIZE: V = [0.42, 0.385, 0.395];
const [RX, RY, RZ] = HEAD_SIZE;
export const SHOULDER: V = [0.185, 0.795, 0];
export const HIP: V = [0.095, 0.42, 0];
/** From the shoulder to the middle of the hand. */
export const ARM = 0.285;
/** Where each bone turns. */
export const PIVOTS: Record<Bone, V> = {
  body: [0, 0, 0], head: [0, HEAD, 0], armL: [-SHOULDER[0], SHOULDER[1], 0], armR: SHOULDER, legL: [-HIP[0], HIP[1], 0], legR: HIP,
  eyes: [0, HEAD, 0], lids: [0, HEAD, 0],
};
/**
 * How a body differs from the even one: how much further out the shoulder and the hip bones are, and a resting hand,
 * and how much wider the trunk is at heights from the top down. The head, every height and the hit box are the same.
 */
export interface Build { shoulder: number; hip: number; hand: number; wide: readonly (readonly [number, number])[] }
/** In the order of LOOK_PARTS.body. */
export const BUILDS: readonly Build[] = [
  { shoulder: 0, hip: 0, hand: 0, wide: [] },
  { shoulder: 0.02, hip: -0.005, hand: 0.018, wide: [[0.945, 1], [0.86, 1.11], [0.76, 1.09], [0.62, 0.97], [0.5, 0.94]] },
  { shoulder: -0.015, hip: 0.007, hand: 0.012, wide: [[0.945, 1], [0.86, 0.92], [0.76, 0.91], [0.63, 0.91], [0.5, 1.09]] },
];
export const buildOf = (look: Look): Build => BUILDS[look.body] ?? BUILDS[0];
/** Where each bone turns in that body. */
export function pivotsOf({ shoulder, hip }: Build): Record<Bone, V> {
  const out = ([x, y, z]: V, by: number): V => [x + Math.sign(x) * by, y, z];
  return { ...PIVOTS, armL: out(PIVOTS.armL, shoulder), armR: out(PIVOTS.armR, shoulder), legL: out(PIVOTS.legL, hip), legR: out(PIVOTS.legR, hip) };
}
/** Above this, a hat or a helmet presses the hair flat, and this is how far out the flat hair may come. */
export const BRIM = 0.115;
export const PRESSED = 1.045;

const { sin, cos, abs, min, max, PI, hypot, sqrt } = Math;
const clamp = (n: number, a = 0, b = 1) => min(b, max(a, n));
const smooth = (a: number, b: number, n: number) => { const t = clamp((n - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = (hex: number) => new THREE.Color(hex);
const mix = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, k);
const shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);
const WHITE = C(0xffffff);
const light = (c: THREE.Color, k: number) => mix(c, WHITE, k);
/** Brighter in its own colour, as light through something or on hair is. */
const glowing = (c: THREE.Color, k: number) => mix(shade(c, 1 + k), WHITE, 0.05 * k).add(new THREE.Color(0.012 * k, 0.012 * k, 0.016 * k));

type Paint = THREE.Color | ((u: number, v: number, at: V) => THREE.Color);

/** Corners, colours and triangles as they are added. */
export class Shape {
  readonly pos: number[] = [];
  readonly normal: number[] = [];
  readonly colour: number[] = [];
  readonly bone: number[] = [];
  readonly index: number[] = [];

  /** A sheet of nu by nv squares. `ring`: it closes on itself round u. Smooth all over. */
  sheet(bone: AnyBone, nu: number, nv: number, at: (u: number, v: number) => V, paint: Paint, ring = true): void {
    const first = this.pos.length / 3;
    const cols = ring ? nu : nu + 1;
    const points: V[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      const [u, v] = [i / nu, j / nv];
      const p = at(u, v);
      points.push(p);
      this.pos.push(...p);
      const c = typeof paint === 'function' ? paint(u, v, p) : paint;
      this.colour.push(c.r, c.g, c.b);
      this.bone.push(ALL_BONES.indexOf(bone));
    }
    const sums = points.map((): V => [0, 0, 0]);
    const tri = (a: number, b: number, c: number) => {
      const [p, q, r] = [points[a], points[b], points[c]];
      const [x1, y1, z1, x2, y2, z2] = [q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]];
      const n: V = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2];
      if (hypot(...n) < 1e-10) return;
      this.index.push(first + a, first + b, first + c);
      for (const k of [a, b, c]) for (let d = 0; d < 3; d++) sums[k][d] += n[d];
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const [a, b] = [j * cols + i, j * cols + ((i + 1) % cols)];
      tri(a, a + cols, b);
      tri(b, a + cols, b + cols);
    }
    // A row drawn together to a point shades as one.
    for (let j = 0; j <= nv; j++) {
      const row = points.slice(j * cols, (j + 1) * cols);
      if (!row.every((p) => hypot(p[0] - row[0][0], p[1] - row[0][1], p[2] - row[0][2]) < 1e-6)) continue;
      const all: V = [0, 0, 0];
      for (let i = 0; i < cols; i++) for (let d = 0; d < 3; d++) all[d] += sums[j * cols + i][d];
      for (let i = 0; i < cols; i++) sums[j * cols + i] = all;
    }
    for (const n of sums) { const l = hypot(...n) || 1; this.normal.push(n[0] / l, n[1] / l, n[2] / l); }
  }

  /** An egg. `turn` is about its own middle. */
  egg(bone: AnyBone, [x, y, z]: V, [a, b, c]: V, paint: Paint, { turn = [0, 0, 0] as V | THREE.Quaternion, fine = 14 } = {}): void {
    const m = Array.isArray(turn) ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)) : turn;
    const p = new THREE.Vector3();
    this.sheet(bone, fine, max(5, Math.round(fine * 0.6)), (u, v) => {
      p.set(a * sin(v * PI) * sin(u * 2 * PI), b * cos(v * PI), c * sin(v * PI) * cos(u * 2 * PI)).applyQuaternion(m);
      return [x + p.x, y + p.y, z + p.z];
    }, paint);
  }

  /** Turned on a wheel round an upright line: [y, how far out, colour] from the top down. */
  turned(bone: AnyBone, x: number, z: number, rows: readonly (readonly [number, number, THREE.Color])[], { deep = 1, fine = 18, ripple = (() => 1) as (a: number, y: number) => number } = {}): void {
    this.sheet(bone, fine, rows.length - 1, (u, v) => {
      const [y, r] = rows[Math.round(v * (rows.length - 1))];
      const a = u * 2 * PI;
      const k = r * ripple(a, y);
      return [x + k * sin(a), y, z + k * cos(a) * deep];
    }, (_u, v) => rows[Math.round(v * (rows.length - 1))][2]);
  }

  /** A soft tube along a path, closed at both ends. */
  tube(bone: AnyBone, path: readonly V[], out: (t: number, a: number) => number, paint: Paint, { along = 12, fine = 9, closed = false } = {}): void {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), closed);
    const n = closed ? along : along + 2;
    const frames = curve.computeFrenetFrames(along, closed);
    this.sheet(bone, fine, n, (u, v) => {
      const row = Math.round(v * n);
      const end = !closed && (row === 0 || row === n);
      const i = closed ? row : clamp(row - 1, 0, along);
      const p = curve.getPointAt(i / along);
      const a = u * 2 * PI;
      const r = end ? 0 : out(i / along, a);
      const [N, B] = [frames.normals[i], frames.binormals[i]];
      return [p.x + r * (cos(a) * N.x + sin(a) * B.x), p.y + r * (cos(a) * N.y + sin(a) * B.y), p.z + r * (cos(a) * N.z + sin(a) * B.z)];
    }, paint);
  }

  /** Moves corners added since `from`. */
  bend(from: number, move: (p: V) => V): void {
    for (let i = from * 3; i < this.pos.length; i += 3) [this.pos[i], this.pos[i + 1], this.pos[i + 2]] = move([this.pos[i], this.pos[i + 1], this.pos[i + 2]]);
  }
  get count(): number { return this.pos.length / 3; }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.count;
    const byBone = new Uint16Array(n * 4);
    const weight = new Float32Array(n * 4);
    this.bone.forEach((b, i) => { byBone[i * 4] = b; weight[i * 4] = 1; });
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(byBone, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    g.setIndex(this.index);
    g.userData.shared = true;
    return g;
  }
}

/** The colours of a look, or of somebody who has colours of their own, such as Pip. */
export interface Colours { skin: THREE.Color; hair: THREE.Color; eye: THREE.Color; main: THREE.Color; second: THREE.Color; shoes: THREE.Color; extra: THREE.Color }
export function coloursOf(look: Look): Colours {
  const of = (list: readonly { colour?: number }[], i: number) => C(list[i].colour!);
  return {
    skin: of(LOOK_PARTS.skin, look.skin), hair: of(LOOK_PARTS.hairColour, look.hairColour), eye: of(LOOK_PARTS.eyeColour, look.eyeColour),
    main: of(LOOK_PARTS.colour, look.colour), second: of(LOOK_PARTS.second, look.second), shoes: of(LOOK_PARTS.shoes, look.shoes), extra: of(LOOK_PARTS.extra, look.extra),
  };
}
/** What covers the arm, and its end, for your own hand. */
export const sleeveOf = (look: Look, c = coloursOf(look)): { sleeve: THREE.Color; cuff: THREE.Color } => (
  [2, 4].includes(look.outfit) ? { sleeve: c.second, cuff: shade(c.second, 0.82) } : { sleeve: c.main, cuff: [6, 7, 9].includes(look.outfit) ? c.second : shade(c.main, 0.8) });

// ---------- the head ----------

/** Cheeks: a little fuller below the middle. `y` is from -1 to 1. */
const full = (y: number) => 1 + 0.035 * Math.exp(-(((y + 0.35) / 0.32) ** 2));
/** How far forward the face is there, negative as it faces -z. */
const face = (x: number, y: number): number => {
  const v = clamp(y / RY, -0.999, 0.999);
  return -RZ * sqrt(max(0.0001, 1 - v * v - (x / (RX * full(v))) ** 2));
};
const onFace = (x: number, y: number, lift: number): V => {
  const z = face(x, y);
  const l = hypot(x / RX ** 2, y / RY ** 2, z / RZ ** 2);
  return [x + (x / RX ** 2 / l) * lift, HEAD + y + (y / RY ** 2 / l) * lift, z + (z / RZ ** 2 / l) * lift];
};

/** Something round painted on the face. `lid` cuts it off above that height. */
function spot(s: Shape, bone: Bone, x: number, y: number, w: number, h: number, lift: number, paint: (out: number, across: number, up: number) => THREE.Color, { lid = Infinity, sole = -Infinity, fine = 18, rings = 3, arch = 0 } = {}): void {
  s.sheet(bone, fine, rings, (u, v) => {
    const a = u * 2 * PI;
    return onFace(x + cos(a) * v * w, y + clamp(sin(a) * v * h, sole, lid + arch * (1 - (cos(a) * v) ** 2)), lift);
  }, (u, v) => paint(v, cos(u * 2 * PI) * v, sin(u * 2 * PI) * v));
}
/** A line painted on the face, through (x, y) points, thinner at its ends. */
function stroke(s: Shape, bone: Bone, points: (t: number) => [number, number], width: number, lift: number, colour: THREE.Color, along = 12, taper = 0.35): void {
  s.sheet(bone, along, 2, (u, v) => {
    const [x, y] = points(u);
    const [x0, y0] = points(max(0, u - 0.01));
    const [x1, y1] = points(min(1, u + 0.01));
    const l = hypot(x1 - x0, y1 - y0) || 1;
    const half = (width / 2) * lerp(taper, 1, sin(u * PI) ** 0.6) * (v * 2 - 1);
    return onFace(x + (-(y1 - y0) / l) * half, y + ((x1 - x0) / l) * half, lift);
  }, colour, false);
}

const EYE = { x: 0.158, y: -0.04 };
interface EyeShape { w: number; h: number; iris: number; lid?: number; sole?: number; flick?: number; stars?: boolean; plain?: boolean }
const EYES: EyeShape[] = [
  { w: 0.066, h: 0.082, iris: 0.86 },
  { w: 0.054, h: 0.088, iris: 1, plain: true },
  { w: 0.075, h: 0.092, iris: 0.9, stars: true, flick: 0.5 },
  { w: 0.078, h: 0.068, iris: 0.72, flick: 1 },
  { w: 0.07, h: 0.078, iris: 0.86, lid: 0.026 },
];
/** One open eye, its middle at `x` on the face, or as far up as `y` says. */
function drawEye(s: Shape, e: EyeShape, x: number, side: number, eye: THREE.Color, line: THREE.Color, lash: THREE.Color, y = EYE.y): void {
  const lid = e.lid ?? Infinity;
  const arch = e.lid === undefined ? 0 : 0.022;
  const inner = { lid: lid - 0.004, arch };
  if (!e.plain) spot(s, 'eyes', x, y, e.w, e.h, 0.003, (_o, _a, up) => (up > 0.35 ? C(0xd9dbe6) : C(0xfffdf8)), { lid, arch });
  const [iw, ih] = [e.w * e.iris, e.h * (e.plain ? 1 : 0.97)];
  const ix = x - side * 0.004;
  // Dark at the rim and the top, glowing toward the bottom.
  spot(s, 'eyes', ix, y, iw, ih, 0.006, (out, _a, up) => (out > 0.99 ? mix(line, eye, 0.25) : mix(shade(eye, 0.42), glowing(eye, 0.75), smooth(0.45, -0.75, up))), { ...inner, rings: 5 });
  spot(s, 'eyes', ix, y, iw * 0.5, ih * 0.55, 0.009, () => mix(line, C(0x120c18), 0.6), { ...inner, rings: 1 });
  const shine = min(e.h * 0.4, lid - 0.004);
  spot(s, 'eyes', ix - iw * 0.32, y + shine, iw * 0.36, ih * 0.28, 0.012, () => WHITE, { ...inner, fine: 12, rings: 1 });
  spot(s, 'eyes', ix + iw * 0.36, y - ih * 0.42, iw * 0.17, ih * 0.14, 0.012, () => light(eye, 0.8), { fine: 10, rings: 1 });
  if (e.stars) spot(s, 'eyes', ix - iw * 0.42, y - ih * 0.2, iw * 0.12, ih * 0.1, 0.012, () => light(eye, 0.7), { fine: 8, rings: 1 });
  // The upper lashes.
  const top = (t: number): [number, number] => {
    const a = lerp(PI * 1.02, -0.02 * PI, t);
    return [x + side * -1 * cos(a) * -1 * e.w * 1.06, y + min(sin(a) * e.h * 1.04, lid + 0.003 + arch * (1 - cos(a) ** 2)) + (e.flick ? smooth(0.75, 1, t) * 0.016 * e.flick : 0)];
  };
  stroke(s, 'eyes', top, e.lid === undefined ? 0.022 : 0.026, 0.01, lash, 16);
  if (e.flick) stroke(s, 'eyes', (t) => [x + side * (e.w * 0.96 + t * 0.026), y + e.h * 0.2 + t * 0.026 * e.flick!], 0.014, 0.01, lash, 3, 0.5);
}
function drawFace(s: Shape, look: Look, c: Colours): void {
  const { skin } = c;
  const line = mix(shade(skin, 0.2), C(0x2a1a22), 0.65);
  const deep = smooth(0.2, 0.06, skin.g);
  // Drawn darker than light skin, and warmer than dark skin.
  const lip = mix(mix(shade(skin, 0.42), C(0x8e3b3b), 0.45), mix(skin, C(0xd97b6c), 0.5), deep);
  const lash = mix(C(0x2a1d26), c.hair, 0.12);
  const kind = LOOK_PARTS.eyes[look.eyes].name;
  for (const side of [-1, 1]) {
    const x = side * EYE.x;
    const arc = (h: number, w: number, up = 0) => (t: number): [number, number] => [x + (t * 2 - 1) * w, EYE.y + up + h * (1 - (t * 2 - 1) ** 2)];
    if (kind === 'Smiling') stroke(s, 'eyes', arc(0.055, 0.062, -0.02), 0.024, 0.005, line);
    else if (kind === 'Dots') {
      const dark = mix(line, c.eye, 0.3);
      spot(s, 'eyes', x, EYE.y, 0.034, 0.05, 0.004, () => dark);
      spot(s, 'eyes', x - 0.01, EYE.y + 0.02, 0.011, 0.014, 0.007, () => WHITE, { fine: 10, rings: 1 });
    } else {
      drawEye(s, EYES[look.eyes], x, side, c.eye, line, lash);
    }
    stroke(s, 'lids', arc(-0.028, 0.06, -0.015), 0.017, 0.006, lash);
    stroke(s, 'head', (t) => [x + side * lerp(-0.045, 0.045, t), 0.098 + 0.014 * sin(t * PI * 0.9)], 0.016, 0.005, mix(shade(c.hair, 0.7), skin, 0.25), 8);

    const rosy = look.cheeks === 0 || look.cheeks === 2;
    const blush = mix(skin, C(0xe8615f), lerp(0.42, 0.26, deep));
    if (rosy) spot(s, 'head', side * 0.262, -0.142, 0.062, 0.042, 0.003, (out) => mix(blush, skin, smooth(0.15, 1, out)), { rings: 4 });
    if (look.cheeks === 1 || look.cheeks === 2) for (const [dx, dy] of [[-0.035, 0.008], [0, 0.02], [0.035, 0.006], [-0.017, -0.014], [0.018, -0.016]]) {
      spot(s, 'head', side * 0.235 + dx, -0.125 + dy, 0.0085, 0.0085, 0.006, () => mix(skin, C(0x8a4522), 0.55), { fine: 8, rings: 1 });
    }
    // Ears.
    s.egg('head', [side * RX * 0.985, HEAD - 0.055, 0.03], [0.042, 0.068, 0.05], (_u, _v, p) => (abs(p[0]) > RX * 1.045 ? mix(skin, C(0xd9705f), 0.22) : skin), { fine: 12 });
  }
  s.egg('head', [0, HEAD - 0.105, face(0, -0.105) - 0.004], [0.021, 0.016, 0.018], mix(skin, C(0xd9634f), 0.2), { fine: 10 });

  const curve = (w: number, dip: number, x = 0) => (t: number): [number, number] => [x + (t * 2 - 1) * w, -0.178 - dip * (1 - (t * 2 - 1) ** 2)];
  switch (look.mouth) {
    case 0: stroke(s, 'head', curve(0.05, 0.024), 0.014, 0.005, lip); break;
    case 1:
      spot(s, 'head', 0, -0.172, 0.055, 0.052, 0.004, () => shade(lip, lerp(0.6, 0.28, deep)), { lid: 0, rings: 2 });
      spot(s, 'head', 0, -0.211, 0.03, 0.02, 0.007, () => C(0xe5827c), { sole: -0.01, rings: 1 });
      stroke(s, 'head', (t) => [(t * 2 - 1) * 0.056, -0.172], 0.012, 0.007, lip, 8);
      break;
    case 2: stroke(s, 'head', curve(0.024, 0.01), 0.013, 0.005, lip, 8); break;
    case 3: for (const x of [-0.03, 0.03]) stroke(s, 'head', curve(0.031, 0.02, x), 0.013, 0.005, lip, 8); break;
    case 4: stroke(s, 'head', curve(0.034, 0), 0.013, 0.005, lip, 8); break;
    default:
      spot(s, 'head', 0, -0.188, 0.022, 0.027, 0.004, () => shade(lip, lerp(0.6, 0.28, deep)), { rings: 2 });
  }
}

function drawHead(s: Shape, look: Look, c: Colours): void {
  const { skin } = c;
  s.sheet('head', 30, 20, (u, v) => {
    const [a, b] = [u * 2 * PI, v * PI];
    const y = cos(b);
    return [RX * full(y) * sin(b) * sin(a), HEAD + RY * y, RZ * sin(b) * cos(a)];
  }, (_u, v) => mix(skin, shade(mix(skin, C(0xc7604a), 0.25), 0.88), smooth(0.86, 1, v)));
  drawFace(s, look, c);
}

// ---------- hair ----------

/** Straight lines between [degrees from the front, value], the same on both sides unless some are negative. */
function keys(...list: [number, number][]): (a: number) => number {
  const both = list.some(([d]) => d < 0);
  return (a) => {
    let d = (a * 180) / PI;
    d = d > 180 ? d - 360 : d;
    if (!both) d = abs(d);
    if (d <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) if (d <= list[i][0]) return lerp(list[i - 1][1], list[i][1], smooth(list[i - 1][0], list[i][0], d));
    return list.at(-1)![1];
  };
}

interface Mane {
  /** Where it ends all the way round: 1 is the crown, 0 the widest part of the head, and below that it hangs. */
  edge: (a: number) => number;
  thick: number;
  /** Locks round the head, how deep the grooves between them are, and how far each one's tip hangs down. */
  locks?: number;
  groove?: number;
  tips?: number;
  /** Locks lean round the head by this much on the way down. */
  lean?: number;
  /** How the thickness changes on the way down (0 crown, 1 edge). */
  body?: (t: number, a: number) => number;
  /** Little rounds all over, such as curls: how many, and how far they stand out. */
  curls?: [number, number];
  /** Narrower where it hangs. */
  gather?: number;
  wave?: number;
}

const golden = (n: number): V[] => Array.from({ length: n }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = sqrt(1 - y * y);
  return [r * cos(i * 2.399963), y, r * sin(i * 2.399963)];
});

/** A head of hair as one thick sheet, from the crown to its edge and back in under itself. */
function mane(s: Shape, hair: THREE.Color, m: Mane): void {
  const { locks = 13, groove = 0.02, tips = 0.1, lean = 0, body = () => 1, gather = 0, wave = 0 } = m;
  const curls = m.curls ? golden(m.curls[0]) : [];
  const near = m.curls ? 2.05 / sqrt(m.curls[0]) : 1;
  const out = m.curls ? 30 : 16;
  const rows = out + 3;
  const lobe = (a: number, t: number) => abs(cos((locks / 2) * (a + lean * t)));
  const nu = m.curls ? 108 : max(72, locks * 6);
  /** How near the middle of a curl a point is, 1 at the middle. */
  const curl = (x: number, y: number, z: number) => {
    let best = 9;
    for (const q of curls) best = min(best, hypot(x - q[0], y - q[1], z - q[2]));
    return sqrt(max(0, 1 - (best / near) ** 2));
  };
  const round = (_a: number, p: V) => { const d: V = [p[0] / RX, (p[1] - HEAD) / RY, p[2] / RZ]; const n = max(0.001, hypot(...d)); return curl(d[0] / n, d[1] / n, d[2] / n); };
  const facts = (u: number, v: number) => {
    const row = Math.round(v * rows);
    const a = u * 2 * PI;
    const t = min(1, row / out);
    const end = m.edge(a) - tips * (lobe(a, 1) ** 1.6 - 0.5);
    const far = end > 0 ? Math.acos(min(0.99, end)) : PI / 2 - end;
    // Back in under the edge, so that it looks as thick as it is.
    const under = max(0, row - out);
    return { a, t, sweep: far * t - (under > 1 ? 0.07 * (under - 1) : 0), under };
  };
  s.sheet('head', nu, rows, (u, v) => {
    const { a, t, sweep, under } = facts(u, v);
    const hangs = max(0, sweep - PI / 2);
    const y = hangs ? -hangs : cos(sweep);
    const r = (hangs ? 1 : sin(sweep)) * (1 - gather * smooth(0, 1.6, hangs));
    const l = lobe(a, t);
    let thick = m.thick * body(t, a) - groove * (1 - l) ** 1.5 * smooth(0, 0.35, t);
    if (curls.length) {
      const n = hypot(r, y);
      thick += m.curls![1] * (curl((r * sin(a)) / n, y / n, (-r * cos(a)) / n) - 0.4);
    }
    if (wave) thick += wave * sin(sweep * 7 + l * 1.5) * smooth(0.3, 0.7, t);
    if (under) thick = lerp(thick, 0.004, under / 3);
    const w = full(clamp(y, -1, 1));
    return [sin(a) * r * (RX * w + thick), HEAD + y * (RY + (y > 0 ? thick : 0)), -cos(a) * r * (RZ + thick)];
  }, (u, v, p) => {
    const { a, t, under } = facts(u, v);
    const y = (p[1] - HEAD) / RY;
    // Darker between the locks and toward the ends, with a soft shine round the top.
    const l = curls.length ? round(a, p) : lobe(a, t);
    const shine = Math.exp(-(((y - 0.62) / 0.15) ** 2)) * l * (m.curls ? 0.12 : 0.2);
    return glowing(shade(hair, (0.78 + 0.22 * l ** 0.5) * lerp(1.03, 0.86, t) * (under ? 0.75 : 1)), shine * 4);
  });
}

const beads = (s: Shape, path: readonly V[], n: number, size: (t: number) => number, colour: THREE.Color) => {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < n; i++) {
    const p = curve.getPoint(i / (n - 1));
    const k = size(i / (n - 1));
    for (const side of [-1, 1]) s.egg('head', [p.x + side * k * 0.42, p.y + (side > 0 ? k * 0.45 : 0), p.z], [k * 0.72, k, k * 0.82], (_u, v) => shade(colour, lerp(1.06, 0.78, v)), { turn: [0, 0, side * 0.6], fine: 9 });
  }
};
const tie = (s: Shape, [x, y, z]: V, r: number, colour: THREE.Color, turn: V = [0, 0, 0]) => s.egg('head', [x, HEAD + y, z], [r, r * 0.6, r], colour, { turn, fine: 10 });
const lifted = (p: V): V => [p[0], p[1] + HEAD, p[2]];
/** A gathered tail of hair. */
const tail = (s: Shape, path: V[], r: number, hair: THREE.Color) => s.tube('head', path.map(lifted), (t, a) => r * (0.45 + 1.15 * sin(PI * min(1, t * 0.8 + 0.12)) ** 1.2) * (1 - 0.88 * smooth(0.72, 1, t)) * (0.9 + 0.1 * abs(cos(a * 2.5))), (u, v) => shade(hair, (0.8 + 0.22 * abs(cos(u * 2 * PI * 2.5))) * lerp(1.04, 0.86, v)), { along: 16, fine: 15 });
const bun = (s: Shape, [x, y, z]: V, r: number, hair: THREE.Color) => s.egg('head', [x, HEAD + y, z], [r, r * 0.9, r], (u, v) => shade(hair, 0.84 + 0.2 * abs(cos((u * 5 + v * 2.2) * PI))), { fine: 22 });

/** How far above the head each style comes, for what is put on top of it. */
const LIFT = [0.06, 0.08, 0.07, 0.06, 0.065, 0.045, 0.045, 0.045, 0.045, 0.1, 0.19, 0.05, 0.05, 0.015, 0];

function drawHair(s: Shape, look: Look, c: Colours): void {
  const { hair } = c;
  // With something at the ears, hair that would hide it is tucked behind them.
  const tucked = look.ears > 0 || look.hat === 9;
  const ear = (edge: (a: number) => number) => (tucked ? (a: number) => {
    const d = abs(a > PI ? a - 2 * PI : a) * (180 / PI);
    return max(edge(a), 0.14 - 3 * smooth(16, 34, abs(d - 84)));
  } : edge);
  /** Combed back to be tied. */
  const combed: Mane = { edge: keys([0, 0.5], [38, 0.42], [66, 0.08], [80, 0.12], [98, 0.0], [125, -0.42], [180, -0.6]), thick: 0.042, locks: 15, groove: 0.014, tips: 0.03, body: (t) => lerp(1, 0.75, t) };
  /** A soft fringe that parts to one side. */
  const swept = (rest: [number, number][]) => keys([-180, rest.at(-1)![1]], ...rest.slice(0, -1).reverse().map(([d, y]): [number, number] => [-d, y]), [-46, 0.18], [-18, 0.26], [14, 0.56], [44, 0.24], ...rest);
  switch (look.hair) {
    case 0: mane(s, hair, { edge: swept([[72, 0.02], [88, 0.12], [112, -0.18], [140, -0.5], [180, -0.62]]), thick: 0.058, locks: 13, lean: 0.5, tips: 0.09, groove: 0.022 }); break;
    case 1: {
      mane(s, hair, { edge: keys([-180, -0.7], [-125, -0.5], [-92, 0], [-70, -0.08], [-40, 0.2], [-8, 0.26], [25, 0.42], [55, 0.16], [72, -0.1], [92, 0], [125, -0.5], [180, -0.7]), thick: 0.072, locks: 11, lean: -0.7, tips: 0.24, groove: 0.036 });
      // Tufts that won't lie down.
      for (const [a, y, l, w] of [[0.2, 0.95, 0.15, 0.085], [-0.9, 0.9, 0.14, 0.08], [2.4, 0.93, 0.15, 0.09], [-2.2, 0.86, 0.14, 0.085], [1.2, 0.86, 0.12, 0.08]]) {
        const r = sqrt(1 - y * y);
        const [dx, dz] = [sin(a), -cos(a)];
        // All swept the same way.
        const at = (k: number, on: number): V => [dx * r * (RX * k + 0.03) + on * 0.8, y * RY * k + on * 0.12 * (k > 1.05 ? 1 : 0), dz * r * (RZ * k + 0.03) + on * 0.35];
        s.tube('head', [at(0.98, -l * 0.7), at(1.06, 0), at(1.1, l * 0.8), at(1.09, l * 1.8)].map(lifted), (t) => w * sin(PI * min(1, t * 0.62 + 0.3)) * (1 - 0.95 * smooth(0.55, 1, t)) * 0.8, (u, v) => shade(hair, lerp(0.92, 1.06, v) * (0.9 + 0.1 * abs(cos(u * 4 * PI)))), { along: 9, fine: 10 });
      }
      break;
    }
    case 2: mane(s, hair, { edge: ear(keys([0, 0.24], [44, 0.2], [57, -0.5], [68, -0.92], [180, -0.98])), thick: 0.062, locks: 17, tips: 0.05, groove: 0.014, body: (t) => 1 + 0.55 * smooth(0.45, 0.85, t) - 0.75 * smooth(0.9, 1, t) }); break;
    case 3: mane(s, hair, { edge: ear(keys([0, 0.62], [22, 0.36], [48, 0.06], [62, -0.75], [80, -1.7], [120, -2.0], [180, -2.1])), thick: 0.056, locks: 19, tips: 0.07, groove: 0.013, gather: 0.2 }); break;
    case 4: mane(s, hair, { edge: ear(swept([[58, -0.3], [72, -1.3], [110, -1.8], [180, -1.9]])), thick: 0.066, locks: 13, lean: 0.35, tips: 0.16, groove: 0.03, gather: 0.12, wave: 0.017 }); break;
    case 5:
      mane(s, hair, { ...combed, edge: ear(keys([-180, -0.6], [-125, -0.42], [-98, 0], [-80, 0.1], [-62, 0.0], [-38, 0.2], [-8, 0.32], [22, 0.6], [48, 0.32], [66, 0.06], [80, 0.12], [98, 0], [125, -0.42], [180, -0.6])) });
      tail(s, [[0, 0.17, 0.4], [0, 0.2, 0.52], [0, 0.0, 0.62], [0, -0.28, 0.58], [0, -0.52, 0.5]], 0.09, hair);
      tie(s, [0, 0.17, 0.425], 0.066, c.extra, [PI / 2, 0, 0]);
      break;
    case 6:
      mane(s, hair, { ...combed, edge: ear(keys([0, 0.28], [40, 0.24], [58, 0.0], [80, 0.05], [98, 0.0], [125, -0.5], [180, -0.62])), locks: 17, tips: 0.05 });
      for (const x of [-1, 1]) {
        tail(s, [[x * 0.4, 0.0, 0.12], [x * 0.51, 0.04, 0.14], [x * 0.57, -0.16, 0.12], [x * 0.52, -0.42, 0.08]], 0.085, hair);
        tie(s, [x * 0.435, 0.02, 0.125], 0.058, c.extra, [0, 0, PI / 2]);
      }
      break;
    case 7: case 8:
      mane(s, hair, { ...combed, edge: ear(combed.edge) });
      for (const x of look.hair === 7 ? [0] : [-0.24, 0.24]) {
        const [y, z, r] = x ? [0.375, 0.04, 0.125] : [0.45, 0.06, 0.155];
        bun(s, [x, y, z], r, hair);
        tie(s, [x * 0.86, y - r * 0.62, z * 0.9], r * 0.75, c.extra);
      }
      break;
    case 9: mane(s, hair, { edge: ear(keys([0, 0.4], [40, 0.3], [62, 0.0], [90, -0.2], [125, -0.6], [180, -0.72])), thick: 0.082, curls: [95, 0.075], tips: 0, groove: 0, body: (t) => lerp(1, 0.75, t) }); break;
    case 10: mane(s, hair, { edge: ear(keys([0, 0.5], [40, 0.42], [62, 0.1], [80, -0.05], [105, -0.45], [130, -0.66], [180, -0.74])), thick: 0.19, curls: [170, 0.05], tips: 0, groove: 0, body: (t, a) => 1 - (0.12 + 0.6 * smooth(0.1, 0.9, cos(a))) * smooth(0.5, 1, t) ** 1.5 }); break;
    case 11:
      mane(s, hair, { ...combed, edge: ear(keys([0, 0.66], [25, 0.42], [52, 0.12], [68, -0.05], [84, 0.06], [100, -0.1], [130, -0.5], [180, -0.62])), thick: 0.05, locks: 17 });
      for (const x of [-1, 1]) {
        beads(s, ([[x * 0.375, -0.14, 0.13], [x * 0.4, -0.34, 0.09], [x * 0.38, -0.58, 0.0]] as V[]).map(lifted), 7, (t) => lerp(0.062, 0.047, t), hair);
        tie(s, [x * 0.38, -0.635, -0.01], 0.036, c.extra);
        s.egg('head', [x * 0.38, HEAD - 0.685, -0.015], [0.036, 0.05, 0.036], shade(hair, 0.9), { fine: 9 });
      }
      break;
    case 12:
      mane(s, hair, { edge: ear(keys([0, 0.56], [40, 0.42], [66, 0.04], [100, -0.1], [130, -0.5], [180, -0.6])), thick: 0.045, locks: 22, groove: 0.022, tips: 0.02 });
      for (let i = 0; i < 31; i++) {
        const a = lerp(0.3, 1.7, i / 30) * PI;
        const d = min(a, 2 * PI - a);
        const front = smooth(1.35, 0.94, d);
        const low = -(1.0 + 0.45 * smooth(1.0, 2.2, d) + 0.09 * sin(i * 5.3)) * lerp(1, 0.72, front);
        const at = (y: number, k: number): V => [sin(a) * RX * k, y * RY, -cos(a) * RZ * k];
        if (tucked && abs(d - 1.47) < 0.3) continue;
        s.tube('head', [at(0.72, 0.68), at(0.42, 1.01), at(-0.1, 1.12), at(-0.55, 1.08), at(low, i % 2 ? 0.86 : 0.95)].map(lifted), (t) => 0.037 * (1 - 0.3 * t) * (1 + 0.1 * sin(t * 40)) * sqrt(max(0.05, 1 - smooth(0.9, 1, t))), (_u, v) => glowing(shade(hair, lerp(1.05, 0.85, v) * (0.92 + 0.12 * sin(v * 40))), 0.3), { along: 14, fine: 7 });
        if (i % 4 === 1) { const p = at(low * 0.86, 0.985); s.egg('head', lifted(p), [0.04, 0.026, 0.04], c.extra, { fine: 8 }); }
      }
      break;
    case 13: mane(s, mix(hair, c.skin, 0.28), { edge: keys([0, 0.55], [36, 0.46], [52, 0.26], [66, 0.02], [84, 0.1], [104, -0.12], [130, -0.42], [180, -0.52]), thick: 0.013, groove: 0, tips: 0, locks: 24, body: (t) => lerp(1, 0.5, t) }); break;
  }
}

/** Presses hair flat above the brim of a hat, as a hat does, and lets it swell out again below, up to `room` times the head. */
export const press = (room: number) => ([x, y0, z]: V): V => {
  const low = y0 - HEAD;
  // A fringe is tucked away, or it would sit on the eyes like a frown.
  const tuck = z < 0 && low < BRIM ? 1 - smooth(0.24, 0.33, abs(x)) : 0;
  const up = tuck ? lerp(low, BRIM + 0.01, tuck) : low;
  const flat = hypot(x / (RX * PRESSED), z / (RZ * PRESSED));
  if (up < BRIM) {
    const most = sqrt(1 - (max(0, up) / (RY * PRESSED)) ** 2) * min(room, 1 + (BRIM - up) * 1.1);
    const k = flat > most ? most / flat : 1;
    return [x * k, HEAD + up, z * k];
  }
  const q = hypot(flat, up / (RY * PRESSED));
  return q <= 1 ? [x, HEAD + up, z] : [x / q, HEAD + up / q, z / q];
};

// ---------- hats and other extras ----------

/** The crown of a hat: a dome that stands `out` off the flat hair, down to `low`. */
function dome(s: Shape, colour: Paint, out: number, low = BRIM - 0.01, tall = 0, ripple = 0): void {
  const [a, b, d] = [RX * PRESSED + out, RY * PRESSED + out + tall, RZ * PRESSED + out];
  const far = Math.acos(low / b);
  s.sheet('head', ripple ? 64 : 30, 12, (u, v) => {
    const [t, n] = [u * 2 * PI, v * far];
    const k = 1 + ripple * abs(cos(t * 16)) * smooth(0, 0.4, v);
    return [a * k * sin(n) * sin(t), HEAD + b * cos(n), d * k * sin(n) * cos(t)];
  }, colour);
}
/** A band round the head at a height. */
function band(s: Shape, y: number, out: number, thick: number, tall: number, colour: Paint, ripple = 0): void {
  const v = y / (RY * PRESSED + out);
  const r = sqrt(max(0, 1 - v * v));
  const [a, d] = [(RX * PRESSED + out) * r, (RZ * PRESSED + out) * r];
  s.sheet('head', ripple ? 64 : 30, 8, (u, w) => {
    const [t, n] = [u * 2 * PI, w * 2 * PI];
    const k = thick * (1 + ripple * abs(cos(t * 16)));
    return [sin(t) * (a + cos(n) * k), HEAD + y + sin(n) * tall, cos(t) * (d + cos(n) * k)];
  }, colour);
}
/** A point on top of the hair, at an angle round the head and a height from -1 to 1. */
function above(look: Look, a: number, y: number, out = 0): V {
  const r = sqrt(1 - y * y);
  const l = LIFT[look.hair] + out;
  return [sin(a) * r * (RX + l), HEAD + y * (RY + l), -cos(a) * r * (RZ + l)];
}

/** Turned so that its z is straight out of the head there. */
const facing = ([x, y, z]: V): THREE.Quaternion => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(x / RX ** 2, (y - HEAD) / RY ** 2, z / RZ ** 2).normalize());

const COVERS = [1, 2, 3, 4];
function drawHat(s: Shape, look: Look, c: Colours): void {
  const { extra } = c;
  const deep = shade(extra, 0.74);
  switch (look.hat) {
    case 1:
      dome(s, (u) => shade(extra, 0.86 + 0.16 * abs(cos(u * 2 * PI * 16))), 0.034, BRIM, 0.03, 0.02);
      band(s, BRIM + 0.02, 0.034, 0.03, 0.062, (u) => light(shade(extra, 0.86 + 0.16 * abs(cos(u * 2 * PI * 16))), 0.12), 0.25);
      s.egg('head', [0, HEAD + 0.5, 0], [0.085, 0.08, 0.085], (u, v) => light(extra, 0.35 + 0.18 * sin(u * 31) * sin(v * 23)), { fine: 16 });
      break;
    case 2:
      dome(s, (u) => shade(extra, abs(cos(u * 2 * PI * 3)) > 0.995 ? 0.8 : 1), 0.03, BRIM, 0.01);
      s.egg('head', [0, HEAD + 0.447, 0], [0.03, 0.02, 0.03], deep, { fine: 10 });
      // The peak.
      s.sheet('head', 18, 6, (u, v) => {
        const a = lerp(-0.86, 0.86, u);
        const k = (RZ + 0.03) + sin(v * PI) * 0 + lerp(-0.02, 0.2 * cos(a * 1.55) + 0.02, min(1, v * 1.2));
        const y = BRIM + 0.012 + (v > 0.84 ? -0.02 : 0) - 0.05 * min(1, v * 1.2) ** 2 - 0.05 * (a / 0.86) ** 2;
        return [sin(a) * (k + 0.03), HEAD + y, -cos(a) * k];
      }, (_u, v) => (v > 0.84 ? shade(extra, 0.6) : deep), false);
      break;
    case 3:
      dome(s, (u, v) => shade(extra, 0.94 + 0.06 * abs(cos(v * 30)) * (0.7 + 0.3 * abs(cos(u * 60)))), 0.03, BRIM + 0.02, 0.0);
      band(s, BRIM + 0.055, 0.034, 0.012, 0.036, c.main);
      s.sheet('head', 36, 8, (u, v) => {
        const a = u * 2 * PI;
        const t = v < 0.5 ? v * 2 : 2 - v * 2;
        const k = lerp(0.94, 1.6, t);
        return [sin(a) * RX * k, HEAD + BRIM + 0.03 - 0.085 * t ** 1.5 + 0.018 * sin(a * 3 + 0.6) * t - (v > 0.5 ? 0.012 : 0), -cos(a) * RZ * k];
      }, (_u, v) => shade(extra, (0.92 + 0.08 * abs(cos(v * 38))) * (v > 0.5 ? 0.82 : 1)));
      break;
    case 4:
      dome(s, extra, 0.02, BRIM + 0.05);
      band(s, BRIM + 0.06, 0.02, 0.016, 0.024, deep);
      s.egg('head', [0.075, HEAD + 0.335, 0.03], [0.5, 0.135, 0.475], (_u, v) => shade(extra, v > 0.6 ? 0.82 : 1), { turn: [0.05, 0, -0.2], fine: 26 });
      s.egg('head', [0.105, HEAD + 0.475, 0.03], [0.014, 0.034, 0.014], deep, { turn: [0, 0, -0.3], fine: 8 });
      break;
    case 5: {
      const at = above(look, 0.82, 0.5, 0.012);
      const out = new THREE.Vector3(at[0], at[1] - HEAD, at[2]).normalize();
      const across = new THREE.Vector3(0, 1, 0).cross(out).normalize();
      const up = out.clone().cross(across);
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * PI) / 5;
        const p = across.clone().multiplyScalar(cos(a) * 0.062).addScaledVector(up, sin(a) * 0.062);
        s.egg('head', [at[0] + p.x, at[1] + p.y, at[2] + p.z], [0.05, 0.05, 0.03], (_u, _v) => light(extra, 0.08), { turn: facing(at), fine: 11 });
      }
      s.egg('head', [at[0] + out.x * 0.018, at[1] + out.y * 0.018, at[2] + out.z * 0.018], [0.036, 0.036, 0.036], C(0xf2c14e), { fine: 10 });
      break;
    }
    case 6: {
      const [x, y, z] = above(look, 0.72, 0.72, 0.03);
      for (const side of [-1, 1]) {
        s.egg('head', [x + side * 0.088, y - side * 0.05, z], [0.095, 0.066, 0.042], (_u, v) => shade(extra, lerp(1.05, 0.82, v)), { turn: [0.25, -0.35, side * 0.35 - 0.5], fine: 13 });
        s.egg('head', [x + side * 0.05, y - 0.075 - side * 0.02, z + 0.01], [0.03, 0.07, 0.018], deep, { turn: [0, 0, side * 0.45 - 0.2], fine: 9 });
      }
      s.egg('head', [x, y, z - 0.012], [0.036, 0.04, 0.04], deep, { fine: 10 });
      break;
    }
    case 7: case 9: {
      const phones = look.hat === 9;
      const l = min(LIFT[look.hair], phones ? 0.2 : 0.19) + 0.012;
      const arch = Array.from({ length: 11 }, (_, i): V => {
        const a = lerp(-1, 1, i / 10) * PI * (phones ? 0.52 : 0.55);
        return [sin(a) * (RX + 0.012 + (l - 0.012) * cos(a) ** 0.5 || 0), HEAD + cos(a) * (RY + l), phones ? 0.0 : -0.07 * cos(a) - 0.02];
      }).map(([x, y, z], i): V => (Number.isFinite(x) ? [x, y, z] : [i < 5 ? -RX - 0.012 : RX + 0.012, y, z]));
      s.tube('head', arch, () => (phones ? 0.024 : 0.027), phones ? C(0x3c3c46) : extra, { along: 26, fine: 8 });
      if (phones) for (const x of [-1, 1]) {
        s.egg('head', [x * (RX + 0.022), HEAD - 0.05, 0.02], [0.045, 0.1, 0.095], C(0x3c3c46), { fine: 14 });
        s.egg('head', [x * (RX + 0.05), HEAD - 0.05, 0.02], [0.034, 0.075, 0.07], extra, { fine: 14 });
      }
      break;
    }
    case 8: {
      // Drawn round the face, then in folds at the neck.
      const [a, b, d] = [RX + 0.045, RY + 0.045, RZ + 0.045];
      s.sheet('head', 36, 14, (u, v) => {
        const t = u * 2 * PI;
        const [cx, cy] = [sin(t), cos(t)];
        const open = hypot(cx * 0.8, cy * (cy > 0 ? 0.62 : 0.9));
        const n = lerp(Math.asin(clamp(open, 0, 0.97)), PI, v < 0.08 ? 0 : (v - 0.08) / 0.92);
        const inner = v < 0.04 ? 0.94 : 1;
        const k = 1 + 0.014 * sin(t * 5 + n * 6) * smooth(0.15, 0.4, v);
        return [cx * sin(n) * a * k * inner, HEAD + cy * sin(n) * b * k * inner - 0.01, -cos(n) * d * inner * k];
      }, (u, v) => shade(extra, v < 0.09 ? 0.8 : 0.95 + 0.06 * sin(u * 2 * PI * 5 + v * 16)));
      s.turned('body', 0, 0, [[0.97, 0.2, deep], [0.9, 0.25, extra], [0.85, 0.265, extra], [0.8, 0.262, shade(extra, 0.92)], [0.77, 0.235, deep]], { deep: 0.92, fine: 40, ripple: (t, y) => 1 + 0.035 * sin(t * 6 + y * 26) });
      break;
    }
  }
}

function drawExtras(s: Shape, look: Look, c: Colours): void {
  const { extra } = c;
  if (look.glasses) {
    const dark = look.glasses === 3;
    const frame = look.glasses === 2 ? C(0x3a3440) : dark ? C(0x2c2a36) : C(0xb98a4a);
    const square = look.glasses !== 1;
    const [w, h] = square ? [0.108, 0.088] : [0.106, 0.106];
    const at = (side: number, t: number): V => {
      const [cx, cy] = [cos(t), sin(t)];
      const k = square ? 1 / (abs(cx) ** 4 + abs(cy) ** 4) ** 0.25 : 1;
      const [x, y] = [side * EYE.x + cx * k * w * 0.98, EYE.y + cy * k * h];
      // Flat glass, a little off the face.
      return [x, HEAD + y, min(face(x, y), face(side * EYE.x, EYE.y) + abs(x) * 0.45 - 0.05) - 0.028];
    };
    for (const side of [-1, 1]) {
      const ring = Array.from({ length: 16 }, (_, i) => at(side, (i / 16) * 2 * PI));
      s.tube('head', ring, () => 0.0105, frame, { along: 28, fine: 6, closed: true });
      if (dark) s.sheet('head', 20, 1, (u, v) => { const p = at(side, u * 2 * PI); const m = at(side, 0).map((n, k) => (n + at(side, PI)[k]) / 2); return p.map((n, k) => lerp(m[k], n, v)) as V; }, (u) => mix(C(0x25222e), c.extra, 0.12 + 0.2 * max(0, -sin(u * 2 * PI))));
      const hinge = at(side, side > 0 ? 0.3 : PI - 0.3);
      s.tube('head', [hinge, [side * (RX + 0.012), HEAD - 0.0, -0.12], [side * (RX + 0.018), HEAD + 0.005, 0.04]], () => 0.009, frame, { along: 8, fine: 6 });
    }
    const [l, r] = [at(-1, 0.25), at(1, PI - 0.25)];
    s.tube('head', [l, [0, l[1] + 0.012, l[2] - 0.004], r], () => 0.009, frame, { along: 6, fine: 6 });
  }
  if (look.ears && look.hat !== 9 && look.hat !== 8) for (const x of [-1, 1]) {
    const side = x * RX;
    if (look.ears === 2) { s.egg('head', [side * 1.02, HEAD - 0.135, 0.02], [0.021, 0.025, 0.021], C(0xe8b84b), { fine: 9 }); continue; }
    // A small case behind the ear, with a clear tube into it.
    s.tube('head', [[side * 1.05, HEAD + 0.03, 0.05], [side * 1.085, HEAD + 0.005, 0.09], [side * 1.06, HEAD - 0.07, 0.105]], (t) => 0.024 * (0.7 + 0.5 * t), extra, { along: 8, fine: 9 });
    s.tube('head', [[side * 1.05, HEAD + 0.03, 0.05], [side * 1.1, HEAD + 0.02, 0.0], [side * 1.09, HEAD - 0.05, 0.0]], () => 0.0085, light(extra, 0.55), { along: 7, fine: 6 });
    if (look.ears !== 3) continue;
    const [px, py, pz] = above(look, x * 1.95, 0.36, COVERS.includes(look.hat) ? 0.0 : 0.008);
    s.egg('head', [px, py, pz], [0.056, 0.056, 0.022], (_u, _v, p) => (hypot(p[1] - py, p[2] - pz) < 0.026 ? light(extra, 0.5) : extra), { turn: facing([px, py, pz]), fine: 14 });
    s.tube('head', [[side * 1.07, HEAD - 0.0, 0.1], [(side * 1.08 + px) / 2 + x * 0.035, HEAD + 0.02, (pz + 0.12) / 2 + 0.03], [px, py - 0.03, pz]], () => 0.0085, shade(extra, 0.7), { along: 8, fine: 6 });
  }
  if (look.hat === 8) return;
  if (look.neck === 1) {
    s.turned('body', 0, 0, [[0.945, 0.15, extra], [0.925, 0.225, extra], [0.885, 0.247, light(extra, 0.1)], [0.845, 0.243, extra], [0.81, 0.2, shade(extra, 0.8)]], { deep: 0.92, fine: 32, ripple: (t, y) => 1 + 0.03 * sin(t * 3 + y * 60) });
    s.sheet('body', 5, 8, (u, v) => [0.1 + (u - 0.5) * 0.105 + v * 0.03, 0.87 - v * 0.27, -0.205 - 0.03 * sin(v * 3) - 0.014 * cos((u - 0.5) * PI)], (_u, v) => (v > 0.72 && Math.round(v * 8) % 2 ? light(extra, 0.6) : shade(extra, 0.94)), false);
  } else if (look.neck === 2) {
    s.turned('body', 0, 0, [[0.93, 0.17, extra], [0.9, 0.22, extra], [0.865, 0.228, extra], [0.84, 0.2, shade(extra, 0.8)]], { deep: 0.92, fine: 24 });
    s.sheet('body', 8, 6, (u, v) => [(u - 0.5) * 0.36 * (1 - v), 0.875 - v * 0.17, -0.198 - 0.034 * cos((u - 0.5) * 2.4) - 0.012 * v], (_u, v) => shade(extra, lerp(1, 0.86, v)), false);
  } else if (look.neck === 3) {
    s.tube('body', Array.from({ length: 12 }, (_, i): V => { const a = (i / 12) * 2 * PI; return [sin(a) * 0.195, 0.84 - 0.035 * cos(a), -cos(a) * 0.19]; }), () => 0.0075, C(0xd9a93f), { along: 30, fine: 5, closed: true });
    s.egg('body', [0, 0.785, -0.2], [0.027, 0.032, 0.018], extra, { fine: 10 });
  }
}

// ---------- clothes ----------

type Row = readonly [number, number, THREE.Color];
const DEEP = 0.86;
/** How far out a body is at a height, a little pear-shaped. */
const BODY: [number, number][] = [[0.93, 0.06], [0.915, 0.115], [0.885, 0.158], [0.84, 0.182], [0.77, 0.192], [0.68, 0.197], [0.58, 0.202], [0.5, 0.2], [0.43, 0.182], [0.385, 0.12], [0.37, 0]];
const wide = (y: number) => { for (let i = 1; i < BODY.length; i++) if (y >= BODY[i][0]) return lerp(BODY[i][1], BODY[i - 1][1], (y - BODY[i][0]) / (BODY[i - 1][0] - BODY[i][0])); return 0; };

/** Rows for a colour that changes with `t`, with a sharp line where it does. */
function rowsOf(steps: number, colour: (t: number) => THREE.Color, row: (t: number, c: THREE.Color) => Row): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const now = colour(t);
    if (i && !now.equals(colour((i - 1) / steps))) {
      let [a, b] = [(i - 1) / steps, t];
      const old = colour(a);
      for (let n = 0; n < 9; n++) { const m = (a + b) / 2; if (colour(m).equals(old)) a = m; else b = m; }
      rows.push(row(a, old), row(b, now));
    }
    rows.push(row(t, now));
  }
  return rows;
}

/** Something worn on the body from `top` to `low`, `out` from it; `colour` by height. */
function cloth(s: Shape, top: number, low: number, out: number, colour: (y: number) => THREE.Color, steps = 14): void {
  const rows = rowsOf(steps, (t) => colour(lerp(top, low, t)), (t, c) => { const y = lerp(top, low, t); return [y, wide(y) + out, c]; });
  // Folded in at the hem.
  rows.push([low + 0.004, wide(low), shade(colour(low), 0.7)]);
  s.turned('body', 0, 0, rows, { deep: DEEP, fine: 26 });
}
/** Flares out from the waist, with a hem of its own colour. */
function skirt(s: Shape, top: number, low: number, flare: number, colour: THREE.Color, hem = colour, tall = 0.03, pleats = 0): void {
  const h = 1 - tall / (top - low);
  // How far down, and the last one is folded in under.
  const rows = [0, 0.12, 0.3, 0.5, 0.7, h, h, 1, 1];
  s.sheet('body', pleats ? pleats * 6 : 36, rows.length - 1, (u, v) => {
    const row = Math.round(v * (rows.length - 1));
    const a = u * 2 * PI;
    const t = rows[row];
    const under = row === rows.length - 1;
    const r = (lerp(wide(top) + 0.012, flare, t ** 0.8) - (under ? 0.03 : 0)) * (1 + (pleats ? 0.05 * (((u * pleats) % 1) - 0.5) : 0.022 * sin(a * 7)) * t);
    return [r * sin(a), lerp(top, low, t) + (under ? 0.02 : 0) + (pleats ? 0 : 0.006 * sin(a * 7)), r * cos(a) * 0.92];
  }, (u, v) => { const row = Math.round(v * (rows.length - 1)); return shade(row > 5 ? hem : colour, (row === rows.length - 1 ? 0.65 : 1) * (pleats ? 0.86 + 0.16 * ((u * pleats) % 1) : 0.95 + 0.06 * sin(u * 14 * PI))); });
}

/** Both arms: a sleeve down to `long` (0 shoulder, 1 wrist), `loose` out, then the arm itself and a hand. */
function arms(s: Shape, skin: THREE.Color, long: number, loose: number, sleeve: (t: number) => THREE.Color, cuff?: THREE.Color): void {
  for (const [bone, x] of [['armL', -1], ['armR', 1]] as const) {
    const [sx, sy] = [x * SHOULDER[0], SHOULDER[1]];
    const wrist = ARM - 0.045;
    const at = (t: number) => sy - t * wrist;
    const rows: Row[] = [[sy + 0.066, 0, sleeve(0)], [sy + 0.052, 0.042, sleeve(0)], [sy + 0.022, 0.066, sleeve(0)]];
    rows.push(...rowsOf(7, (t) => sleeve(t * long), (t, c) => [at(t * long), 0.066 + loose * t * long - 0.004 * t, c]));
    const end = 0.063 + loose * long;
    if (cuff) rows.push([at(long) + 0.026, end, cuff], [at(long) + 0.024, end + 0.005, cuff], [at(long), end + 0.004, cuff]);
    rows.push([at(long) + 0.006, 0.05, shade(sleeve(long), 0.6)]);
    if (long < 0.95) rows.push([at(long), 0.05, skin]);
    rows.push([at(1), 0.045, skin], [at(1) - 0.02, 0.042, skin]);
    s.turned(bone, sx, 0, rows, { fine: 13 });
    s.egg(bone, [sx, sy - ARM, 0], [0.054, 0.06, 0.058], skin, { fine: 13 });
    s.egg(bone, [sx - x * 0.034, sy - ARM + 0.012, -0.034], [0.02, 0.031, 0.022], skin, { turn: [0.35, 0, x * 0.4], fine: 9 });
  }
}

/** Both legs from the hip: `rows` from the top down, then shoes. */
function legs(s: Shape, rows: Row[], shoe: THREE.Color, boot = 0, sole = light(shoe, 0.72)): void {
  for (const [bone, x] of [['legL', -1], ['legR', 1]] as const) {
    const px = x * HIP[0];
    s.turned(bone, px, 0, rows, { fine: 14 });
    const low = shade(shoe, 0.6);
    s.egg(bone, [px + x * 0.004, 0.068, -0.032], [0.082, 0.062, 0.122], (_u, v, p) => (p[1] < 0.036 ? sole : v < 0.2 ? light(shoe, 0.06) : shoe), { fine: 18 });
    s.turned(bone, px, -0.028, [[0.036, 0.06, sole], [0.032, 0.081, sole], [0.008, 0.083, sole], [0, 0.074, low], [0, 0, low]], { deep: 1.47, fine: 20 });
    if (boot) s.turned(bone, px, 0, [[boot, 0.06, low], [boot + 0.006, 0.078, light(shoe, 0.15)], [boot - 0.03, 0.08, light(shoe, 0.15)], [boot - 0.031, 0.076, shoe], [0.06, 0.077, shoe]], { fine: 14 });
    else s.turned(bone, px, 0, [[0.12, 0.05, low], [0.122, 0.062, shoe], [0.07, 0.07, shoe]], { fine: 14 });
  }
}
/** A trouser leg to `low`, then sock and skin as wanted. */
const trouser = (colour: THREE.Color, low: number, skin: THREE.Color, sock?: THREE.Color, sockTop = 0.2): Row[] => {
  const w = (y: number) => lerp(0.074, 0.1, smooth(0.08, 0.42, y));
  const rows: Row[] = [[0.45, 0.05, colour], [0.42, 0.096, colour], [lerp(0.42, low, 0.5), w(lerp(0.42, low, 0.5)), colour], [low + 0.035, w(low) + 0.004, colour], [low + 0.034, w(low) + 0.007, shade(colour, 0.86)], [low, w(low) + 0.007, shade(colour, 0.86)], [low + 0.005, 0.05, shade(colour, 0.55)]];
  if (low > 0.13) {
    rows.push([low, 0.056, skin], ...(sock && sockTop < low ? [[sockTop, 0.054, skin], [sockTop, 0.063, sock], [sockTop - 0.03, 0.061, sock]] as Row[] : []));
    rows.push([0.08, 0.055, sock ?? skin]);
  } else rows.push([0.06, 0.05, shade(colour, 0.55)]);
  return rows;
};

const front = (y: number, out = 0): number => -(wide(y) + out) * DEEP;
const button = (s: Shape, x: number, y: number, z: number, colour: THREE.Color, r = 0.014) => s.egg('body', [x, y, z], [r, r, r * 0.6], colour, { fine: 8 });
/** A patch that follows the body round, between two angles from the front and two heights. */
function patch(s: Shape, a0: number, a1: number, top: number, low: number, out: number, colour: Paint): void {
  s.sheet('body', 12, 6, (u, v) => { const a = lerp(a0, a1, u); const y = lerp(top, low, v); const edge = min(u, 1 - u, v, 1 - v) < 0.001 ? -0.006 : 0; const r = wide(y) + out + edge; return [sin(a) * r, y, -cos(a) * r * DEEP]; }, colour, false);
}
/** A turned-down collar. */
const collar = (s: Shape, colour: THREE.Color, out = 0.016) => { for (const x of [-1, 1]) s.egg('body', [x * 0.066, 0.868, front(0.868, out) + 0.028], [0.075, 0.032, 0.024], colour, { turn: [0.5, x * 0.42, x * 0.35], fine: 11 }); };

function drawClothes(s: Shape, look: Look, c: Colours): void {
  const { main, second, skin, shoes } = c;
  const sock = C(0xf7f2e8);
  const gold = C(0xe0b04c);
  const pale = mix(second, C(0xfcf7ec), 0.86);
  const stripe = (a: THREE.Color, b: THREE.Color, wide_: number) => (y: number) => (((y / wide_) % 2) + 2) % 2 < 1 ? a : b;
  switch (look.outfit) {
    case 0:
      cloth(s, 0.93, 0.47, 0.008, (y) => (y > 0.895 ? shade(main, 0.82) : main));
      cloth(s, 0.5, 0.37, 0.002, () => second, 6);
      // One broad stripe across the chest.
      s.turned('body', 0, 0, [[0.73, wide(0.73) + 0.0105, second], [0.67, wide(0.67) + 0.0105, second]], { deep: DEEP, fine: 26 });
      arms(s, skin, 0.42, 0.024, () => main);
      legs(s, trouser(second, 0.24, skin, sock, 0.17), shoes);
      break;
    case 1:
      cloth(s, 0.93, 0.45, 0.02, (y) => (y < 0.485 ? shade(main, 0.84) : main));
      cloth(s, 0.48, 0.37, 0.002, () => second, 6);
      patch(s, -0.62, 0.62, 0.61, 0.5, 0.033, (_u, v) => shade(main, v < 0.1 ? 0.8 : 0.93));
      s.egg('body', [0, 0.87, 0.165], [0.165, 0.085, 0.09], (_u, v) => shade(main, lerp(1, 0.85, v)), { turn: [-0.35, 0, 0], fine: 18 });
      for (const x of [-0.042, 0.042]) { s.tube('body', [[x, 0.86, front(0.86, 0.03)], [x * 1.1, 0.8, front(0.8, 0.03)], [x * 1.15, 0.745, front(0.745, 0.03)]], () => 0.007, light(main, 0.7), { along: 6, fine: 5 }); }
      arms(s, skin, 1, 0.004, () => main, shade(main, 0.84));
      legs(s, trouser(second, 0.1, skin), shoes);
      break;
    case 2:
      cloth(s, 0.93, 0.5, 0.006, stripe(second, shade(second, 0.9), 0.034), 22);
      cloth(s, 0.61, 0.37, 0.014, (y) => (y > 0.585 ? shade(main, 0.86) : main), 10);
      patch(s, -0.6, 0.6, 0.785, 0.59, 0.016, (_u, v) => (v < 0.12 ? shade(main, 0.86) : main));
      patch(s, -0.27, 0.27, 0.725, 0.645, 0.024, (_u, v) => shade(main, v < 0.2 ? 0.76 : 0.9));
      for (const x of [-1, 1]) {
        s.tube('body', [[x * 0.105, 0.765, front(0.765, 0.01)], [x * 0.115, 0.875, -0.115], [x * 0.105, 0.895, 0.0], [x * 0.08, 0.82, 0.165], [x * 0.05, 0.62, 0.19]], () => 0.021, main, { along: 16, fine: 7 });
        button(s, x * 0.102, 0.765, front(0.765, 0.026) + 0.02, gold, 0.018);
      }
      arms(s, skin, 0.46, 0.016, () => second, shade(second, 0.85));
      legs(s, trouser(main, 0.13, skin, sock, 0.12), shoes);
      break;
    case 3:
      cloth(s, 0.93, 0.62, 0.008, () => main, 10);
      skirt(s, 0.655, 0.27, 0.31, main, second, 0.035);
      s.turned('body', 0, 0, [[0.682, 0.206, second], [0.676, 0.218, second], [0.632, 0.231, second], [0.626, 0.21, shade(second, 0.7)]], { deep: 0.93, fine: 26 });
      collar(s, pale);
      button(s, 0, 0.8, front(0.8, 0.012), second);
      button(s, 0, 0.745, front(0.745, 0.012), second);
      arms(s, skin, 0.34, 0.03, () => main, second);
      legs(s, trouser(light(main, 0.5), 0.3, skin, sock, 0.19), shoes);
      break;
    case 4:
      cloth(s, 0.93, 0.55, 0.01, () => second, 12);
      skirt(s, 0.6, 0.31, 0.29, main, shade(main, 0.8), 0.022, 16);
      s.turned('body', 0, 0, [[0.615, 0.208, shade(main, 0.8)], [0.61, 0.219, shade(main, 0.8)], [0.575, 0.23, shade(main, 0.8)]], { deep: 0.93, fine: 26 });
      collar(s, pale, 0.018);
      for (const x of [-1, 1]) s.egg('body', [x * 0.034, 0.835, front(0.835, 0.02)], [0.036, 0.022, 0.013], main, { turn: [0, 0, x * 0.4], fine: 9 });
      button(s, 0, 0.835, front(0.835, 0.03), shade(main, 0.8), 0.014);
      arms(s, skin, 0.98, 0.004, () => second, shade(second, 0.86));
      legs(s, trouser(shade(main, 0.8), 0.33, skin, shade(main, 0.62), 0.25), shoes);
      break;
    case 5:
      cloth(s, 0.93, 0.6, 0.026, () => main, 10);
      skirt(s, 0.63, 0.36, 0.262, main);
      patch(s, -0.12, 0.12, 0.885, 0.6, 0.036, shade(main, 0.88));
      for (const y of [0.83, 0.75, 0.67]) button(s, 0, y, front(y, 0.045), second, 0.018);
      s.egg('body', [0, 0.88, 0.15], [0.185, 0.095, 0.1], shade(main, 0.94), { turn: [-0.3, 0, 0], fine: 18 });
      for (const x of [-1, 1]) patch(s, x * 0.75 - 0.24, x * 0.75 + 0.24, 0.55, 0.5, 0.062, shade(main, 0.84));
      arms(s, skin, 0.98, 0.01, () => main, second);
      legs(s, trouser(second, 0.12, skin), shoes, 0.22);
      break;
    case 6:
      cloth(s, 0.93, 0.46, 0.017, (y) => (y > 0.89 || y < 0.495 ? main : stripe(main, second, 0.062)(y)), 28);
      cloth(s, 0.49, 0.37, 0.002, () => shade(mix(second, C(0x3c3a48), 0.62), 1), 6);
      arms(s, skin, 1, 0.002, (t) => (Math.floor(t * 4.2) % 2 ? second : main), main);
      legs(s, trouser(mix(second, C(0x3c3a48), 0.62), 0.1, skin), shoes);
      break;
    case 7:
      cloth(s, 0.93, 0.6, 0.014, () => main, 10);
      skirt(s, 0.63, 0.35, 0.242, main, second, 0.032);
      patch(s, -0.13, 0.13, 0.9, 0.7, 0.022, (u, v) => (u < 0.2 || u > 0.8 || v > 0.8 ? second : shade(main, 0.93)));
      for (const y of [0.84, 0.785]) button(s, 0, y, front(y, 0.026), second, 0.012);
      arms(s, skin, 0.9, 0.014, () => main, second);
      legs(s, trouser(shade(second, 0.95), 0.12, skin), shoes);
      break;
    case 8:
      cloth(s, 0.93, 0.46, 0.008, () => light(second, 0.35), 12);
      cloth(s, 0.48, 0.37, 0.002, () => second, 6);
      // Open at the front.
      s.sheet('body', 30, 12, (u, v) => { const a = lerp(0.3, 2 * PI - 0.3, u); const y = lerp(0.925, 0.43, v); const r = wide(y) + 0.024 + (v > 0.95 ? -0.012 : 0); return [sin(a) * r, y, -cos(a) * r * DEEP]; }, (u, v) => shade(main, u < 0.04 || u > 0.96 || v > 0.9 ? 0.82 : 0.96 + 0.05 * abs(cos(u * 60))), false);
      for (const y of [0.74, 0.65, 0.56]) button(s, 0.075, y, front(y, 0.03) + 0.012, gold);
      arms(s, skin, 1, 0.006, () => main, shade(main, 0.82));
      legs(s, trouser(second, 0.1, skin), shoes);
      break;
    default:
      cloth(s, 0.93, 0.45, 0.018, (y) => (y < 0.482 ? second : main));
      cloth(s, 0.47, 0.37, 0.004, () => main, 6);
      s.turned('body', 0, 0, [[0.935, 0.12, second], [0.905, 0.16, second], [0.88, 0.186, second], [0.875, 0.17, second]], { deep: DEEP, fine: 24 });
      patch(s, -0.045, 0.045, 0.88, 0.49, 0.026, light(second, 0.3));
      arms(s, skin, 1, 0.004, () => main, second);
      legs(s, trouser(main, 0.1, skin), shoes);
      // Stripes down the sides.
      for (const x of [-1, 1]) {
        s.tube(x < 0 ? 'legL' : 'legR', [[x * (HIP[0] + 0.088), 0.38, 0], [x * (HIP[0] + 0.082), 0.25, 0], [x * (HIP[0] + 0.074), 0.13, 0]], () => 0.013, second, { along: 5, fine: 6 });
        s.tube(x < 0 ? 'armL' : 'armR', [[x * (SHOULDER[0] + 0.058), 0.81, 0], [x * (SHOULDER[0] + 0.068), 0.7, 0], [x * (SHOULDER[0] + 0.074), 0.59, 0]], () => 0.012, second, { along: 5, fine: 6 });
      }
  }
}

// ---------- armor ----------

const TRIM: Record<string, number> = { iron: 0x6d7490, cloth: 0xfff2d8 };
/** One piece, over whatever else is worn. What shines by itself goes into `glow`. */
function drawArmor(s: Shape, glow: Shape, slot: ArmorSlot, material: string): void {
  const main = C(ARMOR_MATERIALS.find((m) => m.id === material)!.colour);
  const dark = shade(main, 0.45);
  const lit = light(main, 0.25);
  const shines = material === 'lanternstone';
  const markOn = shines ? glow : s;
  const mark = shines ? C(0xfff6a0) : C(TRIM[material] ?? 0xffffff);
  const soft = material === 'cloth';
  if (slot === 'helmet') {
    dome(s, (_u, v) => (v < 0.3 ? mix(lit, main, v / 0.3) : main), 0.045, BRIM - 0.015, 0.008);
    band(s, BRIM + 0.005, 0.045, soft ? 0.026 : 0.018, soft ? 0.04 : 0.028, dark);
    if (soft) markOn.egg('head', [0.12, HEAD + 0.475, 0.03], [0.08, 0.075, 0.08], mark, { fine: 14 });
    // A ridge from front to back.
    if (material === 'iron') s.tube('head', Array.from({ length: 9 }, (_, i): V => { const a = lerp(-1.1, 1.35, i / 8); return [0, HEAD + cos(a) * (RY * PRESSED + 0.058), sin(a) * (RZ * PRESSED + 0.05)]; }), () => 0.026, dark, { along: 18, fine: 8 });
    if (material === 'diamond') { markOn.egg('head', [0, HEAD + 0.24, -0.415], [0.058, 0.08, 0.04], mark, { fine: 6 }); }
    for (const x of [-1, 1]) {
      if (!soft) s.egg('head', [x * 0.5, HEAD + 0.005, 0.03], [0.026, 0.12, 0.095], main, { turn: [0, 0, x * -0.04], fine: 14 });
      if (material === 'breezestone') for (const [y, l] of [[0.19, 0.17], [0.12, 0.13]]) s.egg('head', [x * 0.505, HEAD + y + 0.02, 0.1 + l * 0.35], [0.022, 0.036, l], mark, { turn: [-0.5, x * 0.25, 0], fine: 11 });
      if (shines) glow.egg('head', [x * 0.3, HEAD + 0.26, -0.29], [0.055, 0.055, 0.05], mark, { fine: 11 });
    }
  } else if (slot === 'chest') {
    // Over the loosest clothes there are.
    cloth(s, 0.905, 0.6, 0.053, (y) => (y > 0.875 || y < 0.625 ? dark : main), 12);
    markOn.egg('body', [0, 0.765, front(0.765, 0.06)], [0.042, 0.042, 0.022], mark, { fine: 12 });
    for (const [bone, x] of [['armL', -1], ['armR', 1]] as const) {
      s.egg(bone, [x * (SHOULDER[0] + 0.02), SHOULDER[1] + 0.022, 0], [0.105, 0.078, 0.108], (_u, v) => (v > 0.5 ? dark : main), { turn: [0, 0, x * -0.3], fine: 16 });
      if (!soft) s.turned(bone, x * SHOULDER[0], 0, [[0.65, 0.06, dark], [0.648, 0.084, dark], [0.632, 0.085, dark], [0.632, 0.083, main], [0.575, 0.081, main], [0.575, 0.083, dark], [0.558, 0.082, dark], [0.557, 0.05, dark]], { fine: 14 });
    }
  } else if (slot === 'legs') {
    cloth(s, 0.575, 0.505, 0.052, (y) => (y > 0.55 || y < 0.52 ? dark : main), 5);
    markOn.egg('body', [0, 0.54, front(0.54, 0.056)], [0.032, 0.028, 0.02], mark, { fine: 10 });
    for (const [bone, x] of [['legL', -1], ['legR', 1]] as const) {
      const px = x * HIP[0];
      s.turned(bone, px, 0, [[0.43, 0.085, dark], [0.43, 0.115, dark], [0.405, 0.117, dark], [0.4, 0.116, main], [0.26, 0.106, main], [0.25, 0.105, dark], [0.225, 0.103, dark], [0.225, 0.08, dark]], { fine: 16 });
      markOn.egg(bone, [px, 0.31, -0.108], [0.03, 0.036, 0.016], mark, { fine: 10 });
    }
  } else {
    for (const [bone, x] of [['legL', -1], ['legR', 1]] as const) {
      const px = x * HIP[0];
      s.egg(bone, [px + x * 0.004, 0.076, -0.034], [0.096, 0.078, 0.14], (_u, _v, p) => (p[1] < 0.035 ? dark : main), { fine: 18 });
      s.turned(bone, px, -0.03, [[0.052, 0.07, dark], [0.046, 0.099, dark], [-0.004, 0.099, dark], [-0.004, 0, dark]], { deep: 1.44, fine: 18 });
      s.turned(bone, px, 0, [[0.215, 0.07, dark], [0.217, 0.1, dark], [0.185, 0.101, dark], [0.18, 0.095, main], [0.07, 0.088, main]], { fine: 16 });
      markOn.egg(bone, [px, 0.125, -0.142], [0.03, 0.024, 0.018], mark, { fine: 10 });
    }
  }
}

// ---------- the body ----------

/**
 * Fits what has been drawn, clothes, armor and all, to a body. Everything on the trunk is widened by the same amount at
 * the same height, so that what was over something stays over it. Arms and legs only move out or in.
 */
function fit(s: Shape, build: Build): void {
  const { wide } = build;
  if (!wide.length) return;
  const at = (y: number): number => {
    if (y >= wide[0][0]) return wide[0][1];
    for (let i = 1; i < wide.length; i++) if (y >= wide[i][0]) return lerp(wide[i][1], wide[i - 1][1], (y - wide[i][0]) / (wide[i - 1][0] - wide[i][0]));
    return wide.at(-1)![1];
  };
  const pivots = pivotsOf(build);
  s.bone.forEach((b, i) => {
    const bone = ALL_BONES[b];
    if (bone === 'prop') return;
    if (bone === 'body') {
      const k = at(s.pos[i * 3 + 1]);
      s.pos[i * 3] *= k;
      const [x, y, z] = [s.normal[i * 3] / k, s.normal[i * 3 + 1], s.normal[i * 3 + 2]];
      const l = hypot(x, y, z) || 1;
      [s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]] = [x / l, y / l, z / l];
    } else if (pivots[bone] !== PIVOTS[bone]) s.pos[i * 3] += pivots[bone][0] - PIVOTS[bone][0];
  });
}

// ---------- all together ----------

export interface Made { shape: Shape; glow: Shape }
/** Everything about somebody: their look, and the armor on them by item id. */
export function makeShape(look: Look, worn: readonly string[] = [], colours = coloursOf(look), more?: (s: Shape) => void): Made {
  const [shape, glow] = [new Shape(), new Shape()];
  const armor = worn.map((id) => (id ? itemDef(id)?.armor : undefined)).filter((a) => !!a);
  const helmet = armor.some((a) => a.slot === 'helmet');
  // Under a helmet there is no room for a hat, but a headscarf stays on.
  const hat = helmet && look.hat !== 8 ? 0 : look.hat;
  const seen = { ...look, hat };
  drawHead(shape, seen, colours);
  if (hat !== 8) {
    const from = shape.count;
    drawHair(shape, seen, colours);
    if (helmet || COVERS.includes(hat)) shape.bend(from, press([9, 10].includes(look.hair) ? 1.17 : 2));
  }
  if (hat) {
    const from = shape.count;
    drawHat(shape, seen, colours);
    if (helmet) shape.bend(from, press(2));
  }
  drawExtras(shape, helmet || COVERS.includes(hat) ? { ...seen, hair: 13 } : seen, colours);
  const boots = armor.some((a) => a.slot === 'boots');
  drawClothes(shape, seen, boots ? { ...colours, shoes: shade(colours.shoes, 0.8) } : colours);
  for (const a of armor) drawArmor(shape, glow, a.slot, a.material);
  more?.(shape);
  for (const s of [shape, glow]) fit(s, buildOf(look));
  return { shape, glow };
}

/** The pieces that people are made of, for those who are put together another way (villager-chibi.ts). */
export const pieces = {
  smooth, lerp, clamp, mix, shade, light, glowing, full, face, onFace, spot, stroke, drawEye, keys, mane, golden, tail, bun, tie, lifted,
  band, press, rowsOf, cloth, skirt, arms, legs, trouser, front, button, patch, collar, wide, EYE, DEEP,
};
