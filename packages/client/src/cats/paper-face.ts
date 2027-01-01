/**
 * Faces and ears of the paper people. A head is drawn 100 high from chin to crown, chin at 0 0. In `q` (three-quarter)
 * and `side` it looks to the right; the other side is the same drawing in a mirror, lit from the same place.
 */
import { INK, Pen, clamp, dim, lerp, mix, oval, trace, type P, type Path } from './paper-pen';

export type Side = 'front' | 'q' | 'side' | 'back';
export const EYES = ['open', 'half', 'shut', 'glad'] as const;
export const MOUTHS = ['rest', 'little', 'open', 'wide', 'round', 'teeth'] as const;
export type EyeSet = (typeof EYES)[number];
export type MouthSet = (typeof MOUTHS)[number];

export interface Face {
  age: 'child' | 'adult';
  man?: boolean;
  skin: string; blush: string; lip: string;
  /** Dark rim, middle and the light at the bottom of the eye. */
  iris: [string, string, string];
  brow: string;
  /** How big the eyes are, across and up. */
  eye: [number, number];
  /** Height of the middle of the eyes. */
  at: number;
  freckles?: boolean;
  /** How far the upper lids are up when the eyes are open; 1 if not said. */
  lids?: number;
  /** Colour of a short beard. */
  beard?: string;
  fur: string; furDark: string; inner: string;
}


export function outlineOf(f: Face, side: Side): P[] {
  const child = f.age === 'child';
  if (side === 'back') return trace('0 100, 20 97, 33 84, 37 64, 36 46, 30 27, 17 17, 0 14, -17 17, -30 27, -36 46, -37 64, -33 84, -20 97', true);
  if (side === 'front') {
    const half = child ? '38 64, 39.5 46, 37 30, 28 13, 13 2.5, 4 -0.3' : f.man ? '36 64, 36.5 47, 34.5 31, 29.5 15, 14 2.5, 5 -0.3' : '36 64, 36.5 48, 34 32, 25.5 15, 10.5 2.5, 3 -0.3';
    const other = half.split(', ').reverse().map((s) => `-${s}`).join(', ');
    return trace(`0 100, 20 97, 33 84, ${half}, ${other}, -33 84, -20 97`, true);
  }
  if (side === 'q') {
    return trace(child
      ? '8 100, 26 94, 34 78, 34.5 62, 32 50, 33.5 38, 31 24, 25 9, 17 0.5, 9 0, -6 7, -20 20, -27 36, -40 48, -43 70, -30 92, -10 100'
      : f.man ? '8 100, 25 94, 33 78, 33.5 62, 30.5 50, 32.5 39, 29.5 24, 26 8, 19 0, 10 -0.3, -8 8, -21 20, -26 38, -40 48, -43 70, -30 92, -10 100'
        : '8 100, 25 94, 33 78, 33.5 62, 30.5 50, 32.5 39, 29 24, 23.5 8, 17 0.2, 11 -0.3, -5 7, -18.5 20, -25 38, -40 48, -43 70, -30 92, -10 100', true);
  }
  return trace(child
    ? '-4 100, 20 95, 33 80, 36 64, 34.5 53, 33 46, 35.5 38, 40.5 31!, 38.5 27, 34.5 25!, 36.5 21, 35.5 18, 33.5 16.5!, 35 13.5, 33 9.5, 33 5, 28 -0.5, 20 1, 4 9, -8 20, -14 34, -40 44, -46 66, -34 92'
    : f.man ? '-4 100, 20 95, 32.5 80, 36 64, 35.5 54, 33 47.5, 37.5 38, 43 29!, 40 25.5, 35.5 24.5!, 37.5 20.5, 37 18, 34.5 16.5!, 36.5 13, 34.5 9, 36 4, 30 -1, 20 0.5, 4 9, -8 20, -14 34, -40 44, -46 66, -34 92'
      : '-4 100, 20 95, 32.5 80, 35.5 64, 34.5 54, 32 47, 36 37.5, 41.5 29.5!, 38.5 25.5, 34.5 24.5!, 37 20.5, 36.5 18, 33.8 16.3!, 35.8 13, 33 9, 33 4, 28 -1, 20 0.5, 5 9, -7 20, -13 34, -40 44, -46 66, -34 92', true);
}

/** Where things are on a face: the middle of each eye with how wide it looks, the mouth and the nose. */
function places(f: Face, side: Side) {
  const apart = f.age === 'child' ? 18.8 : f.man ? 16.8 : 17.2;
  const low = f.age === 'child' ? 14.5 : 14.2;
  if (side === 'q') return { near: [1.5, 1] as P, far: [25.2, 0.66] as P, mouth: [18, low, 0.78] as const, nose: [23.5, 27] as P };
  return { near: [-apart, 1] as P, far: [apart, 1] as P, mouth: [0, low, 1] as const, nose: [0, 27] as P };
}

/** The skin, the nose, a little colour on the cheeks, and the shadow that the hair above throws. */
export function drawFace(p: Pen, f: Face, side: Side, hair: readonly Path[] = []): void {
  const shade = mix(dim(f.skin, 0.62), f.blush, 0.22);
  const { near, far, nose, mouth } = places(f, side);
  p.form(outlineOf(f, side), f.skin, { line: 0.3, shade: side === 'side' ? 0 : 1.1, dark: shade }, () => {
    if (side === 'back') return;
    if (side === 'side') p.fill('-50 50, -14 46!, -4 30, 6 17, 20 8, 31 5!, 30 -6, -60 -6', shade);
    p.at(1.2, -5, 0, 1, 1, () => { for (const h of hair) p.fill(h, shade); });
    const blush = (x: number, w: number) => { p.fill(oval(x, f.at - 13, 7.5 * w, 3.6), f.blush, 0.3); for (const d of [-2.6, 0, 2.6]) p.ink([[x + (d - 1) * w, f.at - 14.8], [x + (d + 1) * w, f.at - 11.4]], 0.16, { ink: dim(f.blush, 0.7), alpha: f.age === 'child' ? 0.7 : 0.45 }); };
    if (side === 'side') blush(20, 0.8);
    else { blush(near[0] - (side === 'q' ? 1 : 5), 1); blush(far[0] + (side === 'q' ? 1 : 5), side === 'q' ? 0.55 : 1); }
    if (f.freckles) {
      const dots: P[] = side === 'side' ? [[30, 31], [26, 29], [33, 27], [23, 33]] : side === 'q' ? [[11, 30], [15, 27.5], [18, 31], [28, 29], [30, 31.5]] : [[-13, 30], [-9, 27.5], [-6, 31], [13, 30], [9, 27.5], [6, 31]];
      for (const [x, y] of dots) p.fill(oval(x, y, 0.85), dim(f.blush, 0.8), 0.75);
    }
  });
  if (f.beard) {
    const b = f.beard;
    const ring = { front: '-37 46!, -35 30, -30 12, -14 -3, 0 -5, 14 -3, 30 12, 35 30, 37 46!, 32.5 36, 27 22!, 22 17, 14 17.5!, 11 21.5, 5 22.6, 0 21.4, -5 22.6, -11 21.5, -14 17.5!, -22 17, -27 22!, -32.5 36', q: '-27 46!, -25 28, -20 14, -6 2, 10 -5, 20 -4, 28 8, 30.5 20!, 28 18!, 27 21.5, 22 22.8, 18 21.5, 13 22.4, 9 20, 7.5 16.5!, 0 16, -8 20!, -16 30', side: '-15 46!, -12 30, -6 18, 4 6, 20 -3, 32 -4, 38 4, 36.5 10, 36 14!, 30 14.6!, 30 18!, 37 20.6!, 36.6 23.6!, 30 23, 24 19!, 16 17, 6 21!, -4 32', back: '' }[side];
    if (ring) p.within(outlineOf(f, side), () => {
      p.fill(ring, b);
      // Skin round the mouth.
      if (side === 'front') p.fill('-9 17!, 0 18.6, 9 17!, 9.4 12, 5 9.4, 0 9, -5 9.4, -9.4 12', mix(f.skin, b, 0.12));
      if (side === 'q') p.fill('10.6 17!, 18 18.6, 25.4 17!, 25.4 12, 22 9.4, 18 9, 14 9.4, 10.8 12', mix(f.skin, b, 0.12));
      for (const [x, y] of side === 'front' ? [[-26, 15], [-20, 8], [-9, 3], [9, 3], [20, 8], [26, 15]] : side === 'q' ? [[-15, 18], [-8, 10], [2, 4], [12, 2], [23, 6]] : [[0, 18], [8, 10], [17, 5], [26, 4]]) p.ink([[x, y + 3], [x + 0.6, y], [x, y - 2.6]], 0.26, { ink: dim(b, 1.1) });
    });
  }
  const line = { ink: dim(mix(f.skin, INK, 0.55), 0.5) };
  if (side === 'front') {
    p.fill(`${nose[0] + 0.6} ${nose[1] + 9}!, ${nose[0] + 3.8} ${nose[1] + 0.8}!, ${nose[0] + 0.3} ${nose[1] - 1.2}!`, shade);
    p.ink(`${nose[0] - 1.8} ${nose[1] - 0.6}, ${nose[0] + 0.4} ${nose[1] - 1.4}, ${nose[0] + 2.4} ${nose[1] - 0.4}`, f.man ? 0.34 : 0.26);
    if (f.man) p.ink(`3.6 ${nose[1] + 16}, 2.6 ${nose[1] + 9}, 4.2 ${nose[1] + 2}`, 0.2, line);
  } else if (side === 'q') {
    p.fill(`${nose[0] - 4} ${nose[1] + 1}!, ${nose[0] + 2.8} ${nose[1] - 1}!, ${nose[0] - 1} ${nose[1] - 2.2}!`, shade);
    p.ink(`${nose[0] + 0.5} ${nose[1] + 12}, ${nose[0] + 1} ${nose[1] + 7}, ${nose[0] + 3.8} ${nose[1] + 0.8}, ${nose[0] + 2.2} ${nose[1] - 1.1}, ${nose[0] - 0.8} ${nose[1] - 1.4}`, f.man ? 0.34 : 0.27, { from: 0 });
  } else if (side === 'side') p.ink('35.5 27.2, 36.8 28.6, 36.2 30.6', 0.24);
  // The hollow under the lower lip.
  if (side !== 'back') {
    const x = side === 'side' ? 31 : mouth[0];
    p.ink(`${x - 2.6 * mouth[2]} ${mouth[1] - 5.6}, ${x} ${mouth[1] - 6.2}, ${x + 2.4 * mouth[2]} ${mouth[1] - 5.6}`, 0.26, { ink: shade });
  }
}

/** One eye with its outer corner to the right, in a box about 20 wide. */
function oneEye(p: Pen, f: Face, set: EyeSet, look = 0): void {
  const [ew, eh] = f.eye;
  const open = { open: f.lids ?? 1, half: 0.5, shut: 0, glad: 0 }[set];
  const lash = f.man ? 0.72 : 1;
  p.at(0, 0, 0, ew, eh, () => {
    if (!open) {
      if (set === 'glad') {
        p.fill('-10 -2!, -5 3.2, 0.5 4.8, 6 3, 11.5 -2.4!, 6 0.4, 0.5 1.9, -5 0.6', INK);
        if (!f.man) p.fill('8 1!, 14 0!, 10.5 -1.6!', INK);
        return;
      }
      p.fill('-9.5 -1.6!, -4 -4.8, 1.5 -5.6, 7 -4, 12.5 0!, 7.5 -2.2, 1.5 -3.6, -4 -3', INK);
      if (!f.man) { p.fill('4 -4.6!, 7.4 -8!, 7.6 -3.6!', INK); p.fill('8 -3.2!, 12.6 -5.2!, 10.6 -1.4!', INK); }
      p.ink('-6 2, 0 3.2, 7 2.4', 0.16, { ink: dim(mix(f.skin, INK, 0.5), 0.4) });
      return;
    }
    const lid = (x: number, y: number): P => [x, lerp(-3.6 - 0.02 * (x - 1) * (x - 1) * -1, y, open)];
    const path = (...at: P[]) => at.map(([x, y]) => lid(x, y));
    const smoothed = (at: P[]) => trace(at.map(([x, y]) => `${x} ${y}`).join(', '), false);
    const top = smoothed(path([-9, -1.2], [-6, 3.4], [-0.5, 6], [5.5, 5], [10, 0.6]));
    const bottom = trace('10 0.6, 8 -4.4, 2 -6.4, -4.5 -5, -9 -1.2');
    const white: P[] = [...top, ...bottom];
    p.fill(white, '#fdf6ec');
    p.within(white, () => {
      const x = 0.4 + look;
      const wide = 6.1 / ew * clamp(ew, 0.8, 1.05);
      p.fill(oval(x, -0.2, wide, 7), f.iris[0]);
      p.fill(oval(x, -0.9, wide - 1, 5.9), f.iris[1]);
      p.within(oval(x, -0.9, wide - 1, 5.9), () => {
        p.fill(oval(x, -7.4, wide + 1.5, 5.4), f.iris[2]);
        p.fill(oval(x, 7.6, wide + 2, 5.6), f.iris[0], 0.85);
      });
      p.fill(oval(x, -0.2, 1.75, 3.9), mix(f.iris[0], '#120a10', 0.75));
      // The lid's shadow lies over white and iris alike.
      p.at(0, -2.3, 0, 1, 1, () => p.fill([...top, [12, 12], [-12, 12]], '#4a3550', 0.36));
      p.fill(oval(x - 2.4, 2.1, 1.8, 2), '#ffffff');
      p.fill(oval(x + 2.3, -3.3, 1, 1.1), '#ffffff', 0.9);
    });
    const outer = smoothed(path([-10, -2.2], [-7.4, 3.6], [-0.8, 6 + 2.1 * lash], [6, 5.2 + 2 * lash], [11, 1.8]));
    p.fill([...outer, [13.6 * (f.man ? 0.92 : 1), lerp(-1, 2.6, open)], [10.6, lerp(-2.6, -0.8, open)], ...[...top].reverse()], INK);
    if (!f.man) { p.fill(path([10.2, 3], [14.6, 5.6], [11.6, 1]), INK); p.fill(path([7.2, 5.6], [11.8, 9], [9.6, 3.6]), INK); }
    p.ink('10.4 0, 8.4 -4.6, 3 -6.7, -2.5 -6', 0.24, { from: 0.6, to: 0 });
    p.ink(path([-5.5, 8.4], [0, 10.4], [6.5, 9.4], [10, 7]), 0.2, { ink: dim(mix(f.skin, INK, 0.6), 0.3) });
  });
}

export function drawEyes(p: Pen, f: Face, side: Side, set: EyeSet): void {
  if (side === 'back') return;
  if (side === 'side') {
    const [ew, eh] = f.eye;
    p.at(24.5, f.at, 0, ew * 0.95, eh, () => {
      if (set === 'shut') return void p.fill('6.4 -3.2!, 0 -5, -8.5 0.4!, -1 -3.2', INK);
      if (set === 'glad') return void p.fill('6.4 -2.4!, 1 3.4, -8.5 -1.4!, 0 1', INK);
      const k = set === 'half' ? 0.45 : f.lids ?? 1;
      const y = (n: number) => lerp(-3.4, n, k);
      const white = `5.4 ${y(4.6)}!, 0 ${y(4.4)}, -6 ${y(0.4)}!, -1 -4.8, 4 -6!, 5.8 -1`;
      p.fill(white, '#fdf6ec');
      p.within(white, () => {
        p.fill(oval(3.4, -0.2, 3.2, 6.6), f.iris[0]);
        p.fill(oval(3.7, -0.9, 2.5, 5.4), f.iris[1]);
        p.within(oval(3.7, -0.9, 2.5, 5.4), () => p.fill(oval(3.6, -7, 4, 5), f.iris[2]));
        p.fill(oval(4.3, -0.2, 0.95, 3.6), '#1c1016');
        p.at(0, -2, 0, 1, 1, () => p.fill(`8 ${y(4.6)}!, 0 ${y(4.4)}, -7 ${y(0.4)}!, -7 14!, 8 14!`, '#4a3550', 0.34));
        p.fill(oval(2.6, 2, 1, 1.6), '#ffffff');
      });
      p.fill(`6.8 ${y(5.6)}!, 2 ${y(6.8)}, -5 ${y(3.2)}, -9.4 ${y(0.2)}!, -5 ${y(1)}, 0 ${y(4.4)}, 5.4 ${y(4.4)}!`, INK);
      if (!f.man) p.fill(`-5 ${y(3.6)}!, -10 ${y(4.4)}!, -6.6 ${y(1.4)}!`, INK);
      p.ink('4.4 -6.2, 0 -5.4, -3.6 -3.2', 0.22);
      p.ink(`5.6 ${y(8.4)}, 0 ${y(8.4)}, -6 ${y(5)}`, 0.18, { ink: dim(mix(f.skin, INK, 0.6), 0.3) });
    });
    return;
  }
  const { near, far } = places(f, side);
  p.at(near[0], f.at, side === 'q' ? 0 : 2, -near[1], 1, () => oneEye(p, f, set, side === 'q' ? -1.6 : 0));
  p.at(far[0], f.at, side === 'q' ? 0 : -2, far[1], 1, () => oneEye(p, f, set, side === 'q' ? 1 : 0));
}

export function drawBrows(p: Pen, f: Face, side: Side): void {
  if (side === 'back') return;
  const up = f.at + 13.5 * f.eye[1] + (f.age === 'child' ? 1.5 : 0);
  const one = f.man ? '-8 -0.6!, -1 2.8, 7 4.2, 13.4 1!, 7 2, -1 0.2, -7.4 -3.2!' : '-7.6 0.2!, 0 3.4, 6 3.6, 12 0.4!, 6 2.2, 0 1.6, -7.4 -1.6!';
  if (side === 'side') return p.at(25, up - 1, 0, -0.72, 1, () => p.fill(one, f.brow));
  const { near, far } = places(f, side);
  p.at(near[0], up, 0, -near[1], 1, () => p.fill(one, f.brow));
  p.at(far[0], up, 0, far[1], 1, () => p.fill(one, f.brow));
}

export function drawMouth(p: Pen, f: Face, side: Side, set: MouthSet): void {
  if (side === 'back') return;
  const dark = '#6d2430';
  const tongue = '#d9747a';
  if (side === 'side') {
    const open = { rest: 0, little: 2.5, open: 5.5, wide: 8, round: 4, teeth: 3 }[set];
    if (!open) { p.ink('34 16.4, 30.5 16.2, 26.6 17.6', 0.3, { from: 0.8, to: 0 }); return; }
    const shape = `36.6 17.4!, 30 17, 25.6 18!, 28 ${16.6 - open * 0.7}, 35 ${16 - open}!`;
    p.form(shape, dark, { line: 0.28 }, () => { p.fill(oval(33, 14.4 - open, 5, 3.4), tongue); if (set !== 'round') p.fill('38 18.4!, 27 18.4!, 28 16.4!, 37 16!', '#fffaf0'); });
    // The chin goes down with it, so the skin in front of the hole is put back.
    return;
  }
  const { mouth: [x, y, k] } = places(f, side);
  p.at(x, y, 0, k * (f.man ? 1.18 : 1), 1, () => {
    if (set === 'rest') {
      p.ink('-7 1.1, -3.4 -0.4, 0 0.1, 3.4 -0.4, 7 1.1', f.man ? 0.34 : 0.3, { from: 0.35, to: 0.35 });
      p.fill('-3.4 -2.4, 0 -3, 3.4 -2.4, 0 -3.8', dim(f.lip, 0.35), f.man ? 0.35 : 0.6);
      return;
    }
    const shape = {
      little: '-5 0.9!, 0 1.5, 5 0.9!, 2.8 -2.3, 0 -3, -2.8 -2.3',
      open: '-6.6 1.5!, 0 2.1, 6.6 1.5!, 4.4 -4, 0 -6, -4.4 -4',
      wide: '-8.6 2.4!, 0 2.6, 8.6 2.4!, 6 -5, 0 -8, -6 -5',
      round: '0 2, 3.4 0.6, 3.7 -2.4, 0 -5, -3.7 -2.4, -3.4 0.6',
      teeth: '-8 1.7!, 0 1.3, 8 1.7!, 5 -2.5, 0 -3.4, -5 -2.5',
    }[set];
    p.form(shape, dark, { line: 0.28 }, () => {
      const low = { little: -4.4, open: -7.4, wide: -9.6, round: -7, teeth: -6 }[set];
      p.fill(oval(0, low, 5.4, 4), tongue);
      if (set === 'teeth') p.fill('-9 3!, 9 3!, 6.6 -1!, -6.6 -1!', '#fffaf0');
      else if (set !== 'round' && set !== 'little') {
        p.fill('-9 4!, 9 4!, 6 0.4!, 0 0, -6 0.4!', '#fffaf0');
        // A cat's corner teeth.
        for (const s of [-1, 1]) p.fill(`${s * 5.6} 1.4!, ${s * 2.9} 0.6!, ${s * 4.1} -1.9!`, '#fffaf0');
      }
    });
  });
}

/** One tall ear, its foot at 0 0 and its tip up and to the right. `open`: how much of the inside is seen, 1 all, 0 none. */
function oneEar(p: Pen, f: Face, open: number): void {
  p.form('-13 -6!, -12.5 9, -6 25, 7.5 41!, 7 42, 13 26, 14 9, 11 -7!', f.fur, { line: 0.42, shade: open ? 0 : 1 }, () => {
    p.fill('-8 25!, 9 46!, 18 22!, 11.5 27!, 8.5 23!, 4.5 29!, 0.5 23!', f.furDark);
  });
  // The tuft at the tip.
  p.fill('3.5 36!, 9.5 53!, 9.3 45, 14.5 49!, 10.5 35!', INK);
  p.fill('5 36.5!, 9.2 48.5!, 9.1 42, 12 45!, 9.6 35.5!', f.furDark);
  if (open > 0) {
    const w = open;
    p.at(1 + (1 - w) * 6, 0, 0, w, 1, () => p.form('-8.5 -8!, -8 8, -2.5 21, 5.5 32!, 9 19, 9.4 6, 7.5 -8!', f.inner, { line: 0.2, shade: 0.9 }, () => {
      const wool = mix(f.fur, '#fff4e0', 0.72);
      p.form('-12 -9!, -9.6 9!, -6.5 7!, -4.4 19!, -2.8 8!, 1.2 15!, 0.8 3!, 4.4 7!, 3 -9!', wool, { line: 0.2 });
    }));
  }
}

/** Where the ears' feet are, for the parts that carry them. `n`: 0 is the one on the left of the picture. */
export const earFoot = (side: Side, n: 0 | 1): P => ({ front: [[-26, 90], [26, 90]], back: [[-26, 92], [26, 92]], q: [[-20, 94], [21, 93]], side: [[-10, 99], [3, 99]] } as Record<Side, [P, P]>)[side][n];
export function drawEar(p: Pen, f: Face, side: Side, n: 0 | 1): void {
  const [x, y] = earFoot(side, n);
  const big = f.age === 'child' ? 1.06 : 0.98;
  const way = {
    front: [[14, -1, 1], [-14, 1, 1]], back: [[14, -1, 0], [-14, 1, 0]],
    q: [[12, -0.98, 0.8], [-20, 0.72, 0.7]], side: [[6, -0.85, 0.34], [-8, 0.8, 0.5]],
  }[side][n];
  p.at(x, y, way[0], way[1] * big, big, () => oneEar(p, f, way[2]));
}
