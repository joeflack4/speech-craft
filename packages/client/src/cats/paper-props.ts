/** What the paper people hold, and the drawing of somebody curled up asleep. */
import { INK, Pen, band, dim, mix, oval, trace, type P, type Path } from './paper-pen';
import { braid, toggle, type Shoe } from './paper-cloth';
import type { Piece, PropKind } from './paper-body';

const WOOD = '#b27b45';
const REED = '#d8b25a';
const CREAM = '#f1e6cd';

/** Each goes down from 0 0, but the basket, which stands round it. */
const PROPS: Record<PropKind, (p: Pen) => void> = {
  basket(p) {
    // Reeds and a loaf look out of the top.
    for (const [x, turn, c] of [[-7, 16, '#8a9a52'], [-4, 5, '#a8b566'], [-9, 26, '#a8b566']] as const) p.at(x, 6, turn, 1, 1, () => { p.ink('0 0, 0.4 8, 0 15', 1, { ink: dim(c), from: 1, to: 0.6 }); p.form('0 11!, 1.7 14, 1.5 18.5, 0 21!, -1.5 18.5, -1.7 14', '#8a5532', { line: 0.3, shade: 0.5 }); });
    for (const [x, y, r, c] of [[1.5, 9.4, 4.4, '#c9503a'], [8.6, 8.8, 4.2, '#d98a3a'], [4.6, 11.6, 4, '#b5452f']] as const) p.form(oval(x, y, r, r * 0.94), c, { line: 0.36, shade: 1 }, () => { p.fill(oval(x - 1.4, y + 1.5, 1, 0.8, 30), '#f6d9a8', 0.8); p.ink([[x, y + r + 1], [x + 0.3, y + r - 1]], 0.5); });
    p.form('-17 8!, 0 6.4, 17 8!, 14.6 -6, 12.6 -9.6!, 0 -11, -12.6 -9.6!, -14.6 -6', REED, { line: 0.46, shade: 2, dark: dim(REED, 0.9) }, () => {
      for (let r = 0; r < 5; r++) for (let x = -18; x < 18; x += 5) {
        const y = 4.4 - r * 3.3;
        const o = r % 2 ? 2.5 : 0;
        p.form(`${x + o - 2.3} ${y + 1.2}, ${x + o} ${y + 1.8}, ${x + o + 2.3} ${y + 1.2}, ${x + o + 2.3} ${y - 1.2}, ${x + o} ${y - 1.8}, ${x + o - 2.3} ${y - 1.2}`, mix(REED, '#fff0c4', r % 2 ? 0.05 : 0.22), { line: 0.2, shade: 0.5, ink: mix(dim(REED), INK, 0.35) });
      }
      p.fill('-20 1.6!, 20 1.6!, 20 0!, -20 0!', '#a63f30', 0.85);
    });
    p.form(band('-17.6 8, 0 6.4, 17.6 8', 2.8), mix(REED, '#8a5532', 0.35), { line: 0.4, shade: 0.7 }, () => { for (let x = -18; x < 18; x += 2.6) p.ink([[x, 5], [x + 2, 10]], 0.26); });
  },
  fish(p) {
    p.form('0 0!, 4.2 -4, 6 -11, 5.4 -20, 3 -29, 1.8 -34, 5.8 -42!, 0.4 -39.6!, -5.4 -42.4!, -1.8 -34, -3.2 -29, -5.6 -20, -6 -11, -4 -4', '#7fa6a8', { line: 0.46, shade: 1.6 }, () => {
      p.fill('-9 2!, -1.2 -3, -1.8 -18, -1 -34, -9 -44!', '#e6e2cc', 0.9);
      for (const y of [-12, -16.5, -21, -25.5]) for (const x of [-0.5, 2.8]) p.ink(`${x - 1.4} ${y}, ${x} ${y - 1.8}, ${x + 1.4} ${y}`, 0.24, { ink: '#3f5f66' });
      for (const [x, y] of [[3.6, -10], [3.8, -15], [3.4, -20], [2.4, -25]]) p.fill(oval(x, y, 0.8), '#b5452f');
      p.ink('-5.4 -7.6, 0 -9, 5.4 -7.4', 0.36);
    });
    p.form('5.4 -13!, 9.6 -18, 5.2 -20.4!', '#5f8488', { line: 0.36, shade: 0.5 });
    p.fill(oval(1.9, -4.6, 1.3), '#f6efdc');
    p.fill(oval(1.9, -4.6, 0.7), INK);
  },
  flute(p) {
    p.form('-1.2 2!, 1.2 2!, 1.3 -40!, -1.3 -40!', WOOD, { line: 0.4, shade: 0.7 }, () => {
      for (const [y, c] of [[0, '#a63f30'], [-8, '#3c8d8a'], [-37, '#a63f30']] as const) p.fill([[-3, y], [3, y], [3, y - 1.6], [-3, y - 1.6]], c);
      p.fill(oval(0, -3.6, 0.55, 0.8), INK);
      for (let y = -14; y > -35; y -= 3.6) p.fill(oval(0, y, 0.5), INK);
    });
  },
  broom(p) {
    p.form('-1 0, 0 0.8, 1 0, 1.2 -100!, -1.2 -100!', WOOD, { line: 0.4, shade: 0.6 }, () => { for (const y of [-12, -40, -71]) p.ink(`-0.4 ${y}, 0.3 ${y - 5}, -0.2 ${y - 9}`, 0.2); });
    p.form('-2.4 -94!, 2.4 -94!, 7 -108, 9.6 -124!, 6.4 -121.6!, 4.6 -126!, 1.8 -122!, -0.6 -126.6!, -3 -122!, -5.6 -126!, -6.8 -121.4!, -9.8 -123.6!, -7 -108', REED, { line: 0.46, shade: 2, dark: dim(REED, 0.9) }, () => { for (const x of [-5.4, -3.2, -1, 1.2, 3.4, 5.6]) p.ink([[x * 0.3, -95], [x * 0.85, -110], [x * 1.25, -123]], 0.3, { ink: mix(dim(REED), INK, 0.35) }); });
    for (const [y, c] of [[-97, '#a63f30'], [-101, '#3c8d8a']] as const) { const w = 2.9 + (-95 - y) * 0.32; p.form([[-w, y + 1], [w, y + 1], [w + 0.5, y - 1], [-w - 0.5, y - 1]], c, { line: 0.3, shade: 0.5 }); }
  },
  rod(p) {
    p.form('-1.1 1!, 1.1 1!, 0.85 -60, 0.4 -150!, -0.4 -150!, -0.85 -60', WOOD, { line: 0.36, shade: 0.4 }, () => { for (const y of [-26, -52, -80, -108, -130]) p.fill([[-2, y], [2, y], [2, y - 1.6], [-2, y - 1.6]], '#3c8d8a'); });
    p.form('-1.6 0!, 1.6 0!, 1.5 -17!, -1.5 -17!', '#7a4a2c', { line: 0.34, shade: 0.6 }, () => { for (let y = -2; y > -17; y -= 2.2) p.ink([[-2, y], [2, y - 1]], 0.24); });
  },
  line(p) {
    p.fill([[-0.22, 0], [0.22, 0], [0.22, -70], [-0.22, -70]], '#f4eee0');
    p.form('0 -69, 1.9 -71.4, 1.9 -74.4, 0 -76.6, -1.9 -74.4, -1.9 -71.4', CREAM, { line: 0.34, shade: 0.5 }, () => p.fill([[-4, -73], [4, -73], [4, -80], [-4, -80]], '#a63f30'));
  },
};
/** Under the hands that hold them. */
export const propPieces = (): Piece[] => (Object.keys(PROPS) as PropKind[]).map((kind) => ({
  name: `prop:${kind}`, hold: { on: 'prop', kind, upright: kind === 'basket' || kind === 'line' }, over: kind === 'line' ? 38 : 38.5, draw: PROPS[kind],
}));

// ---------- asleep ----------

export interface NapLook {
  /** Against a grown woman. */
  size: number;
  top: string; sleeve: string; cuff: string; skin: string; sash: string; collar: string;
  /** A skirt or coat over the legs, and its border; or trousers. */
  lower: string; hem?: readonly [ground: string, edge: string, mark: string]; leg: string; shoe: Shoe;
  /** What the drawing adds on top. */
  more?: (p: Pen, side: 'front' | 'back') => void;
  hair?: { base: string; lit: string; dark: string };
}

const creases = (p: Pen, colour: string, list: readonly string[]) => { for (const s of list) { const l = trace(s); const n = l.length; p.fill([...l, ...l.map(([x, y], i): P => [x + 2.4 * Math.sin((i / n) * Math.PI), y - 1.7 * Math.sin((i / n) * Math.PI)]).reverse()], dim(colour, 0.85)); p.ink(l, 0.32, { ink: mix(dim(colour), INK, 0.55), from: 0, to: 0.7 }); } };
function trimmed(p: Pen, path: Path, wide: number, [ground, edge, mark]: readonly [string, string, string]): void {
  const l = trace(path);
  p.form(band(l, wide), ground, { line: 0.32, shade: 0.8 }, () => {
    for (let i = 2; i < l.length - 1; i += 3) { const [x, y] = l[i]; p.fill(oval(x, y, wide * 0.24, wide * 0.24, 45, 4), mark); }
    for (const k of [-0.4, 0.4]) { const n = l.length - 1; p.fill(band(l.map(([x, y], i): P => { const [a, b] = [l[Math.max(0, i - 1)], l[Math.min(n, i + 1)]]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - ((b[1] - a[1]) / d) * k * wide, y + ((b[0] - a[0]) / d) * k * wide]; }), wide * 0.1), edge); }
  });
}
function boot(p: Pen, x: number, y: number, turn: number, s: Shoe): void {
  p.at(x, y, turn, 1, 1, () => p.form('-5 5!, 4 4.6, 10 3.6, 13.6 0.6, 13.4 -2.4, 10 -3.6, -5 -3.6!', s.upper, { line: 0.44, shade: 1.2 }, () => { p.fill('-9 -2.2!, 20 -2.2!, 20 -9!, -9 -9!', s.sole); p.ink('-9 -2.2, 20 -2.2', 0.3, { from: 1, to: 1 }); p.ink([[1, 4.6], [1.8, 1]], 0.5, { ink: s.trim, from: 0.8, to: 0.8 }); p.ink([[3.6, 4.4], [4.4, 1]], 0.5, { ink: s.trim, from: 0.8, to: 0.8 }); }));
}

/** On the right side, knees drawn up, seen from the front with the head on the left. */
function napFront(p: Pen, n: NapLook): void {
  p.form('18 27!, 30 32, 44 36, 58 33, 67 22, 68 8, 62 0.6!, 8 0.6!, 2 12', n.lower, { shade: 3 }, () => creases(p, n.lower, ['60 26, 48 22, 38 12', '52 32, 42 28, 32 20', '64 14, 54 12, 46 6']));
  p.form('-12 3!, -15 13, -11 24, -2 32, 10 33, 20 30, 27 28!, 24 1!', n.top, { shade: 2.4 }, () => creases(p, n.top, ['2 30, 6 22, 4 14', '18 29, 16 22, 20 14']));
  p.form('18.5 30.4!, 26.5 28.6!, 26 14, 21 3!, 14 5!, 18 16', n.sash, { line: 0.4, shade: 1.1 }, () => { p.ink('20.6 30, 20 16, 16 4', 0.3, { ink: '#e2b457', from: 1, to: 1 }); p.ink('24.6 29.6, 24 15, 19.6 3', 0.3, { ink: '#e2b457', from: 1, to: 1 }); });
  // Feet, and the knees with whatever covers them in front.
  boot(p, 56, 5, -4, n.shoe);
  boot(p, 51, 4, 2, n.shoe);
  p.form('52 11!, 40 12, 30 10, 30 0.8!, 52 0.8!', n.leg, { line: 0.42, shade: 1.4 });
  if (n.hem) {
    p.form('30 24, 18 22, 4 18, -3 11, -2 4, 6 0.7!, 44 0.7!, 46 8, 43 17, 38 23', n.lower, { shade: 2.4 }, () => {
      creases(p, n.lower, ['32 20, 18 17, 4 12', '40 14, 24 12, 8 7', '42 7, 28 6, 14 3']);
      trimmed(p, '39 24, 42.6 15, 43 6, 42 -2', 4.6, n.hem!);
    });
  } else {
    p.form('32 25, 18 22, 4 18, -3 11, -2 4, 6 0.7!, 36 0.7!, 37 7, 30 11, 22 12!, 34 16', n.lower, { shade: 2 }, () => creases(p, n.lower, ['30 20, 18 17, 6 13', '22 12, 12 11, 4 8']));
  }
  // The upper arm comes down in front of her, and the forearm goes under her cheek.
  p.form('-7 27, 2 26, 7 18, 7 6, 2 0.8!, -14 0.8!, -15 7!, -5 8.6, -8 17', n.sleeve, { shade: 1.6 }, () => creases(p, n.sleeve, ['0 24, 3 15, 1 7', '-4 20, -3 12, -6 9']));
  p.form('-12 0.8!, -17 0.8!, -18 7!, -13 7.6!', n.cuff, { line: 0.36, shade: 0.8 });
  p.form('-17 1.2!, -24 0.9, -31 1.6, -33 3.4, -30 5.6, -17.6 6!', n.skin, { line: 0.32, shade: 0.9 });
  p.form('-10.5 4.5!, -15.5 13, -12.5 23.5!, -7.5 25.5!, -9.6 14, -5.5 6.5!', n.collar, { line: 0.4, shade: 0.9 });
  n.more?.(p, 'front');
}

/** The same from behind, with the head on the right. */
function napBack(p: Pen, n: NapLook): void {
  p.form('-10 31!, -28 35, -46 36, -60 29, -68 16, -66 4, -60 0.6!, -6 0.6!', n.lower, { shade: 2.6 }, () => {
    creases(p, n.lower, ['-20 31, -34 24, -40 10', '-30 33, -46 24, -52 10', '-16 24, -26 14, -28 5']);
    if (n.hem) trimmed(p, '-67 17, -56 8, -40 4.4, -20 3.6, -4 3.6', 4.6, n.hem);
  });
  p.form('-12 31!, -2 34, 8 33, 15 25, 17 14, 13 1!, -9 0.8!, -7 16', n.top, { shade: 2.4 }, () => { creases(p, n.top, ['8 31, 5 22, 7 12', '-2 32, -2 22, 1 12']); p.ink('15 20, 4 19, -8 18', 0.34, { from: 0.6, to: 0.3 }); });
  p.form('-15 32!, -7 33!, -3 17, -5 0.8!, -13 0.8!, -11 17', n.sash, { line: 0.4, shade: 1.1 }, () => { p.ink('-13 32, -9 17, -11 0', 0.3, { ink: '#e2b457', from: 1, to: 1 }); p.ink('-9 33, -5 17, -7 0', 0.3, { ink: '#e2b457', from: 1, to: 1 }); });
  p.form('9 2.5!, 15.5 13, 13 25!, 8 27!, 9.6 14, 4.6 3.5!', n.collar, { line: 0.4, shade: 0.9 });
  p.at(-40, 21, 62, 1, 1, () => { p.form('-4 6!, 4 6!, 4.4 1, 0 -3, -4.4 1', n.lower, { line: 0.42, shade: 0.9 }); toggle(p, [0, 3], 1, '#a63f30', 4); });
  n.more?.(p, 'back');
}

/** The body asleep. Head and tail are the usual ones, laid down. */
export const napPiece = (n: NapLook, side: 'front' | 'back'): Piece => ({
  name: 'nap', hold: { on: 'ground' }, over: 20,
  draw: (p) => p.at(0, 0, 0, n.size * 0.9, n.size * 1.22, () => (side === 'front' ? napFront : napBack)(p, n)),
});
/** Where chin, head and tail lie then, in the same measure. */
export const NAP = {
  front: { chin: [-13, 12.5] as P, turn: 66, tail: '58 20, 69 13, 66 4, 50 2.6, 28 2.6, 8 2.8, -6 5, -14 11, -20 14.5' },
  back: { chin: [13, 12.5] as P, turn: -66, tail: '-38 25, -52 22, -64 13, -67 5, -58 2.8, -44 2.8, -28 3' },
} as const;
export const lying = (path: string, k: number): P[] => {
  const l = trace(path).map(([x, y]): P => [x * k, y * k]);
  // Evenly spaced, so that the tail is as thick all along.
  const far = l.map((_, i) => l.slice(1, i + 1).reduce((n, [x, y], j) => n + Math.hypot(x - l[j][0], y - l[j][1]), 0));
  const all = far[far.length - 1];
  return Array.from({ length: 31 }, (_, i) => { const d = (i / 30) * all; const j = Math.max(1, far.findIndex((f) => f >= d - 1e-6)); const t = (d - far[j - 1]) / (far[j] - far[j - 1] || 1); return [l[j - 1][0] + (l[j][0] - l[j - 1][0]) * t, l[j - 1][1] + (l[j][1] - l[j - 1][1]) * t]; });
};
export const napBraid = (p: Pen, hair: { base: string; lit: string; dark: string }, tie: string): void => braid(p, '-20 25, -9 26, 1 21, 6 12, 12 5', 7, hair, tie);
