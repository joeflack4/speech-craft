/** The saddler and boat builder: a leather work apron over a rolled-up shirt, wrapped shins, and a mallet at his belt. */
import { Body, type Frame } from './ink-body';
import { INK } from './ink-paint';
import { add, lerp, smooth, type Look, type V } from './ink-shape';
import { border, both, drape, flat, fold, hair, held, shaded, strokesOfFur, wrinkles, type P, type Person } from './ink-tailor';

const { sin, cos, PI, abs } = Math;
const RUSSET = '#a4603a';

export function man(detail: number): Person {
  const [SKIN, SKIN2] = ['#a8744f', '#70422f'];
  const [SLATE, SLATE2, HIDE, HIDE2, MUSTARD, EARTH, CREAM, DARK, STRAW] = ['#5d7384', '#3c4c5a', '#96683f', '#5c3a26', '#cf9d3c', '#574a40', '#d9cba8', '#3a2a22', '#c9a35c'];
  const frame: Frame = {
    head: 0.236, chin: 1.563, face: 0.97, jaw: 1.3, neck: { y: 1.505, w: 0.054, z: 0.012 },
    shoulder: [0.178, 1.452], upper: 0.285, fore: 0.255, hip: [0.084, 0.935], knee: 0.505, ankle: 0.09, waist: 1.14,
    torso: [[1.53, 0.065, 0.055, 0.06, 0.012], [1.5, 0.118, 0.07, 0.078, 0.01], [1.465, 0.178, 0.09, 0.094, 0.006], [1.41, 0.194, 0.112, 0.104, 0.002], [1.33, 0.188, 0.124, 0.104, 0], [1.24, 0.168, 0.116, 0.094, 0], [1.14, 0.147, 0.104, 0.086, 0], [1.05, 0.145, 0.1, 0.094, 0], [0.97, 0.152, 0.098, 0.106, 0], [0.91, 0.152, 0.092, 0.106, 0], [0.85, 0.135, 0.075, 0.086, 0]],
    foot: 0.265,
    tail: [[0, 1.01, 0.09], [-0.015, 0.94, 0.18], [-0.05, 0.79, 0.24], [-0.1, 0.61, 0.26], [-0.16, 0.45, 0.3], [-0.225, 0.37, 0.385], [-0.25, 0.37, 0.48]],
    earAt: { az: 50, h: 0.9, long: 0.47, wide: 0.165, lean: 0.55, turn: 0.4 },
    hair: [[0, 1.7, 0.13], [0, 1.64, 0.15], [0, 1.58, 0.155]],
    locks: [30, 0.84, 1.1],
  };
  const b = new Body(frame, detail);
  const { shape: S, torso } = b;
  const v = torso.v;

  // A short beard along the jaw, painted on and brushed out at its edge.
  b.head(SKIN, SKIN2, (pen) => {
    // His brow is bare, and only the edge of the hair throws a shadow on it.
    pen.fill(SKIN, 0.3, 0.2, 0.7, 0.5).shape([[0.28, 0.14], [0.3, 0.44], [0.335, 0.3], [0.37, 0.27], [0.41, 0.235], [0.45, 0.25], [0.5, 0.275], [0.55, 0.25], [0.59, 0.235], [0.63, 0.27], [0.665, 0.3], [0.7, 0.44], [0.72, 0.14]], SKIN2);
    const jaw: P[] = [[0.24, 0.5], [0.3, 0.6], [0.345, 0.74], [0.385, 0.845], [0.43, 0.9], [0.5, 0.915], [0.57, 0.9], [0.615, 0.845], [0.655, 0.74], [0.7, 0.6], [0.76, 0.5]];
    pen.shape([...jaw, [0.8, 1.05], [0.2, 1.05]], '#7a4226');
    jaw.slice(1, -1).forEach(([x, y]) => { for (const d of [-0.014, 0.012]) pen.brush([[x + d, y + 0.05], [x + d * 0.5, y], [x + (0.5 - x) * 0.07, y - 0.035]], 4, '#7a4226', { from: 1, belly: 0.1 }); });
    for (let i = 0; i < 16; i++) { const x = 0.3 + 0.4 * pen.roll(); const y = 0.93 + 0.05 * pen.roll(); pen.brush([[x, y], [x + 0.004, y + 0.045]], 1.8); }
    for (const s of [0.3, 0.7]) pen.shape([[s - 0.045, 0.42], [s + 0.03, 0.42], [s + (s < 0.5 ? 0.03 : -0.05), 0.72], [s + (s < 0.5 ? -0.02 : 0.02), 0.72]], '#7a4226');
  });
  b.neck(SKIN, SKIN2);

  // ---- trousers, wrapped shins, low boots
  const legging = b.spot(0.58, 0.62, (pen) => { pen.fill(EARTH); shaded(pen, 0.2, 13, { colour: INK, teeth: 0.1 }); wrinkles(pen, 0.62, 6, 3); wrinkles(pen, 0.72, 5, 2.6); wrinkles(pen, 0.88, 7, 3.2); wrinkles(pen, 0.94, 6, 3); pen.seam([[0.25, 0], [0.26, 0.5], [0.25, 1]], 1.6); pen.shape([[0.4, 0.6], [0.62, 0.59], [0.63, 0.75], [0.41, 0.76]], '#7b6450').stitches([[0.41, 0.61], [0.61, 0.6], [0.62, 0.74], [0.42, 0.75], [0.41, 0.61]], 1.6, 6, CREAM); });
  const wrap = b.spot(0.4, 0.3, (pen) => { pen.fill(CREAM); shaded(pen, 0.05, 9, { teeth: 0.05 }); for (let i = -1; i < 7; i++) { const y = i * 0.15; pen.brush([[-0.02, y + 0.16], [0.25, y + 0.05], [0.5, y + 0.1], [0.75, y + 0.2], [1.02, y + 0.16]], 2.4, INK, { from: 0.7, to: 0.7 }); } for (let i = 0; i < 4; i++) pen.brush([[0.4, 0.08 + i * 0.24], [0.62, 0.3 + i * 0.24]], 6, MUSTARD, { from: 1, to: 1 }).brush([[0.62, 0.08 + i * 0.24], [0.4, 0.3 + i * 0.24]], 6, MUSTARD, { from: 1, to: 1 }); });
  const boot = b.spot(0.4, 0.14, (pen) => { pen.fill(HIDE2); pen.fill(DARK, 0, 0, 1, 0.2).seam([[0, 0.2], [1, 0.2]], 1.8); wrinkles(pen, 0.6, 7, 3); });
  const foot = b.spot(0.32, 0.32, (pen) => { pen.fill(HIDE2); pen.fill(DARK, 0, 0.76, 1, 1); pen.brush([[0.1, 0.76], [0.35, 0.74], [0.5, 0.7], [0.65, 0.74], [0.9, 0.76]], 2.6); pen.stitches([[0.15, 0.73], [0.5, 0.67], [0.85, 0.73]], 1, 5, STRAW); for (const t of [0.42, 0.5]) pen.brush([[0.3, t + 0.03], [0.5, t], [0.7, t + 0.035]], 2.4); pen.hatch([0.3, 0.3], [0.3, 0.7], [0.1, 0], 6, 2); });
  const sole = flat(b, DARK, 'leather', 0.9);
  const strapLook: Look = { kind: 'leather', spot: b.spot(0.035, 0.32, (pen) => { pen.fill(HIDE2); pen.stitches([[0.5, 0], [0.5, 1]], 1, 7, STRAW); }) };
  const brass = flat(b, '#c9a052', 'leather', 0.9);
  const dark = flat(b, DARK, 'leather', 0.4);
  both((side) => {
    S.tube(b.limb('leg', side, [[-0.06, 0.088, 0.092, 0.1], [0.15, 0.09, 0.094, 0.094], [0.5, 0.079, 0.084, 0.086], [0.95, 0.068, 0.074, 0.07], [1.2, 0.073, 0.074, 0.084], [1.34, 0.066, 0.064, 0.074], [1.42, 0.05, 0.05, 0.06]]), 18, 18, { spot: legging }, { mirrorPaint: side < 0 });
    S.tube(b.limb('leg', side, [[1.3, 0.055, 0.054, 0.068], [1.5, 0.052, 0.051, 0.064], [1.8, 0.041, 0.043, 0.046], [1.95, 0.042, 0.045, 0.045]]), 16, 8, { spot: wrap }, { mirrorPaint: side < 0 });
    const shaft = b.limb('leg', side, [[1.72, 0.053, 0.055, 0.058], [1.85, 0.047, 0.052, 0.051], [2, 0.043, 0.055, 0.049], [2.2, 0.036, 0.052, 0.05]]);
    S.cloth(shaft.surface, 16, 7, (s, t) => [s, t], { spot: boot, kind: 'leather' }, { round: true, inside: false, out: 0, thick: 0.005 });
    b.foot(side, { spot: foot, kind: 'leather' }, sole, { wide: 0.95 });
    b.strap(shaft, [[0, 0.42], [0.25, 0.43], [0.5, 0.45], [0.75, 0.43], [1, 0.42]], 0.016, strapLook, { out: 0.005, thick: 0.004 });
    b.stud(shaft, side > 0 ? 0.3 : 0.7, 0.43, [0.013, 0.012, 0.005], brass, { n: 5, out: 0.011 });
  });

  // ---- the shirt, its skirt, and an open collar
  const shirt = b.spot(1.1, 0.7, (pen) => {
    pen.fill(SLATE);
    pen.shape([[0.455, -0.02], [0.545, -0.02], [0.512, 0.17], [0.49, 0.17]], SKIN).brush([[0.455, -0.02], [0.47, 0.08], [0.495, 0.175]], 3).brush([[0.545, -0.02], [0.53, 0.08], [0.5, 0.18], [0.5, 0.3]], 3);
    shaded(pen, 0.1, 20, { teeth: 0.04 });
    for (const [x, y, a, c] of [[0.28, 0.2, 0.07, 0.1], [0.27, 0.3, 0.09, 0.04], [0.72, 0.2, -0.07, 0.1], [0.73, 0.32, -0.09, 0.03], [0.24, 0.5, 0.05, -0.1], [0.76, 0.5, -0.05, -0.1], [0.06, 0.52, 0.02, -0.16], [0.94, 0.52, -0.02, -0.16], [0.14, 0.3, 0.04, 0.12], [0.86, 0.3, -0.04, 0.12]] as const) fold(pen, [x, y], [x + a, y + c], 3.2);
    pen.seam([[0.25, 0.3], [0.26, 0.6]], 1.6).seam([[0.75, 0.3], [0.74, 0.6]], 1.6);
  });
  S.tube(torso, 28, 20, { spot: shirt }, { out: 0.004, caps: 'end' });
  const tail = b.skirt([[1.1, 0.148, 0.104, 0.088, 0], [1.0, 0.162, 0.112, 0.112, 0], [0.9, 0.178, 0.122, 0.13, 0], [0.76, 0.19, 0.136, 0.15, 0]]);
  const shirtTail = b.spot(1.1, 0.34, (pen) => { pen.fill(SLATE); drape(pen, 15, { top: 0, bottom: 1, mm: 3, deep: SLATE2 }); pen.fill(SLATE2, 0, 0.93, 1, 1).seam([[0, 0.93], [1, 0.93]], 1.6); });
  S.cloth(tail.surface, 32, 7, (s, t) => [s, 0.08 + t * (0.92 - 0.12 * cos(s * 4 * PI))], { spot: shirtTail }, { round: true, out: 0, thick: 0.005, lift: (s, t) => 0.006 * t * sin(s * 14 * PI) });

  // ---- the apron: a bib on his chest, a long panel under the belt, and straps that cross behind
  const bib = b.spot(0.42, 0.34, (pen) => {
    pen.fill(HIDE);
    pen.hatch([0.98, 0.1], [0.98, 0.95], [-0.14, 0.02], 11, 2.2);
    pen.fill(HIDE2, 0, 0, 1, 0.1).seam([[0, 0.1], [1, 0.1]], 2).stitches([[0.03, 0.05], [0.97, 0.05]], 1.4, 6, CREAM);
    pen.shape([[0.28, 0.36], [0.72, 0.36], [0.7, 0.72], [0.5, 0.78], [0.3, 0.72]], HIDE2).seam([[0.28, 0.36], [0.72, 0.36], [0.7, 0.72], [0.5, 0.78], [0.3, 0.72], [0.28, 0.36]], 2).stitches([[0.3, 0.41], [0.7, 0.41]], 1.4, 6, CREAM).seam([[0.5, 0.42], [0.5, 0.76]], 1.6);
    fold(pen, [0.05, 0.95], [0.16, 0.6], 3);
    fold(pen, [0.94, 0.3], [0.8, 0.44], 2.6);
  });
  S.cloth(torso.surface, 10, 9, (s, t) => { const half = lerp(0.115, 0.17, smooth(0, 0.8, t)); return [0.5 + (s - 0.5) * 2 * half, lerp(v(1.4), v(1.07), t)]; }, { spot: bib, kind: 'leather' }, { out: 0.008, thick: 0.006 });
  const long = b.skirt([[1.12, 0.15, 0.11, 0.09, 0], [1.0, 0.168, 0.122, 0.116, 0], [0.88, 0.186, 0.138, 0.13, 0], [0.7, 0.2, 0.155, 0.15, 0], [0.48, 0.212, 0.17, 0.165, 0]]);
  const panel = b.spot(0.52, 0.6, (pen) => {
    pen.fill(HIDE);
    drape(pen, 7, { top: 0.05, bottom: 0.96, mm: 3.4 });
    border(pen, 0.95, 1, HIDE2, 2.2);
    for (const x of [0.02, 0.98]) pen.brush([[x, 0], [x, 0.5], [x, 1]], 16, HIDE2, { from: 1, to: 1, shake: 0 });
    pen.stitches([[0.045, 0.02], [0.045, 0.93], [0.955, 0.93], [0.955, 0.02]], 1.5, 7, CREAM);
    // Cuts and rubbed places of long use, and drops of boat paint.
    for (let i = 0; i < 16; i++) { const [x, y] = [0.15 + 0.7 * pen.roll(), 0.15 + 0.7 * pen.roll()]; pen.brush([[x, y], [x + 0.05 * (pen.roll() - 0.3), y + 0.05 * pen.roll()]], 1.5, pen.roll() > 0.5 ? '#c39766' : INK); }
    pen.dot(0.34, 0.62, 13, '#7fa3a0').dot(0.36, 0.67, 6, '#7fa3a0', 1.8).dot(0.7, 0.8, 9, '#7fa3a0');
    pen.hatch([0.97, 0.15], [0.97, 0.9], [-0.1, 0.01], 14, 2.2);
  });
  S.cloth(long.surface, 14, 12, (s, t) => [0.5 + (s - 0.5) * 2 * lerp(0.19, 0.155, t), 0.07 + t * (0.93 - 0.05 * abs(s * 2 - 1))], { spot: panel, kind: 'leather' }, { out: 0.006, thick: 0.007, lift: (s, t) => 0.006 * t * sin(s * 5 * PI) });
  both((side) => b.strap(torso, ([[0.1, 1.385], [0.13, 1.46], [0.17, 1.495], [0.3, 1.507], [0.43, 1.47], [0.54, 1.35], [0.63, 1.2], [0.7, 1.09]] as const).map(([d, y]): P => [0.5 - side * d, v(y)]), 0.03, { ...strapLook, line: 0.9 }, { out: side > 0 ? 0.008 : 0.011, thick: 0.005, steps: 30 }));
  both((side) => b.stud(torso, 0.5 - side * 0.1, v(1.388), [0.012, 0.012, 0.006], brass, { out: 0.018 }));

  // ---- a neckerchief, knotted in front
  const scarf = b.spot(0.5, 0.12, (pen) => { pen.fill(MUSTARD); for (let i = 0; i < 12; i++) { const x = pen.roll(); pen.brush([[x, 0.2 + 0.5 * pen.roll()], [x + 0.08, 0.4 + 0.3 * pen.roll()], [x + 0.17, 0.3 + 0.5 * pen.roll()]], 2.4); } for (let i = 0; i < 9; i++) pen.dot((i + 0.5) / 9, 0.84, 5, SLATE2); });
  S.cloth((u, t, out = 0) => {
    const [x, f] = [sin(u * 2 * PI), -cos(u * 2 * PI)];
    const r = lerp(0.068, 0.104, t) + out;
    const y = lerp(1.542, 1.49, t) - 0.022 * (f > 0 ? f : 0) * (0.5 + t) + 0.012 * (f < 0 ? -f : 0);
    return { p: [x * r, y, 0.012 - f * (r * 0.9)] as V, w: { chest: 0.55 + 0.45 * t, neck: 0.45 - 0.45 * t }, n: [x, 0.3, -f] as V };
  }, 24, 5, (s, t) => [s, t], { spot: scarf }, { round: true, thick: 0.009, out: 0, lift: (s, t) => 0.006 * sin(t * PI) + 0.003 * sin(s * 20) });
  const knot = flat(b, MUSTARD, 'cloth', 1, (pen) => { pen.brush([[0.2, 0.1], [0.45, 0.5], [0.3, 0.9]], 3); });
  b.stud(torso, 0.5, v(1.475), [0.019, 0.017, 0.014], knot, { out: 0.032 });
  const ends = b.spot(0.06, 0.12, (pen) => { pen.fill(MUSTARD); pen.brush([[0.4, 0], [0.5, 0.5], [0.45, 0.9]], 2.6).dot(0.5, 0.75, 6, SLATE2).dot(0.25, 0.5, 5, SLATE2); });
  for (const d of [-1, 1]) S.lock([torso.surface(0.5 + d * 0.006, v(1.47), 0.03).p, torso.surface(0.5 + d * 0.035, v(1.43), 0.026).p, torso.surface(0.5 + d * 0.05, v(1.375), 0.018).p], (t) => 0.021 * (t < 0.55 ? lerp(0.45, 1, t / 0.55) : 1 - (t - 0.55) / 0.45), () => [0, 0.1, -1], { spot: ends, kind: 'cloth' }, () => ({ chest: 1 }), { steps: 6, thick: 0.25 });

  // ---- a belt of tools; the mallet he made himself
  const ring = Array.from({ length: 13 }, (_, i): P => [i / 12, v(1.085 - 0.012 * cos((i / 12) * 2 * PI))]);
  b.strap(torso, ring, 0.04, strapLook, { out: 0.02, thick: 0.008, steps: 36 });
  b.stud(torso, 0.5, v(1.097), [0.028, 0.024, 0.008], brass, { n: 5, out: 0.03 });
  b.stud(torso, 0.5, v(1.097), [0.017, 0.014, 0.009], dark, { n: 5, out: 0.031 });
  const grain = flat(b, '#b98a55', 'leather', 1, (pen) => { for (let i = 0; i < 4; i++) pen.brush([[0, 0.2 + i * 0.2], [0.5, 0.15 + i * 0.2], [1, 0.22 + i * 0.2]], 1.6); }, 0.1, 0.06);
  const at = long.surface(0.225, 0.02, 0.05);
  const [o, x]: V[] = [[0.94, 0, -0.34], [0.34, 0, 0.94]];
  S.lump({ p: add(at.p, [0, 1, 0], 0.01), w: { hips: 1 } }, [0.062, 0.034, 0.034], [x, [0, 1, 0], [-o[0], -o[1], -o[2]]], grain, { n: 4, nu: 12 });
  S.lock([add(at.p, [0, 1, 0], -0.01), add(at.p, [0, 1, 0], -0.11), add(add(at.p, [0, 1, 0], -0.25), x, 0.02)], () => 0.013, () => o, { ...grain, line: 0.9 }, () => ({ hips: 1 }), { steps: 4, thick: 0.9, bow: 0 });
  b.stud(torso, 0.225, v(1.05), [0.03, 0.03, 0.012], strapLook, { n: 4, out: 0.034 });
  const pouch = flat(b, HIDE, 'leather', 1, (pen) => { pen.hatch([0.1, 0.9], [0.9, 0.9], [0, -0.3], 6, 2); pen.stitches([[0.1, 0.25], [0.9, 0.25]], 1.3, 5, CREAM); });
  b.stud(torso, 0.75, v(1.035), [0.05, 0.055, 0.024], pouch, { n: 4, out: 0.04 });
  // Awls with wooden handles stand in the pouch.
  for (const [u, h] of [[0.735, 1.115], [0.757, 1.125], [0.775, 1.108]] as const) b.stud(torso, u, v(h), [0.009, 0.026, 0.009], grain, { out: 0.045, turn: (u - 0.755) * 8 });

  // ---- rolled sleeves, bare forearms with a wrist strap
  const sleeve = b.spot(0.36, 0.36, (pen) => { pen.fill(SLATE); wrinkles(pen, 0.8, 7, 3.2); wrinkles(pen, 0.66, 5, 2.8); fold(pen, [0.3, 0.12], [0.36, 0.45], 3); fold(pen, [0.7, 0.16], [0.66, 0.45], 3); fold(pen, [0.5, 0.1], [0.52, 0.3], 2.4); });
  const roll = b.spot(0.36, 0.08, (pen) => { pen.fill('#7d93a1'); pen.seam([[0, 0.45], [0.5, 0.55], [1, 0.45]], 2.2); wrinkles(pen, 0.3, 5, 2.2); wrinkles(pen, 0.8, 5, 2.2); });
  const arm = b.spot(0.26, 0.3, (pen) => { pen.fill(SKIN); shaded(pen, 0.06, 7, { colour: SKIN2, teeth: 0.05 }); pen.brush([[0.35, 0.2], [0.42, 0.45], [0.44, 0.7]], 1.8).brush([[0.68, 0.25], [0.64, 0.42]], 1.6); });
  const band = b.spot(0.22, 0.06, (pen) => { pen.fill(HIDE2); pen.stitches([[0, 0.2], [1, 0.2]], 1.3, 5, CREAM).stitches([[0, 0.8], [1, 0.8]], 1.3, 5, CREAM); });
  both((side) => {
    S.tube(b.limb('arm', side, [[-0.3, 0.045, 0.06, 0.06], [-0.05, 0.062, 0.072, 0.07], [0.15, 0.063, 0.067, 0.067], [0.6, 0.056, 0.06, 0.06], [0.86, 0.056, 0.06, 0.058]]), 18, 15, { spot: sleeve }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('arm', side, [[0.72, 0.057, 0.061, 0.06], [0.86, 0.06, 0.064, 0.06], [0.94, 0.056, 0.06, 0.056]]).surface, 18, 4, (s, t) => [s, t], { spot: roll }, { round: true, out: 0, thick: 0.007 });
    S.tube(b.limb('arm', side, [[0.7, 0.044, 0.048, 0.046], [1, 0.042, 0.047, 0.046], [1.25, 0.044, 0.05, 0.046], [1.6, 0.035, 0.04, 0.036], [2.02, 0.026, 0.032, 0.03]]), 14, 14, { spot: arm, kind: 'skin' }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('arm', side, [[1.72, 0.033, 0.038, 0.035], [1.92, 0.028, 0.034, 0.032]]).surface, 14, 2, (s, t) => [s, t], { spot: band, kind: 'leather' }, { round: true, out: 0, thick: 0.005, inside: false });
    b.hand(side, SKIN, SKIN2, 1, 1.1);
  });

  // ---- ears, a ringed tail, and hair combed back with the fingers
  const red = hair(b, RUSSET, '#6d3a24', '#c98558');
  const swing = b.swing;
  const tip = flat(b, '#2b1a14', 'hair', 0.8);
  const pale = flat(b, '#ead8b8', 'hair', 0.7);
  both((side) => b.ear(side, { fur: RUSSET, inside: '#c98c74', tuft: tip, pale, tip: '#241611', notch: side < 0 }));
  const rings = b.spot(0.2, 0.95, (pen) => { pen.fill(RUSSET); for (let i = 0; i < 6; i++) { const y = 0.34 + i * 0.1; pen.shape([[-0.02, y], [0.2, y + 0.012], [0.5, y - 0.006], [0.8, y + 0.014], [1.02, y], [1.02, y + 0.05], [0.7, y + 0.038], [0.4, y + 0.056], [-0.02, y + 0.046]], '#4a2718'); } pen.fill('#2b1a14', 0, 0.94, 1, 1); strokesOfFur(pen, 34, 0.9); });
  b.tail({ spot: rings, kind: 'hair' }, (t) => lerp(0.025, 0.027, t) + 0.006 * smooth(0.4, 0.9, t), { look: tip, long: 0.15, wide: 0.021, count: 8 });
  b.scalp((az) => lerp(0.8 - 0.035 * cos((az * PI) / 9), 0.16, smooth(50, 100, abs(az))), red, 1.04);
  const lock = (path: V[], wide: number, more = {}) => b.lock(path, wide, red, more);
  // Short at the sides and the nape.
  for (const [a, h, w] of [[62, 0.5, 0.075], [72, 0.42, 0.085], [84, 0.38, 0.09], [276, 0.38, 0.09], [288, 0.42, 0.085], [298, 0.5, 0.075]] as const) { const d = a < 180 ? 1 : -1; lock([[a, 0.78, 1.02], [a + d * 8, 0.66, 1.08], [a + d * 22, h + 0.08, 1.1], [a + d * 34, h - 0.06, 1.14]], w, { belly: 0.4 }); }
  for (const [a, h, w] of [[104, 0.24, 0.12], [126, 0.14, 0.12], [148, 0.08, 0.12], [170, 0.04, 0.12], [192, 0.05, 0.12], [214, 0.08, 0.12], [236, 0.14, 0.12], [256, 0.24, 0.12]] as const) lock([[a, 0.9, 1.04], [a, 0.66, 1.1], [a, 0.4, 1.09], [a + 3, h + 0.08, 1.04], [a + 6, h - 0.05, 1.13]], w, { belly: 0.45 });
  // The rest is pushed up off the brow with the fingers and goes back in thick points that stand away from his head.
  for (const [a, up, far, h, out, w, low] of [[2, 1.2, 176, 0.66, 1.52, 0.1, 0.735], [-13, 1.24, -164, 0.74, 1.5, 0.1, 0.77], [17, 1.23, 162, 0.72, 1.5, 0.1, 0.775], [-27, 1.22, -150, 0.6, 1.46, 0.1, 0.79], [31, 1.21, 148, 0.58, 1.46, 0.1, 0.785], [-41, 1.14, -134, 0.52, 1.38, 0.095, 0.765], [45, 1.13, 132, 0.5, 1.38, 0.095, 0.76]] as const)
    lock([[a, low, 1.0], [a * 1.06, 0.86, up], [lerp(a, far, 0.25), 0.985, up + 0.05], [lerp(a, far, 0.7), 0.97, 1.24], [far, 0.84, 1.3], [far, h, out]], w, { steps: 13, belly: 0.32, root: 0.12 });
  // Some of it falls back over his forehead all the same.
  lock([[24, 0.79, 1.02], [30, 0.9, 1.25], [40, 0.74, 1.3], [41, 0.52, 1.17]], 0.055, { belly: 0.35, bones: swing('lockR') });
  lock([[16, 0.79, 1.02], [19, 0.9, 1.26], [24, 0.77, 1.3], [20, 0.62, 1.18]], 0.04, { belly: 0.35, bones: swing('lockR') });
  lock([[-26, 0.79, 1.02], [-33, 0.89, 1.24], [-44, 0.74, 1.28], [-47, 0.56, 1.18]], 0.045, { belly: 0.35, bones: swing('lockL') });
  // The point of the beard.
  const beard = flat(b, '#7a4226', 'hair', 0.7);
  for (const [a, l] of [[-9, 0.05], [0, 0.085], [9, 0.05]] as const) S.lock([b.skull(a, 0.05, 0.99), add(b.skull(a * 1.1, 0.02, 1.02), [0, -0.014, -0.004]), add(b.skull(a * 0.7, 0, 1.0), [0, -l * 0.5, -0.006])], (t) => 0.019 * cos(t * PI / 2) ** 0.8, () => [0, 0, -1], { ...beard, shade: (p) => [p[0], -0.1, -1] }, () => ({ head: 1 }), { steps: 5, thick: 0.6 });

  held(b, 1.1, { wood: '#a87a4c', cord: MUSTARD, straw: STRAW, band: SLATE2, deep: HIDE2 });

  return {
    body: b,
    face: {
      skin: SKIN, deep: SKIN2, iris: '#6f9a4a', irisDeep: '#34552d', irisLight: '#b9d074', brow: '#5a2f1c',
      eye: { out: 0.15, at: 0.436, wide: 0.15, tall: 0.072, tilt: 0.014, lash: 0.62 }, brows: { up: 0.072, thick: 21, slope: 0.012, long: 1.05 },
      mouth: { wide: 0.075, smile: 0.008, at: 0.145 }, nose: 1.5,
      marks: (pen) => { pen.brush([[-0.1, 0.345], [-0.17, 0.3]], 7, SKIN2, { from: 0.4 }); },
    },
    manner: { rest: [{ at: [0.235, -0.05, -0.01], elbow: [0.35, 0, 1] }, { at: [0.18, 0.12, -0.12], elbow: [1, 0, 0.6], turn: -0.5 }], lean: 0.8, pace: 0.85, lively: 0.7, feet: [0.2, 0.26] },
  };
}
