/** How the things the cat people wear and are made of are painted: linen, quilting, weaving, reed, leather, hair, fur and skin; and the features of a face. */
import * as THREE from 'three';
import { Brush, between, chance, shaded, type P } from './paint-page';

const { PI, sin, cos, min } = Math;
type Paint = (b: Brush) => void;
/** Violet, as all shadow on this paper is. */
const DUSK = '#7a6596';

/** Plain cloth with folds drawn down it. `hem` is a border painted along the bottom. */
export const linen = (c: string, o: { folds?: number; low?: string; hem?: (b: Brush) => void; gather?: boolean; slant?: number } = {}): Paint => (b) => {
  const { w, h } = b;
  b.wash(c, o.low ?? between(c, '#fff8ea', 0.15));
  const n = o.folds ?? 9;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.2 + b.any() * 0.6) / n) * w;
    const from = b.any() * 0.12 * h;
    const to = h * (0.4 + b.any() * 0.55);
    const lean = ((o.slant ?? 0) + (b.any() - 0.5) * 0.12) * w * 0.6;
    // A soft fold of shadow with the pencil at its edge.
    const wide = (0.012 + b.any() * 0.03) * w;
    b.blot(b.shape([[x, from], [x + lean * 0.4 + wide, (from + to) * 0.5], [x + lean + wide * 0.3, to], [x + lean * 0.5 - wide * 0.2, (from + to) * 0.55]]), DUSK, 0.17, 1);
    b.line([[x, from], [x + lean * 0.5, (from + to) / 2], [x + lean, to]], 2.2, shaded(c, 0.52), 0.55);
  }
  b.pool('top', deeper(c, 0.6), h * 0.06, 0.4);
  if (o.gather) for (let i = 0; i < w / 9; i++) { const x = b.any() * w; b.line([[x, 0], [x + (b.any() - 0.5) * 8, h * (0.05 + b.any() * 0.1)]], 1.8, shaded(c, 0.5), 0.6); }
  b.pool('bottom', deeper(c, 0.62), h * 0.035, 0.55);
  o.hem?.(b);
};
export const deeper = (c: string, k: number) => between('#000000', c, k);

/** A painted border of leaves and dots, `from` the bottom. */
export const leaves = (c: string, second: string, tall: number, from = 0.03) => (b: Brush): void => {
  const { w, h } = b;
  const y = h * (1 - from) - tall;
  b.line([[0, y + tall], [w * 0.5, y + tall + 1], [w, y + tall]], 2.4, c, 0.75).line([[0, y], [w * 0.5, y - 1], [w, y]], 2, c, 0.6);
  const n = Math.round(w / (tall * 1.35));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * w;
    const r = tall * 0.34;
    for (const k of [-1, 1]) b.blot(b.shape([[x, y + tall * 0.86], [x + k * r * 1.15, y + tall * 0.55], [x + k * r * 1.1, y + tall * 0.16], [x + k * r * 0.25, y + tall * 0.5]]), c, 0.8, 1);
    b.spot(x, y + tall * 0.2, r * 0.36, r * 0.36, second, 0.95, 1);
    b.spot(x + (w / n) / 2, y + tall * 0.55, r * 0.24, r * 0.24, second, 0.75, 1);
  }
};

/** Two layers sewn together in diamonds, each a little puffed. */
export const quilted = (c: string, thread: string, size: number, trim?: string): Paint => (b) => {
  const { w, h } = b;
  b.wash(c, deeper(c, 0.94));
  for (let y = -size; y < h + size; y += size) for (let x = ((y / size) & 1) * (size / 2) - size; x < w + size; x += size) {
    b.cloud(x + size * 0.42, y + size * 0.36, size * 0.4, '#fff3e0', 0.2).cloud(x + size * 0.6, y + size * 0.72, size * 0.42, deeper(c, 0.5), 0.28);
  }
  const n = Math.ceil((w + h * 1.2) / (size * 1));
  for (let i = -Math.ceil(h / size); i < n; i++) for (const k of [-1, 1]) {
    const x = k > 0 ? i * size : w - i * size;
    b.line([[x, 0], [x + k * h * 0.25 + (b.any() - 0.5) * 2, h * 0.5], [x + k * h * 0.5, h]], 1.9, thread, 0.6);
  }
  if (trim) {
    const t = size * 0.5;
    b.ctx.fillStyle = trim;
    b.ctx.globalAlpha = 0.92;
    b.ctx.fillRect(-9, h - t, w + 18, t + 9);
    b.ctx.fillRect(-9, -9, t + 9, h + 18);
    b.ctx.fillRect(w - t, -9, t + 9, h + 18);
    b.ctx.globalAlpha = 1;
    b.line([[t, 0], [t + 1, h * 0.5], [t, h - t], [t, h - t]], 2, shaded(trim, 0.5), 0.7).line([[w - t, 0], [w - t - 1, h * 0.5], [w - t, h - t]], 2, shaded(trim, 0.5), 0.7).line([[t, h - t], [w / 2, h - t - 1], [w - t, h - t]], 2, shaded(trim, 0.5), 0.7);
  }
  b.pool('bottom', deeper(c, 0.5), h * 0.05, 0.4);
};

/** Bands woven across, with diamonds in the middle one. */
export const woven = (c: string, second: string, third: string, along = true, fringe = 0): Paint => (b) => {
  const { ctx } = b;
  const [l, t] = along ? [b.w, b.h] : [b.h, b.w];
  b.wash(c);
  ctx.save();
  if (!along) { ctx.translate(b.w, 0); ctx.rotate(PI / 2); }
  const band = (y: number, h: number, colour: string) => { ctx.globalAlpha = 0.85; ctx.fillStyle = colour; ctx.fillRect(-9, y * t, l + 18, h * t); ctx.globalAlpha = 1; };
  band(0.1, 0.1, second); band(0.8, 0.1, second); band(0.245, 0.035, third); band(0.72, 0.035, third);
  const step = t * 0.5;
  for (let x = step / 2; x < l; x += step) {
    b.blot(b.shape([[x, t * 0.33], [x + step * 0.27, t * 0.5], [x, t * 0.67], [x - step * 0.27, t * 0.5]]), second, 0.9, 1);
    b.spot(x, t * 0.5, step * 0.07, step * 0.07, third, 0.95, 1);
    b.spot(x + step / 2, t * 0.5, step * 0.06, step * 0.06, third, 0.85, 1);
  }
  for (let x = 0; x < l; x += 5) b.line([[x, 0], [x + 1, t / 2], [x, t]], 0.9, shaded(c, 0.5), 0.22);
  if (fringe) {
    for (let y = -4; y < t; y += 5) b.line([[l * (1 - fringe), y], [l * (1 - fringe / 2), y + 3], [l, y + (b.any() - 0.5) * 6]], 2.4, shaded(b.any() < 0.5 ? second : c, 0.62), 0.75);
  }
  ctx.restore();
};

/** Reed plaited round and round from the middle (the top of the piece) to the rim. */
export const reed = (c: string, band?: string): Paint => (b) => {
  const { w, h } = b;
  b.wash(c, deeper(c, 0.96));
  const rows = 11;
  for (let j = 0; j < rows; j++) {
    const y = ((j + 1) / rows) * h;
    b.line([[0, y], [w / 2, y + 1], [w, y]], 2.2, shaded(c, 0.52), 0.6);
    const n = 20 + j * 2;
    for (let i = 0; i < n; i++) { const x = ((i + (j & 1) * 0.5) / n) * w; b.line([[x, y - h / rows], [x + w / n * 0.45, y - h / rows / 2], [x + w / n * 0.5, y]], 1.5, shaded(c, 0.6), 0.5); if (b.any() < 0.3) b.cloud(x, y - h / rows / 2, h / rows, deeper(c, 0.65), 0.3); }
  }
  if (band) { b.ctx.globalAlpha = 0.9; b.ctx.fillStyle = band; b.ctx.fillRect(-9, h * 0.47, w + 18, h * 0.1); b.ctx.globalAlpha = 1; b.line([[0, h * 0.47], [w / 2, h * 0.468], [w, h * 0.47]], 2, shaded(band, 0.5), 0.7).line([[0, h * 0.57], [w / 2, h * 0.572], [w, h * 0.57]], 2, shaded(band, 0.5), 0.7); }
  b.pool('bottom', deeper(c, 0.55), h * 0.08, 0.5);
};

/** Split willow, woven over and under. */
export const wicker = (c: string): Paint => (b) => {
  const { w, h } = b;
  b.wash(c, deeper(c, 0.85));
  const [n, rows] = [18, 9];
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const [x, y, s, t] = [((i + (j & 1) * 0.5) / n) * w, (j / rows) * h, w / n, h / rows];
    b.blot(b.shape([[x, y + t * 0.5], [x + s * 0.5, y + t * 0.08], [x + s, y + t * 0.5], [x + s * 0.5, y + t * 0.92]]), deeper(c, 0.86 + b.any() * 0.14), 0.75, 2);
  }
  b.pool('bottom', deeper(c, 0.5), h * 0.15, 0.4);
};

/** Soft leather or felt, a little worn: paler where it rubs, creased where it bends. */
export const leather = (c: string, o: { creases?: number; stitch?: string } = {}): Paint => (b) => {
  const { w, h } = b;
  b.wash(c, deeper(c, 0.9));
  for (let i = 0; i < 5; i++) b.cloud(b.any() * w, b.any() * h, h * 0.2, '#ffe9c8', 0.16);
  for (let i = 0; i < (o.creases ?? 5); i++) { const [x, y] = [b.any() * w, h * (0.3 + b.any() * 0.6)]; b.line([[x, y], [x + w * 0.1, y + 5], [x + w * 0.24, y - 2]], 2.2, shaded(c, 0.48), 0.6); }
  if (o.stitch) for (let x = 4; x < w; x += 12) b.line([[x, h * 0.12], [x + 6, h * 0.12]], 2, o.stitch, 0.8);
  b.pool('top', deeper(c, 0.5), h * 0.08, 0.5).pool('bottom', deeper(c, 0.5), h * 0.1, 0.5);
};

/** Hair along the piece: root at the top, tip at the bottom. */
export const hair = (root: string, mid: string, tip: string, o: { strands?: number; stripes?: string } = {}): Paint => (b) => {
  const { w, h, ctx } = b;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, root); g.addColorStop(0.42, mid); g.addColorStop(0.78, mid); g.addColorStop(1, tip);
  ctx.fillStyle = g;
  ctx.fillRect(-9, -9, w + 18, h + 18);
  for (let i = 0; i < 5; i++) b.cloud(b.any() * w, b.any() * h, h * 0.18, b.any() < 0.5 ? root : tip, 0.25);
  if (o.stripes) for (const y of [0.2, 0.42, 0.64]) b.blot(b.shape([[-5, h * y], [w * 0.5, h * (y + 0.05)], [w + 5, h * y], [w + 5, h * (y + 0.08)], [w * 0.5, h * (y + 0.12)], [-5, h * (y + 0.08)]]), o.stripes, 0.55, 2);
  const n = o.strands ?? 5;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.15 + b.any() * 0.7) / n) * w;
    const mid_ = w / 2 + (x - w / 2) * 0.9;
    const from = b.any() * 0.5;
    b.line([[x, h * from], [mid_ + (b.any() - 0.5) * 5, h * (from + 0.3)], [w / 2 + (x - w / 2) * 0.7, h * min(1, from + 0.55 + b.any() * 0.3)]], 1.8 + b.any() * 2.4, i % 4 === 1 ? shaded(tip, 1.05) : shaded(root, 0.78), 0.3 + b.any() * 0.4);
  }
};
/** The close cap under the locks. */
export const scalp = (root: string, mid: string): Paint => (b) => {
  const { w, h } = b;
  b.wash(root, mid);
  for (let i = 0; i < 46; i++) { const x = (i / 46) * w; b.line([[x, h * b.any() * 0.3], [x + (b.any() - 0.5) * 6, h * 0.6], [x, h]], 2.2, shaded(root, 0.7), 0.5); }
};

/** The back of a cat's ear, and its hollow. */
export const ear = (fur: string, tip: string, inner: string): Paint => (b) => {
  const { w, h, ctx } = b;
  b.wash(fur, tip);
  for (let i = 0; i < 16; i++) { const x = b.any() * w * 0.5; const y = b.any() * h; b.line([[x, y], [x + 2, y + h * 0.08], [x + 1, y + h * 0.16]], 1.8, shaded(fur, 0.62), 0.6); }
  ctx.fillStyle = inner;
  ctx.fillRect(w * 0.5, -9, w * 0.5 + 9, h + 18);
  b.cloud(w * 0.75, h * 0.2, h * 0.5, '#c65f62', 0.45).cloud(w * 0.75, h * 0.75, h * 0.3, '#fff0e2', 0.4);
  // Long pale hairs fan out from the base, and the rim of fur comes round to the front.
  for (let i = 0; i < 22; i++) { const k = (i / 21 - 0.5) * 2; b.line([[w * (0.75 + k * 0.17), -6], [w * (0.75 + k * 0.17) + k * 5, h * 0.2], [w * (0.75 + k * 0.13) + k * 9, h * (0.46 + b.any() * 0.26 * (1 - 0.5 * k * k))]], 6, i % 3 ? '#fff6ea' : '#f0c8b8', 0.85); }
  for (const x of [0.5, 1]) { const k = x === 1 ? -1 : 1; b.blot(b.shape([[w * x - k * 9, -9], [w * x + k * w * 0.045, -9], ...Array.from({ length: 9 }, (_, i): P => [w * x + k * w * (i % 2 ? 0.03 : 0.055), h * ((i + 1) / 9)]), [w * x - k * 9, h + 9]]), fur, 0.95, 1); }
};
export const fur = (c: string, o: { bands?: string; tip?: string; from?: number; under?: string } = {}): Paint => (b) => {
  const { w, h } = b;
  b.wash(c);
  const jag = (y: number, tall: number, colour: string, alpha: number) => {
    const edge = (at: number, k: number): P[] => Array.from({ length: 15 }, (_, i): P => [(i / 14) * (w + 12) - 6, at + k * (i % 2 ? h * 0.008 : -h * 0.006) * (0.6 + b.any())]);
    b.blot(b.shape([...edge(y, 1), ...edge(y + tall, 1).reverse()]), colour, alpha, 2);
  };
  if (o.bands) for (let i = 0; i < 6; i++) jag(h * (0.2 + i * 0.105), h * 0.045, o.bands, 0.62);
  if (o.tip) jag(h * (o.from ?? 0.82), h, o.tip, 0.92);
  for (let i = 0; i < 60; i++) { const [x, y] = [b.any() * w, b.any() * h]; b.line([[x, y], [x + (b.any() - 0.5) * 4, y + h * 0.012], [x, y + h * 0.028]], 1.9, shaded(y > h * (o.from ?? 0.82) && o.tip ? o.tip : c, b.any() < 0.35 ? 1.2 : 0.66), 0.6); }
};

/** A bare head laid out flat: the face in the middle, blushing, with the shadow of the fringe on the brow. */
export const face = (skin: string, blush: string, o: { brow?: number; freckles?: string; shadow?: (az: number) => number } = {}): Paint => (b) => {
  const { w, h } = b;
  b.wash(skin);
  const at = (az: number, y: number): P => [w * (0.5 + az / 360), h * (1 - y)];
  for (const k of [-1, 1]) {
    b.cloud(...at(k * 37, 0.24), w * 0.062, blush, 0.46, 0.72);
    b.cloud(...at(k * 30, 0.245), w * 0.03, blush, 0.2, 0.7);
    // Two or three short strokes of the pencil, as blushes are drawn.
    for (let i = 0; i < 3; i++) { const [x, y] = at(k * 35 + (i - 1) * 4.6, 0.237); b.line([[x + 3, y - 5], [x - 3, y + 5]], 1.5, shaded(blush, 0.85), 0.5); }
    if (o.freckles) for (let i = 0; i < 6; i++) { const [x, y] = at(k * (11 + b.any() * 24), 0.19 + b.any() * 0.055); b.spot(x, y, 1.6, 1.4, o.freckles, 0.7, 0.5); }
  }
  b.cloud(...at(0, 0.195), w * 0.014, blush, 0.55).cloud(...at(0, 0.03), w * 0.03, blush, 0.25);
  const shade = o.shadow ?? ((az) => (o.brow ?? 0.63) + 0.02 * sin(az * 0.09 + 0.6) - 0.16 * Math.max(0, Math.abs(az) / 90 - 0.35));
  const edge = Array.from({ length: 50 }, (_, i): P => at(-170 + i * (340 / 49), shade(-170 + i * (340 / 49))));
  b.blot(b.shape([...edge, [w + 9, -20], [-9, -20]]), '#b06a86', 0.34, 1);
};
export const bare = (skin: string, blush: string): Paint => (b) => { b.wash(skin); b.cloud(b.w / 2, b.h * 0.9, b.h * 0.3, blush, 0.3); };
export const plain = (c: string): Paint => (b) => { b.wash(c).pool('bottom', deeper(c, 0.6), b.h * 0.15, 0.4); };

// ---------- a face's features ----------

export interface Features { iris: [string, string, string]; lash: string; brow: string; lip: string; /** Long lashes. */ lashes?: boolean; /** How thick the brows are. */ brows?: number; /** How the outer corner of the eye is set: up is above 0. */ up?: number; /** How far the lids come down of themselves, 0 to 1. */ lid?: number; /** A line down the side of the nose. */ nose?: boolean }

/** Sixteen small drawings on one sheet: eyes, brows, mouths and a nose. Each is from -1 to 1 both ways; out is to the right. */
export function features(f: Features): THREE.Texture {
  if (typeof document === 'undefined') {
    const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    none.needsUpdate = true;
    return none;
  }
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * 4;
  const ctx = canvas.getContext('2d')!;
  const draw = (i: number, paint: (b: Brush) => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect((i % 4) * cell, Math.floor(i / 4) * cell, cell, cell);
    ctx.clip();
    ctx.translate((i % 4) * cell, Math.floor(i / 4) * cell);
    paint(new Brush(ctx, cell, cell, chance(i + 40)));
    ctx.restore();
  };
  const at = (x: number, y: number): P => [cell * (0.5 + x / 2), cell * (0.5 + y / 2)];
  const many = (l: readonly P[]): P[] => l.map(([x, y]) => at(x, y));
  const up = f.up ?? 0.1;
  /** The opening of the eye, by how far the lid has come down. */
  const lid = f.lid ?? 0;
  const upper = (k0: number): P[] => { const k = lid + k0 * (1 - lid); return [[-0.66, 0.2], [-0.5, -0.16 + k * 0.28], [-0.16, -0.47 + k * 0.5], [0.24, -0.5 + k * 0.5], [0.56, -0.27 + k * 0.3], [0.74, 0.02 - up * 0.4]]; };
  const lower: P[] = [[0.62, 0.3 - up * 0.3], [0.3, 0.5], [-0.1, 0.52], [-0.46, 0.4]];
  for (const [i, k] of [[0, 0], [1, 1]] as const) {
    draw(i, (b) => {
      const open = b.shape(many([...upper(k), ...lower]));
      ctx.fillStyle = '#fffaf2';
      ctx.fill(open);
      ctx.save();
      ctx.clip(open);
      // The lid's own shadow on the eye.
      b.blot(b.shape(many([...upper(k), [0.6, 0.02 + k * 0.3], [0.1, -0.2 + k * 0.42], [-0.45, 0.06 + k * 0.2]])), '#a79ac4', 0.5, 1);
      ctx.restore();
    });
    draw(4 + i, (b) => {
      const top = upper(k);
      const wing: P = [0.9, -0.13 - up * 0.5];
      // The upper lid is one tapered shape, thickest over the outer half.
      const thick = [0.02, 0.07, 0.1, 0.125, 0.14, 0.1];
      b.blot(b.shape(many([...top, wing, ...top.map(([x, y], n): P => [x + (n > 3 ? 0.05 : 0), y - thick[n]]).reverse()])), f.lash, 0.96, 2);
      if (f.lashes) for (const [x, y, dx, dy] of [[0.6, -0.33, 0.2, -0.17], [0.72, -0.15, 0.24, -0.1], [0.42, -0.5, 0.12, -0.17]] as const) b.line(many([[x - 0.05, y + k * 0.3 + 0.07], [x + dx * 0.6, y + k * 0.3 + dy * 0.45], [x + dx, y + k * 0.3 + dy]]), 11, f.lash, 0.95);
      const c = lid + k * (1 - lid);
      b.line(many([[-0.4, -0.5 + c * 0.3], [-0.05, -0.71 + c * 0.32], [0.35, -0.72 + c * 0.32], [0.68, -0.48 + c * 0.2]]), 5, '#a8584c', 0.7);
      b.line(many([[0.66, 0.24 - up * 0.3], [0.36, 0.5], [0.02, 0.555]]), 7, f.lash, 0.62);
      b.line(many([[-0.58, 0.3], [-0.4, 0.45], [-0.2, 0.53]]), 3.5, '#a8584c', 0.5);
    });
  }
  draw(6, (b) => {
    // Shut: one curve, like a smile.
    b.line(many([[-0.66, 0.12], [-0.36, 0.33], [0.08, 0.4], [0.5, 0.28], [0.8, 0.02 - up * 0.4]]), 16, f.lash, 0.95);
    if (f.lashes) for (const [x, y, dx, dy] of [[0.62, 0.2, 0.16, 0.1], [0.44, 0.31, 0.1, 0.14], [0.2, 0.38, 0.05, 0.14]] as const) b.line(many([[x, y], [x + dx, y + dy]]), 7, f.lash, 0.85);
    b.line(many([[-0.3, 0], [0.1, 0.06], [0.48, -0.03]]), 4, '#a8584c', 0.4);
  });
  draw(3, (b) => {
    const [deep, mid, bright] = f.iris;
    const [x, y] = at(-0.02, 0.03);
    const [rx, ry] = [cell * 0.185, cell * 0.245];
    const path = new Path2D();
    path.ellipse(x, y, rx, ry, 0, 0, PI * 2);
    ctx.fillStyle = mid;
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    b.cloud(x, y - ry * 0.9, rx * 1.9, deep, 1).cloud(x, y - ry * 0.5, rx * 1.3, deep, 0.7);
    // Light pools at the bottom, where the wash ran.
    b.cloud(x, y + ry * 0.75, rx * 1.1, bright, 1, 0.8).cloud(x - rx * 0.2, y + ry * 0.55, rx * 0.7, bright, 0.8);
    for (let i = 0; i < 9; i++) { const a = PI * (0.12 + (i / 8) * 0.76); b.line([[x + cos(a) * rx * 0.45, y + sin(a) * ry * 0.45], [x + cos(a) * rx * 0.85, y + sin(a) * ry * 0.85]], 2.5, shaded(deep, 0.9), 0.35); }
    ctx.restore();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = shaded(deep, 0.75); ctx.lineWidth = 6; ctx.stroke(path); ctx.globalAlpha = 1;
    b.spot(x, y - ry * 0.02, rx * 0.36, ry * 0.5, deeper(deep, 0.42), 0.95, 2);
    b.spot(x + rx * 0.4, y - ry * 0.46, rx * 0.34, ry * 0.25, '#ffffff', 1, 0);
    b.spot(x - rx * 0.42, y + ry * 0.42, rx * 0.17, ry * 0.12, '#ffffff', 0.85, 0);
  });
  draw(7, (b) => {
    const k = f.brows ?? 1;
    b.blot(b.shape(many([[-0.58, 0.14], [-0.5, 0.0 - k * 0.05], [0.1, -0.15 - k * 0.07], [0.78, 0.02], [0.1, -0.07 + k * 0.03], [-0.48, 0.1 + k * 0.05]])), f.brow, 0.85, 2);
  });
  const inside = (b: Brush, shape: readonly P[], tongue: P, r: number, teeth = true) => {
    const path = b.shape(many(shape));
    ctx.fillStyle = '#8c3b41';
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    b.cloud(...at(...tongue), cell * r, '#e88a82', 1, 0.7).cloud(...at(...tongue), cell * r * 0.8, '#f0a095', 0.8, 0.7);
    if (teeth) { ctx.fillStyle = '#fff8ee'; ctx.fillRect(...at(-0.6, shape[1][1] - 0.25), cell * 0.6, cell * 0.19); }
    ctx.restore();
    b.line([...many(shape), at(...shape[0])], 5.5, f.lip, 0.9);
  };
  draw(8, (b) => {
    b.line(many([[-0.5, -0.06], [-0.24, 0.05], [0, 0.03], [0.24, 0.05], [0.5, -0.06]]), 8, f.lip, 0.95);
    b.line(many([[-0.16, 0.24], [0, 0.27], [0.16, 0.24]]), 5, '#c97a68', 0.55);
  });
  draw(9, (b) => inside(b, [[-0.34, -0.04], [0, -0.05], [0.34, -0.04], [0.16, 0.16], [-0.16, 0.16]], [0, 0.2], 0.12, false));
  draw(10, (b) => inside(b, [[-0.42, -0.1], [0, -0.1], [0.42, -0.1], [0.26, 0.26], [0, 0.36], [-0.26, 0.26]], [0, 0.34], 0.17));
  draw(11, (b) => inside(b, [[-0.48, -0.14], [0, -0.13], [0.48, -0.14], [0.36, 0.34], [0, 0.56], [-0.36, 0.34]], [0, 0.5], 0.22));
  draw(12, (b) => inside(b, [[-0.2, 0.02], [0, -0.16], [0.2, 0.02], [0.16, 0.24], [0, 0.32], [-0.16, 0.24]], [0, 0.34], 0.1, false));
  draw(13, (b) => inside(b, [[-0.34, 0], [0, -0.3], [0.34, 0], [0.32, 0.5], [0, 0.78], [-0.32, 0.5]], [0, 0.66], 0.24));
  // The nose: a touch of shadow under it, and a dot of light.
  draw(14, (b) => { if (f.nose) b.line(many([[0.1, -0.9], [0.13, -0.5], [0.17, -0.1], [0.2, 0.06], [0.13, 0.18]]), 6, '#9c5a45', 0.6); b.blot(b.shape(many([[-0.02, 0.1], [0.12, 0.17], [0.02, 0.25], [-0.08, 0.2]])), '#c06a5e', 0.75, 1); b.line(many([[0.02, -0.1], [0.07, 0.08], [0.1, 0.16]]), 4, '#b9685a', 0.5); });
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return t;
}
