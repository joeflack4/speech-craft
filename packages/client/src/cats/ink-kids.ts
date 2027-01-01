/** The two children: a girl with pockets full of finds, and a boy who is going to be a fisherman. */
import { Body, type Frame } from './ink-body';
import { INK, type Pen } from './ink-paint';
import { add, lerp, smooth, type Look, type V } from './ink-shape';
import { both, drape, fish, flat, fold, hair, held, shaded, strokesOfFur, wrinkles, type Person } from './ink-tailor';

const { sin, cos, PI, abs, min } = Math;

/** A child of nine or so: about five and a half heads, straight up and down. */
const frameOf = (tall: number, more: Pick<Frame, 'tail' | 'earAt' | 'hair'> & Partial<Frame>): Frame => {
  const k = tall / 1.3;
  return {
    head: 0.236, chin: tall - 0.257, face: 1.03, jaw: 1.08, neck: { y: tall - 0.282, w: 0.031, z: 0.01 },
    shoulder: [0.096, tall - 0.318], upper: 0.186 * k, fore: 0.162 * k, hip: [0.054, 0.632 * k], knee: 0.348 * k, ankle: 0.066, waist: 0.8 * k,
    torso: ([[1.03, 0.038, 0.036, 0.04, 0.01], [1.012, 0.06, 0.044, 0.05, 0.008], [0.99, 0.084, 0.056, 0.06, 0.005], [0.945, 0.102, 0.072, 0.068, 0.002], [0.88, 0.1, 0.078, 0.066, 0], [0.8, 0.096, 0.078, 0.064, 0], [0.72, 0.102, 0.076, 0.074, 0], [0.65, 0.106, 0.07, 0.078, 0], [0.59, 0.095, 0.055, 0.064, 0]] as Frame['torso']).map(([y, ...r]) => [tall - 0.246 - (1.054 - y) * k, ...r] as Frame['torso'][number]),
    foot: 0.196, ...more,
  };
};

export function girl(detail: number): Person {
  const [SKIN, SKIN2] = ['#f1c8a0', '#c98568'];
  const [GOLD, GOLD2, TEAL, CREAM, PLUM, HIDE, DARK, STRAW] = ['#d0a04a', '#96692f', '#3c6f6d', '#eee0c0', '#7d4257', '#7c5236', '#3b2a22', '#cdb078'];
  const [ROSE, ROSE2, MILK] = ['#c07f7c', '#7c4650', '#f0e2c6'];
  const frame = frameOf(1.3, {
    tail: [[0, 0.72, 0.07], [0.02, 0.7, 0.14], [0.06, 0.64, 0.21], [0.11, 0.62, 0.27], [0.155, 0.68, 0.31], [0.17, 0.78, 0.32], [0.15, 0.87, 0.3]],
    earAt: { az: 44, h: 0.9, long: 0.52, wide: 0.17, lean: 0.42, turn: 0.35 },
    hair: [[0, 1.13, 0.1], [0, 1.02, 0.13], [0, 0.91, 0.135]],
    locks: [60, 0.5, 1.12],
  });
  const b = new Body(frame, detail);
  const { shape: S, torso } = b;
  const v = torso.v;
  b.head(SKIN, SKIN2);
  b.neck(SKIN, SKIN2);

  // ---- striped leggings, fallen socks, short boots
  const legging = b.spot(0.36, 0.52, (pen) => { pen.fill(CREAM); for (let i = 0; i < 12; i++) pen.brush([[-0.02, 0.06 + i * 0.085], [0.5, 0.075 + i * 0.085], [1.02, 0.06 + i * 0.085]], 17, TEAL, { from: 1, to: 1, shake: 0.05 }); shaded(pen, 0.3, 11, { colour: INK, teeth: 0.08 }); wrinkles(pen, 0.53, 5, 2.2); wrinkles(pen, 0.62, 4, 2); pen.shape([[0.44, 0.47], [0.6, 0.46], [0.61, 0.58], [0.45, 0.59]], PLUM).stitches([[0.45, 0.48], [0.59, 0.47], [0.6, 0.57], [0.46, 0.58], [0.45, 0.48]], 1.4, 5, CREAM); });
  const sock = b.spot(0.3, 0.07, (pen) => { pen.fill(PLUM); wrinkles(pen, 0.35, 6, 2.2); wrinkles(pen, 0.7, 6, 2.2); });
  const boot = b.spot(0.3, 0.1, (pen) => { pen.fill(HIDE); pen.fill(DARK, 0, 0, 1, 0.16); pen.shape([[0.45, 0], [0.55, 0], [0.54, 1], [0.46, 1]], DARK); for (let i = 0; i < 4; i++) { const y = 0.2 + i * 0.2; pen.brush([[0.43, y], [0.57, y + 0.12]], 2.4, CREAM, { from: 1, to: 1 }).brush([[0.57, y], [0.43, y + 0.12]], 2.4, CREAM, { from: 1, to: 1 }); } wrinkles(pen, 0.7, 5, 2.4); });
  const foot = b.spot(0.26, 0.26, (pen) => { pen.fill(HIDE); pen.fill(DARK, 0, 0.72, 1, 1).brush([[0.1, 0.72], [0.5, 0.66], [0.9, 0.72]], 2.4).stitches([[0.15, 0.69], [0.5, 0.63], [0.85, 0.69]], 1, 5, STRAW); for (const t of [0.42, 0.5]) pen.brush([[0.32, t + 0.03], [0.5, t], [0.68, t + 0.03]], 2); });
  const sole = flat(b, DARK, 'leather', 0.9);
  both((side) => {
    S.tube(b.limb('leg', side, [[-0.06, 0.056, 0.06, 0.066], [0.2, 0.053, 0.056, 0.058], [0.6, 0.043, 0.046, 0.047], [1, 0.036, 0.041, 0.037], [1.35, 0.036, 0.035, 0.043], [1.85, 0.027, 0.03, 0.03]]), 16, 17, { spot: legging }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('leg', side, [[1.44, 0.038, 0.037, 0.046], [1.56, 0.04, 0.04, 0.045], [1.68, 0.036, 0.038, 0.04]]).surface, 16, 4, (s, t) => [s, t], { spot: sock }, { round: true, inside: false, out: 0, thick: 0.007, lift: (_, t) => 0.004 * sin(t * 3 * PI) ** 2 });
    S.cloth(b.limb('leg', side, [[1.6, 0.042, 0.043, 0.045], [1.8, 0.037, 0.041, 0.04], [2, 0.034, 0.044, 0.039], [2.2, 0.03, 0.042, 0.04]]).surface, 16, 6, (s, t) => [s, t], { spot: boot, kind: 'leather' }, { round: true, inside: false, out: 0, thick: 0.006 });
    b.foot(side, { spot: foot, kind: 'leather' }, sole, { wide: 1.02, high: 1.1 });
  });

  // ---- a play dress, cut wide, with a yoke, a row of painted fish and two big pockets
  const top = b.spot(0.66, 0.46, (pen) => {
    pen.fill(GOLD);
    const t = v(0.935);
    pen.fill(CREAM, 0, 0, 1, t).seam([[0, t], [0.5, t], [1, t]], 2.4);
    for (let i = 0; i < 30; i++) pen.brush([[i / 30, t + 0.01], [i / 30 + 0.004, t + 0.1 + 0.05 * pen.roll()]], 2, INK, { from: 1, belly: 0.05 });
    for (let i = 0; i < 20; i++) pen.brush([[(i + 0.2) / 20, t - 0.06], [(i + 0.5) / 20, t - 0.1], [(i + 0.8) / 20, t - 0.06]], 3.4, TEAL, { from: 0.8, to: 0.8 });
    pen.seam([[0.5, 0], [0.5, t]], 1.8);
    fold(pen, [0.28, 0.35], [0.36, 0.44], 2.6);
    fold(pen, [0.72, 0.35], [0.64, 0.46], 2.6);
  });
  S.tube(torso, 26, 16, { spot: top }, { out: 0.004, caps: 'end' });
  // A round collar in two halves.
  const collar = b.spot(0.2, 0.05, (pen) => { pen.fill(CREAM).stitches([[0, 0.8], [1, 0.8]], 1.6, 5, TEAL); });
  const neckline = v(1.012) * 0.3;
  both((side) => S.cloth(torso.surface, 9, 4, (s, t) => [0.5 - side * (0.008 + 0.47 * s), neckline + t * (v(0.965) - neckline) * (0.45 + 0.55 * sin(PI * (0.25 + 0.7 * s)) ** 0.5)], { spot: collar }, { out: 0.008, thick: 0.006 }));
  const gown = b.skirt([[0.95, 0.108, 0.079, 0.07, 0], [0.86, 0.118, 0.092, 0.08, 0], [0.76, 0.134, 0.106, 0.1, 0], [0.64, 0.156, 0.126, 0.132, 0], [0.5, 0.18, 0.148, 0.154, 0], [0.365, 0.2, 0.166, 0.172, 0]]);
  const dress = b.spot(1.14, 0.56, (pen) => {
    pen.fill(GOLD);
    drape(pen, 15, { top: 0.02, bottom: 0.78, mm: 3.2, deep: GOLD2 });
    pen.fill(TEAL, 0, 0.78, 1, 0.94).seam([[0, 0.78], [1, 0.78]], 2.2).seam([[0, 0.94], [1, 0.94]], 2.2);
    fish(pen, 0.86, 0.085, 11, CREAM);
    pen.stitches([[0, 0.97], [1, 0.97]], 1.6, 6, CREAM);
    for (let i = 0; i < 14; i++) { const x = (i + 0.3 + 0.4 * pen.roll()) / 14; pen.brush([[x, 1], [x + 0.004, 0.86]], 2.6, INK, { from: 1, belly: 0.05 }); }
  });
  S.cloth(gown.surface, 40, 12, (s, t) => [s, 0.015 + 0.985 * t], { spot: dress }, { round: true, out: 0.002, thick: 0.005, lift: (s, t) => 0.01 * t * t * sin(s * 20 * PI) });
  const pocket = b.spot(0.12, 0.12, (pen) => { pen.fill(PLUM); pen.fill(CREAM, 0, 0, 1, 0.16).seam([[0, 0.16], [1, 0.16]], 1.8).stitches([[0.08, 0.2], [0.1, 0.9], [0.9, 0.9], [0.92, 0.2]], 1.4, 5, CREAM); pen.hatch([0.1, 0.96], [0.9, 0.96], [0, -0.22], 7, 1.8); });
  const twig = flat(b, '#6a4a30', 'leather', 0.7);
  const leaf = flat(b, '#6f8a45', 'cloth', 0.8, (pen) => { pen.brush([[0.5, 0], [0.5, 1]], 2); });
  const quill = flat(b, '#7d8fa0', 'cloth', 0.8, (pen) => { pen.fill('#e9e2d2', 0, 0, 1, 0.5); pen.brush([[0.5, 0], [0.5, 1]], 2); });
  both((side) => {
    const u = 0.5 - side * 0.145;
    S.cloth(gown.surface, 6, 6, (s, t) => [u + (s - 0.5) * 0.115 * (1 - 0.18 * t ** 3), 0.42 + t * 0.17], { spot: pocket }, { out: 0.008, thick: 0.009, lift: (s, t) => 0.007 * sin(s * PI) * sin(t * PI) });
    const from = (d: number, h: number, out: number) => gown.surface(u + d, h, out).p;
    const hold = gown.surface(u, 0.42).w;
    // What she found today: twigs on one side, a jay's feather and a leaf on the other.
    const find = (d: number, far: number, bend: number, wide: number, look: Look) => S.lock([from(d, 0.48, 0.006), from(d + bend * 0.3, 0.42 - far * 0.4, 0.014), from(d + bend, 0.42 - far, 0.022)], (t) => wide * (0.5 + 0.9 * sin(t * PI)) * (1 - t ** 4), (): V => [-side * 0.2, 0, -1], look, () => hold, { steps: 6, thick: 0.3 });
    if (side > 0) { find(-0.02, 0.13, -0.02, 0.004, twig); find(0.015, 0.1, 0.025, 0.004, twig); find(0.028, 0.08, 0.02, 0.014, leaf); } else { find(0.01, 0.17, 0.02, 0.012, quill); find(-0.022, 0.09, -0.02, 0.013, leaf); }
  });
  // A sash tied behind in a bow.
  const bow = b.spot(0.5, 0.06, (pen) => { pen.fill(PLUM); wrinkles(pen, 0.5, 7, 2.2); });
  S.cloth(gown.surface, 30, 3, (s, t) => [s, 0.27 + 0.065 * t], { spot: bow }, { round: true, inside: false, out: 0.005, thick: 0.007 });
  const ribbon = flat(b, PLUM, 'cloth', 1, (pen) => { pen.brush([[0.3, 0], [0.45, 0.5], [0.4, 0.9]], 2.6).brush([[0.7, 0.1], [0.6, 0.6]], 2); });
  const back = gown.surface(0, 0.295, 0.016);
  for (const d of [-1, 1]) {
    S.lock([back.p, add(back.p, [d * 0.045, 0.028, 0.018]), add(back.p, [d * 0.088, 0.006, 0.014]), add(back.p, [d * 0.05, -0.016, 0.016]), add(back.p, [d * 0.005, 0, 0.01])], (t) => 0.018 * (0.5 + sin(t * PI)), () => [0, 0, 1], ribbon, () => back.w, { steps: 10, thick: 0.4 });
    S.lock([back.p, add(back.p, [d * 0.028, -0.06, 0.022]), add(back.p, [d * 0.05, -0.15, 0.045])], (t) => 0.016 * (t < 0.8 ? 0.6 + 0.6 * t : 5 * (1 - t)), () => [0, 0.1, 1], ribbon, () => gown.surface(0, 0.5).w, { steps: 6, thick: 0.25 });
  }
  S.lump({ p: add(back.p, [0, 0, 0.012]), w: back.w }, [0.014, 0.016, 0.012], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], ribbon);

  // ---- short puffed sleeves over striped ones
  const puff = b.spot(0.3, 0.13, (pen) => { pen.fill(GOLD); for (let i = 0; i < 11; i++) pen.brush([[i / 11, 1], [i / 11 + 0.01, 0.6], [i / 11 - 0.01, 0.4 + 0.2 * pen.roll()]], 2.4, INK, { from: 1, belly: 0.05 }); for (let i = 0; i < 9; i++) pen.brush([[(i + 0.5) / 9, 0], [(i + 0.5) / 9, 0.28]], 2, INK, { from: 1, belly: 0.05 }); pen.fill(TEAL, 0, 0.88, 1, 1); });
  const long = b.spot(0.2, 0.34, (pen) => { pen.fill(CREAM); shaded(pen, 0.3, 7, { teeth: 0.05 }); for (let i = 0; i < 9; i++) pen.brush([[-0.02, 0.3 + i * 0.085], [0.5, 0.31 + i * 0.085], [1.02, 0.3 + i * 0.085]], 9, PLUM, { from: 1, to: 1, shake: 0.06 }); wrinkles(pen, 0.53, 5, 2); wrinkles(pen, 0.93, 5, 2.2); });
  both((side) => {
    S.cloth(b.limb('arm', side, [[-0.28, 0.026, 0.038, 0.038], [-0.02, 0.05, 0.052, 0.052], [0.2, 0.056, 0.058, 0.058], [0.42, 0.05, 0.052, 0.052], [0.52, 0.037, 0.039, 0.039]]).surface, 18, 9, (s, t) => [s, t], { spot: puff }, { round: true, out: 0, thick: 0.004, lift: (s, t) => 0.003 * sin(s * 18 * PI) * t });
    S.tube(b.limb('arm', side, [[0.1, 0.03, 0.032, 0.032], [0.6, 0.029, 0.031, 0.031], [1, 0.029, 0.031, 0.032], [1.5, 0.029, 0.03, 0.03], [1.85, 0.028, 0.029, 0.028], [1.98, 0.024, 0.026, 0.025]]), 14, 17, { spot: long }, { mirrorPaint: side < 0 });
    b.hand(side, SKIN, SKIN2, 0.9, 0.92);
  });
  // A string of treasures round her neck: a shell, a red bead and a brass button.
  b.strap(torso, [[0.31, v(1.0)], [0.38, v(0.965)], [0.45, v(0.925)], [0.5, v(0.912)], [0.55, v(0.925)], [0.62, v(0.965)], [0.69, v(1.0)]], 0.004, { kind: 'leather', line: 0.5, spot: twig.spot }, { out: 0.017, thick: 0.003, steps: 16 });
  b.stud(torso, 0.5, v(0.9), [0.015, 0.018, 0.008], flat(b, '#e6b9a0', 'leather', 0.9, (pen) => { for (let i = 0; i < 5; i++) pen.brush([[0.5, 0], [0.1 + i * 0.2, 1]], 2); }), { out: 0.02 });
  b.stud(torso, 0.462, v(0.917), [0.009, 0.009, 0.008], flat(b, PLUM, 'leather', 0.8), { out: 0.02 });
  b.stud(torso, 0.538, v(0.917), [0.01, 0.01, 0.005], flat(b, '#c9a052', 'leather', 0.8), { out: 0.02 });

  // ---- hair and fur of an old rose, pale at the tips; nobody has got a comb through it this week
  const rose = hair(b, ROSE, ROSE2, '#dba7a0');
  const milk = hair(b, MILK, '#c9ae90');
  const pale = flat(b, '#fbf1da', 'hair', 0.7);
  const dusk = flat(b, '#54303a', 'hair', 0.8);
  both((side) => b.ear(side, { fur: ROSE, inside: '#e3a594', tuft: dusk, pale, tip: '#54303a', notch: false }));
  const tail = b.spot(0.22, 0.6, (pen) => { pen.fill(ROSE); for (let i = 0; i < 4; i++) { const y = 0.3 + i * 0.13; pen.shape([[-0.02, y], [0.3, y + 0.02], [0.55, y - 0.01], [0.8, y + 0.02], [1.02, y], [1.02, y + 0.05], [0.7, y + 0.04], [0.4, y + 0.06], [-0.02, y + 0.045]], ROSE2); } for (let i = 0; i < 12; i++) { const x = (i + 0.5) / 12; pen.brush([[x, 1.02], [x + 0.02, 0.92], [x - 0.01, 0.8 + 0.08 * pen.roll()]], 9, MILK, { from: 1, belly: 0.1 }); } strokesOfFur(pen, 44, 0.95); });
  b.tail({ spot: tail, kind: 'hair' }, (t) => lerp(0.02, 0.036, smooth(0, 0.6, t)), { look: milk, long: 0.1, wide: 0.026, count: 8 });
  b.scalp((az) => lerp(0.76, 0.1, smooth(36, 98, abs(az))), rose, 1.06);
  const lock = (path: V[], wide: number, more = {}, look: Look = rose) => b.lock(path, wide, look, more);
  // A fringe she cut herself, and not with a ruler.
  for (const [a, h, w, white] of [[-46, 0.4, 0.1, 0], [-29, 0.54, 0.1, 0], [-12, 0.5, 0.105, 0], [5, 0.56, 0.095, 0], [20, 0.49, 0.1, 1], [37, 0.52, 0.1, 0]] as const) lock([[a * 0.5 - 4, 0.99, 1.05], [a * 0.85 - 2, 0.88, 1.18], [a, 0.7, 1.2], [a + 5, h, 1.14]], w, { belly: 0.55 }, white ? milk : rose);
  const [left, right] = [b.swing('lockL'), b.swing('lockR')];
  for (const [s, bones] of [[1, right], [-1, left]] as const) {
    lock([[s * 32, 0.98, 1.05], [s * 58, 0.86, 1.17], [s * 66, 0.5, 1.2], [s * 62, 0.1, 1.22], [s * 50, -0.14, 1.2], [s * 46, -0.26, 1.34]], 0.1, { belly: 0.45, bones, steps: 12 });
    lock([[s * 40, 0.97, 1.05], [s * 72, 0.84, 1.16], [s * 84, 0.5, 1.22], [s * 84, 0.14, 1.3], [s * 80, 0.02, 1.52]], 0.1, { belly: 0.45, bones });
  }
  // The rest hangs down her back in waves, and each end turns up its own way.
  const fall = (from: number) => (t: number): Record<string, number> => { const k = Math.max(0, (t - from) / (1 - from)) * 3; return k <= 0 ? { head: 1 } : k < 1 ? { head: 1 - k, hair1: k } : k < 2 ? { hair1: 2 - k, hair2: k - 1 } : { hair2: 3 - k, hair3: k - 2 }; };
  for (const [a, l, w, out, white] of [[100, 0.12, 0.115, 0.05, 0], [122, 0.19, 0.12, 0.03, 0], [144, 0.24, 0.13, 0.04, 0], [166, 0.3, 0.13, 0.03, 0], [188, 0.27, 0.13, 0.05, 0], [210, 0.25, 0.13, 0.03, 1], [232, 0.2, 0.12, 0.045, 0], [256, 0.13, 0.115, 0.05, 0]] as const) {
    const r = (a * PI) / 180;
    const o: V = [sin(r), 0, -cos(r)];
    const [p0, p1, p2] = [b.hang([a, 0.99, 1.05]), b.hang([a, 0.82, 1.18]), b.hang([a, 0.46, 1.2])];
    const p3 = add(b.hang([a, 0.1, 1.12]), o, 0.008);
    const wave = 0.016 * (a % 4 ? 1 : -1);
    const side: V = [cos(r), 0, sin(r)];
    const p4 = add(add(add(p3, [0, -l * 0.55, 0]), o, 0.012), side, wave);
    const p5 = add(add(add(p3, [0, -l, 0]), o, 0.006 + out), side, -wave);
    S.lock([p0, p1, p2, p3, p4, p5], (t) => w * frame.head * (t < 0.55 ? lerp(0.6, 1, sin((t / 0.55) * PI / 2)) : cos(((t - 0.55) / 0.45) * PI / 2) ** 0.8), (): V => o, { ...(white ? milk : rose), shade: b.ball }, fall(0.45), { steps: 14, thick: 0.4 });
  }
  // One tuft is tied up at the side with a ribbon, and a twig and a leaf have stayed in since the morning.
  const knot = b.skull(-62, 0.9, 1.12);
  S.lump({ p: knot, w: { head: 1 } }, [0.016, 0.014, 0.016], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], flat(b, TEAL, 'cloth', 0.9));
  for (const [x, y, z, w] of [[0.07, 0.045, 0.01, 0.017], [0.08, -0.005, 0.025, 0.018], [0.065, -0.05, 0, 0.018], [0.045, 0.07, 0.02, 0.013], [0.06, -0.03, 0.045, 0.015]] as const) S.lock([knot, add(knot, [-x * 0.55, y * 0.5 + 0.02, z]), add(knot, [-x, y, z * 1.4])], (t) => w * (t < 0.45 ? lerp(0.5, 1, t / 0.45) : cos(((t - 0.45) / 0.55) * PI / 2) ** 0.8), () => [-1, 0.5, 0.1], rose, () => ({ head: 1 }), { steps: 7, thick: 0.6 });
  for (const [x, y] of [[-0.03, -0.055], [0.008, -0.065]] as const) S.lock([knot, add(knot, [x * 0.5 - 0.016, y * 0.5, -0.012]), add(knot, [x - 0.014, y, -0.012])], (t) => 0.008 * (0.7 + 0.5 * t), () => [-1, 0.1, -0.5], flat(b, TEAL, 'cloth', 0.8), () => ({ head: 1 }), { steps: 5, thick: 0.3 });
  const caught = b.skull(64, 0.8, 1.17);
  S.lock([add(caught, [-0.01, -0.02, 0.01]), add(caught, [0.03, 0.03, 0.016]), add(caught, [0.05, 0.075, 0.012])], (t) => 0.004 * (1.2 - t), () => [0.5, 0.2, -1], twig, () => ({ head: 1 }), { steps: 5, thick: 0.9 });
  S.lock([add(caught, [0.024, 0.02, 0.01]), add(caught, [0.05, 0.03, 0]), add(caught, [0.078, 0.022, -0.006])], (t) => 0.014 * sin(PI * (0.1 + 0.9 * t)), () => [0.5, 0.6, -1], leaf, () => ({ head: 1 }), { steps: 6, thick: 0.25 });

  held(b, 0.7, { wood: '#8a6240', cord: TEAL, straw: STRAW, band: PLUM, deep: HIDE });

  return {
    body: b,
    face: {
      skin: SKIN, deep: SKIN2, iris: '#4c9a94', irisDeep: '#1f5a5e', irisLight: '#a5dccb', brow: '#7c4650',
      eye: { out: 0.168, at: 0.396, wide: 0.19, tall: 0.15, tilt: 0.016, lash: 0.85 }, brows: { up: 0.118, thick: 10, slope: -0.006, long: 0.8 },
      mouth: { wide: 0.06, smile: 0.018, at: 0.145 }, nose: 0.75,
      marks: (pen) => { for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) pen.brush([[s * (0.19 + i * 0.024), 0.292], [s * (0.176 + i * 0.024), 0.262]], 5, '#dd7f63', { from: 0.5 }); for (const [x, y] of [[0.06, 0.3], [0.09, 0.283], [0.115, 0.305]] as const) pen.dot(s * x, y, 7, '#c98a5e'); } },
    },
    manner: { rest: [{ at: [0.05, 0.02, -0.17], elbow: [1, -0.2, 0.5], turn: -0.5, curl: 1.5 }, { at: [0.045, 0.005, -0.18], elbow: [1, -0.2, 0.5], turn: -0.5, curl: 1.5 }], lean: 0.7, pace: 1.3, lively: 1.35, feet: [-0.08, 0.16] },
  };
}

export function boy(detail: number): Person {
  const [SKIN, SKIN2] = ['#bd8459', '#804b36'];
  const [BRICK, CREAM, SEA, SEA2, SAND, SAND2, HIDE, DARK, WICKER, RED] = ['#a8503a', '#e6d9b8', '#4c6a72', '#2c434b', '#6a5b4e', '#463b33', '#74492f', '#35281f', '#a9814a', '#c8452f'];
  const [WHEAT, WHEAT2, BARK] = ['#d9b56c', '#9a6f35', '#5a3a26'];
  const k = 1.33 / 1.3;
  const frame = frameOf(1.33, {
    jaw: 1.14,
    tail: [[0, 0.735, 0.07], [-0.02, 0.73, 0.15], [-0.05, 0.69, 0.22], [-0.08, 0.68, 0.27], [-0.1, 0.72, 0.31], [-0.105, 0.78, 0.33], [-0.1, 0.84, 0.33]],
    earAt: { az: 46, h: 0.89, long: 0.46, wide: 0.17, lean: 0.55, turn: 0.5 },
    hair: [[0, 1.2, 0.1], [0, 1.14, 0.11], [0, 1.1, 0.11]],
  });
  const b = new Body(frame, detail);
  const { shape: S, torso } = b;
  b.head(SKIN, SKIN2);
  b.neck(SKIN, SKIN2);

  // ---- rolled trousers over long socks, canvas shoes
  const trouser = b.spot(0.42, 0.34, (pen) => { pen.fill(SAND); drape(pen, 5, { top: 0.1, bottom: 0.9, mm: 2.8, deep: SAND2 }); wrinkles(pen, 0.9, 6, 2.8); wrinkles(pen, 0.78, 5, 2.4); pen.seam([[0.25, 0], [0.25, 1]], 1.8); pen.shape([[0.42, 0.56], [0.6, 0.54], [0.62, 0.78], [0.44, 0.8]], SEA).stitches([[0.43, 0.57], [0.59, 0.555], [0.61, 0.77], [0.45, 0.785], [0.43, 0.57]], 1.5, 5, CREAM); });
  const turnUp = b.spot(0.42, 0.06, (pen) => { pen.fill('#85745f'); pen.seam([[0, 0.55], [0.5, 0.5], [1, 0.55]], 1.8); wrinkles(pen, 0.5, 5, 2); });
  const sock = b.spot(0.3, 0.3, (pen) => { pen.fill(SEA2); shaded(pen, 0.08, 9, { colour: INK, teeth: 0.1 }); pen.fill(CREAM, 0, 0.2, 1, 0.26).fill(CREAM, 0, 0.31, 1, 0.34); wrinkles(pen, 0.7, 5, 2.4); wrinkles(pen, 0.84, 6, 2.6); });
  const foot = b.spot(0.26, 0.26, (pen) => { pen.fill(BRICK); pen.fill(CREAM, 0, 0.78, 1, 1).brush([[0.1, 0.78], [0.5, 0.73], [0.9, 0.78]], 2.4); pen.shape([[0.44, 0.3], [0.56, 0.3], [0.55, 0.68], [0.45, 0.68]], DARK); for (let i = 0; i < 4; i++) pen.brush([[0.4, 0.36 + i * 0.085], [0.6, 0.38 + i * 0.085]], 4, CREAM, { from: 1, to: 1 }); pen.hatch([0.25, 0.2], [0.25, 0.7], [0.08, 0], 6, 1.8); });
  const cuff = b.spot(0.3, 0.05, (pen) => { pen.fill(BRICK); pen.stitches([[0, 0.3], [1, 0.3]], 1.4, 5, CREAM); });
  const sole = flat(b, CREAM, 'leather', 0.9);
  both((side) => {
    S.tube(b.limb('leg', side, [[-0.06, 0.062, 0.066, 0.074], [0.2, 0.065, 0.068, 0.07], [0.6, 0.062, 0.064, 0.064], [1, 0.057, 0.06, 0.056], [1.16, 0.056, 0.058, 0.058]]), 16, 13, { spot: trouser }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('leg', side, [[1.03, 0.059, 0.062, 0.06], [1.2, 0.061, 0.062, 0.063]]).surface, 16, 2, (s, t) => [s, t], { spot: turnUp }, { round: true, out: 0, thick: 0.007 });
    S.tube(b.limb('leg', side, [[0.95, 0.034, 0.038, 0.036], [1.3, 0.036, 0.035, 0.045], [1.7, 0.029, 0.031, 0.034], [2, 0.028, 0.034, 0.034]]), 14, 11, { spot: sock }, { mirrorPaint: side < 0 });
    S.cloth(b.limb('leg', side, [[1.74, 0.036, 0.039, 0.04], [1.9, 0.034, 0.041, 0.039], [2.2, 0.03, 0.042, 0.04]]).surface, 14, 4, (s, t) => [s, t], { spot: cuff, kind: 'leather' }, { round: true, out: 0, thick: 0.005, inside: false });
    b.foot(side, { spot: foot }, sole, { wide: 1.05, high: 1.1, thick: 0.018, heel: 0 });
  });

  // ---- a striped jersey, and a fishing vest that is all pockets
  const striped = (pen: Pen, from: number, to: number, count: number, mm: number) => { for (let i = 0; i < count; i++) { const y = lerp(from, to, i / (count - 1)); pen.brush([[-0.02, y], [0.25, y + 0.006], [0.5, y - 0.004], [0.75, y + 0.006], [1.02, y]], mm, BRICK, { from: 1, to: 1, shake: 0.05 }); } };
  const jersey = b.spot(0.66, 0.46, (pen) => { pen.fill(CREAM); striped(pen, 0.12, 0.95, 10, 16); shaded(pen, 0.04, 14, { teeth: 0.03 }); });
  S.tube(torso, 26, 16, { spot: jersey }, { out: 0.004, caps: 'end' });
  const roll = b.spot(0.26, 0.06, (pen) => { pen.fill(CREAM); for (let i = 0; i < 26; i++) pen.brush([[i / 26, 0.1], [i / 26, 0.9]], 1.3); });
  S.cloth((u, t, out = 0) => { const [x, f] = [sin(u * 2 * PI), -cos(u * 2 * PI)]; const r = lerp(0.039, 0.053, t) + out; return { p: [x * r, lerp(1.086, 1.04, t) + 0.008 * -f, 0.01 - f * r] as V, w: { neck: 0.6 - 0.5 * t, chest: 0.4 + 0.5 * t }, n: [x, 0.2, -f] as V }; }, 20, 3, (s, t) => [s, t], { spot: roll }, { round: true, out: 0, thick: 0.008 });
  const vest = b.spot(0.72, 0.42, (pen) => {
    pen.fill(SEA);
    for (const x of [0.012, 0.988]) pen.brush([[x, 0], [x, 1]], 16, SEA2, { from: 1, to: 1, shake: 0 });
    pen.seam([[0.04, 0], [0.04, 1]], 1.8).seam([[0.96, 0], [0.96, 1]], 1.8);
    pen.fill(SEA2, 0, 0.95, 1, 1).seam([[0, 0.95], [1, 0.95]], 1.8);
    pen.stitches([[0.3, 0.02], [0.3, 0.9]], 1.4, 5, CREAM).stitches([[0.7, 0.02], [0.7, 0.9]], 1.4, 5, CREAM);
    // On his back a big painted fish.
    fish(pen, 0.46, 0.3, 1, CREAM, 0.36, 0.64);
    for (const [x, y, a, c] of [[0.22, 0.2, 0.05, 0.12], [0.78, 0.2, -0.05, 0.12], [0.36, 0.84, 0.02, -0.16], [0.64, 0.84, -0.02, -0.16], [0.2, 0.86, 0.02, -0.14], [0.8, 0.86, -0.02, -0.14]] as const) fold(pen, [x, y], [x + a, y + c], 2.8);
    pen.hatch([0.06, 0.93], [0.28, 0.93], [0, -0.12], 7, 2).hatch([0.72, 0.93], [0.94, 0.93], [0, -0.12], 7, 2);
  });
  const coat = b.skirt([[1.04 * k, 0.05, 0.05, 0.05, 0.008], [1.012 * k, 0.083, 0.055, 0.06, 0.006], [0.985 * k, 0.106, 0.068, 0.072, 0.003], [0.94 * k, 0.113, 0.083, 0.078, 0], [0.86 * k, 0.113, 0.09, 0.078, 0], [0.78 * k, 0.116, 0.092, 0.082, 0], [0.68 * k, 0.124, 0.095, 0.096, 0], [0.6 * k, 0.13, 0.098, 0.104, 0]], 0.7);
  const onCoat = { ...coat, surface: (u: number, t: number, out?: number) => { const p = coat.surface(u, t, out); return { ...p, w: p.p[1] > 0.72 * k ? b.trunk(p.p[1]) : p.w }; } };
  S.cloth(onCoat.surface, 30, 13, (s, t) => [0.535 + 0.93 * s, 0.11 + 0.89 * t], { spot: vest }, { out: 0.005, thick: 0.007, lift: (_, t) => 0.006 * t });
  const pocket = b.spot(0.09, 0.09, (pen) => { pen.fill(SEA); pen.fill(SEA2, 0, 0, 1, 0.36).seam([[0, 0.36], [0.5, 0.42], [1, 0.36]], 2).stitches([[0.08, 0.5], [0.1, 0.92], [0.9, 0.92], [0.92, 0.5]], 1.4, 5, CREAM).hatch([0.1, 0.98], [0.9, 0.98], [0, -0.25], 6, 1.8); });
  const toggle = flat(b, '#c98d4c', 'leather', 0.9, (pen) => { pen.fill(RED, 0.4, 0, 0.6, 1); });
  both((side) => {
    for (const [d, y, w, h] of [[0.105, 0.64, 0.1, 0.17], [0.11, 0.35, 0.075, 0.12]] as const) {
      S.cloth(onCoat.surface, 4, 4, (s, t) => [0.5 - side * d + (s - 0.5) * w, y + t * h], { spot: pocket }, { out: 0.013, thick: 0.01, lift: (s, t) => 0.005 * sin(s * PI) * sin(t * PI) });
      b.stud(onCoat, 0.5 - side * d, y + h * 0.36, [0.011, 0.005, 0.005], toggle, { out: 0.029 });
    }
  });
  for (const y of [0.42, 0.56, 0.7]) b.stud(onCoat, 0.5, y, [0.026, 0.0065, 0.006], toggle, { out: 0.018, turn: 0.06 });

  // ---- sleeves pushed up a little, a cord at the wrist
  const sleeve = b.spot(0.24, 0.36, (pen) => { pen.fill(CREAM); striped(pen, 0.2, 0.96, 9, 16); shaded(pen, 0.14, 8, { teeth: 0.06 }); wrinkles(pen, 0.56, 6, 2.6); wrinkles(pen, 0.66, 5, 2.2); wrinkles(pen, 0.9, 6, 2.6); });
  const fore = flat(b, SKIN, 'skin');
  const cord = flat(b, RED, 'cloth', 0.7);
  both((side) => {
    S.tube(b.limb('arm', side, [[-0.3, 0.026, 0.036, 0.036], [-0.05, 0.038, 0.044, 0.044], [0.2, 0.041, 0.043, 0.043], [0.6, 0.037, 0.039, 0.039], [1, 0.036, 0.038, 0.039], [1.4, 0.037, 0.039, 0.037], [1.62, 0.031, 0.033, 0.032], [1.66, 0.024, 0.026, 0.025]]), 14, 18, { spot: sleeve }, { mirrorPaint: side < 0 });
    S.tube(b.limb('arm', side, [[1.45, 0.024, 0.027, 0.026], [2.02, 0.019, 0.022, 0.021]]), 12, 4, fore);
    if (side > 0) S.cloth(b.limb('arm', side, [[1.8, 0.022, 0.025, 0.024], [1.86, 0.022, 0.025, 0.024]]).surface, 12, 1, (s, t) => [s, t], cord, { round: true, out: 0, thick: 0.004, inside: false });
    b.hand(side, SKIN, SKIN2, 1.25, 0.94);
  });

  // ---- the creel: a basket for the fish he is sure to catch, on a strap, with a float
  const strap: Look = { kind: 'leather', spot: b.spot(0.03, 0.4, (pen) => { pen.fill(HIDE); pen.stitches([[0.5, 0], [0.5, 1]], 1.2, 6, CREAM); }) };
  b.strap(onCoat, [[0.33, 0.11], [0.38, 0.22], [0.47, 0.38], [0.57, 0.53], [0.66, 0.68], [0.72, 0.82]], 0.02, strap, { out: 0.024, thick: 0.004, steps: 20 });
  b.strap(onCoat, [[0.33, 0.11], [0.24, 0.1], [0.14, 0.13], [0.02, 0.3], [-0.1, 0.52], [-0.2, 0.7], [-0.26, 0.82]], 0.02, strap, { out: 0.016, thick: 0.004, steps: 20 });
  const wicker = b.spot(0.34, 0.15, (pen) => { pen.fill(WICKER); for (let j = 0; j < 9; j++) for (let i = 0; i < 20; i++) { const x = (i + (j % 2) / 2) / 20; pen.brush([[x, (j + 0.9) / 9], [x + 0.022, (j + 0.15) / 9], [x + 0.045, (j + 0.9) / 9]], 2, INK, { from: 0.6, to: 0.6 }); } pen.fill(HIDE, 0, 0, 1, 0.1); });
  const lid = b.spot(0.2, 0.05, (pen) => { pen.fill('#d2a862'); for (let i = 0; i < 16; i++) pen.brush([[i / 16, 0], [i / 16 + 0.02, 1]], 1.8); });
  const at = onCoat.surface(0.76, 0.93, 0.055);
  const [o, x]: V[] = [[-1, 0, 0.06], [-0.06, 0, -1]];
  const hang = { hips: 0.75, thighL: 0.25 };
  S.lump({ p: at.p, w: hang }, [0.085, 0.058, 0.05], [x, [0, 1, 0], [-o[0], 0, -o[2]]], { spot: wicker, kind: 'leather' }, { n: 3.2, nu: 16, nv: 8 });
  S.lump({ p: add(at.p, [0, 0.055, 0]), w: hang }, [0.09, 0.012, 0.055], [x, [0, 1, 0], [-o[0], 0, -o[2]]], { spot: lid, kind: 'leather' }, { n: 3.2, nu: 16 });
  // A cork float and two hooks' feathers swing beside it.
  const cork = flat(b, '#c99a62', 'leather', 0.9, (pen) => { for (let i = 0; i < 9; i++) pen.dot(pen.roll(), 0.1 + 0.8 * pen.roll(), 3); pen.fill(SEA2, 0, 0.38, 1, 0.6); });
  S.lock([add(at.p, [-0.058, 0.04, -0.03]), add(at.p, [-0.064, 0.005, -0.032]), add(at.p, [-0.064, -0.045, -0.034])], (t) => 0.0135 * sin(PI * (0.12 + 0.8 * t)) ** 0.5, () => [-1, 0, 0], cork, () => hang, { steps: 8, thick: 1, bow: 0 });

  // ---- hair bleached by sun and water, with a darker stripe here and there, that no cap would stay on
  const wheat = hair(b, WHEAT, WHEAT2, '#f0dba2');
  const bark = hair(b, '#8a5c30', BARK);
  const black = flat(b, '#3a2418', 'hair', 0.8);
  const pale = flat(b, '#f1e4c8', 'hair', 0.7);
  both((side) => b.ear(side, { fur: WHEAT, inside: '#cf9078', tuft: black, pale, tip: '#3a2418', notch: side > 0 }));
  const tail = b.spot(0.16, 0.42, (pen) => { pen.fill(WHEAT); for (let i = 0; i < 5; i++) { const y = 0.16 + i * 0.14; pen.shape([[-0.02, y], [0.25, y + 0.03], [0.5, y - 0.01], [0.75, y + 0.03], [1.02, y], [1.02, y + 0.055], [0.7, y + 0.075], [0.4, y + 0.05], [-0.02, y + 0.06]], BARK); } pen.fill('#3a2418', 0, 0.92, 1, 1); strokesOfFur(pen, 26, 0.9); });
  b.tail({ spot: tail, kind: 'hair' }, (t) => lerp(0.018, 0.025, smooth(0, 0.7, t)), { look: black, long: 0.1, wide: 0.02, count: 7 });
  b.scalp((az) => lerp(0.76, 0.22, smooth(46, 94, abs(az))), wheat, 1.05);
  const lock = (path: V[], wide: number, look: Look = wheat, more = {}) => b.lock(path, wide, look, more);
  // A fringe in spikes that go every way.
  for (const [a, h, out, w, dark] of [[-50, 0.42, 1.24, 0.09, 0], [-35, 0.52, 1.24, 0.09, 1], [-19, 0.47, 1.18, 0.09, 0], [-4, 0.56, 1.26, 0.075, 0], [10, 0.5, 1.2, 0.085, 0], [27, 0.55, 1.28, 0.085, 1], [43, 0.43, 1.24, 0.09, 0]] as const) lock([[a * 0.4 + 10, 0.96, 1.05], [a * 0.8 + 3, 0.92, 1.22], [a, 0.72, 1.27], [a * 1.1 - 6, h, out]], w, dark ? bark : wheat, { belly: 0.4, ...(abs(a) > 40 ? { bones: b.swing(a < 0 ? 'lockL' : 'lockR') } : {}) });
  for (const [a, h, w, out] of [[66, 0.3, 0.085, 1.34], [84, 0.2, 0.1, 1.4], [106, 0.16, 0.11, 1.34], [130, 0.06, 0.12, 1.36], [154, 0.1, 0.12, 1.3], [178, 0.02, 0.12, 1.38], [202, 0.09, 0.12, 1.3], [226, 0.06, 0.12, 1.37], [252, 0.17, 0.11, 1.33], [275, 0.19, 0.1, 1.41], [294, 0.3, 0.085, 1.33]] as const) lock([[a, 0.99, 1.05], [a, 0.85, 1.16], [a, 0.55, 1.17], [a + 4, h + 0.16, 1.1], [a + 9, h, out]], w, wheat, { belly: 0.45 });
  // Tufts that stand up on the crown and off behind, like grass on a roof.
  for (const [a, h, out, w, dark] of [[150, 0.8, 1.62, 0.1, 0], [185, 0.66, 1.58, 0.11, 1], [218, 0.8, 1.6, 0.1, 0], [118, 0.66, 1.5, 0.09, 0], [245, 0.64, 1.52, 0.09, 0], [168, 0.46, 1.5, 0.1, 0], [204, 0.44, 1.5, 0.1, 0]] as const) lock([[a, min(0.97, h + 0.3), 1.02], [a, h + 0.16, 1.26], [a, h, out]], w, dark ? bark : wheat, { belly: 0.35, root: 0.8, steps: 7 });
  const crown = b.skull(0, 1, 1);
  for (const [x, y, z, w] of [[0.012, 0.085, 0.02, 0.016], [-0.03, 0.07, 0.03, 0.017], [0.045, 0.055, 0.03, 0.016], [-0.008, 0.06, -0.035, 0.014]] as const) S.lock([add(crown, [x * 0.3, -0.02, z * 0.4]), add(crown, [x * 0.6, y * 0.55, z * 0.6]), add(crown, [x * 1.5, y, z * 1.7])], (t) => w * (t < 0.3 ? 1 : cos(((t - 0.3) / 0.7) * PI / 2)), () => [0, 0.1, -1], { ...wheat, shade: b.ball }, () => ({ head: 1 }), { steps: 6, thick: 0.7 });

  held(b, 0.7, { wood: '#a5793f', cord: RED, straw: WICKER, band: SEA, deep: HIDE });

  return {
    body: b,
    face: {
      skin: SKIN, deep: SKIN2, iris: '#5b8fae', irisDeep: '#25485f', irisLight: '#b5dbe2', brow: '#6a4426',
      eye: { out: 0.168, at: 0.4, wide: 0.182, tall: 0.132, tilt: 0.022, lash: 0.66 }, brows: { up: 0.1, thick: 15, slope: 0.024, long: 0.85 },
      mouth: { wide: 0.075, smile: 0.02, at: 0.142 }, nose: 0.9,
      // A plaster on his nose: he was on a roof again.
      marks: (pen) => { pen.shape([[0.058, 0.318], [0.05, 0.352], [-0.05, 0.33], [-0.044, 0.296]], CREAM).seam([[0.058, 0.318], [0.05, 0.352], [-0.05, 0.33], [-0.044, 0.296], [0.058, 0.318]], 5); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) pen.brush([[s * (0.2 + i * 0.026), 0.288], [s * (0.186 + i * 0.026), 0.258]], 5, '#a8543c', { from: 0.5 }); },
    },
    manner: { rest: [{ at: [0.155, 0.1, 0.0], elbow: [1, 0, 0.6], turn: -0.5, curl: 1.4 }, { at: [0.165, 0.11, 0.0], elbow: [1, 0, 0.6], turn: -0.5, curl: 1.4 }], lean: -0.6, pace: 1.35, lively: 1.5, feet: [0.26, 0.3] },
  };
}
