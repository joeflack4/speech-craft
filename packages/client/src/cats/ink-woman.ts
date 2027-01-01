/** The scout: a travelling dress with a split overskirt, a collar of woven reeds and a coil of climbing rope. */
import { Body, end, type Frame, type Side } from './ink-body';
import { INK } from './ink-paint';
import { add, lerp, smooth, type Look, type V } from './ink-shape';
import { border, both, coil, drape, flat, fold, hair, held, hook, leaves, shaded, waves, wrinkles, type P, type Person } from './ink-tailor';

const { sin, cos, PI, abs } = Math;

const [RAVEN, RAVEN2, SHEEN, FROST] = ['#35323c', '#17151a', '#77788a', '#ece5d6'];
export function woman(detail: number): Person {
  const [SKIN, SKIN2] = ['#dca57a', '#a86a52'];
  const [MOSS, MOSS2, LINEN, RUST, LEATHER, LEATHER2, STRAW, BARK, OCHRE] = ['#76814d', '#4c5636', '#dccfae', '#a4492f', '#6b4a33', '#40291f', '#cba862', '#37302f', '#c68f3d'];
  const frame: Frame = {
    head: 0.232, chin: 1.45, neck: { y: 1.4, w: 0.041, z: 0.012 },
    shoulder: [0.138, 1.352], upper: 0.262, fore: 0.232, hip: [0.074, 0.875], knee: 0.475, ankle: 0.085, waist: 1.09,
    torso: [[1.425, 0.05, 0.045, 0.05, 0.012], [1.395, 0.098, 0.056, 0.064, 0.01], [1.365, 0.142, 0.072, 0.078, 0.006], [1.32, 0.15, 0.09, 0.086, 0.003], [1.26, 0.142, 0.106, 0.084, 0], [1.19, 0.126, 0.098, 0.076, 0], [1.09, 0.105, 0.078, 0.066, 0], [1.0, 0.125, 0.084, 0.082, 0], [0.92, 0.147, 0.09, 0.1, 0], [0.86, 0.149, 0.088, 0.1, 0], [0.8, 0.13, 0.07, 0.08, 0]],
    foot: 0.222,
    tail: [[0, 0.96, 0.085], [0.015, 0.9, 0.17], [0.05, 0.76, 0.235], [0.1, 0.58, 0.25], [0.155, 0.41, 0.265], [0.2, 0.29, 0.33], [0.215, 0.245, 0.41]],
    earAt: { az: 42, h: 0.92, long: 0.5, wide: 0.145, lean: 0.34, turn: 0.35 },
    hair: [[0, 1.655, 0.14], [0, 1.545, 0.18], [0, 1.43, 0.175]],
  };
  const b = new Body(frame, detail);
  const { shape: S, torso } = b;
  const v = torso.v;

  b.head(SKIN, SKIN2);
  b.neck(SKIN, SKIN2);

  // ---- leggings, knee wraps and boots
  const legging = b.spot(0.5, 0.56, (pen) => { pen.fill(BARK); shaded(pen, 0.34, 15, { colour: INK, teeth: 0.1 }); wrinkles(pen, 0.52, 6); wrinkles(pen, 0.66, 5); wrinkles(pen, 0.9, 6, 3); pen.seam([[0.25, 0], [0.25, 0.5], [0.25, 1]], 1.6); });
  const wrap = b.spot(0.4, 0.12, (pen) => { pen.fill(LINEN); for (let i = 0; i < 5; i++) pen.brush([[-0.02, 0.1 + i * 0.2], [0.5, 0.2 + i * 0.19], [1.02, 0.02 + i * 0.2]], 2, INK, { from: 0.7, to: 0.7 }); pen.shape([[0.46, 0.2], [0.56, 0.2], [0.6, 0.9], [0.52, 0.8], [0.44, 0.92]], RUST); pen.seam([[0.46, 0.2], [0.44, 0.92]], 1.6).seam([[0.56, 0.2], [0.6, 0.9]], 1.6); });
  const boot = b.spot(0.36, 0.34, (pen) => {
    pen.fill(LEATHER);
    pen.fill(LEATHER2, 0, 0.9, 1, 1);
    // Laces up the front.
    pen.shape([[0.455, 0.1], [0.545, 0.1], [0.535, 1], [0.465, 1]], LEATHER2);
    for (let i = 0; i < 8; i++) { const y = 0.14 + i * 0.1; pen.brush([[0.44, y], [0.56, y + 0.055]], 2.6, LINEN, { from: 0.8, to: 0.8 }).brush([[0.56, y], [0.44, y + 0.055]], 2.6, LINEN, { from: 0.8, to: 0.8 }); }
    pen.seam([[0.45, 0.05], [0.46, 1]], 1.7).seam([[0.55, 0.05], [0.54, 1]], 1.7);
    wrinkles(pen, 0.8, 5, 3); wrinkles(pen, 0.68, 4, 2.4);
    pen.hatch([0.8, 0.3], [0.8, 0.75], [0.1, 0.02], 7, 1.8);
    pen.stitches([[0.02, 0.1], [0.02, 0.9]], 1, 5, OCHRE);
  });
  const foot = b.spot(0.3, 0.3, (pen) => {
    pen.fill(LEATHER);
    // Round the foot: its top is the middle.
    pen.fill(LEATHER2, 0, 0.74, 1, 1);
    pen.brush([[0.1, 0.74], [0.35, 0.72], [0.5, 0.68], [0.65, 0.72], [0.9, 0.74]], 2.6);
    pen.stitches([[0.15, 0.71], [0.5, 0.65], [0.85, 0.71]], 1, 5, OCHRE);
    for (const t of [0.4, 0.46, 0.52]) pen.brush([[0.3, t + 0.03], [0.5, t], [0.7, t + 0.035]], 2.2);
  });
  const sole = flat(b, LEATHER2, 'leather', 0.9);
  const cuff = b.spot(0.44, 0.07, (pen) => { pen.fill(MOSS2); waves(pen, 0.5, 0.5, 9, STRAW, 2.4); pen.seam([[0, 0.1], [1, 0.1]], 1.3); });
  const strapLook: Look = { kind: 'leather', spot: b.spot(0.03, 0.3, (pen) => { pen.fill(LEATHER2); pen.stitches([[0.5, 0], [0.5, 1]], 1, 7, OCHRE); }) };
  const brass = flat(b, '#d1a24a', 'leather', 0.9);
  const wood = flat(b, '#b97b45', 'leather', 0.9, (pen) => { pen.brush([[0.1, 0.5], [0.9, 0.45]], 3, RUST, { from: 1, to: 1 }); });
  both((side) => {
    S.tube(b.limb('leg', side, [[-0.06, 0.08, 0.083, 0.09], [0.15, 0.076, 0.08, 0.08], [0.5, 0.06, 0.064, 0.066], [0.9, 0.045, 0.051, 0.046], [1.05, 0.042, 0.049, 0.045], [1.4, 0.045, 0.043, 0.055]]), 16, 16, { spot: legging }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('leg', side, [[0.86, 0.048, 0.054, 0.048], [1, 0.045, 0.053, 0.046], [1.18, 0.044, 0.048, 0.051]]).surface, 16, 3, (s, t) => [s, t], { spot: wrap }, { round: true, inside: false, out: 0.001, thick: 0.006 });
    const shaft = b.limb('leg', side, [[1.2, 0.048, 0.049, 0.055], [1.42, 0.045, 0.044, 0.058], [1.72, 0.033, 0.035, 0.041], [1.93, 0.029, 0.036, 0.035], [2.1, 0.031, 0.045, 0.04], [2.25, 0.029, 0.042, 0.04]]);
    S.tube(shaft, 16, 14, { spot: boot, kind: 'leather' }, { mirrorPaint: side < 0 });
    S.cloth(shaft.surface, 16, 2, (s, t) => [s, 0.0 + t * (0.19 + 0.035 * cos(s * 2 * PI))], { spot: cuff }, { round: true, inside: false, out: 0.003, thick: 0.006, lift: (_, t) => 0.005 * t });
    b.foot(side, { spot: foot, kind: 'leather' }, sole, { wide: 0.8, high: 0.92 });
    for (const y of [0.52, 0.75]) {
      b.strap(shaft, [[0, y], [0.25, y + 0.01], [0.5, y + 0.02], [0.75, y + 0.01], [1, y]], 0.013, { ...strapLook, line: 0.8 }, { out: 0.003, thick: 0.004 });
      b.stud(shaft, side > 0 ? 0.3 : 0.7, y + 0.012, [0.011, 0.01, 0.004], brass, { n: 5, out: 0.008 });
    }
  });

  // ---- the dress: bodice, skirt, split overskirt
  const bodice = b.spot(0.86, 0.66, (pen) => {
    pen.fill(MOSS);
    // It wraps over from their left shoulder, with a broad edge.
    const edge: P[] = [[0.6, -0.02], [0.575, 0.18], [0.5, 0.36], [0.42, 0.52], [0.4, 1.02]];
    pen.brush(edge, 21, RUST, { from: 1, to: 1, shake: 0 });
    pen.brush(edge.map(([x, y]) => [x - 0.012, y]), 2.6, INK, { from: 1, to: 0.8 }).brush(edge.map(([x, y]) => [x + 0.013, y]), 1.6, INK, { from: 1, to: 0.8 });
    pen.stitches(edge.map(([x, y]) => [x + 0.004, y]), 1.3, 6, STRAW);
    for (const [x, y, a, c] of [[0.3, 0.2, 0.06, 0.1], [0.28, 0.3, 0.1, 0.06], [0.72, 0.22, -0.06, 0.1], [0.74, 0.32, -0.1, 0.05], [0.33, 0.58, 0.05, -0.08], [0.67, 0.56, -0.05, -0.08], [0.45, 0.58, 0.02, -0.1], [0.56, 0.58, -0.015, -0.12], [0.2, 0.56, 0.03, -0.1], [0.8, 0.56, -0.03, -0.1]] as const) fold(pen, [x, y], [x + a, y + c], 3);
    pen.seam([[0.02, 0.05], [0.015, 0.6]], 1.6).seam([[0.25, 0.3], [0.27, 0.45], [0.26, 0.62]], 1.6).seam([[0.75, 0.3], [0.73, 0.45], [0.74, 0.62]], 1.6);
    shaded(pen, 0.17, 26, { teeth: 0.035, at: (s) => 0.035 * cos(s * 4 * PI) });
    for (const x of [0.1, 0.9]) { fold(pen, [x, 0.56], [x + 0.02, 0.38], 2.6); fold(pen, [x + 0.04, 0.3], [x - 0.02, 0.42], 2.4); }
  });
  S.tube(torso, 28, 20, { spot: bodice }, { out: 0.004, caps: 'end' });
  const collar = b.spot(0.34, 0.1, (pen) => { pen.fill(LINEN); pen.brush([[0.62, 0], [0.55, 0.5], [0.42, 1]], 3, INK, { from: 0.8, to: 0.7 }); pen.seam([[0, 0.16], [0.5, 0.2], [1, 0.16]], 1.3); wrinkles(pen, 0.5, 5, 2); wrinkles(pen, 0.75, 6, 2.2); });
  const neckTube = { surface: (u: number, t: number, out = 0) => { const q = sin(u * 2 * PI); const r = lerp(0.05, 0.064, t) + out; const y = lerp(1.448, 1.385, t) + 0.012 * cos(u * 2 * PI); return { p: [q * r, y, lerp(0.008, 0.01, t) - -cos(u * 2 * PI) * r * 0.98] as V, w: { neck: 0.6 * (1 - t) + 0.1, chest: 0.3 + 0.6 * t }, n: [q, 0, cos(u * 2 * PI)] as V }; } };
  S.cloth(neckTube.surface, 20, 4, (s, t) => [s, t], { spot: collar }, { round: true, out: 0, thick: 0.007, lift: (_, t) => 0.005 * sin(t * PI * 2.2) ** 2 });

  const under = b.skirt([[1.06, 0.108, 0.082, 0.072, 0], [0.98, 0.136, 0.098, 0.098, 0], [0.88, 0.162, 0.118, 0.125, 0], [0.74, 0.182, 0.142, 0.15, 0], [0.53, 0.205, 0.165, 0.172, 0]]);
  const skirt = b.spot(1.16, 0.46, (pen) => {
    pen.fill(LINEN);
    border(pen, 0.72, 0.95, MOSS2, 2);
    waves(pen, 0.84, 0.13, 22, STRAW, 3);
    border(pen, 0.95, 1, RUST, 1.6);
    shaded(pen, 0.09, 30, { teeth: 0.09 });
    drape(pen, 16, { top: 0.15, bottom: 1, mm: 3, deep: 'rgba(70,50,50,0.35)' });
  });
  S.cloth(under.surface, 36, 9, (s, t) => [s, 0.1 + 0.9 * t], { spot: skirt }, { round: true, out: 0, thick: 0.005, lift: (s, t) => 0.008 * t * t * sin(s * 2 * PI * 8) });

  const over = b.skirt([[1.1, 0.108, 0.082, 0.07, 0], [0.99, 0.142, 0.104, 0.103, 0], [0.88, 0.172, 0.128, 0.136, 0], [0.7, 0.208, 0.168, 0.182, 0], [0.5, 0.24, 0.196, 0.224, 0], [0.34, 0.262, 0.21, 0.25, 0]]);
  const flap = (side: Side) => b.spot(0.56, 0.72, (pen) => {
    pen.fill(MOSS);
    drape(pen, 9, { top: 0.02, bottom: 0.93, mm: 3.4, deep: MOSS2 });
    pen.brush([[0.035, 0], [0.035, 0.5], [0.035, 1]], 22, RUST, { from: 1, to: 1, shake: 0 }).seam([[0.07, 0], [0.07, 1]], 2).stitches([[0.035, 0.02], [0.035, 0.98]], 1.4, 6, STRAW);
    border(pen, 0.93, 1, RUST, 2.2);
    leaves(pen, 0.87, 0.05, 11, STRAW);
    if (side > 0) { pen.shape([[0.3, 0.52], [0.47, 0.5], [0.48, 0.64], [0.31, 0.65]], MOSS2).stitches([[0.31, 0.53], [0.46, 0.515], [0.47, 0.63], [0.32, 0.64], [0.31, 0.53]], 1.3, 5, LINEN); }
  });
  // Each half starts beside the middle in front, where it is cut away in a curve, and ends at the tail behind.
  both((side) => {
    const spot = flap(side);
    S.cloth(over.surface, 18, 11, (s, t) => {
      const open = 0.045 + 0.1 * t ** 1.4 + (side < 0 ? 0.0 : 0.02);
      const u = lerp(0.5 - open, 0.012 + 0.03 * smooth(0.25, 1, t), s);
      return [side > 0 ? u : 1 - u, 0.06 + t * lerp(0.56, 0.94, smooth(0, 0.75, s))];
    }, { spot }, { out: 0.002, thick: 0.006, lift: (s, t) => 0.014 * t * t * sin(s * PI * 7 + 1) + 0.006 * t });
  });

  // ---- sash, belt and what hangs on it
  const sash = b.spot(0.72, 0.1, (pen) => { pen.fill(RUST); for (let i = 0; i < 16; i++) { const x = pen.roll(); const y = 0.12 + 0.76 * pen.roll(); pen.brush([[x, y], [x + 0.07, y + 0.05 * (pen.roll() - 0.5)], [x + 0.15, y + 0.1 * (pen.roll() - 0.5)]], 2.2); } pen.seam([[0, 0.5], [0.5, 0.44], [1, 0.5]], 1.8); });
  S.cloth(torso.surface, 28, 4, (s, t) => [s, lerp(v(1.125), v(1.05), t)], { spot: sash }, { round: true, inside: false, out: 0.007, thick: 0.008, lift: (_, t) => 0.004 * sin(t * PI) });
  const beltV = (u: number) => v(1.035) + 0.05 * (1 - cos((u - 0.2) * 2 * PI)) / 2;
  const belt = Array.from({ length: 13 }, (_, i): P => [i / 12, beltV(i / 12)]);
  b.strap({ ...over, surface: (u, t, out) => torso.surface(u, t, out) } as typeof torso, belt, 0.026, strapLook, { out: 0.018, thick: 0.006, steps: 40 });
  b.stud(torso, 0.47, beltV(0.47), [0.021, 0.019, 0.006], brass, { n: 5, out: 0.024 });
  b.stud(torso, 0.47, beltV(0.47), [0.012, 0.011, 0.007], flat(b, LEATHER2, 'leather', 0.3), { n: 5, out: 0.025 });
  // The knot of the sash and its two ends, on their left.
  const knot = flat(b, RUST, 'cloth', 1, (pen) => { pen.brush([[0.2, 0.1], [0.45, 0.5], [0.3, 0.9]], 3).brush([[0.7, 0.1], [0.6, 0.6]], 2.4); });
  b.stud(torso, 0.63, v(1.085), [0.024, 0.02, 0.016], knot, { out: 0.018, turn: 0.4 });
  const tails = b.spot(0.06, 0.3, (pen) => { pen.fill(RUST); pen.brush([[0.3, 0], [0.36, 0.5], [0.3, 0.9]], 2.6).brush([[0.7, 0.1], [0.62, 0.6]], 2.2); pen.fill(STRAW, 0, 0.86, 1, 0.91).seam([[0, 0.86], [1, 0.86]], 1.5).seam([[0, 0.91], [1, 0.91]], 1.5); for (let i = 0; i < 6; i++) pen.brush([[0.1 + i * 0.16, 1], [0.1 + i * 0.16, 0.92]], 2); });
  for (const [u, l, w] of [[0.625, 0.44, 0.022], [0.655, 0.34, 0.02]] as const) S.cloth(over.surface, 3, 12, (s, t) => [u + (s - 0.5) * w * 2 * (0.6 + 0.5 * t) + 0.012 * sin(t * 4), 0.04 + t * l], { spot: tails }, { out: 0.02, thick: 0.004 });
  // A coil of climbing rope with its hook: the one thing she never leaves behind.
  const rope = b.spot(0.5, 0.04, (pen) => { pen.fill(STRAW); for (let i = 0; i < 44; i++) pen.brush([[i / 44, 0], [(i + 0.9) / 44, 1]], 1.7, INK, { from: 0.9, to: 0.9 }); });
  coil(b, rope, over, 0.2, 0.2, 0.058, 0.0075);
  hook(b, flat(b, '#7d8790', 'leather', 0.9), over, 0.235, 0.42);
  // A pouch on the other hip.
  const pouch = flat(b, LEATHER, 'leather', 1, (pen) => { pen.hatch([0.1, 0.9], [0.9, 0.9], [0, -0.3], 6, 2); });
  b.stud(over, 0.79, 0.15, [0.036, 0.042, 0.02], pouch, { n: 4, out: 0.03 });
  b.stud(over, 0.79, 0.118, [0.039, 0.024, 0.022], flat(b, LEATHER2, 'leather', 1, (pen) => { pen.stitches([[0.1, 0.8], [0.9, 0.8]], 1.3, 5, OCHRE); }), { n: 4, out: 0.032 });
  b.stud(over, 0.79, 0.15, [0.006, 0.014, 0.006], wood, { out: 0.055 });

  // ---- the collar of woven reeds
  const yoke = (): { surface: typeof torso.surface } => ({ surface: (u, t, out = 0) => {
    const q = sin(u * 2 * PI); const fr = -cos(u * 2 * PI);
    const r = lerp(0.066, 0.216, t ** 0.9) + out * 0.6;
    const d = (fr > 0 ? lerp(0.062, 0.118, t) : lerp(0.068, 0.118, t)) + out * 0.8;
    const y = 1.412 - 0.012 * t - 0.092 * t ** 2.4 - 0.032 * t * abs(fr) + out * 0.6;
    const arm = 0.8 * smooth(0.45, 1, t) * smooth(0.45, 0.95, abs(q));
    return { p: [q * r, y, 0.008 - fr * d] as V, w: { chest: 1 - arm, [`upper${end(q < 0 ? -1 : 1)}`]: arm }, n: [q * 0.6, 0.7, -fr * 0.6] as V };
  } });
  const reeds = b.spot(0.92, 0.17, (pen) => {
    pen.fill(STRAW);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 46; i++) if ((i + j) % 2) pen.shape([[i / 46, 0.1 + j * 0.155], [(i + 1) / 46, 0.1 + j * 0.155], [(i + 1) / 46, 0.1 + (j + 1) * 0.155], [i / 46, 0.1 + (j + 1) * 0.155]], '#a9823f');
    for (let j = 0; j <= 5; j++) pen.seam([[0, 0.1 + j * 0.155], [0.5, 0.1 + j * 0.155], [1, 0.1 + j * 0.155]], 1.3);
    for (let i = 0; i < 46; i++) pen.brush([[i / 46, 0.1], [i / 46, 0.9]], 0.9, INK, { from: 0.6, to: 0.6 });
    pen.fill(RUST, 0, 0, 1, 0.1).seam([[0, 0.1], [1, 0.1]], 1.8);
    pen.fill(MOSS2, 0, 0.41, 1, 0.565).seam([[0, 0.41], [1, 0.41]], 1.8).seam([[0, 0.565], [1, 0.565]], 1.8);
    for (let i = 0; i < 22; i++) pen.shape([[(i + 0.1) / 22, 0.55], [(i + 0.5) / 22, 0.425], [(i + 0.9) / 22, 0.55]], STRAW);
  });
  // Its lower edge is the ends of the reeds, cut in points.
  S.cloth(yoke().surface, 48, 6, (s, t) => [s, t * (0.9 + 0.1 * abs(((s * 16) % 1) * 2 - 1))], { spot: reeds }, { round: true, out: 0.006, thick: 0.006 });
  b.stud({ ...torso, ...yoke() }, 0.56, 0.35, [0.02, 0.008, 0.007], wood, { out: 0.018, turn: -0.5 });
  b.stud({ ...torso, ...yoke() }, 0.545, 0.72, [0.02, 0.008, 0.007], wood, { out: 0.018, turn: -0.5 });

  // ---- sleeves, bracers and hands
  const sleeve = b.spot(0.3, 0.42, (pen) => { pen.fill(LINEN); wrinkles(pen, 0.62, 6, 3); wrinkles(pen, 0.76, 5, 2.6); wrinkles(pen, 0.93, 7, 3); fold(pen, [0.3, 0.2], [0.36, 0.5], 2.4); fold(pen, [0.72, 0.24], [0.66, 0.5], 2.4); pen.fill(MOSS, 0, 0.3, 1, 0.345).seam([[0, 0.3], [1, 0.3]], 1.5).seam([[0, 0.345], [1, 0.345]], 1.5); shaded(pen, 0.27, 9, { teeth: 0.05 }); });
  const bracer = b.spot(0.24, 0.17, (pen) => {
    pen.fill(LEATHER);
    border(pen, 0.88, 1, LEATHER2); pen.fill(LEATHER2, 0, 0, 1, 0.12).seam([[0, 0.12], [1, 0.12]], 1.8);
    for (let i = 0; i < 5; i++) { const y = 0.2 + i * 0.14; pen.brush([[0.06, y], [-0.06, y + 0.1]], 2.4, LINEN, { from: 1, to: 1 }).brush([[0.94, y], [1.06, y + 0.1]], 2.4, LINEN, { from: 1, to: 1 }); }
    pen.shape([[0.5, 0.2], [0.62, 0.5], [0.5, 0.8], [0.38, 0.5]], MOSS2).brush([[0.5, 0.24], [0.5, 0.76]], 2, STRAW).brush([[0.44, 0.44], [0.5, 0.52], [0.56, 0.44]], 2, STRAW);
    pen.seam([[0.5, 0.2], [0.62, 0.5], [0.5, 0.8], [0.38, 0.5], [0.5, 0.2]], 1.5);
  });
  both((side) => {
    S.tube(b.limb('arm', side, [[-0.3, 0.03, 0.045, 0.045], [-0.05, 0.04, 0.05, 0.05], [0.15, 0.045, 0.05, 0.05], [0.6, 0.043, 0.045, 0.045], [1, 0.041, 0.044, 0.046], [1.22, 0.05, 0.052, 0.05], [1.38, 0.044, 0.046, 0.044]]), 16, 20, { spot: sleeve }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('arm', side, [[1.28, 0.042, 0.044, 0.042], [1.6, 0.035, 0.038, 0.036], [1.98, 0.027, 0.03, 0.029]]).surface, 14, 4, (s, t) => [s, t], { spot: bracer, kind: 'leather' }, { round: true, inside: false, out: 0, thick: 0.006, mirrorPaint: side < 0 });
    b.hand(side, SKIN, SKIN2, 1);
  });

  // ---- ears, tail, hair
  const raven = hair(b, RAVEN, RAVEN2, SHEEN);
  const frost = hair(b, FROST, '#a79f96');
  const night = flat(b, RAVEN2, 'hair', 0.8);
  const pale = flat(b, '#efe6d4', 'hair', 0.7);
  both((side) => b.ear(side, { fur: RAVEN, inside: '#c98a7c', tuft: side > 0 ? night : flat(b, FROST, 'hair', 0.8), pale, tip: side > 0 ? RAVEN2 : FROST }));
  // A dark tail that ends in white, as if it had been dipped.
  const tail = b.spot(0.16, 0.95, (pen) => {
    pen.fill(RAVEN).shape([[0.36, 0], [0.5, 0], [0.56, 0.4], [0.52, 0.86], [0.4, 0.86], [0.44, 0.4]], RAVEN2);
    for (let i = 0; i < 26; i++) { const [x, y] = [pen.roll(), 0.03 + 0.74 * pen.roll()]; pen.brush([[x, y], [x + 0.03, y + 0.02], [x + 0.02, y + 0.05]], 1.8, i % 3 ? SHEEN : INK); }
    pen.fill(FROST, 0, 0.9, 1, 1);
    for (let i = 0; i < 12; i++) { const x = (i + 0.5) / 12; pen.brush([[x, 0.92], [x + 0.02, 0.86], [x - 0.01, 0.8 + 0.06 * pen.roll()]], 8, FROST, { from: 1, belly: 0.1 }); }
  });
  b.tail({ spot: tail, kind: 'hair' }, (t) => lerp(0.021, 0.019, t) + 0.007 * smooth(0.5, 0.95, t), { look: frost, long: 0.19, wide: 0.0175, count: 8 });

  // Near-black hair, drawn up from the nape into a high knot. What was too short for it falls round her face, one lock of it white.
  b.scalp((az) => lerp(0.8, 0.3, smooth(40, 110, abs(az))), raven, 1.045);
  const lock = (path: V[], wide: number, more = {}, look = raven) => b.lock(path, wide, look, more);
  for (const [a, w] of [[66, 0.13], [88, 0.13], [112, 0.14], [136, 0.14], [160, 0.14], [184, 0.14], [208, 0.14], [232, 0.14], [256, 0.13], [280, 0.13], [296, 0.12]] as const) {
    const back = lerp(a, 180, 0.62);
    lock([[a, a < 80 || a > 280 ? 0.5 : 0.24 - 0.05 * sin((a * PI) / 40), 0.99], [lerp(a, back, 0.25), 0.48, 1.05], [lerp(a, back, 0.6), 0.74, 1.1], [back, 0.93, 1.12], [180, 0.96, 1.24]], w, { belly: 0.5, root: 0.3 });
  }
  for (const a of [-34, -14, 8, 30]) lock([[a, 0.86, 1.03], [a * 1.3, 0.98, 1.08], [a < 0 ? -140 : 150, 0.99, 1.12], [180, 0.96, 1.2]], 0.12, { belly: 0.3, root: 0.8 });
  const H = frame.head;
  const top = b.skull(180, 0.93, 1.34);
  // The knot: hair wound round itself, and round that a red cord.
  const coilOf = (r: number, tilt: number, thick: number, from: number, long: number) => S.lock((t) => { const a = from + t * long; return add(top, [cos(a) * r, 0.012 + sin(a) * r * 0.86 + tilt * cos(a), 0.01 + tilt * sin(a) * 0.6]); }, (t) => thick * (0.55 + 0.75 * sin(Math.min(1, t * 1.15) * PI)), (p) => [p[0] - top[0], p[1] - top[1], 0.05], { ...raven, shade: b.ball }, () => ({ head: 1 }), { steps: 14, thick: 0.9, bow: 0 });
  S.lump({ p: add(top, [0, 0.012, 0.012]), w: { head: 1 } }, [0.04, 0.038, 0.036], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], { ...raven, shade: b.ball }, { nu: 12, nv: 8 });
  coilOf(0.034, 0.012, 0.021, 0.4, 5.2); coilOf(0.03, -0.014, 0.02, 3.4, 5); coilOf(0.016, 0.004, 0.018, 1.7, 4.4);
  const cord = flat(b, RUST, 'cloth', 0.9);
  const root = b.skull(180, 0.95, 1.16);
  S.lump({ p: root, w: { head: 1 } }, [0.036, 0.03, 0.02], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], cord);
  // Ends that stick out of the knot, and long ones that fall from it down her back.
  for (const [x, y, z, w] of [[0.07, 0.07, 0.02, 0.012], [-0.055, 0.085, 0.01, 0.013], [0.015, 0.1, 0.03, 0.011], [-0.09, 0.03, 0.03, 0.011], [0.095, 0.015, 0.035, 0.01]] as const) S.lock([top, add(top, [x * 0.55, y * 0.7 + 0.01, z]), add(top, [x, y, z * 1.6])], (t) => w * cos(t * PI / 2) ** 0.7, () => [0, 0.2, 1], raven, () => ({ head: 1 }), { steps: 6, thick: 0.6 });
  const fall = (t: number): Record<string, number> => (t < 0.18 ? { head: 1 } : t < 0.5 ? { hair1: 1 - (t - 0.18) / 0.32, hair2: (t - 0.18) / 0.32 } : { hair2: Math.max(0, 1 - (t - 0.5) / 0.3), hair3: Math.min(1, (t - 0.5) / 0.3) });
  for (const [x, l, w, white] of [[0.026, 0.42, 0.021, 0], [-0.024, 0.47, 0.022, 0], [0.002, 0.52, 0.022, 1], [0.046, 0.3, 0.015, 0], [-0.048, 0.33, 0.015, 0]] as const) S.lock([add(root, [x * 0.4, 0, 0.012]), add(root, [x * 1.2, -0.05, 0.05]), add(root, [x * 1.5, -l * 0.45, 0.066]), add(root, [x * 1.9, -l * 0.8, 0.062]), add(root, [x * 1.5, -l, 0.085])], (t) => w * (t < 0.4 ? lerp(0.5, 1, t / 0.4) : cos(((t - 0.4) / 0.6) * PI / 2) ** 0.8), () => [x * 4, 0.1, 1], white ? frost : raven, fall, { steps: 12, thick: 0.5 });
  for (const [s, drop, out] of [[1, 0.19, 0.03], [-1, 0.16, 0.035]] as const) { const at = add(root, [s * 0.02, -0.006, 0.014]); S.lock([at, add(at, [s * out, -drop * 0.35, 0.03]), add(at, [s * out * 1.7, -drop, 0.045])], (t) => 0.0085 * (t < 0.9 ? 0.7 + 0.4 * t : 1.06), () => [0, 0.1, 1], cord, fall, { steps: 7, thick: 0.3 }); }
  // The fringe: swept over from her right, the white lock in the middle of it, and two long locks at the sides.
  lock([[24, 0.9, 1.04], [26, 0.95, 1.16], [10, 0.78, 1.19], [-6, 0.57, 1.14], [-12, 0.47, 1.1]], 0.1, {}, frost);
  lock([[24, 0.9, 1.04], [18, 0.97, 1.15], [-14, 0.83, 1.19], [-30, 0.6, 1.16], [-36, 0.42, 1.12]], 0.105);
  lock([[22, 0.91, 1.04], [4, 0.99, 1.14], [-34, 0.88, 1.18], [-50, 0.62, 1.17], [-53, 0.36, 1.12]], 0.1);
  lock([[27, 0.9, 1.04], [32, 0.94, 1.16], [26, 0.76, 1.2], [18, 0.56, 1.13]], 0.085);
  lock([[30, 0.9, 1.04], [42, 0.93, 1.16], [46, 0.72, 1.2], [38, 0.48, 1.13]], 0.095);
  const [left, right] = [b.swing('lockL'), b.swing('lockR')];
  lock([[36, 0.88, 1.04], [58, 0.86, 1.17], [66, 0.52, 1.19], [60, 0.14, 1.2], [54, -0.3, 1.02]], 0.09, { bones: right, steps: 12 });
  lock([[40, 0.86, 1.04], [70, 0.8, 1.15], [78, 0.48, 1.16], [74, 0.2, 1.24]], 0.07, { bones: right });
  lock([[-30, 0.9, 1.04], [-58, 0.86, 1.17], [-67, 0.52, 1.19], [-62, 0.12, 1.22], [-52, -0.36, 1.04]], 0.095, { bones: left, steps: 12 });
  lock([[-36, 0.86, 1.04], [-70, 0.8, 1.15], [-80, 0.5, 1.16], [-78, 0.24, 1.25]], 0.07, { bones: left });
  // One thin strand that never stays anywhere, and a few at the nape.
  lock([[14, 0.9, 1.05], [10, 1.02, 1.26], [-2, 0.84, 1.33], [-8, 0.62, 1.27]], 0.026);
  for (const a of [150, 196, 222]) lock([[a, 0.24, 1.04], [a, 0.12, 1.12], [a + 4, -0.02, 1.16]], 0.045, { belly: 0.3 });
  // A heron's feather through the knot.
  const pinned = add(top, [-0.02, 0.0, 0.0]);
  const quill = b.spot(0.05, 0.16, (pen) => { pen.fill(LINEN); pen.fill(INK, 0, 0.72, 1, 1).brush([[0.5, 0], [0.5, 1]], 1.6); for (let i = 0; i < 12; i++) { const y = 0.1 + i * 0.07; pen.brush([[0.5, y], [0.1, y + 0.08]], 0.9).brush([[0.5, y], [0.9, y + 0.08]], 0.9); } });
  S.lock([add(pinned, [0.05, -0.02, 0.01]), add(pinned, [-0.06, 0.035, 0.02]), add(pinned, [-0.16, 0.1, 0.05])], (t) => 0.06 * H * (t < 0.5 ? 0.35 + 1.3 * t : cos(((t - 0.5) / 0.5) * PI / 2)), () => [0, 0.2, 1], { spot: quill, kind: 'cloth', line: 0.8 }, () => ({ head: 1 }), { steps: 8, thick: 0.15 });

  held(b, 1, { wood: '#8a6240', cord: RUST, straw: STRAW, band: MOSS2, deep: LEATHER2 });

  return {
    body: b,
    face: {
      skin: SKIN, deep: SKIN2, iris: '#7fa06a', irisDeep: '#3a5a3c', irisLight: '#d3dc98', brow: '#201d24',
      eye: { out: 0.155, at: 0.422, wide: 0.168, tall: 0.104, tilt: 0.026, lash: 1 }, brows: { up: 0.105, thick: 12, slope: 0.022, long: 1 },
      mouth: { wide: 0.062, smile: 0.009, at: 0.142 }, nose: 1,
      marks: (pen) => { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pen.brush([[s * (0.185 + i * 0.022), 0.315], [s * (0.172 + i * 0.022), 0.285]], 5, '#b5573f', { from: 0.5 }); },
    },
    manner: { rest: [{ at: [0.205, -0.03, -0.01], elbow: [0.3, 0, 1], turn: 0 }, { at: [0.2, 0.15, 0.0], elbow: [1, 0, 0.8], turn: -0.5 }], lean: 1, pace: 1, lively: 0.9, feet: [0.14, 0.24] },
  };
}
