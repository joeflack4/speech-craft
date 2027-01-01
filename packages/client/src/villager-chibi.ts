/**
 * The six people of the villager cast in the game's own style: what each of them looks like and wears. Everything is
 * drawn in a player's size, with the head about `HEAD`; villager-rig.ts fits it to their age and makes them move. Their
 * colours are those of their look in villager-cast.ts.
 */
import * as THREE from 'three';
import { castMember, readLook, type CastId } from '@speech-craft/shared';
import { HEAD, HEAD_SIZE, HIP, SHOULDER, coloursOf, pieces, type Colours, type Shape } from './person-shape';
import { handHeight, type Drawing, type Face, type Frame, type Manner } from './villager-rig';

type V = [number, number, number];
const { sin, cos, abs, min, max, PI, hypot, sqrt } = Math;
const {
  smooth, lerp, clamp, mix, shade, light, glowing, full, face: depth, onFace, spot, stroke, drawEye, keys, mane, golden, tail, bun, tie, lifted,
  cloth, skirt, arms, legs, trouser, front, button, patch, collar, wide, EYE, DEEP,
} = pieces;
const [RX, RY, RZ] = HEAD_SIZE;
const C = (hex: number) => new THREE.Color(hex);
const CREAM = C(0xf8efdd);
const GOLD = C(0xdba648);
const WOOD = C(0x8a5a36);

// ---------- faces ----------

interface Features {
  eye: { w: number; h: number; iris: number; lid?: number; flick?: number; stars?: boolean };
  /** How high the eyes are on the face. */
  at?: number;
  /** From the nose outward: where the brow is at its start, its middle and its end. */
  brow: { y: [number, number, number]; long: number; thick: number; colour: THREE.Color };
  nose: V;
  mouth: { wide: number; smile: number; drop: number; lip: THREE.Color; thick: number; teeth?: boolean };
  blush: number;
  freckles?: boolean;
  /** How deep the soft lines of age are, 0 for none. */
  lines?: number;
}

/** A line on the face that fades into the skin at its ends. */
const crease = (s: Shape, skin: THREE.Color, much: number, points: (t: number) => [number, number], width = 0.011) => stroke(s, 'head', points, width, 0.0045, mix(skin, shade(mix(skin, C(0xa04a3a), 0.35), 0.62), much), 12, 0.1);

function drawMouth(s: Shape, { mouth }: Features, face: Face): void {
  const { wide: w, smile, drop, lip, thick, teeth = true } = mouth;
  const [y0, { open, round }] = [-0.178, face];
  const along = (t: number) => (t * 2 - 1) * w * (1 + 0.1 * open) * (1 - 0.3 * round);
  const curve = (t: number) => 1 - (t * 2 - 1) ** 2;
  const shut = (t: number) => y0 - smile * curve(t);
  const upper = (t: number) => lerp(shut(t), y0 - smile * 0.15 * curve(t), open);
  const lower = (t: number) => lerp(shut(t), y0 - (smile + drop) * (1 - 0.12 * round) * curve(t) ** 0.5, open);
  const inside = shade(mix(lip, C(0x7a2430), 0.6), 0.42);
  const tongue = mix(C(0xd8736d), inside, 0.15);
  s.sheet('head', 16, 9, (u, v) => onFace(along(u), lerp(upper(u), lower(u), v), 0.005), (u, v) => mix(inside, tongue, smooth(0.52, 0.78, v) * smooth(0.06, 0.3, min(u, 1 - u))), false);
  if (teeth) s.sheet('head', 12, 2, (u, v) => { const t = lerp(0.13, 0.87, u); return onFace(along(t), lerp(upper(t), lower(t), v * 0.27), 0.0065); }, C(0xfdf8ee), false);
  stroke(s, 'head', (t) => [along(t), lower(t)], thick * 1.25, 0.0085, light(lip, 0.1), 16, 0.3);
  stroke(s, 'head', (t) => [along(t), upper(t)], thick, 0.009, lip, 16, 0.4);
}

/** Smaller than a player's nose for children, larger with age. */
function drawFeatures(s: Shape, c: Colours, f: Features, face: Face): void {
  const { skin } = c;
  const line = mix(shade(skin, 0.2), C(0x2a1a22), 0.65);
  const lash = mix(C(0x2a1d26), c.hair, f.lines ? 0.16 : 0.12);
  const at = f.at ?? EYE.y;
  const dark = smooth(0.2, 0.06, skin.g);
  for (const side of [-1, 1]) {
    const x = side * EYE.x;
    const from = s.count;
    drawEye(s, f.eye, x, side, c.eye, line, lash, at);
    // Shut, everything of the eye lies on the line where the lids meet.
    const meet = (px: number) => at - f.eye.h * 0.34 - 0.022 * (1 - clamp((px - x) / f.eye.w, -1, 1) ** 2);
    if (face.shut) s.bend(from, ([px, , pz]) => { const y = meet(px); return [px, HEAD + y, min(pz, depth(px, y) - 0.004)]; });
    stroke(s, 'lids', (t) => { const px = x + (t * 2 - 1) * f.eye.w; return [px, meet(px)]; }, 0.018, 0.008, lash, 12);
    // The fold of the upper lid.
    const fold = f.eye.lid === undefined ? f.eye.h * 1.27 : f.eye.lid + 0.036;
    crease(s, skin, f.lines ? 0.75 : 0.42, (t) => { const a = lerp(0.86, 0.14, t) * PI; return [x + cos(a) * f.eye.w * 1.02, at + lerp(sin(a), 1, 0.25) * fold - face.shut * 0.012]; }, 0.009);

    const { y, long, thick, colour } = f.brow;
    const raise = face.brow * 0.032 - face.shut * 0.006;
    stroke(s, 'head', (t) => [x + side * lerp(-0.45, 0.55, t) * long, y[0] * (1 - t) * (1 - 2 * t) + y[1] * 4 * t * (1 - t) + y[2] * t * (2 * t - 1) + 0.006 * sin(t * PI) + raise * (0.65 + 0.35 * sin(t * PI))], thick, 0.006, colour, 12, 0.4);

    const blush = mix(skin, C(0xe8615f), lerp(0.42, 0.14, dark) * f.blush);
    spot(s, 'head', side * 0.255, -0.142, 0.07, 0.046, 0.0025, (out) => mix(blush, skin, smooth(0.1, 1, out)), { rings: 4 });
    if (f.freckles) for (const [dx, dy] of [[-0.05, 0.012], [-0.022, 0.026], [0.012, 0.016], [0.042, 0.022], [-0.03, -0.01], [0.004, -0.014], [0.034, -0.008]]) spot(s, 'head', side * 0.215 + dx, -0.118 + dy, 0.008, 0.0075, 0.005, () => mix(skin, C(0x9a4f26), 0.5), { fine: 7, rings: 1 });
    if (f.lines) {
      // Smiling eyes, a smile in the cheeks, and a little tiredness under the eyes.
      for (const [d, l] of [[0.012, 0.038], [-0.016, 0.034]]) crease(s, skin, f.lines, (t) => [x + side * (f.eye.w + 0.014 + t * l), at + d + (d > 0 ? 0.5 : -0.55) * t * l], 0.008);
      crease(s, skin, f.lines * 0.95, (t) => [side * (0.062 + 0.05 * sin(t * PI * 0.62)), -0.118 - 0.082 * t - face.open * 0.012 * t], 0.01);
      crease(s, skin, f.lines * 0.6, (t) => [x + side * lerp(-0.045, 0.04, t), at - f.eye.h * 1.12 - 0.022 * sin(t * PI)], 0.008);
    }
    s.egg('head', [side * RX * 0.985, HEAD - 0.055, 0.03], [0.042, 0.068, 0.05], (_u, _v, p) => (abs(p[0]) > RX * 1.045 ? mix(skin, C(0xd9705f), 0.22) : skin), { fine: 12 });
  }
  if (f.lines) for (const y of [0.212, 0.248]) crease(s, skin, f.lines * 0.55, (t) => [lerp(-0.11, 0.11, t) * (y > 0.23 ? 0.75 : 1), y + 0.008 * sin(t * PI) + face.brow * 0.012], 0.008);
  s.egg('head', [0, HEAD - 0.105, depth(0, -0.105) - f.nose[2] * 0.25], f.nose, (_u, v) => mix(light(skin, 0.06 * dark), C(0xd9634f), lerp(0.1, 0.26, v) * (1 - 0.75 * dark)), { fine: 12 });
  drawMouth(s, f, face);
}

const skull = (s: Shape, skin: THREE.Color) => s.sheet('head', 52, 34, (u, v) => {
  const [a, b] = [u * 2 * PI, v * PI];
  return [RX * full(cos(b)) * sin(b) * sin(a), HEAD + RY * cos(b), RZ * sin(b) * cos(a)];
}, (_u, v) => mix(skin, shade(mix(skin, C(0xc7604a), 0.25), 0.88), smooth(0.86, 1, v)));

// ---------- hair ----------

/** On the head, `a` round from the front and `y` from -1 to 1, `lift` off the skin. */
const around = (a: number, y: number, lift: number): V => { const c = sqrt(max(0.02, 1 - y * y)); return [sin(a) * (RX * full(y) * c + lift), HEAD + y * (RY + lift * 0.6), -cos(a) * (RZ * c + lift)]; };

/** A cloud of curls. */
function puff(s: Shape, [x, y, z]: V, [a, b, d]: V, n: number, bump: number, hair: THREE.Color): void {
  const curls = golden(n);
  const near = 2.05 / sqrt(n);
  const curl = (p: V) => { let best = 9; for (const q of curls) best = min(best, hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); return sqrt(max(0, 1 - (best / near) ** 2)); };
  const way = (u: number, v: number): V => [sin(v * PI) * sin(u * 2 * PI), cos(v * PI), sin(v * PI) * cos(u * 2 * PI)];
  s.sheet('head', 72, 40, (u, v) => { const p = way(u, v); const k = 1 + bump * (curl(p) - 0.4); return [x + p[0] * a * k, HEAD + y + p[1] * b * k, z + p[2] * d * k]; }, (u, v) => { const p = way(u, v); const k = curl(p); return glowing(shade(hair, 0.66 + 0.4 * k), 0.7 * k * smooth(0.1, 0.9, p[1])); });
}

/** Hair round the sides and the back of a bare head. `from` is in degrees from the front. */
function sides(s: Shape, hair: THREE.Color, from: number, top: (a: number) => number, low: (a: number) => number, thick: number, locks: number): void {
  const facts = (u: number) => { const a = (lerp(from, 360 - from, u) * PI) / 180; return { a, d: min(a, 2 * PI - a), l: abs(cos(a * locks / 2)) }; };
  s.sheet('head', locks * 7, 14, (u, v) => {
    const { a, d, l } = facts(u);
    const y = lerp(top(d), low(d) - 0.07 * l, v);
    return around(a, y, 0.002 + (thick - 0.02 * (1 - l) ** 1.5) * sin(v * PI) ** 0.55 * smooth(-0.02, 0.1, min(u, 1 - u)));
  }, (u, v) => { const { l } = facts(u); return shade(hair, (0.8 + 0.22 * l ** 0.5) * lerp(1.04, 0.9, v)); }, false);
}

/** A beard from ear to ear round the mouth, hanging `long` below the chin. */
function beard(s: Shape, hair: THREE.Color, { thick, long, locks, top }: { thick: number; long: number; locks: number; top: (a: number) => number }, open: number): void {
  const reach = 1.62;
  const lobe = (a: number, v: number) => abs(cos((a + 0.12 * sin(v * 5)) * locks));
  s.sheet('head', locks * 8, 18, (u, v) => {
    // Wide at the ears, and along the jaw further down.
    const a = lerp(-reach, reach, u) * (1 - 0.3 * smooth(0.1, 0.9, v));
    // The edge under the lip goes down with it.
    const y = lerp(top(abs(a)) - open * 0.11 * smooth(0.62, 0.1, abs(a)), -0.9, v ** 0.9);
    const l = lobe(a, v);
    const p = around(a, y, -0.002 + (thick - thick * 0.32 * (1 - l) ** 1.4) * min(1, 9 * v) ** 0.5 * (1 - smooth(0.9, 1, v) * 0.8) * min(1, 8 * min(u, 1 - u)) ** 0.5);
    const hang = smooth(0.25, 1, v) * max(0, cos(a * 0.92)) ** 1.3;
    return [p[0] * (1 - 0.3 * hang), p[1] - hang * long * (1 + 0.1 * l), lerp(p[2], -0.28, hang * 0.65)];
  }, (u, v) => { const a = lerp(-reach, reach, u); return shade(hair, (0.78 + 0.24 * lobe(a, v) ** 0.6) * lerp(1.03, 0.86, v)); }, false);
}
/** Two halves that sweep out from under the nose. */
function moustache(s: Shape, hair: THREE.Color, size: number, droop: number): void {
  for (const x of [-1, 1]) {
    const at = (px: number, y: number, lift: number): V => onFace(x * px, y, lift);
    s.tube('head', [at(0.002, -0.142, 0.012), at(0.05 * size, -0.15, 0.02), at(0.098 * size, -0.172 - droop * 0.4, 0.016), at(0.125 * size, -0.185 - droop, 0.008)], (t, a) => 0.025 * size * (0.75 + 0.5 * sin(PI * min(1, t + 0.15))) * (1 - 0.9 * smooth(0.6, 1, t)) * (0.94 + 0.06 * abs(cos(a * 3))), (u, v) => shade(hair, (0.9 + 0.12 * abs(cos(u * 3 * PI))) * lerp(1.06, 0.95, v)), { along: 12, fine: 12 });
  }
}

// ---------- clothes ----------

/** How far out a skirt is, round from the front. The same as `skirt` draws. */
const flared = (a: number, y: number, top: number, low: number, flare: number): number => { const t = clamp((top - y) / (top - low)); return lerp(wide(top) + 0.012, flare, t ** 0.8) * (1 + 0.022 * sin(a * 7) * t); };

/** What hangs in front of a skirt or of legs: an apron from the waist down, with round corners. */
function apron(s: Shape, half: number, top: number, low: number, out: (a: number, y: number) => number, colour: THREE.Color, hem: THREE.Color): void {
  s.sheet('body', 26, 14, (u, v) => {
    const a = lerp(-half, half, u);
    const y = lerp(top, low + 0.055 * abs(u * 2 - 1) ** 5, v);
    const r = out(a, y) + 0.013 + 0.004 * sin(u * PI * 7) * v;
    return [sin(a) * r, y, -cos(a) * r * 0.92];
  }, (u, v) => (min(u, 1 - u) < 0.03 || v > 0.94 ? hem : shade(colour, 0.95 + 0.05 * cos(u * PI * 14) * v)), false);
}
/** A band round the waist. */
const belt = (s: Shape, y: number, tall: number, out: number, colour: THREE.Color) => s.turned('body', 0, 0, [[y + tall / 2 + 0.003, wide(y) + out - 0.012, shade(colour, 0.7)], [y + tall / 2, wide(y) + out, light(colour, 0.08)], [y - tall / 2, wide(y) + out + 0.002, colour], [y - tall / 2 - 0.003, wide(y) + out - 0.012, shade(colour, 0.7)]], { deep: 0.93, fine: 30 });
/** A bow with two ends, behind. */
function bowBehind(s: Shape, y: number, z: number, colour: THREE.Color): void {
  for (const x of [-1, 1]) {
    s.egg('body', [x * 0.062, y + 0.008, z], [0.062, 0.036, 0.022], (_u, v) => shade(colour, lerp(1, 0.82, v)), { turn: [0, 0, x * 0.3], fine: 12 });
    s.tube('body', [[x * 0.012, y, z], [x * 0.04, y - 0.07, z + 0.022], [x * 0.052, y - 0.15, z + 0.04]], () => 0.014, shade(colour, 0.93), { along: 7, fine: 7 });
  }
  s.egg('body', [0, y, z + 0.006], [0.02, 0.022, 0.018], shade(colour, 0.85), { fine: 9 });
}
/** A cloth knotted at the neck. */
function neckerchief(s: Shape, colour: THREE.Color): void {
  s.turned('body', 0, 0, [[0.94, 0.15, shade(colour, 0.8)], [0.922, 0.205, colour], [0.89, 0.226, light(colour, 0.06)], [0.862, 0.214, colour], [0.846, 0.185, shade(colour, 0.75)]], { deep: 0.92, fine: 32, ripple: (t, y) => 1 + 0.025 * sin(t * 4 + y * 50) });
  for (const x of [-1, 1]) s.egg('body', [x * 0.042, 0.815, -0.212], [0.026, 0.056, 0.014], (_u, v) => shade(colour, lerp(0.85, 1.02, v)), { turn: [-0.16, 0, x * 0.45], fine: 10 });
  s.egg('body', [0, 0.862, -0.213], [0.03, 0.026, 0.022], shade(colour, 0.9), { fine: 10 });
}
/** Boots with a turned top. */
const boots = (s: Shape, rows: Parameters<typeof legs>[1], colour: THREE.Color) => legs(s, rows, colour, 0.2, shade(colour, 0.55));

// ---------- the people ----------

const of = (id: CastId): Colours => coloursOf(readLook(castMember(id)!.look));
const lipOf = (skin: THREE.Color, tint = 0): THREE.Color => { const dark = smooth(0.2, 0.06, skin.g); return mix(mix(mix(shade(skin, 0.45), C(0x8e3b3b), 0.45), mix(skin, C(0xd97b6c), 0.5), dark), C(0xb8433f), tint); };
const browOf = (c: Colours, much = 0.25) => mix(shade(c.hair, 0.75), c.skin, much);

function girl(c: Colours): Drawing {
  const frame: Frame = { hip: 0.285, neck: 0.605, head: [0.88, 0.855, 0.87], trunk: 0.8, shoulder: 0.78, leg: 0.8, foot: 0.84, arm: { thick: 0.8, long: 0.76 }, cheek: (y) => 1 + 0.035 * Math.exp(-(((y + 0.42) / 0.3) ** 2)) };
  const manner: Manner = { pace: 1.35, lively: 1.6, blink: 0.15, stride: 0.9, hands: [[0.03, 0.02, 0.05], [-0.03, 0.02, 0.05]] };
  const features: Features = {
    eye: { w: 0.084, h: 0.104, iris: 0.9, stars: true, flick: 0.35 }, at: -0.05, brow: { y: [0.1, 0.118, 0.1], long: 0.082, thick: 0.015, colour: browOf(c, 0.2) },
    nose: [0.019, 0.014, 0.016], mouth: { wide: 0.056, smile: 0.026, drop: 0.05, lip: lipOf(c.skin), thick: 0.0125 }, blush: 1.1, freckles: true,
  };
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    mane(s, c.hair, { edge: keys([-180, -0.62], [-125, -0.5], [-98, 0], [-80, 0.05], [-58, 0], [-34, 0.3], [-10, 0.38], [20, 0.54], [44, 0.3], [60, 0], [80, 0.05], [98, 0], [125, -0.5], [180, -0.62]), thick: 0.052, locks: 15, groove: 0.018, tips: 0.07, lean: 0.25, body: (t) => lerp(1.05, 0.75, t) });
    for (const x of [-1, 1]) {
      tail(s, [[x * 0.39, 0.06, 0.1], [x * 0.52, 0.11, 0.12], [x * 0.6, -0.06, 0.1], [x * 0.55, -0.33, 0.05]], 0.1, c.hair);
      tie(s, [x * 0.435, 0.075, 0.105], 0.06, c.extra, [0, 0, x * 1.1]);
      s.egg('head', [x * 0.45, HEAD + 0.1, 0.05], [0.034, 0.05, 0.026], light(c.extra, 0.1), { turn: [0.5, 0, x * -0.7], fine: 9 });
      s.egg('head', [x * 0.455, HEAD + 0.1, 0.155], [0.034, 0.05, 0.026], light(c.extra, 0.1), { turn: [-0.5, 0, x * -0.7], fine: 9 });
    }
    // A pinafore over a blouse.
    const { main, extra } = c;
    cloth(s, 0.93, 0.55, 0.006, () => CREAM, 12);
    cloth(s, 0.79, 0.57, 0.018, () => main, 10);
    skirt(s, 0.62, 0.2, 0.315, main, extra, 0.028);
    for (const x of [-1, 1]) {
      s.tube('body', [[x * 0.1, 0.775, front(0.775, 0.014)], [x * 0.115, 0.875, -0.118], [x * 0.11, 0.9, 0], [x * 0.1, 0.87, 0.12], [x * 0.085, 0.775, 0.176]], () => 0.021, main, { along: 14, fine: 7 });
      button(s, x * 0.1, 0.77, front(0.77, 0.03) - 0.004, GOLD, 0.017);
    }
    belt(s, 0.615, 0.034, 0.03, extra);
    collar(s, light(CREAM, 0.4), 0.014);
    const on = (a: number, y: number, out: number): V => { const r = flared(a, y, 0.62, 0.2, 0.315) + out; return [sin(a) * r, y, -cos(a) * r * 0.92]; };
    s.sheet('body', 10, 6, (u, v) => on(lerp(0.36, 0.98, u), lerp(0.5, 0.36 + 0.03 * abs(u * 2 - 1) ** 3, v), 0.012), (_u, v) => (v < 0.17 ? extra : shade(main, 0.78)), false);
    // Something found on the way, kept in the pocket.
    s.tube('body', [on(0.7, 0.48, 0.004), on(0.7, 0.56, 0.022), on(0.72, 0.625, 0.034)], () => 0.0055, C(0x6f8f4f), { along: 6, fine: 5 });
    const [fx, fy, fz] = on(0.73, 0.64, 0.04);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * PI; s.egg('body', [fx + cos(a) * 0.022, fy + sin(a) * 0.022, fz], [0.014, 0.014, 0.008], C(0xfffdf6), { fine: 7 }); }
    s.egg('body', [fx, fy, fz - 0.006], [0.012, 0.012, 0.009], GOLD, { fine: 7 });
    arms(s, c.skin, 0.5, 0.036, () => CREAM, shade(CREAM, 0.9));
    boots(s, trouser(mix(c.shoes, CREAM, 0.72), 0.12, c.skin), c.shoes);
  } };
}

function boy(c: Colours): Drawing {
  const frame: Frame = { hip: 0.3, neck: 0.63, head: [0.885, 0.845, 0.875], trunk: 0.83, shoulder: 0.83, leg: 0.84, foot: 0.88, arm: { thick: 0.84, long: 0.79 }, cheek: (y) => 1 + 0.03 * Math.exp(-(((y + 0.45) / 0.3) ** 2)) };
  const manner: Manner = { pace: 1.45, lively: 1.75, blink: 0.14 };
  const features: Features = {
    eye: { w: 0.08, h: 0.096, iris: 0.9 }, at: -0.05, brow: { y: [0.088, 0.116, 0.108], long: 0.09, thick: 0.022, colour: browOf(c, 0.12) },
    nose: [0.021, 0.016, 0.018], mouth: { wide: 0.064, smile: 0.03, drop: 0.054, lip: lipOf(c.skin), thick: 0.013 }, blush: 0.9,
  };
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    mane(s, c.hair, { edge: keys([-180, -0.66], [-125, -0.45], [-92, 0.05], [-70, 0], [-42, 0.34], [-8, 0.42], [25, 0.54], [55, 0.28], [72, 0], [92, 0.05], [125, -0.45], [180, -0.66]), thick: 0.07, locks: 11, lean: -0.7, tips: 0.2, groove: 0.034 });
    for (const [a, y, l, w] of [[0.15, 0.95, 0.15, 0.085], [-0.9, 0.9, 0.15, 0.085], [2.4, 0.93, 0.17, 0.09], [-2.2, 0.86, 0.15, 0.085], [1.2, 0.86, 0.13, 0.08], [-0.35, 0.78, 0.12, 0.07]]) {
      const r = sqrt(1 - y * y);
      const at = (k: number, on: number): V => [sin(a) * r * (RX * k + 0.03) + on * 0.8, y * RY * k + on * 0.2 * (k > 1.05 ? 1 : 0), -cos(a) * r * (RZ * k + 0.03) + on * 0.3];
      s.tube('head', [at(0.98, -l * 0.7), at(1.06, 0), at(1.11, l * 0.8), at(1.12, l * 1.7)].map(lifted), (t) => w * 0.8 * sin(PI * min(1, t * 0.62 + 0.3)) * (1 - 0.95 * smooth(0.55, 1, t)), (u, v) => shade(c.hair, lerp(0.92, 1.08, v) * (0.9 + 0.1 * abs(cos(u * 4 * PI)))), { along: 9, fine: 10 });
    }
    // A plaster from yesterday's climb.
    s.sheet('head', 8, 3, (u, v) => { const [x, y] = [lerp(-0.042, 0.042, u), lerp(0.016, -0.016, v)]; return onFace(0.262 + x * 0.92 - y * 0.38, -0.155 + y * 0.92 + x * 0.38, 0.007); }, (u) => (abs(u - 0.5) < 0.2 ? C(0xf0c9a2) : C(0xe2ad80)), false);
    const trousers = mix(c.second, C(0x3c3a48), 0.15);
    const stripe = (y: number) => (((y / 0.058) % 2) + 2) % 2 < 1;
    cloth(s, 0.93, 0.46, 0.017, (y) => (y > 0.885 || y < 0.5 ? c.main : stripe(y) ? CREAM : c.main), 28);
    cloth(s, 0.49, 0.37, 0.004, () => trousers, 6);
    arms(s, c.skin, 0.86, 0.008, (t) => (Math.floor(t * 4.4) % 2 ? CREAM : c.main), c.main);
    neckerchief(s, c.extra);
    boots(s, trouser(trousers, 0.17, c.skin), c.shoes);
    // A patch on one knee.
    s.sheet('legL', 6, 5, (u, v) => { const a = lerp(-0.5, 0.5, u); return [-HIP[0] + sin(a) * 0.103, lerp(0.335, 0.25, v), -cos(a) * 0.103]; }, (u, v) => (min(u, 1 - u, v, 1 - v) < 0.01 ? light(c.extra, 0.3) : c.extra), false);
  } };
}

function woman(c: Colours): Drawing {
  const frame: Frame = { hip: 0.44, neck: 0.955, head: [0.95, 0.96, 0.95], trunk: 1, shoulder: 1, leg: 1, foot: 0.96, arm: { thick: 0.94, long: 1.03 }, cheek: (y) => 1 - 0.03 * Math.exp(-(((y + 0.7) / 0.3) ** 2)) };
  const manner: Manner = { pace: 1, lively: 1, blink: 0.17, stride: 0.45, hands: [[0.045, 0.06, -0.12], [-0.045, 0.06, -0.12]] };
  const features: Features = {
    eye: { w: 0.074, h: 0.08, iris: 0.84, flick: 0.9 }, brow: { y: [0.09, 0.112, 0.09], long: 0.095, thick: 0.017, colour: browOf(c, 0.08) },
    nose: [0.026, 0.018, 0.021], mouth: { wide: 0.055, smile: 0.024, drop: 0.046, lip: lipOf(c.skin, 0.35), thick: 0.0165 }, blush: 1,
  };
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    const back = keys([0, 0.6], [40, 0.47], [66, 0.12], [80, 0.1], [98, 0], [125, -0.45], [180, -0.6]);
    mane(s, c.hair, { edge: back, thick: 0.05, curls: [150, 0.022], tips: 0, groove: 0, body: (t) => lerp(1, 0.7, t) });
    puff(s, [0, 0.415, 0.12], [0.28, 0.215, 0.255], 58, 0.25, c.hair);
    // Curls that got away, in front of the ears.
    for (const x of [-1, 1]) s.tube('head', Array.from({ length: 15 }, (_, i): V => { const t = i / 14; const turn = t * 5 * PI; return lifted([x * (0.345 + 0.05 * sin(t * PI * 0.8) + 0.014 * cos(turn)), lerp(0.235, x > 0 ? -0.13 : -0.09, t), -0.165 + 0.03 * t + 0.016 * sin(turn)]); }), (t) => 0.026 * (1 - 0.35 * t), (_u, v) => shade(c.hair, 1.05 + 0.3 * sin(v * 5 * PI)), { along: 40, fine: 8 });
    // A cloth band that holds the hair, knotted at the side.
    s.sheet('head', 48, 8, (u, v) => {
      const a = u * 2 * PI;
      const n = v * 2 * PI;
      const tilt = 0.5 - 0.72 * ((1 - cos(a)) / 2);
      const p = around(a, clamp(tilt + sin(n) * 0.115, -0.9, 0.95), 0.052 + 0.02 * cos(n) + 0.003 * sin(a * 9 + n));
      return p;
    }, (u, v) => shade(c.extra, 0.9 + 0.12 * sin(u * 2 * PI * 9 + v * 6)));
    const knot = around(0.5, 0.56, 0.085);
    s.egg('head', knot, [0.042, 0.036, 0.034], shade(c.extra, 0.92), { fine: 11 });
    for (const [dx, dy, turn] of [[0.066, 0.012, -1.35], [-0.058, 0.036, 1.1]]) s.egg('head', [knot[0] + dx, knot[1] + dy, knot[2] + 0.005], [0.026, 0.056, 0.016], (_u, v) => shade(c.extra, lerp(1.08, 0.85, v)), { turn: [0.2, 0, turn], fine: 10 });
    for (const x of [-1, 1]) s.egg('head', [x * RX * 1.015, HEAD - 0.138, 0.015], [0.02, 0.026, 0.02], GOLD, { fine: 9 });
    // A dress with its sleeves rolled up, and a baker's apron.
    const { main } = c;
    const white = light(CREAM, 0.25);
    const seam = shade(CREAM, 0.84);
    cloth(s, 0.93, 0.55, 0.01, () => main, 12);
    skirt(s, 0.62, 0.085, 0.325, main, shade(main, 0.8), 0.04);
    collar(s, white, 0.016);
    patch(s, -0.6, 0.6, 0.815, 0.6, 0.02, (u, v) => (min(u, 1 - u) < 0.09 || v < 0.1 ? seam : white));
    apron(s, 1.15, 0.63, 0.16, (a, y) => flared(a, y, 0.62, 0.085, 0.325), white, seam);
    for (const x of [-1, 1]) s.tube('body', [[x * 0.108, 0.805, front(0.805, 0.016)], [x * 0.118, 0.878, -0.115], [x * 0.105, 0.905, 0], [x * 0.07, 0.87, 0.13], [x * 0.03, 0.72, 0.186], [x * 0.02, 0.63, 0.2]], () => 0.017, white, { along: 16, fine: 7 });
    belt(s, 0.622, 0.036, 0.027, white);
    bowBehind(s, 0.62, 0.235, white);
    // A pocket with a spoon in it, and flour where hands are wiped.
    const pocket = (a: number, y: number, out: number): V => { const r = flared(a, y, 0.62, 0.085, 0.325) + out; return [sin(a) * r, y, -cos(a) * r * 0.92]; };
    s.tube('body', [pocket(0.42, 0.49, 0.021), pocket(0.44, 0.535, 0.03), pocket(0.47, 0.585, 0.038)], () => 0.009, WOOD, { along: 6, fine: 7 });
    s.egg('body', pocket(0.49, 0.62, 0.04), [0.027, 0.036, 0.013], light(WOOD, 0.1), { turn: [0.1, -0.4, -0.25], fine: 11 });
    s.sheet('body', 10, 6, (u, v) => pocket(lerp(0.16, 0.72, u), lerp(0.505, 0.375 + 0.02 * abs(u * 2 - 1) ** 3, v), 0.026), (u, v) => (v < 0.17 || min(u, 1 - u) < 0.05 ? seam : shade(white, 0.965)), false);
    arms(s, c.skin, 0.5, 0.014, () => main, shade(CREAM, 0.96));
    legs(s, trouser(shade(main, 0.55), 0.12, c.skin), c.shoes, 0, shade(c.shoes, 0.55));
  } };
}

function man(c: Colours): Drawing {
  const frame: Frame = { hip: 0.45, neck: 1, head: [0.95, 0.97, 0.955], trunk: 1.12, shoulder: 1.2, leg: 1.12, foot: 1.12, arm: { thick: 1.2, long: 1.08 }, cheek: (y) => 1 + 0.035 * Math.exp(-(((y + 0.62) / 0.28) ** 2)) - 0.02 * smooth(0.2, 0.9, y) };
  const manner: Manner = { pace: 0.88, lively: 0.85, blink: 0.18, stride: 0.65 };
  const features: Features = {
    eye: { w: 0.066, h: 0.07, iris: 0.86 }, at: -0.035, brow: { y: [0.074, 0.098, 0.082], long: 0.115, thick: 0.031, colour: browOf(c, 0.02) },
    nose: [0.036, 0.025, 0.028], mouth: { wide: 0.058, smile: 0.018, drop: 0.046, lip: mix(lipOf(c.skin), C(0xd08a78), 0.35), thick: 0.014 }, blush: 0.5,
  };
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    beard(s, shade(c.hair, 0.95), { thick: 0.045, long: 0.045, locks: 17, top: keys([0, -0.625], [12, -0.6], [24, -0.5], [38, -0.43], [58, -0.36], [75, -0.14], [93, 0.16]) }, face.open);
    moustache(s, c.hair, 0.92, 0.014);
    // Locs, drawn back and tied out of the way of the fire.
    mane(s, shade(c.hair, 0.8), { edge: keys([0, 0.6], [30, 0.56], [56, 0.3], [74, 0.04], [88, 0.12], [102, -0.02], [130, -0.45], [180, -0.58]), thick: 0.022, locks: 15, groove: 0.008, tips: 0.02, body: (t) => lerp(1.3, 0.6, t) });
    const knot = new THREE.Vector3(0, 0.53, 1).normalize();
    for (let i = 0; i < 19; i++) {
      const a = lerp(-1.72, 1.72, i / 18);
      const y = keyed(-abs(a), [[0, 0.63], [-0.5, 0.6], [-0.95, 0.36], [-1.3, 0.09], [-1.72, 0.0]]);
      const k = sqrt(1 - y * y);
      const from = new THREE.Vector3(sin(a) * k, y, -cos(a) * k);
      const turn = new THREE.Quaternion().setFromUnitVectors(from, knot);
      // Over the crown, a little to its own side, so that they lie beside each other.
      const path = Array.from({ length: 9 }, (_, n): V => {
        const p = from.clone().applyQuaternion(new THREE.Quaternion().slerp(turn, n / 8));
        const out = 0.028 * sin(min(1, n / 2) * PI / 2) + 0.012 * sin((n / 8) * PI);
        return [p.x * (RX * full(p.y) + out), HEAD + p.y * (RY + out), p.z * (RZ + out)];
      });
      s.tube('head', path, (t) => 0.031 * (0.75 + 0.5 * sin(t * PI)) * (1 + 0.07 * sin(t * 62 + i)), (_u, v) => glowing(shade(c.hair, 1.06 + 0.16 * sin(v * 62 + i)), 0.9 * sin(v * PI)), { along: 22, fine: 6 });
    }
    for (let i = 0; i < 11; i++) {
      const a = (i - 5) * 0.052;
      const low = -0.34 - 0.05 * cos(i * 2.3) - 0.02 * abs(i - 5);
      s.tube('head', [[a * 0.35, 0.2 + 0.02 * (i % 3), 0.39], [a * 0.9, 0.2 - 0.03 * (i % 2), 0.5], [a * 1.15, 0.0, 0.535 - abs(a) * 0.2], [a * 1.1, low, 0.47 - abs(a) * 0.1]].map((p) => lifted(p as V)), (t) => 0.036 * (1 - 0.25 * t) * (1 + 0.1 * sin(t * 40)) * sqrt(max(0.05, 1 - smooth(0.9, 1, t))), (_u, v) => glowing(shade(c.hair, lerp(1.1, 0.86, v) * (0.92 + 0.12 * sin(v * 40))), 0.3), { along: 14, fine: 7 });
    }
    s.egg('head', [0, HEAD + 0.19, 0.475], [0.125, 0.045, 0.075], (_u, v) => shade(c.extra, 0.9 + 0.12 * sin(v * 24)), { fine: 18 });
    // A rolled-up shirt under a leather apron.
    const { main, second } = c;
    const leather = C(0x85502e);
    const edge = shade(leather, 0.7);
    cloth(s, 0.93, 0.47, 0.016, () => main, 12);
    cloth(s, 0.49, 0.37, 0.006, () => second, 6);
    collar(s, light(main, 0.14), 0.02);
    for (const y of [0.85]) button(s, 0, y, front(y, 0.026), CREAM, 0.011);
    patch(s, -0.72, 0.72, 0.815, 0.58, 0.032, (u, v) => (min(u, 1 - u) < 0.09 || v < 0.1 ? edge : shade(leather, 0.97 + 0.05 * sin(u * 9 + v * 7))));
    apron(s, 1.3, 0.62, 0.2, (_a, y) => lerp(0.215, 0.258, smooth(0.62, 0.25, y)), leather, edge);
    for (const x of [-1, 1]) {
      s.tube('body', [[x * 0.125, 0.805, front(0.805, 0.03)], [x * 0.13, 0.885, -0.11], [x * 0.11, 0.915, 0.01], [x * 0.04, 0.84, 0.18], [x * -0.05, 0.7, 0.215], [x * -0.1, 0.62, 0.2]], () => 0.02, edge, { along: 18, fine: 7 });
      button(s, x * 0.124, 0.8, front(0.8, 0.045), GOLD, 0.018);
    }
    belt(s, 0.605, 0.048, 0.038, shade(leather, 0.55));
    s.egg('body', [0, 0.605, -(wide(0.605) + 0.045) * 0.93], [0.038, 0.032, 0.012], GOLD, { fine: 12 });
    // The hammer in its loop, and a pocket.
    const at = (a: number, y: number, out: number): V => { const r = lerp(0.215, 0.258, smooth(0.62, 0.25, y)) + out; return [sin(a) * r, y, -cos(a) * r * 0.92]; };
    s.tube('body', [at(-0.78, 0.585, 0.05), at(-0.78, 0.5, 0.046), at(-0.78, 0.4, 0.04)], () => 0.0125, WOOD, { along: 5, fine: 8 });
    const top = at(-0.78, 0.61, 0.056);
    s.tube('body', [[top[0] - 0.045, top[1], top[2] + 0.045], top, [top[0] + 0.045, top[1], top[2] - 0.045]], () => 0.027, (_u, v) => shade(C(0x8b93a6), 0.8 + 0.35 * v), { along: 5, fine: 10 });
    s.tube('body', [at(-0.9, 0.52, 0.03), at(-0.78, 0.515, 0.064), at(-0.66, 0.52, 0.03)], () => 0.011, edge, { along: 7, fine: 6 });
    s.sheet('body', 10, 5, (u, v) => at(lerp(0.2, 0.85, u), lerp(0.5, 0.37, v), 0.025), (u, v) => (v < 0.21 || min(u, 1 - u) < 0.05 ? edge : shade(leather, 0.9)), false);
    arms(s, c.skin, 0.44, 0.012, () => main, light(main, 0.14));
    // Leather round the wrists.
    for (const [bone, x] of [['armL', -1], ['armR', 1]] as const) s.turned(bone, x * SHOULDER[0], 0, [[0.625, 0.045, edge], [0.624, 0.059, edge], [0.616, 0.06, leather], [0.577, 0.057, leather], [0.57, 0.057, edge], [0.568, 0.045, edge]], { fine: 14 });
    boots(s, trouser(second, 0.15, c.skin), c.shoes);
  } };
}

/** The frame, soft and gold, of round glasses, `low` on the nose. */
function spectacles(s: Shape, r: number, low: number, colour: THREE.Color): void {
  const at = (side: number, t: number): V => { const [x, y] = [side * EYE.x * 0.98 + cos(t) * r, EYE.y - low + sin(t) * r * 0.94]; return [x, HEAD + y, min(depth(x, y), depth(side * EYE.x, EYE.y) + abs(x) * 0.45 - 0.05) - 0.03]; };
  for (const side of [-1, 1]) {
    s.tube('head', Array.from({ length: 16 }, (_, i) => at(side, (i / 16) * 2 * PI)), () => 0.0085, colour, { along: 30, fine: 6, closed: true });
    s.tube('head', [at(side, side > 0 ? 0.4 : PI - 0.4), [side * (RX + 0.014), HEAD + 0.005, -0.12], [side * (RX + 0.02), HEAD + 0.005, 0.04]], () => 0.0075, colour, { along: 8, fine: 6 });
  }
  const [l, m] = [at(-1, 0.3), at(1, PI - 0.3)];
  s.tube('head', [l, [0, l[1] + 0.014, l[2] - 0.006], m], () => 0.0085, colour, { along: 6, fine: 6 });
}

function oldWoman(c: Colours): Drawing {
  const frame: Frame = { hip: 0.37, neck: 0.83, head: [0.93, 0.9, 0.92], trunk: 1.04, shoulder: 0.98, leg: 0.95, foot: 0.92, arm: { thick: 0.94, long: 0.92 }, stoop: 0.115, cheek: (y) => 1 + 0.025 * Math.exp(-(((y + 0.5) / 0.3) ** 2)) };
  const manner: Manner = { pace: 0.7, lively: 0.7, blink: 0.26, stride: 0.35, hands: [[0.15, 0.085, -0.19], [-0.15, 0.085, -0.19]] };
  const features: Features = {
    eye: { w: 0.062, h: 0.066, iris: 0.88, lid: 0.045 }, brow: { y: [0.092, 0.102, 0.074], long: 0.09, thick: 0.015, colour: mix(shade(c.hair, 0.82), c.skin, 0.3) },
    nose: [0.028, 0.021, 0.025], mouth: { wide: 0.052, smile: 0.024, drop: 0.036, lip: lipOf(c.skin, 0.15), thick: 0.0125 }, blush: 1, lines: 0.6,
  };
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    mane(s, c.hair, { edge: keys([0, 0.74], [14, 0.6], [34, 0.36], [58, 0.1], [74, -0.04], [88, 0.06], [104, -0.1], [130, -0.48], [180, -0.6]), thick: 0.06, locks: 17, groove: 0.018, tips: 0.04, lean: 0.5, body: (t) => lerp(0.9, 1, t) - 0.5 * smooth(0.65, 1, t) });
    bun(s, [0, 0.4, 0.17], 0.16, c.hair);
    s.tube('head', Array.from({ length: 14 }, (_, i): V => { const a = (i / 14) * 2 * PI; return [sin(a) * 0.135, HEAD + 0.315 + 0.045 * cos(a), 0.165 - cos(a) * 0.13]; }), (t) => 0.03 * (1 + 0.16 * sin(t * 2 * PI * 11)), (_u, v) => shade(c.hair, 0.93 + 0.1 * sin(v * 2 * PI * 11)), { along: 44, fine: 8, closed: true });
    // Two knitting needles, where they can't be lost.
    for (const x of [-1, 1]) {
      s.tube('head', [[x * -0.19, HEAD + 0.32, 0.16], [0, HEAD + 0.42, 0.13], [x * 0.215, HEAD + 0.535, 0.1]], () => 0.0085, light(WOOD, 0.2), { along: 6, fine: 6 });
      s.egg('head', [x * 0.222, HEAD + 0.54, 0.1], [0.021, 0.021, 0.021], c.extra, { fine: 9 });
    }
    spectacles(s, 0.088, 0.012, C(0xb98a4a));
    const { main, second, extra } = c;
    cloth(s, 0.93, 0.55, 0.008, () => second, 12);
    skirt(s, 0.64, 0.08, 0.325, main, shade(main, 0.78), 0.04);
    belt(s, 0.64, 0.035, 0.022, shade(main, 0.8));
    arms(s, c.skin, 0.97, 0.012, () => second, shade(second, 0.9));
    legs(s, trouser(shade(main, 0.6), 0.12, c.skin), c.shoes, 0, shade(c.shoes, 0.55));
    // A shawl: longest behind, crossed in front under a brooch, with a fringe.
    const low = (a: number) => { const back = (1 - cos(a)) / 2; return lerp(0.665, 0.5, back ** 1.3) - 0.035 * smooth(0.5, 0.05, abs(a > PI ? a - 2 * PI : a)); };
    const far = (y: number) => keyed(y, [[0.955, 0.12], [0.935, 0.19], [0.9, 0.235], [0.85, 0.27], [0.76, 0.3], [0.64, 0.318], [0.48, 0.325]]);
    const shawl = (a: number, y: number, more = 0): V => { const r = (far(y) + more) * (1 + 0.022 * sin(a * 8 + 0.6) * smooth(0.92, 0.7, y)); return [sin(a) * r, y, -cos(a) * r * lerp(0.84, 0.92, smooth(0.9, 0.7, y))]; };
    s.sheet('body', 64, 16, (u, v) => { const a = u * 2 * PI; return shawl(a, lerp(0.955, low(a), v)); }, (_u, v) => (v < 0.07 ? shade(extra, 0.8) : v > 0.8 && v < 0.9 ? light(extra, 0.5) : v > 0.66 && v < 0.72 ? light(extra, 0.3) : extra));
    // Where one side lies over the other.
    s.tube('body', [0.93, 0.86, 0.79, 0.72, 0.65].map((y, i) => shawl(lerp(-0.12, 0.3, i / 4), y, -0.001)), () => 0.0055, shade(extra, 0.72), { along: 14, fine: 5 });
    for (let i = 0; i < 60; i++) { const a = (i / 60) * 2 * PI; const y = low(a); s.tube('body', [shawl(a, y + 0.01), shawl(a + 0.012, y - 0.025, 0.002), shawl(a, y - 0.052, 0.004)], (t) => 0.0085 * lerp(1, 0.75, t), light(extra, i % 2 ? 0.42 : 0.3), { along: 3, fine: 5 }); }
    const pin = shawl(-0.1, 0.855, 0.012);
    s.egg('body', pin, [0.034, 0.034, 0.014], GOLD, { fine: 14 });
    s.egg('body', [pin[0], pin[1], pin[2] - 0.01], [0.021, 0.021, 0.012], C(0x4f9a94), { fine: 11 });
  } };
}
const keyed = (y: number, list: [number, number][]): number => { for (let i = 1; i < list.length; i++) if (y >= list[i][0]) return lerp(list[i][1], list[i - 1][1], clamp((y - list[i][0]) / (list[i - 1][0] - list[i][0]))); return list.at(-1)![1]; };

function oldMan(c: Colours): Drawing {
  const frame: Frame = { hip: 0.415, neck: 0.89, head: [0.935, 0.95, 0.94], trunk: 1, shoulder: 1.03, leg: 0.96, foot: 1, arm: { thick: 0.98, long: 0.98 }, stoop: 0.135 };
  const manner: Manner = { pace: 0.66, lively: 0.6, blink: 0.28, stride: 0.6, stick: true, hands: [[0.02, 0, 0.05], [0.07, 0.06, -0.15]] };
  const features: Features = {
    eye: { w: 0.062, h: 0.066, iris: 0.88, lid: 0.03 }, at: -0.035, brow: { y: [0.078, 0.1, 0.064], long: 0.118, thick: 0.034, colour: shade(c.hair, 0.93) },
    nose: [0.041, 0.03, 0.035], mouth: { wide: 0.05, smile: 0.016, drop: 0.04, lip: lipOf(c.skin), thick: 0.012, teeth: false }, blush: 0.9, lines: 0.62,
  };
  const tall = handHeight(frame) + 0.06 + 0.02;
  return { frame, manner, draw(s, face) {
    skull(s, c.skin);
    drawFeatures(s, c, features, face);
    sides(s, c.hair, 58, keys([58, 0.02], [70, 0.24], [88, 0.42], [115, 0.5], [180, 0.44]), keys([58, -0.06], [72, -0.06], [84, 0.02], [100, -0.16], [130, -0.5], [180, -0.6]), 0.068, 15);
    beard(s, c.hair, { thick: 0.062, long: 0.17, locks: 12, top: keys([0, -0.625], [12, -0.6], [24, -0.5], [40, -0.42], [60, -0.33], [76, -0.12], [93, 0.14]) }, face.open);
    moustache(s, light(c.hair, 0.3), 1.12, 0.022);
    const { main, second, extra } = c;
    const shirt = mix(second, CREAM, 0.5);
    cloth(s, 0.93, 0.46, 0.008, () => shirt, 12);
    cloth(s, 0.49, 0.37, 0.006, () => second.clone().lerp(C(0x5d4a3c), 0.8), 6);
    collar(s, light(shirt, 0.3), 0.014);
    // A waistcoat, buttoned, with a watch on a chain.
    s.sheet('body', 40, 14, (u, v) => { const y = lerp(0.915, 0.45, v); const gap = 0.02 + 0.62 * smooth(0.77, 0.93, y) + 0.2 * smooth(0.5, 0.44, y); const a = lerp(gap, 2 * PI - gap, u); const r = wide(y) + 0.024 - (v > 0.97 ? 0.01 : 0); return [sin(a) * r, y, -cos(a) * r * DEEP]; }, (u, v) => shade(main, u < 0.026 || u > 0.974 || v > 0.95 ? 0.76 : 0.97 + 0.04 * cos(u * 110)), false);
    for (const y of [0.75, 0.685, 0.62, 0.555]) button(s, 0.022, y, front(y, 0.033), GOLD, 0.0135);
    for (const x of [-1, 1]) patch(s, x * 0.62 - 0.2, x * 0.62 + 0.2, 0.6, 0.575, 0.029, shade(main, 0.72));
    s.tube('body', [[0.02, 0.62, front(0.62, 0.04)], [0.06, 0.575, front(0.575, 0.042) + 0.008], [0.115, 0.592, front(0.59, 0.034) + 0.035]], () => 0.006, GOLD, { along: 10, fine: 5 });
    neckerchief(s, extra);
    arms(s, c.skin, 0.97, 0.016, () => shirt, shade(shirt, 0.88));
    legs(s, trouser(second.clone().lerp(C(0x5d4a3c), 0.8), 0.1, c.skin), c.shoes, 0, shade(c.shoes, 0.55));
    // A stick with a crook, its top in the hand.
    const wood = (_u: number, v: number) => shade(WOOD, 0.82 + 0.1 * sin(v * 60) * sin(v * 23));
    s.tube('prop', [[0, -tall + 0.012, 0], [0.006, -tall * 0.6, 0.004], [-0.004, -tall * 0.25, 0], [0, 0.0, 0], [0, 0.045, -0.03], [0, 0.05, -0.085], [0, 0.015, -0.11]], (t) => 0.0155 + 0.006 * t, wood, { along: 34, fine: 9 });
    s.egg('prop', [0, -tall + 0.02, 0], [0.02, 0.02, 0.02], C(0x3c3640), { fine: 9 });
  } };
}

const PEOPLE: Record<CastId, (c: Colours) => Drawing> = { girl, boy, woman, man, 'old-woman': oldWoman, 'old-man': oldMan };
export const chibi = (id: CastId): Drawing => PEOPLE[id](of(id));
