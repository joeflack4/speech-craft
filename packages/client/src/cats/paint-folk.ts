/** The four watercolour cat people, each with colours, hair and clothes of their own. All are river and forest folk: linen, quilting, reed and wool. */
import type { CatId } from '@speech-craft/shared';
import { Figure, type Build } from './paint-body';
import * as art from './paint-brushwork';
import { Page } from './paint-page';
import { lerp, run, smooth, type V } from './paint-shape';

const { PI, sin, abs } = Math;
/** How somebody stands and carries themselves. Angles in radians; `hand` is where a free hand likes to be. */
export interface Manner {
  /** 1 is a calm grown person; more is livelier. */
  pace: number; lively: number;
  /** Which hip the weight is on, -1 to 1. */
  weight: number;
  /** Shoulder (ahead, out), elbow (up, and in across the body), for the left and the right arm at rest. */
  arms: readonly [readonly [number, number, number, number], readonly [number, number, number, number]];
  /** How the head is held: turned and tilted. */
  head: readonly [number, number];
  skirt?: boolean;
  stride: number;
  /** How high the tail is held. */
  tail: number;
}
export interface Person { build: Build; manner: Manner; features: art.Features; eyes: readonly [number, number, number, number]; sizes: readonly [number, number, number, number]; draw: (f: Figure) => void; page: readonly [number, number] }

const both = (f: (s: 'L' | 'R', k: number) => void) => { f('L', -1); f('R', 1); };

// ---------- the scout ----------

const woman: Person = {
  page: [2048, 2048],
  build: {
    height: 1.7, head: 0.258, chin: 1.428, neck: 1.378, shoulder: [0.138, 1.318], arm: [0.258, 0.228, 0.158], waist: 1.085, hip: [0.074, 0.9], knee: 0.49, ankle: 0.07, foot: 0.215, neckThick: 0.034,
    trunk: [[0.8, 0.138, 0.095, 0.1], [0.9, 0.15, 0.1, 0.108], [1, 0.13, 0.092, 0.092], [1.085, 0.11, 0.083, 0.076], [1.16, 0.118, 0.096, 0.078], [1.23, 0.135, 0.108, 0.085], [1.285, 0.142, 0.1, 0.086], [1.325, 0.136, 0.082, 0.078], [1.352, 0.108, 0.066, 0.066], [1.372, 0.07, 0.054, 0.056], [1.39, 0.048, 0.046, 0.05]],
    tail: [[0, 0.96, 0.09], [0.02, 0.9, 0.2], [0.05, 0.76, 0.3], [0.1, 0.6, 0.37], [0.17, 0.5, 0.42], [0.25, 0.52, 0.46], [0.29, 0.63, 0.48], [0.25, 0.73, 0.5]], tailThick: 0.039,
  },
  manner: { pace: 1, lively: 1, weight: 1, arms: [[0.02, 0.2, 0.22, 0], [-0.28, 0.62, 1.15, 1.05]], head: [0.06, -0.05], skirt: true, stride: 0.72, tail: 0 },
  eyes: [0.166, 0.352, 0.505, 0.098], sizes: [0.138, 0.14, 0.08, 0.08],
  features: { iris: ['#8a4a22', '#cf8a3a', '#f4cf74'], lash: '#3c3444', brow: '#4d5b70', lip: '#9c4a48', lashes: true, brows: 0.3, up: 0.25 },
  draw(f) {
    const c = { skin: '#f6d3ba', blush: '#e2857a', root: '#475a70', mid: '#6f879c', tip: '#a7b9c4', linen: '#f3e9d5', river: '#8fb0b5', vest: '#cc8570', thread: '#84464a', sage: '#7f9160', cream: '#f4e6c4', gold: '#d9a441', boot: '#a87d58', straw: '#dcc48c' };
    const skin = f.piece('skin', 620, 300, art.face(c.skin, c.blush));
    const bare = f.piece('bare', 128, 160, art.bare(c.skin, c.blush));
    const lock = [0, 1, 2].map((i) => f.piece(`lock${i}`, 96, 320, art.hair(c.root, c.mid, c.tip, { strands: 7 + i })));
    const scalp = f.piece('scalp', 320, 160, art.scalp(c.root, c.mid));
    const ear = f.piece('ear', 200, 150, art.ear(c.mid, c.root, '#eeb3a4'));
    const tuft = f.piece('tuft', 48, 128, art.hair('#cfd4d2', '#f3eee2', '#fffaf0', { strands: 3 }));

    f.head(skin);
    f.neckPart(bare);
    f.cap(scalp, { out: 0.05, brow: 0.76, nape: 0.24 });
    // A fringe parted on one side, swept across, and long locks beside the face.
    const fringe: [V[], number][] = [
      [[[14, 1.02, 0.02], [2, 0.92, 0.1], [-13, 0.74, 0.115], [-30, 0.55, 0.08]], 0.2],
      [[[14, 1.02, 0.03], [-10, 0.92, 0.11], [-31, 0.74, 0.12], [-50, 0.42, 0.09]], 0.2],
      [[[14, 1.02, 0.04], [-22, 0.92, 0.11], [-52, 0.74, 0.12], [-68, 0.36, 0.11]], 0.2],
      [[[15, 1.02, 0.025], [10, 0.92, 0.11], [2, 0.76, 0.11], [-8, 0.66, 0.085]], 0.1],
      [[[16, 1.02, 0.02], [20, 0.92, 0.1], [20, 0.75, 0.11], [12, 0.6, 0.08]], 0.15],
      [[[16, 1.02, 0.03], [32, 0.92, 0.11], [39, 0.73, 0.12], [37, 0.47, 0.095]], 0.19],
      [[[16, 1.02, 0.04], [44, 0.92, 0.11], [58, 0.72, 0.12], [63, 0.38, 0.1]], 0.19],
      [[[14, 1.0, 0.07], [-4, 0.9, 0.13], [-20, 0.74, 0.14], [-41, 0.58, 0.115]], 0.06],
      [[[17, 1.0, 0.07], [28, 0.9, 0.13], [31, 0.76, 0.14], [25, 0.55, 0.115]], 0.05],
      [[[14, 1.02, 0.05], [-32, 0.93, 0.12], [-66, 0.7, 0.13], [-76, 0.34, 0.12], [-68, 0.02, 0.08], [-57, -0.2, 0.05]], 0.19],
      [[[16, 1.02, 0.05], [46, 0.93, 0.12], [70, 0.7, 0.13], [77, 0.34, 0.12], [69, 0.0, 0.08], [56, -0.28, 0.05]], 0.19],
    ];
    for (let i = 0; i < 7; i++) f.lock({ at: [[88 + i * 30, 0.5, 0.03], [90 + i * 29, 0.24, 0.05], [100 + i * 25, -0.02 - (i % 2) * 0.05, 0.01]], w: 0.24, rect: lock[i % 3], nv: 7, shade: -0.5 });
    // Behind, all of it is drawn to the nape.
    for (let i = 0; i < 13; i++) {
      const az = 80 + i * 17 + (i % 3) * 3;
      const r = 0.085 + 0.03 * ((i * 7) % 3) * 0.5;
      f.lock({ at: [[lerp(az, 16, 0.15), 1.03, 0.04], [az, 0.84, r + 0.02], [lerp(az, 172, 0.22), 0.5, r + 0.01], [lerp(az, 172, 0.66), 0.18, 0.06], [lerp(az, 172, 0.93), -0.05 - (i % 3) * 0.03, 0.03]], w: 0.27, thick: 0.3, rect: lock[i % 3], nv: 14, blunt: 0.5 });
    }
    for (const [i, [at, w]] of fringe.entries()) f.lock({ at, w, rect: lock[i % 3], nv: at.length > 4 ? 18 : 12, wave: at.length > 4 ? 0.014 : 0 });
    // A few hairs that will not lie down.
    for (const at of [[[20, 1.02, 0.05], [34, 1.0, 0.13], [58, 0.9, 0.17]], [[150, 0.9, 0.1], [140, 0.6, 0.15], [128, 0.36, 0.17]], [[-110, 0.5, 0.1], [-122, 0.2, 0.13], [-126, -0.06, 0.13]], [[100, 0.4, 0.1], [112, 0.12, 0.1], [108, -0.12, 0.1]]] as V[][]) f.lock({ at, w: 0.05, rect: lock[1], nv: 8, line: 0.7 });
    both((s) => f.ear(s, { rect: ear, tuft }));
    // The plait: over her left shoulder and down in front.
    const braidBones = (p: V) => { const t = smooth(1.42, 1.34, p[1]); const d = smooth(1.34, 1.2, p[1]); return [['head', 1 - t], ['chest', t * (1 - d)], ['plait', d]] as const; };
    const braid: V[] = [[-0.02, 1.43, 0.115], [-0.085, 1.395, 0.085], [-0.128, 1.368, 0.015], [-0.122, 1.33, -0.078], [-0.098, 1.25, -0.128], [-0.09, 1.16, -0.126], [-0.092, 1.08, -0.124]];
    f.plait(braid, { r: run([0, 0.03], [0.3, 0.029], [0.8, 0.023], [1, 0.015]), turns: 9, rects: [lock[1], lock[2]], bones: braidBones });
    f.ball([-0.092, 1.073, -0.124], [0.02, 0.014, 0.02], f.piece('tie', 48, 32, art.plain(c.gold)), 'plait');
    for (let i = 0; i < 5; i++) { const k = (i - 2) * 0.012; f.lock({ loose: true, at: [[-0.092 + k * 0.5, 1.075, -0.126 + abs(k) * 0.4], [-0.093 + k * 1.3, 1.03, -0.136 + abs(k) * 0.6], [-0.092 + k * 0.9, 0.97, -0.13]], w: 0.1, rect: lock[i % 3], bones: f.only('plait'), nv: 6, line: 0.8 }); }

    f.tail(f.piece('fur', 120, 640, art.fur(c.mid, { bands: c.root, tip: c.cream, from: 0.84 })), { tip: f.piece('tailtip', 64, 128, art.hair('#dcd6c4', c.cream, '#fffaf0', { strands: 4 })) });

    // The dress: a linen bodice and a long overskirt, with a river-blue skirt under it to the ankle.
    f.trunk({ rect: f.piece('bodice', 420, 200, art.linen(c.linen, { folds: 12 })), top: 1.386, low: 1.07, out: 0.004 });
    f.cord(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12 - 0.5) * 2 * PI; return f.round(a, 1.379 - 0.012 * Math.cos(a), 0.006); }), [0.007, 0.009], f.piece('neckline', 128, 24, art.plain(c.river)), f.trunkBones, { nv: 30 });
    f.skirt({ rect: f.piece('under', 760, 200, art.linen(c.river, { folds: 26, low: '#7d9fa9' })), top: 0.62, low: 0.095, out: -0.012, flare: (v) => 0.06 + 0.07 * v, folds: 13, deep: 0.02, nv: 12 });
    f.skirt({ rect: f.piece('over', 900, 480, art.linen(c.linen, { folds: 30, low: '#efe2c6', hem: art.leaves(c.sage, c.vest, 40), gather: true })), top: 1.085, low: 0.27, out: 0.004, flare: (v) => 0.012 * smooth(0, 0.15, v) + 0.125 * v ** 1.1, folds: 11, deep: 0.027, wave: 0.014 });
    both((s) => {
      f.sleeve(s, { rect: f.piece('arm', 90, 200, art.bare(c.skin, c.blush)), kind: 0.5, from: 0.2, r: run([0, 0.033], [0.5, 0.031], [1, 0.0215]), folds: 0, nv: 10 });
      f.sleeve(s, { rect: f.piece('sleeve', 240, 320, art.linen(c.linen, { folds: 9, gather: true })), to: 0.84, r: run([0, 0.05], [0.15, 0.053], [0.5, 0.05], [0.8, 0.064], [0.93, 0.054], [1, 0.033]), folds: 0.06 });
      f.cuff(s, f.piece('cuff', 128, 32, art.woven(c.river, c.linen, c.gold)), [0.81, 0.87], 0.0325);
      f.hand(s, bare);
      f.leg(s, { rect: f.piece('hose', 120, 240, art.linen('#8a7a8c', { folds: 4 })), r: run([0.3, 0.05], [0.49, 0.056], [0.9, 0.07]), low: 0.28, folds: 0.02, nv: 14 });
      const boot = f.piece('boot', 200, 200, art.leather(c.boot, { creases: 9 }));
      f.boot(s, { shaft: boot, foot: f.piece('shoe', 160, 160, art.leather(c.boot, { creases: 4, stitch: c.cream })), sole: f.piece('sole', 64, 64, art.plain('#6b4b3a')), cuff: f.piece('bootcuff', 160, 40, art.woven(c.vest, c.cream, c.gold)), top: 0.33, r: run([0, 0.061], [0.5, 0.052], [0.8, 0.043], [1, 0.045]) });
    });

    // A short quilted vest, open in front, held by painted toggles.
    f.panel({ rect: f.piece('vest', 460, 240, art.quilted(c.vest, c.thread, 30, c.cream)), from: 0.36, to: 2 * PI - 0.36, top: 1.367, low: (k) => 1.1 - 0.022 * sin(k * PI), out: 0.013, flare: 0.012, folds: 2, deep: 0.002, nu: 22, nv: 14, bones: f.trunkBones, thick: 0.01, shade: 0 });
    const cordy = f.piece('cord', 64, 24, art.plain(c.thread));
    const toggle = [c.river, c.gold, c.river].map((t, i) => f.piece(`toggle${i % 2}`, 40, 40, art.plain(t)));
    [1.285, 1.225, 1.165].forEach((y, i) => {
      const [l, r] = [f.round(0.37, y, 0.02), f.round(-0.37, y - 0.003, 0.02)];
      const m = f.round(0, y - 0.006, 0.02);
      f.cord([l, [m[0] - 0.012, m[1], m[2] - 0.002], [m[0] + 0.012, m[1], m[2] - 0.002], r], 0.0035, cordy, f.trunkBones, { nv: 8 });
      f.ball([m[0], m[1], m[2] - 0.006], [0.019, 0.0075, 0.0075], toggle[i], 'chest', { turn: 0.12 });
    });
    // A woven sash, knotted on her left, with fringed ends.
    const sash = f.piece('sash', 620, 72, art.woven(c.sage, c.cream, c.vest));
    f.trunk({ rect: sash, top: 1.118, low: 1.044, out: (y) => 0.014 + 0.006 * sin(((y - 1.044) / 0.074) * PI), nv: 6 });
    const knot = f.round(0.62, 1.078, 0.03);
    f.ball(knot, [0.026, 0.024, 0.018], f.piece('knot', 64, 64, art.woven(c.sage, c.cream, c.vest)), 'waist', { turn: 0.3 });
    const end = f.piece('sashend', 72, 420, art.woven(c.sage, c.cream, c.vest, false, 0.13));
    f.panel({ rect: end, from: 0.5, to: 0.72, top: 1.07, low: 0.66, out: 0.034, flare: 0.075, folds: 1.2, deep: 0.01, nu: 4, nv: 14 });
    f.panel({ rect: end, from: 0.7, to: 0.9, top: 1.07, low: 0.74, out: 0.036, flare: 0.075, folds: 1, deep: 0.008, nu: 4, nv: 12 });

    // What tells her from anybody else: the night watch's small lantern, at her right hip.
    const hang = f.round(-0.72, 1.05, 0.03);
    const lamp: V = [hang[0] + 0.03, 0.885, hang[2] - 0.045];
    const iron = f.piece('iron', 48, 48, art.plain('#5d5a66'));
    f.cord([hang, [lamp[0] - 0.004, 1.0, lamp[2]], [lamp[0], 0.945, lamp[2]]], 0.0035, cordy, f.only('hem7'), { nv: 6 });
    f.ball([lamp[0], 0.94, lamp[2]], [0.02, 0.013, 0.02], iron, 'hem7');
    f.ball(lamp, [0.027, 0.036, 0.027], f.piece('glow', 96, 80, (b) => { b.wash('#f7d98a', '#f2b45c').cloud(b.w / 2, b.h / 2, b.h * 0.5, '#fff6d0', 0.9); for (let i = 0; i < 5; i++) b.line([[b.w * i / 4, 0], [b.w * i / 4 + 1, b.h / 2], [b.w * i / 4, b.h]], 5, '#4c4854', 0.9); }), 'hem7', { square: 0.7, nu: 12 });
    f.ball([lamp[0], 0.856, lamp[2]], [0.024, 0.009, 0.024], iron, 'hem7');

    // And a reed hat on her back, by its cord.
    f.reedHat(f.piece('reed', 420, 180, art.reed(c.straw, c.vest)), { r: 0.17, at: [0.02, 1.235, 0.128], tip: 0.16, deep: 0.075 });
    f.cord([[0.1, 1.3, 0.13], [0.085, 1.372, 0.045], [0.052, 1.36, -0.05], [0, 1.325, -0.088], [-0.052, 1.36, -0.05], [-0.085, 1.372, 0.045], [-0.1, 1.3, 0.13]], 0.0032, cordy, f.trunkBones, { nv: 24 });
  },
};

export const FOLK: Record<CatId, Person> = { 'cat-girl': woman, 'cat-woman': woman, 'cat-boy': woman, 'cat-man': woman };

export function drawn(id: CatId): { figure: Figure; page: Page } {
  const { build, draw, page: [w, h] } = FOLK[id];
  const page = new Page(w, h);
  const figure = new Figure(build, page);
  draw(figure);
  return { figure, page };
}
