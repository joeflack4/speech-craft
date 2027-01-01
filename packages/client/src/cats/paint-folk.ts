/** The four watercolour cat people, each with colours, hair and clothes of their own. All are river and forest folk: linen, quilting, reed and wool. */
import type { CatId } from '@speech-craft/shared';
import { Figure, type Build } from './paint-body';
import * as art from './paint-brushwork';
import { Page, type Brush } from './paint-page';
import { lerp, run, smooth, type V } from './paint-shape';

const { PI, sin, cos, abs, min, max } = Math;
/** How somebody stands and carries themselves. Angles in radians. */
export interface Manner {
  /** 1 is a calm grown person; more is livelier. */
  pace: number; lively: number;
  /** Which hip the weight is on: 1 is the right one. */
  weight: number;
  /** Shoulder (ahead, out), elbow (up, and in across the body), for the left and the right arm at rest. */
  arms: readonly [readonly [number, number, number, number], readonly [number, number, number, number]];
  /** How the head is held: turned and tilted. */
  head: readonly [number, number];
  stride: number;
  /** How high the tail is held. */
  tail: number;
}
export interface Person { build: Build; manner: Manner; features: art.Features; eyes: readonly [number, number, number, number]; sizes: readonly [number, number, number, number]; /** Half the size of an iris, when it isn't that of the eye. */ iris?: number; draw: (f: Figure) => void; page: readonly [number, number] }

const both = (f: (s: 'L' | 'R', k: number) => void) => { f('L', -1); f('R', 1); };

// ---------- the scout ----------

const woman: Person = {
  page: [2048, 2048],
  build: {
    drop: 0.52, flare: 0.1, height: 1.7, head: 0.258, chin: 1.428, neck: 1.378, shoulder: [0.138, 1.318], arm: [0.258, 0.228, 0.158], waist: 1.085, hip: [0.074, 0.9], knee: 0.49, ankle: 0.07, foot: 0.215, neckThick: 0.034,
    trunk: [[0.8, 0.138, 0.095, 0.1], [0.9, 0.15, 0.1, 0.108], [1, 0.13, 0.092, 0.092], [1.085, 0.11, 0.083, 0.076], [1.16, 0.118, 0.096, 0.078], [1.23, 0.135, 0.108, 0.085], [1.285, 0.142, 0.1, 0.086], [1.325, 0.136, 0.082, 0.078], [1.352, 0.108, 0.066, 0.066], [1.372, 0.07, 0.054, 0.056], [1.39, 0.048, 0.046, 0.05]],
    tail: [[0, 0.96, 0.09], [0.02, 0.9, 0.2], [0.05, 0.76, 0.3], [0.1, 0.6, 0.37], [0.17, 0.5, 0.42], [0.25, 0.52, 0.46], [0.29, 0.63, 0.48], [0.25, 0.73, 0.5]], tailThick: 0.039,
  },
  manner: { pace: 1, lively: 1, weight: 1, arms: [[0.02, 0.2, 0.22, 0], [-0.28, 0.62, 1.15, 1.05]], head: [0.06, -0.05], stride: 0.72, tail: 0 },
  eyes: [0.166, 0.352, 0.505, 0.098], sizes: [0.138, 0.14, 0.08, 0.08],
  features: { iris: ['#8a4a22', '#cf8a3a', '#f4cf74'], lash: '#3c3444', brow: '#4d5b70', lip: '#9c4a48', lashes: true, brows: 0.3, up: 0.25 },
  draw(f) {
    const c = { skin: '#f6d3ba', blush: '#e2857a', root: '#475a70', mid: '#6f879c', tip: '#a7b9c4', linen: '#f3e9d5', river: '#8fb0b5', vest: '#cc8570', thread: '#84464a', sage: '#7f9160', cream: '#f4e6c4', gold: '#d9a441', boot: '#a87d58', straw: '#dcc48c' };
    const skin = f.piece('skin', 620, 300, art.face(c.skin, c.blush));
    const bare = f.piece('bare', 128, 160, art.bare(c.skin, c.blush));
    const lock = [0, 1, 2].map((i) => f.piece(`lock${i}`, 96, 320, art.hair(c.root, c.mid, c.tip, { strands: 4 + i })));
    const scalp = f.piece('scalp', 320, 160, art.scalp(c.root, c.mid));
    const ear = f.piece('ear', 200, 150, art.ear(c.mid, c.root, '#eeb3a4'));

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
    for (let i = 0; i < 7; i++) f.lock({ at: [[88 + i * 30, 0.5, 0.03], [90 + i * 29, 0.24, 0.05], [100 + i * 25, -0.02 - (i % 2) * 0.05, 0.01]], w: 0.24, rect: lock[i % 3], nv: 7, shade: -0.5, line: 0 });
    // Behind, all of it is drawn to the nape.
    for (let i = 0; i < 13; i++) {
      const az = 80 + i * 17 + (i % 3) * 3;
      const r = 0.085 + 0.03 * ((i * 7) % 3) * 0.5;
      f.lock({ at: [[lerp(az, 16, 0.15), 1.03, 0.04], [az, 0.84, r + 0.02], [lerp(az, 172, 0.22), 0.5, r + 0.01], [lerp(az, 172, 0.66), 0.18, 0.06], [lerp(az, 172, 0.93), -0.05 - (i % 3) * 0.03, 0.03]], w: 0.27, thick: 0.3, rect: lock[i % 3], nv: 12, blunt: 0.5 });
    }
    for (const [i, [at, w]] of fringe.entries()) f.lock({ at, w, rect: lock[i % 3], nv: at.length > 4 ? 15 : 10, wave: at.length > 4 ? 0.014 : 0 });
    f.strays([[-112, 0.72], [118, 0.6], [150, 0.34], [-146, 0.3], [-88, 0.44], [84, 0.5]], lock[2]);
    // A few hairs that will not lie down.
    for (const at of [[[20, 1.02, 0.05], [34, 1.0, 0.13], [58, 0.9, 0.17]], [[150, 0.9, 0.1], [140, 0.6, 0.15], [128, 0.36, 0.17]], [[-110, 0.5, 0.1], [-122, 0.2, 0.13], [-126, -0.06, 0.13]], [[100, 0.4, 0.1], [112, 0.12, 0.1], [108, -0.12, 0.1]]] as V[][]) f.lock({ at, w: 0.05, rect: lock[1], nv: 8, line: 0.7 });
    both((s) => f.ear(s, { rect: ear }));
    // The plait: over her left shoulder and down in front.
    const braidBones = (p: V) => { const t = smooth(1.42, 1.34, p[1]); const d = smooth(1.34, 1.2, p[1]); return [['head', 1 - t], ['chest', t * (1 - d)], ['plait', d]] as const; };
    const braid: V[] = [[-0.02, 1.43, 0.115], [-0.085, 1.395, 0.085], [-0.128, 1.368, 0.015], [-0.122, 1.33, -0.078], [-0.098, 1.25, -0.128], [-0.09, 1.16, -0.126], [-0.092, 1.08, -0.124]];
    f.plait(braid, { r: run([0, 0.03], [0.3, 0.029], [0.8, 0.023], [1, 0.015]), turns: 8, rects: [lock[1], lock[2]], bones: braidBones });
    f.ball([-0.092, 1.073, -0.124], [0.02, 0.014, 0.02], f.piece('tie', 48, 32, art.plain(c.gold)), 'plait');
    for (let i = 0; i < 5; i++) { const k = (i - 2) * 0.012; f.lock({ loose: true, at: [[-0.092 + k * 0.5, 1.075, -0.126 + abs(k) * 0.4], [-0.093 + k * 1.3, 1.03, -0.136 + abs(k) * 0.6], [-0.092 + k * 0.9, 0.97, -0.13]], w: 0.1, rect: lock[i % 3], bones: f.only('plait'), nv: 6, line: 0.8 }); }

    f.tail(f.piece('fur', 120, 640, art.fur(c.mid, { bands: c.root, tip: c.cream, from: 0.84 })), { tip: f.piece('tailtip', 64, 128, art.hair('#dcd6c4', c.cream, '#fffaf0', { strands: 4 })) });

    // The dress: a linen bodice and a long overskirt, with a river-blue skirt under it to the ankle.
    f.trunk({ rect: f.piece('bodice', 420, 200, art.linen(c.linen, { folds: 12 })), top: 1.386, low: 1.07, out: 0.004 });
    f.cord(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12 - 0.5) * 2 * PI; return f.round(a, 1.379 - 0.012 * cos(a), 0.006); }), [0.007, 0.009], f.piece('neckline', 128, 24, art.plain(c.river)), f.trunkBones, { nv: 20 });
    f.skirt({ rect: f.piece('under', 760, 200, art.linen(c.river, { folds: 26, low: '#7d9fa9' })), top: 0.57, low: 0.095, out: -0.03, flare: (v) => 0.052 + 0.078 * v, folds: 11, deep: 0.02, nu: 40, nv: 6 });
    f.skirt({ rect: f.piece('over', 900, 480, art.linen(c.linen, { folds: 30, low: '#efe2c6', hem: art.leaves(c.sage, c.vest, 40), gather: true })), top: 1.085, low: 0.27, out: 0.004, flare: (v) => 0.012 * smooth(0, 0.15, v) + 0.125 * v ** 1.1, folds: 11, deep: 0.027, wave: 0.014, nu: 42, nv: 10 });
    both((s) => {
      f.sleeve(s, { rect: f.piece('arm', 90, 200, art.bare(c.skin, c.blush)), kind: 0.5, from: 0.2, r: run([0, 0.033], [0.5, 0.031], [1, 0.0215]), folds: 0, nv: 10 });
      f.sleeve(s, { rect: f.piece('sleeve', 240, 320, art.linen(c.linen, { folds: 9, gather: true })), to: 0.84, r: run([0, 0.05], [0.15, 0.053], [0.5, 0.05], [0.8, 0.064], [0.93, 0.054], [1, 0.033]), folds: 0.06 });
      f.cuff(s, f.piece('cuff', 128, 32, art.woven(c.river, c.linen, c.gold)), [0.81, 0.87], 0.0325);
      f.hand(s, bare);
      f.leg(s, { rect: f.piece('hose', 120, 240, art.linen('#8a7a8c', { folds: 4 })), r: run([0.3, 0.05], [0.49, 0.056], [0.9, 0.07]), low: 0.28, folds: 0.02, nv: 10, line: 0 });
      const boot = f.piece('boot', 200, 200, art.leather(c.boot, { creases: 9 }));
      f.boot(s, { shaft: boot, foot: f.piece('shoe', 160, 160, art.leather(c.boot, { creases: 4, stitch: c.cream })), sole: f.piece('sole', 64, 64, art.plain('#6b4b3a')), cuff: f.piece('bootcuff', 160, 40, art.woven(c.vest, c.cream, c.gold)), top: 0.33, r: run([0, 0.061], [0.5, 0.052], [0.8, 0.043], [1, 0.045]) });
    });

    // A short quilted vest, open in front, held by painted toggles.
    f.panel({ rect: f.piece('vest', 460, 240, art.quilted(c.vest, c.thread, 30, c.cream)), from: 0.36, to: 2 * PI - 0.36, top: 1.367, low: (k) => 1.1 - 0.022 * sin(k * PI), out: 0.013, flare: 0.012, folds: 2, deep: 0.002, nu: 18, nv: 9, bones: f.trunkBones, thick: 0.01, shade: 0 });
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
    f.panel({ rect: end, from: 0.5, to: 0.72, top: 1.07, low: 0.66, out: 0.034, flare: 0.075, folds: 1.2, deep: 0.01, nu: 4, nv: 11 });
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
    f.cord([[0.1, 1.3, 0.13], [0.085, 1.372, 0.045], [0.052, 1.36, -0.05], [0, 1.325, -0.088], [-0.052, 1.36, -0.05], [-0.085, 1.372, 0.045], [-0.1, 1.3, 0.13]], 0.0032, cordy, f.trunkBones, { nv: 16 });
  },
};

// ---------- the boat maker ----------

const ring = (at: V, rx: number, ry: number, tip: number, wave = 0): V[] => Array.from({ length: 17 }, (_, i): V => { const a = (i / 16) * 2 * PI; return [at[0] + rx * sin(a) * cos(tip), at[1] + ry * cos(a) + wave * sin(a * 3), at[2] + rx * sin(a) * sin(tip)]; });

const man: Person = {
  page: [2048, 2048],
  build: {
    drop: 0.62, flare: 0.16, height: 1.82, head: 0.276, chin: 1.522, neck: 1.475, shoulder: [0.166, 1.402], arm: [0.28, 0.25, 0.18], waist: 1.13, hip: [0.084, 0.955], knee: 0.52, ankle: 0.078, foot: 0.25, neckThick: 0.046, cheek: 0.97, jaw: 1.32, nose: 1.5,
    trunk: [[0.85, 0.14, 0.1, 0.1], [0.955, 0.15, 0.105, 0.11], [1.05, 0.142, 0.1, 0.1], [1.13, 0.138, 0.098, 0.092], [1.22, 0.152, 0.11, 0.1], [1.31, 0.172, 0.122, 0.108], [1.37, 0.18, 0.114, 0.106], [1.415, 0.172, 0.094, 0.096], [1.445, 0.13, 0.074, 0.08], [1.468, 0.084, 0.062, 0.066], [1.49, 0.06, 0.054, 0.06]],
    tail: [[0, 1.0, 0.1], [-0.02, 0.93, 0.22], [-0.05, 0.78, 0.31], [-0.1, 0.6, 0.36], [-0.17, 0.44, 0.38], [-0.27, 0.36, 0.4], [-0.38, 0.4, 0.4], [-0.43, 0.51, 0.4]], tailThick: 0.044,
  },
  manner: { pace: 0.85, lively: 0.8, weight: -0.9, arms: [[-0.25, 0.55, 1.1, 1.0], [0.06, 0.2, 0.28, 0.1]], head: [-0.07, 0.04], stride: 1, tail: 0 },
  eyes: [0.148, 0.415, 0.482, 0.122], sizes: [0.106, 0.1, 0.112, 0.085], iris: 0.088,
  features: { iris: ['#35553f', '#6f9a5c', '#c6d77e'], lash: '#33282c', brow: '#3d2f30', lip: '#8a4338', brows: 3.2, up: 0.02, lid: 0.4, nose: true },
  draw(f) {
    const c = { skin: '#dfa87f', blush: '#c96f55', root: '#3b2f33', mid: '#5f4a45', tip: '#9a7458', linen: '#ece5d2', coat: '#7d9a80', thread: '#435c4c', cream: '#f0e3c0', rust: '#c06a48', hose: '#8b7468', boot: '#7d5c48', gold: '#dba646', rope: '#d8be8a' };
    const bare = f.piece('bare', 128, 160, art.bare(c.skin, c.blush));
    const lock = [0, 1, 2].map((i) => f.piece(`lock${i}`, 96, 320, art.hair(c.root, c.mid, c.tip, { strands: 4 + i })));
    f.head(f.piece('skin', 620, 300, (b) => { art.face(c.skin, c.blush, { brow: 0.78 })(b); const at = (az: number, y: number): readonly [number, number] => [b.w * (0.5 + az / 360), b.h * (1 - y)];
      // A few days without a razor.
      for (let az = -72; az <= 72; az += 9) b.cloud(...at(az, 0.02 + abs(az) * 0.0026), b.w * (0.05 - abs(az) * 0.0001), c.root, 0.2, 0.75);
      for (const az of [-9, 0, 9]) b.cloud(...at(az, 0.165), b.w * 0.022, c.root, 0.16, 0.6);
      for (let i = 0; i < 64; i++) { const az = -66 + (i / 63) * 132 + (b.any() - 0.5) * 3; const y = 0.012 + abs(az) * 0.0027 + b.any() * 0.045; b.line([at(az, y), at(az * 1.03, y - 0.022)], 1.5, c.root, 0.42); } }));
    f.neckPart(bare);
    f.cap(f.piece('scalp', 320, 160, art.scalp(c.root, c.mid)), { brow: 0.8, nape: 0.24 });
    // Thick, short and pushed back, but it falls forward again.
    const front: [V[], number][] = [
      [[[-16, 1.0, 0.05], [-14, 0.96, 0.15], [-22, 0.84, 0.19], [-42, 0.68, 0.16]], 0.19],
      [[[-16, 1.0, 0.05], [-28, 0.95, 0.15], [-50, 0.8, 0.17], [-70, 0.56, 0.12]], 0.19],
      [[[-66, 0.62, 0.05], [-74, 0.46, 0.07], [-84, 0.34, 0.05], [-88, 0.26, 0.03]], 0.13],
      [[[66, 0.62, 0.05], [74, 0.46, 0.07], [84, 0.34, 0.05], [88, 0.26, 0.03]], 0.13],
      [[[-14, 1.0, 0.05], [-2, 0.97, 0.16], [5, 0.85, 0.18], [0, 0.7, 0.13]], 0.15],
      [[[-12, 1.0, 0.05], [14, 0.96, 0.15], [30, 0.84, 0.18], [44, 0.67, 0.16]], 0.19],
      [[[-12, 1.0, 0.05], [30, 0.95, 0.15], [56, 0.8, 0.17], [72, 0.56, 0.12]], 0.19],
      [[[-14, 1.01, 0.08], [-8, 0.95, 0.18], [-2, 0.8, 0.19], [-16, 0.66, 0.13]], 0.07],
      [[[-14, 1.02, 0.06], [-44, 0.93, 0.13], [-78, 0.7, 0.13], [-98, 0.46, 0.11], [-108, 0.24, 0.12]], 0.22],
      [[[-12, 1.02, 0.06], [46, 0.93, 0.13], [78, 0.7, 0.13], [98, 0.46, 0.11], [108, 0.22, 0.12]], 0.22],
    ];
    for (let i = 0; i < 11; i++) { const az = 90 + i * 18; const k = i % 2 ? 1 : -1; f.lock({ at: [[az * 0.95, 0.66, 0.05], [az, 0.42, 0.085], [az + k * 3, 0.22 + (i % 3) * 0.03, 0.05], [az + k * (14 + (i % 3) * 5), 0.1 - (i % 4) * 0.045, 0.1 + (i % 3) * 0.035]], w: i % 3 ? 0.2 : 0.25, thick: 0.24, rect: lock[i % 3], nv: 8 }); }
    // The upper half is tied up behind.
    for (let i = 0; i < 9; i++) { const az = 84 + i * 24; f.lock({ at: [[lerp(az, 0, 0.1), 1.02, 0.05], [az, 0.88, 0.12], [lerp(az, 180, 0.4), 0.72, 0.11], [180, 0.6, 0.1]], w: 0.25, rect: lock[i % 3], nv: 9, blunt: 0.35, fork: false }); }
    f.strays([[-100, 0.7], [104, 0.62], [132, 0.44], [-128, 0.4], [-60, 0.86], [156, 0.5], [-160, 0.36]], lock[1]);
    for (const k of [-1, 1]) f.lock({ at: [[k * 78, 0.84, 0.04], [k * 88, 0.6, 0.06], [k * 96, 0.42, 0.05], [k * 102, 0.24, 0.05]], w: 0.3, rect: lock[1], nv: 7 });
    for (const [i, [at, w]] of front.entries()) f.lock({ at, w, rect: lock[i % 3], nv: 12, wave: at.length > 4 ? 0.02 : 0 });
    f.ball(f.onHead([0, 0.62, 0.55]), [0.034, 0.036, 0.034], lock[0], 'head', { kind: 0.85 });
    for (let i = 0; i < 5; i++) { const k = i - 2; f.lock({ loose: true, at: [f.onHead([0, 0.63, 0.54]), f.onHead([k * 0.05, 0.62 + abs(k) * 0.03, 0.68]), f.onHead([k * 0.12, 0.44 + (i % 2) * 0.1, 0.74])], w: 0.12, rect: lock[i % 3], nv: 6, line: 0.8 }); }
    f.ball(f.onHead([0, 0.62, 0.5]), [0.024, 0.024, 0.014], f.piece('tie', 48, 32, art.plain(c.rust)), 'head');
    both((s) => f.ear(s, { rect: f.piece('ear', 200, 150, art.ear(c.mid, c.root, '#d9967c')), tall: 0.5, tilt: 0.42 }));
    f.tail(f.piece('fur', 120, 640, art.fur(c.mid, { bands: c.root, tip: c.root, from: 0.86 })), { tip: f.piece('tailtip', 64, 128, art.hair(c.root, c.root, c.mid, { strands: 4 })) });

    // A loose shirt with its sleeves rolled, under a long quilted coat without any.
    f.trunk({ rect: f.piece('shirt', 420, 230, (b) => { art.linen(c.linen, { folds: 12 })(b); const x = b.w / 2; b.blot(b.shape([[x - 16, -9], [x + 16, -9], [x + 3, 58], [x - 3, 58]]), c.skin, 0.95, 2).line([[x - 17, 0], [x - 6, 34], [x, 60]], 3, '#8a6f5c', 0.8).line([[x + 17, 0], [x + 6, 34], [x, 60]], 3, '#8a6f5c', 0.8); }), top: 1.487, low: 1.08, out: 0.004 });
    f.trunk({ rect: f.piece('seat', 300, 120, art.linen(c.hose, { folds: 6 })), top: 1.14, low: 0.9, out: 0, shut: true, nv: 8 });
    both((s) => {
      f.sleeve(s, { rect: f.piece('arm', 90, 200, art.bare(c.skin, c.blush)), kind: 0.5, from: 0.16, r: run([0, 0.045], [0.35, 0.042], [0.5, 0.04], [1, 0.0265]), folds: 0, nv: 9 });
      f.sleeve(s, { rect: f.piece('sleeve', 240, 260, art.linen(c.linen, { folds: 8 })), to: 0.56, r: run([0, 0.054], [0.25, 0.066], [0.6, 0.062], [1, 0.056]), folds: 0.06 });
      f.cuff(s, f.piece('roll', 160, 40, art.linen(art.deeper(c.linen, 0.95), { folds: 3 })), [0.51, 0.6], 0.056);
      f.cuff(s, f.piece('guard', 160, 64, art.leather(c.boot, { stitch: c.cream, creases: 2 })), [0.84, 0.97], 0.031);
      f.hand(s, bare);
      f.leg(s, { rect: f.piece('hose', 300, 420, art.linen(c.hose, { folds: 9 })), r: run([0.34, 0.066], [0.4, 0.082], [0.55, 0.082], [0.75, 0.086], [0.955, 0.088], [1.0, 0.08]), low: 0.35, folds: 0.05 });
      f.boot(s, { shaft: f.piece('boot', 200, 200, art.leather(c.boot, { creases: 9 })), foot: f.piece('shoe', 160, 160, art.leather(c.boot, { creases: 4, stitch: c.gold })), sole: f.piece('sole', 64, 64, art.plain('#4d3a33')), cuff: f.piece('bootcuff', 160, 40, art.leather(c.rope, { creases: 1 })), top: 0.4, r: run([0, 0.073], [0.5, 0.061], [0.8, 0.05], [1, 0.053]) });
    });
    f.panel({ rect: f.piece('coat', 900, 620, (b) => { art.quilted(c.coat, c.thread, 46, c.cream)(b); art.leaves(c.rust, c.gold, 38, 0.05)(b); }), from: 0.5, to: 2 * PI - 0.5, top: 1.452, low: (k) => 0.56 - 0.03 * sin(k * PI), out: 0.014, flare: 0.085, folds: 8, deep: 0.02, nu: 26, nv: 18, thick: 0.01 });
    const sash = f.piece('sash', 620, 72, art.woven(c.rust, c.cream, c.gold));
    f.trunk({ rect: sash, top: 1.165, low: 1.085, out: (y) => 0.022 + 0.006 * sin(((y - 1.085) / 0.08) * PI), nv: 5 });
    const end = f.piece('sashend', 72, 380, art.woven(c.rust, c.cream, c.gold, false, 0.13));
    f.ball(f.round(0.3, 1.125, 0.035), [0.028, 0.026, 0.018], f.piece('knot', 64, 64, art.woven(c.rust, c.cream, c.gold)), 'waist', { turn: 0.3 });
    f.panel({ rect: end, from: 0.2, to: 0.42, top: 1.11, low: 0.74, out: 0.034, flare: 0.04, folds: 1.2, deep: 0.008, nu: 4, nv: 10 });
    // A scarf, and what tells him from anybody else: a boat maker's coil of rope, over one shoulder.
    f.cord(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12 - 0.5) * 2 * PI; return f.round(a, 1.478 - 0.016 * cos(a), 0.014); }), [0.014, 0.018], f.piece('scarf', 200, 40, art.linen(c.gold, { folds: 7 })), f.trunkBones, { nv: 24, line: 1, nu: 8 });
    f.lock({ loose: true, at: [f.round(0.05, 1.462, 0.02), f.round(0.14, 1.42, 0.03), f.round(0.2, 1.36, 0.022)], w: 0.17, rect: f.piece('scarf', 200, 40, () => {}), bones: f.trunkBones, kind: 0, nv: 6 });
    const rope = f.piece('rope', 620, 24, (b) => { b.wash(c.rope); for (let x = -10; x < b.w; x += 9) b.line([[x, 0], [x + 6, b.h / 2], [x + 12, b.h]], 3, art.deeper(c.rope, 0.5), 0.75); });
    for (const k of [0, 1, 2]) {
      const over: V[] = Array.from({ length: 21 }, (_, i): V => {
        const a = (i / 20) * 2 * PI;
        // From the left shoulder across to the right hip, in front and behind.
        const y = lerp(1.17 - k * 0.012, 1.478 - k * 0.006, 0.5 + 0.5 * cos(a));
        const x = lerp(0.165, -0.1 - k * 0.022, 0.5 + 0.5 * cos(a));
        const front = sin(a) > 0;
        const r = f.round(front ? 0 : PI, min(y, 1.455), 0.03 + 0.004 * (k % 2));
        const w = f.round(PI / 2, min(y, 1.455), 0.03);
        return [x + 0.012 * sin(a * 2 + k), y, r[2] * Math.sqrt(max(0, 1 - (x / (abs(w[0]) + 0.02)) ** 2))];
      });
      f.cord(over, 0.0085, rope, f.trunkBones, { nv: 40, line: 0.9 });
    }
    f.cord(ring(f.round(-1.3, 1.02, 0.07), 0.045, 0.075, 1.35), 0.008, rope, f.only('hips'), { nv: 24, line: 0.9 });
    f.cord(ring(f.round(-1.32, 1.01, 0.085), 0.048, 0.085, 1.3), 0.008, rope, f.only('hips'), { nv: 24, line: 0.9 });
  },
};

// ---------- the children ----------

const child = (more: Partial<Build>): Build => ({
  drop: 0.47, flare: 0.13, height: 1.3, head: 0.258, chin: 1.032, neck: 0.99, shoulder: [0.1, 0.942], arm: [0.182, 0.16, 0.12], waist: 0.765, hip: [0.056, 0.625], knee: 0.34, ankle: 0.055, foot: 0.165, neckThick: 0.03, cheek: 1.05, jaw: 1.1,
  trunk: [[0.55, 0.1, 0.078, 0.08], [0.625, 0.105, 0.082, 0.082], [0.7, 0.1, 0.082, 0.074], [0.765, 0.096, 0.08, 0.07], [0.85, 0.102, 0.08, 0.07], [0.915, 0.106, 0.074, 0.068], [0.945, 0.1, 0.064, 0.062], [0.966, 0.078, 0.052, 0.054], [0.982, 0.052, 0.044, 0.046], [0.998, 0.038, 0.038, 0.042]],
  tail: [[0, 0.67, 0.075], [0.01, 0.62, 0.16], [0.03, 0.52, 0.24], [0.07, 0.42, 0.29], [0.13, 0.38, 0.32], [0.2, 0.43, 0.33], [0.22, 0.54, 0.33], [0.17, 0.62, 0.34]], tailThick: 0.033, ...more,
});

const girl: Person = {
  page: [2048, 2048],
  build: child({}),
  manner: { pace: 1.35, lively: 1.4, weight: -0.7, arms: [[0.12, 0.24, 2.45, 0.42], [0.05, 0.3, 0.3, 0.05]], head: [0.1, 0.09], stride: 0.9, tail: 0.5 },
  eyes: [0.172, 0.32, 0.485, 0.085], sizes: [0.15, 0.15, 0.085, 0.085],
  features: { iris: ['#2f5f8f', '#5fa0c4', '#bfe6e2'], lash: '#4a3740', brow: '#8d6a58', lip: '#a5524c', lashes: true, brows: 0.3, up: 0.16 },
  draw(f) {
    const c = { skin: '#f8dcc6', blush: '#ea8f84', root: '#c49d76', mid: '#e8d2ab', tip: '#f8ecd2', dark: '#6b4d47', linen: '#f5ecda', smock: '#e3b357', trim: '#3f8487', leaf: '#7c9a5d', hose: '#5f8f93', boot: '#b0765a', straw: '#c89f66', berry: '#c8625a' };
    const bare = f.piece('bare', 128, 160, art.bare(c.skin, c.blush));
    const lock = [0, 1, 2].map((i) => f.piece(`lock${i}`, 96, 320, art.hair(c.root, c.mid, c.tip, { strands: 4 + i })));
    f.head(f.piece('skin', 620, 300, art.face(c.skin, c.blush, { brow: 0.6 })));
    f.neckPart(bare);
    f.cap(f.piece('scalp', 320, 160, art.scalp(c.root, c.mid)), { brow: 0.76, nape: 0.2 });
    const fringe: [V[], number][] = [
      [[[0, 1.02, 0.03], [-3, 0.92, 0.11], [-9, 0.74, 0.12], [-14, 0.49, 0.085]], 0.19],
      [[[0, 1.02, 0.03], [-16, 0.92, 0.11], [-29, 0.74, 0.12], [-36, 0.46, 0.09]], 0.19],
      [[[0, 1.02, 0.04], [-28, 0.92, 0.11], [-50, 0.72, 0.12], [-60, 0.36, 0.11]], 0.2],
      [[[2, 1.02, 0.03], [8, 0.92, 0.11], [12, 0.74, 0.12], [8, 0.51, 0.085]], 0.18],
      [[[2, 1.02, 0.03], [20, 0.92, 0.11], [31, 0.74, 0.12], [32, 0.45, 0.09]], 0.19],
      [[[2, 1.02, 0.04], [32, 0.92, 0.11], [52, 0.72, 0.12], [62, 0.34, 0.11]], 0.2],
      [[[1, 1.0, 0.07], [2, 0.9, 0.14], [-1, 0.75, 0.15], [-3, 0.57, 0.12]], 0.06],
      [[[0, 1.02, 0.05], [-42, 0.92, 0.13], [-72, 0.68, 0.14], [-82, 0.36, 0.14], [-70, 0.1, 0.12]], 0.2],
      [[[2, 1.02, 0.05], [44, 0.92, 0.13], [74, 0.68, 0.14], [82, 0.36, 0.14], [72, 0.08, 0.12]], 0.2],
    ];
    f.strays([[-104, 0.66], [108, 0.58], [176, 0.4], [-152, 0.56], [140, 0.5]], lock[2]);
    // Parted down the back into two plaits.
    for (let i = 0; i < 12; i++) { const k = i < 6 ? 1 : -1; const az = k * (86 + (i % 6) * 18); f.lock({ at: [[az * 0.95, 1.02, 0.05], [az, 0.84, 0.12], [lerp(az, k * 104, 0.4), 0.5, 0.11 + (i % 6) * 0.008], [k * 102, 0.19, 0.1 + (i % 6) * 0.008]], w: 0.27, rect: lock[i % 3], nv: 11, blunt: 0.4 }); }
    for (let i = 0; i < 5; i++) f.lock({ at: [[116 + i * 32, 0.72, 0.035], [118 + i * 31, 0.3, 0.06], [122 + i * 29, 0.0 - (i % 2) * 0.04, 0.03]], w: 0.3, rect: lock[i % 3], nv: 7, shade: -0.4 });
    for (const [i, [at, w]] of fringe.entries()) f.lock({ at, w, rect: lock[i % 3], nv: 12 });
    for (const at of [[[10, 1.02, 0.05], [30, 1.02, 0.14], [50, 0.95, 0.2]], [[-20, 1.0, 0.06], [-40, 0.96, 0.16], [-62, 0.84, 0.2]]] as V[][]) f.lock({ at, w: 0.05, rect: lock[1], nv: 7, line: 0.7 });
    both((s, k) => {
      f.ear(s, { rect: f.piece('ear', 200, 150, art.ear(c.dark, '#4f3836', '#f0b5a6')), tall: 0.5, wide: 0.2, tilt: 0.4 });
      const from = f.hairAt(-k * 102, 0.2, 0.12);
      const path: V[] = [from, [from[0] + k * 0.012, from[1] - 0.04, from[2] - 0.014], [from[0] + k * 0.02, from[1] - 0.085, from[2] - 0.032], [from[0] + k * 0.03, from[1] - 0.122, from[2] - 0.045]];
      f.plait(path, { r: run([0, 0.027], [0.6, 0.026], [1, 0.016]), turns: 4, rects: [lock[1], lock[2]], bones: f.braidBones(s) });
      const e = path[3];
      const bow = f.piece('bow', 64, 64, art.plain(c.berry));
      f.ball(e, [0.016, 0.012, 0.016], bow, `braid${s}`);
      for (const d of [-1, 1]) f.ball([e[0] + d * 0.024, e[1] + 0.006, e[2] - 0.01], [0.022, 0.013, 0.008], bow, `braid${s}`, { turn: d * 0.45 });
      for (let i = 0; i < 4; i++) f.lock({ loose: true, at: [[e[0], e[1], e[2]], [e[0] + (i - 1.5) * 0.014, e[1] - 0.022, e[2] - 0.008], [e[0] + (i - 1.5) * 0.024 + k * 0.01, e[1] - 0.05 - (i % 2) * 0.012, e[2] - 0.012]], w: 0.09, rect: lock[i % 3], nv: 5, line: 0.8, bones: f.only(`braid${s}`) });
    });
    f.tail(f.piece('fur', 120, 560, art.fur(c.mid, { tip: c.dark, from: 0.66 })), { tip: f.piece('tailtip', 64, 128, art.hair(c.dark, c.dark, '#8a6a5e', { strands: 4 })) });

    // A linen blouse, and over it a loose smock with two big pockets.
    f.trunk({ rect: f.piece('blouse', 320, 120, art.linen(c.linen, { folds: 9 })), top: 0.996, low: 0.8, out: 0.003, nv: 9 });
    f.trunk({ rect: f.piece('yoke', 420, 150, (b) => { art.linen(c.smock, { folds: 6 })(b); art.leaves(c.trim, c.linen, 30, 0.08)(b); }), top: 0.968, low: 0.79, out: (y) => 0.013 + 0.014 * smooth(0.92, 0.79, y), nv: 9 });
    f.skirt({
      rect: f.piece('smock', 1000, 400, (b) => {
        art.linen(c.smock, { folds: 26, low: '#dba548', gather: true, hem: art.leaves(c.trim, c.linen, 36) })(b);
        // Two patch pockets with a row of stitches, and something green in one.
        for (const k of [-1, 1]) {
          const [x, y, w, h] = [b.w * (0.5 + k * 0.125), b.h * 0.36, b.w * 0.052, b.h * 0.2];
          if (k > 0) for (const t of [-0.5, 0, 0.45]) b.blot(b.shape([[x + t * w - 7, y + 8], [x + t * w * 1.5 - 12, y - 30], [x + t * w * 1.7, y - 52], [x + t * w * 1.5 + 12, y - 26], [x + t * w + 7, y + 8]]), c.leaf, 0.95, 2);
          b.blot(b.shape([[x - w, y], [x, y + 5], [x + w, y], [x + w * 0.98, y + h * 0.7], [x + w * 0.6, y + h], [x - w * 0.6, y + h], [x - w * 0.98, y + h * 0.7]]), art.deeper(c.smock, 0.9), 0.95, 4);
          b.line([[x - w, y + 1], [x, y + 6], [x + w, y + 1]], 9, c.trim, 0.9);
          for (let i = 0; i < 9; i++) { const a = PI * (i / 8); b.line([[x + cos(a) * w * 0.82, y + h * 0.35 + sin(a) * h * 0.52], [x + cos(a) * w * 0.82 - sin(a) * 5, y + h * 0.35 + sin(a) * h * 0.52 + cos(a) * 5]], 3, c.linen, 0.9); }
        }
      }),
      top: 0.805, low: 0.335, out: 0.022, flare: (v) => 0.008 * smooth(0, 0.15, v) + 0.1 * v, folds: 9, deep: 0.02, wave: 0.01,
    });
    both((s) => {
      f.sleeve(s, { rect: f.piece('arm', 90, 200, art.bare(c.skin, c.blush)), kind: 0.5, from: 0.16, r: run([0, 0.026], [1, 0.0165]), folds: 0, nv: 7 });
      f.sleeve(s, { rect: f.piece('sleeve', 200, 260, art.linen(c.linen, { folds: 7, gather: true })), to: 0.86, r: run([0, 0.036], [0.3, 0.038], [0.75, 0.044], [0.93, 0.04], [1, 0.024]) });
      f.sleeve(s, { rect: f.piece('puff', 200, 90, art.linen(c.smock, { folds: 7, gather: true })), to: 0.3, r: run([0, 0.046], [0.4, 0.058], [0.8, 0.054], [1, 0.044]), nv: 9 });
      f.cuff(s, f.piece('cuff', 128, 28, art.plain(c.trim)), [0.83, 0.89], 0.024);
      f.hand(s, bare);
      f.leg(s, { rect: f.piece('hose', 180, 320, (b) => { b.wash(c.hose); for (let y = 12; y < b.h; y += 26) b.line([[0, y], [b.w / 2, y + 2], [b.w, y]], 6, c.linen, 0.55); }), r: run([0.16, 0.036], [0.34, 0.04], [0.45, 0.045], [0.625, 0.055]), low: 0.15, folds: 0.02, nv: 14 });
      f.boot(s, { shaft: f.piece('boot', 160, 130, art.leather(c.boot, { creases: 6 })), foot: f.piece('shoe', 130, 130, art.leather(c.boot, { creases: 3, stitch: c.linen })), sole: f.piece('sole', 64, 64, art.plain('#6a4436')), cuff: f.piece('bootcuff', 130, 36, art.linen(c.linen, { folds: 3 })), top: 0.195, r: run([0, 0.046], [0.6, 0.04], [1, 0.037]) });
    });
    // What tells her from anybody else: a basket on her back for whatever she finds.
    const basket = f.piece('basket', 260, 140, art.wicker(c.straw));
    const strap = f.piece('strap', 200, 20, art.leather(c.boot, { creases: 2 }));
    f.basket([0, 0.83, 0.155], [0.088, 0.1, 0.062], basket, f.piece('rim', 200, 20, art.plain(art.deeper(c.straw, 0.85))), 'hat');
    both((_s, k) => f.cord([[k * 0.06, 0.9, 0.1], [k * 0.07, 0.975, 0.052], [k * 0.07, 0.982, -0.02], [k * 0.074, 0.93, -0.083], [k * 0.088, 0.84, -0.085], [k * 0.118, 0.78, -0.02], [k * 0.08, 0.77, 0.1]], [0.011, 0.004], strap, f.trunkBones, { nv: 26, side: [1, 0, 0], line: 0.9 }));
    const fern = f.piece('fern', 64, 200, art.hair('#55723f', c.leaf, '#a9bf78', { strands: 5 }));
    const quill = f.piece('quill', 48, 200, art.hair('#f6efe0', '#8fb3c0', '#476a86', { strands: 5 }));
    for (const [x, h, lean, r] of [[-0.045, 0.16, -0.05, fern], [-0.01, 0.2, -0.03, fern], [0.03, 0.17, 0.045, quill], [0.055, 0.13, 0.07, fern], [0.01, 0.15, 0.02, quill]] as const) f.lock({ loose: true, at: [[x, 0.89, 0.155], [x + lean * 0.5, 0.9 + h * 0.6, 0.165], [x + lean * 1.3, 0.9 + h, 0.19]], w: 0.12, rect: r, bones: f.only('hat'), kind: 0, nv: 7, blunt: 0.9 });
  },
};

const boy: Person = {
  page: [2048, 2048],
  build: child({ drop: 0.6, flare: 0.08, height: 1.33, chin: 1.056, neck: 1.014, shoulder: [0.108, 0.962], waist: 0.78, hip: [0.058, 0.64], knee: 0.35, foot: 0.175, arm: [0.188, 0.165, 0.126], jaw: 1.16,
    trunk: [[0.56, 0.1, 0.08, 0.082], [0.64, 0.104, 0.082, 0.082], [0.715, 0.102, 0.082, 0.074], [0.78, 0.1, 0.081, 0.071], [0.87, 0.109, 0.082, 0.073], [0.935, 0.113, 0.076, 0.071], [0.967, 0.106, 0.066, 0.064], [0.989, 0.082, 0.053, 0.056], [1.006, 0.054, 0.045, 0.048], [1.022, 0.039, 0.039, 0.043]],
    tail: [[0, 0.68, 0.075], [-0.01, 0.66, 0.17], [-0.04, 0.68, 0.26], [-0.08, 0.77, 0.31], [-0.12, 0.88, 0.32], [-0.17, 0.97, 0.31], [-0.24, 0.99, 0.3], [-0.28, 0.93, 0.29]] }),
  manner: { pace: 1.3, lively: 1.5, weight: 1, arms: [[0.14, 0.3, 0.4, 0.05], [-0.3, 0.68, 1.2, 1.15]], head: [-0.08, -0.09], stride: 1, tail: 0.3 },
  eyes: [0.17, 0.328, 0.478, 0.088], sizes: [0.145, 0.138, 0.1, 0.09],
  features: { iris: ['#4b5a22', '#93a43a', '#e2dc7a'], lash: '#4a2f2a', brow: '#a85a30', lip: '#9a4a3c', brows: 1.1, up: 0.1 },
  draw(f) {
    const c = { skin: '#eebd94', blush: '#dd7a5e', root: '#a85a30', mid: '#d98646', tip: '#f0b873', cream: '#f8e8c8', linen: '#f3ead6', blue: '#6d8fb3', vest: '#7f8f55', thread: '#4c5930', hose: '#9a7b5c', boot: '#6f5446', red: '#c8584a', straw: '#e0c482', wicker: '#b98d58' };
    const bare = f.piece('bare', 128, 160, art.bare(c.skin, c.blush));
    const lock = [0, 1, 2].map((i) => f.piece(`lock${i}`, 96, 320, art.hair(c.root, c.mid, c.tip, { strands: 4 + i, ...(i === 1 ? { stripes: c.root } : {}) })));
    f.head(f.piece('skin', 620, 300, art.face(c.skin, c.blush, { brow: 0.62, freckles: '#b8694a' })));
    f.neckPart(bare);
    f.cap(f.piece('scalp', 320, 160, art.scalp(c.root, c.mid)), { brow: 0.78, nape: 0.22 });
    // Short, thick and every way at once.
    for (let i = 0; i < 16; i++) { const az = 74 + (i % 8) * 30; const up = i < 8; f.lock({ at: up ? [[az, 0.96, 0.05], [az + 3, 0.84, 0.13], [az + 8, 0.64, 0.16], [az + (i % 2 ? 24 : -8), 0.44 - (i % 3) * 0.05, 0.29]] : [[az + 12, 0.6, 0.04], [az + 14, 0.44, 0.1], [az + 14, 0.28, 0.1], [az + (i % 2 ? 28 : 0), 0.14 - (i % 3) * 0.05, 0.19]], w: 0.25, thick: 0.22, rect: lock[i % 3], nv: 8 }); }
    f.strays([[-96, 0.8], [110, 0.74], [140, 0.5], [-134, 0.46], [172, 0.66], [-166, 0.3], [88, 0.4]], lock[2]);
    const front: [V[], number][] = [
      [[[10, 1.0, 0.05], [-4, 0.96, 0.14], [-16, 0.78, 0.15], [-26, 0.5, 0.1]], 0.2],
      [[[10, 1.0, 0.05], [-16, 0.95, 0.14], [-38, 0.76, 0.15], [-54, 0.46, 0.13]], 0.21],
      [[[10, 1.0, 0.05], [8, 0.96, 0.14], [6, 0.78, 0.15], [-6, 0.55, 0.1]], 0.18],
      [[[12, 1.0, 0.05], [22, 0.96, 0.14], [26, 0.78, 0.15], [18, 0.5, 0.1]], 0.19],
      [[[12, 1.0, 0.05], [34, 0.95, 0.14], [47, 0.76, 0.15], [46, 0.44, 0.12]], 0.2],
      [[[10, 1.0, 0.06], [-36, 0.94, 0.14], [-64, 0.74, 0.15], [-86, 0.44, 0.24]], 0.27],
      [[[12, 1.0, 0.06], [48, 0.94, 0.14], [70, 0.74, 0.15], [90, 0.42, 0.24]], 0.27],
      [[[-70, 0.66, 0.06], [-80, 0.44, 0.1], [-84, 0.3, 0.09], [-78, 0.18, 0.08]], 0.19],
      [[[70, 0.66, 0.06], [80, 0.44, 0.1], [84, 0.3, 0.09], [78, 0.16, 0.08]], 0.19],
      // And two that stand up.
      [[[30, 1.0, 0.04], [20, 1.02, 0.14], [-4, 1.02, 0.25]], 0.1], [[[170, 1.0, 0.04], [150, 1.0, 0.16], [120, 0.98, 0.28]], 0.1],
    ];
    for (const k of [-1, 1]) f.lock({ at: [[k * 78, 0.84, 0.04], [k * 88, 0.6, 0.06], [k * 92, 0.42, 0.05], [k * 90, 0.24, 0.04]], w: 0.34, rect: lock[0], nv: 7 });
    for (const [i, [at, w]] of front.entries()) f.lock({ at, w: w * 1.05, thick: 0.24, rect: lock[i % 3], nv: 11 });
    both((s) => f.ear(s, { rect: f.piece('ear', 200, 150, art.ear(c.mid, c.root, '#efae94')), tall: 0.48, wide: 0.205, tilt: s === 'L' ? 0.5 : 0.36 }));
    f.tail(f.piece('fur', 120, 560, art.fur(c.mid, { bands: c.root, tip: c.cream, from: 0.86 })), { tip: f.piece('tailtip', 64, 128, art.hair(c.tip, c.cream, '#fffaf0', { strands: 4 })) });

    // A striped smock shirt, a quilted vest, and trousers rolled over his boots.
    const striped = (folds: number): ((b: Brush) => void) => (b) => { art.linen(c.linen, { folds })(b); for (let y = 10; y < b.h; y += 26) b.line([[-6, y], [b.w * 0.3, y + 2], [b.w * 0.7, y - 1], [b.w + 6, y + 1]], 11, c.blue, 0.72); };
    f.trunk({ rect: f.piece('shirt', 360, 190, striped(9)), top: 1.02, low: 0.74, out: 0.004, nv: 11 });
    f.trunk({ rect: f.piece('seat', 240, 100, art.linen(c.hose, { folds: 6 })), top: 0.8, low: 0.6, out: 0, shut: true, nv: 7, line: 0 });
    f.skirt({ rect: f.piece('tail', 460, 130, striped(13)), top: 0.785, low: 0.555, out: 0.006, flare: (v) => 0.03 * v, folds: 8, deep: 0.009, nu: 40, nv: 8 });
    both((s) => {
      f.sleeve(s, { rect: f.piece('arm', 90, 200, art.bare(c.skin, c.blush)), kind: 0.5, from: 0.12, r: run([0, 0.029], [0.5, 0.027], [1, 0.0175]), folds: 0, nv: 8 });
      f.sleeve(s, { rect: f.piece('sleeve', 200, 200, striped(6)), to: 0.62, r: run([0, 0.042], [0.25, 0.047], [1, 0.044]), nv: 13 });
      f.cuff(s, f.piece('roll', 160, 36, art.linen(c.linen, { folds: 3 })), [0.57, 0.66], 0.042);
      f.hand(s, bare);
      f.leg(s, { rect: f.piece('hose', 260, 300, (b) => { art.linen(c.hose, { folds: 7 })(b); b.blot(b.shape([[b.w * 0.42, b.h * 0.5], [b.w * 0.6, b.h * 0.49], [b.w * 0.61, b.h * 0.66], [b.w * 0.43, b.h * 0.67]]), c.vest, 0.85, 3); for (let i = 0; i < 6; i++) b.line([[b.w * (0.43 + i * 0.032), b.h * 0.475], [b.w * (0.435 + i * 0.032), b.h * 0.51]], 3, c.linen, 0.9); }), r: run([0.2, 0.06], [0.28, 0.06], [0.35, 0.059], [0.5, 0.06], [0.64, 0.06]), low: 0.215, folds: 0.05, nv: 15 });
      f.s.tube({ path: [0.245, 0.222, 0.2].map((y): V => [(s === 'L' ? -1 : 1) * 0.07, y, 0.004]), r: (v) => [0.06 + 0.006 * sin(v * PI), 0.064 + 0.006 * sin(v * PI)], nu: 12, nv: 4, rect: f.piece('turn', 160, 36, art.linen(c.hose, { folds: 3, low: '#c2a27e' })), bones: f.legBones(s) });
      f.boot(s, { shaft: f.piece('boot', 160, 130, art.leather(c.boot, { creases: 6 })), foot: f.piece('shoe', 130, 130, art.leather(c.boot, { creases: 3, stitch: c.straw })), sole: f.piece('sole', 64, 64, art.plain('#443430')), top: 0.24, r: run([0, 0.05], [0.6, 0.043], [1, 0.04]) });
    });
    f.panel({ rect: f.piece('vest', 420, 200, art.quilted(c.vest, c.thread, 30, c.straw)), from: 0.62, to: 2 * PI - 0.62, top: 1.002, low: (k) => 0.765 - 0.02 * sin(k * PI), out: 0.013, flare: 0.014, folds: 2, deep: 0.003, nu: 16, nv: 9, bones: f.trunkBones, thick: 0.01 });
    f.cord(Array.from({ length: 13 }, (_, i): V => { const a = (i / 12 - 0.5) * 2 * PI; return f.round(a, 1.008 - 0.012 * cos(a), 0.01); }), [0.011, 0.014], f.piece('scarf', 160, 48, art.linen(c.red, { folds: 6 })), f.trunkBones, { nv: 22, line: 1, nu: 8 });
    for (const k of [-1, 1]) f.lock({ loose: true, at: [f.round(0.02, 0.992, 0.016), f.round(0.14 * k, 0.965, 0.024), f.round(0.24 * k, 0.925, 0.018)], w: 0.13, rect: f.piece('scarf', 160, 48, () => {}), bones: f.trunkBones, kind: 0, nv: 6 });
    // What tells him from anybody else: a fisherman's basket at his side, with something in it, and a hat too big for him.
    const strap = f.piece('strap', 200, 20, art.leather(c.boot, { creases: 2 }));
    const side = f.round(2.05, 0.66, 0.062);
    f.basket([side[0], 0.63, side[2]], [0.056, 0.055, 0.05], f.piece('creel', 260, 120, art.wicker(c.wicker)), f.piece('rim', 200, 20, art.plain(art.deeper(c.wicker, 0.8))), 'hem3');
    f.lock({ loose: true, at: [[side[0], 0.67, side[2] + 0.02], [side[0] - 0.004, 0.735, side[2] + 0.03], [side[0] - 0.012, 0.79, side[2] + 0.02]], w: 0.14, rect: f.piece('fish', 64, 128, art.hair('#e9efe8', '#9fb8c2', '#5f7f93', { strands: 5 })), bones: f.only('hem3'), kind: 0, nv: 6, blunt: 0.2 });
    f.cord([[side[0] - 0.045, 0.68, side[2] - 0.02], [-0.108, 0.76, -0.045], [-0.06, 0.84, -0.096], [0.01, 0.915, -0.102], [0.075, 0.992, -0.045], [0.08, 0.995, 0.035], [0.0, 0.88, 0.094], [side[0] + 0.045, 0.69, side[2] + 0.01]], [0.012, 0.004], strap, f.trunkBones, { nv: 36, side: [0.6, 0.8, 0], line: 0.9 });
    f.reedHat(f.piece('reed', 420, 180, art.reed(c.straw, c.blue)), { r: 0.185, at: [0.01, 0.9, 0.118], tip: 0.2, deep: 0.085, crown: 0.5 });
    f.cord([[0.07, 0.95, 0.12], [0.064, 1.012, 0.035], [0.04, 1.0, -0.04], [0, 0.965, -0.083], [-0.04, 1.0, -0.04], [-0.064, 1.012, 0.035], [-0.07, 0.95, 0.12]], 0.003, strap, f.trunkBones, { nv: 20 });
  },
};

export const FOLK: Record<CatId, Person> = { 'cat-girl': girl, 'cat-woman': woman, 'cat-boy': boy, 'cat-man': man };

/** `less` below 1 draws them of fewer corners. */
export function drawn(id: CatId, less = 1): { figure: Figure; page: Page } {
  const { build, draw, page: [w, h] } = FOLK[id];
  const page = new Page(w, h);
  const figure = new Figure(build, page, less);
  draw(figure);
  return { figure, page };
}
