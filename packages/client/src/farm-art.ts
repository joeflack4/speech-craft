/** Pictures of the farm, all our own: soil, each stage of each crop, saplings, and what you harvest and cook. */
import { B, BLOCKS, CROPS, SAPLING_IDS, hash } from '@speech-craft/shared';

/** A colour for a pixel of a 16 by 16 tile, or nothing. y is 0 at the top. */
type Paint = (x: number, y: number) => string | null;
export type Ctx = CanvasRenderingContext2D;

const GREEN = '#52b55a';
const DARK = '#2f9a62';
const LIGHT = '#7fd36c';
const STICK = '#8a6236';

/** Draws with rectangles, circles and lines, and hands back the tile as a painter. */
export function drawn(draw: (ctx: Ctx) => void): Paint {
  let data: Uint8ClampedArray | undefined;
  return (x, y) => {
    if (!data) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      draw(ctx);
      data = ctx.getImageData(0, 0, 16, 16).data;
    }
    const i = (y * 16 + x) * 4;
    return data[i + 3] > 127 ? `rgb(${data[i]},${data[i + 1]},${data[i + 2]})` : null;
  };
}
export const rect = (ctx: Ctx, colour: string, x: number, y: number, w = 1, h = 1) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };
export function disc(ctx: Ctx, colour: string, x: number, y: number, rx: number, ry = rx): void {
  for (let py = Math.floor(y - ry); py <= y + ry; py++) {
    for (let px = Math.floor(x - rx); px <= x + rx; px++) if (((px + 0.5 - x) / rx) ** 2 + ((py + 0.5 - y) / ry) ** 2 <= 1) rect(ctx, colour, px, py);
  }
}

/** Grain: straight stalks, with fat golden tufts when ripe. */
function goldtuft(ctx: Ctx, stage: number): void {
  const height = [4, 7, 11, 13][stage];
  for (const [i, x] of [2, 6, 10, 13].entries()) {
    const top = 16 - height + (i % 2);
    rect(ctx, stage === 3 ? '#c9a43c' : i % 2 ? DARK : GREEN, x, top, 1, 16 - top);
    rect(ctx, stage === 3 ? '#c9a43c' : LIGHT, x + (i % 2 ? -1 : 1), top + Math.floor(height / 2), 1, 2);
    if (stage === 2) rect(ctx, LIGHT, x - 1, top, 3, 2);
    if (stage === 3) { disc(ctx, '#f0c33c', x + 0.5, top + 1.5, 2, 3); rect(ctx, '#fff0a0', x, top - 1, 1, 3); }
  }
}

/** A root: round leaves, then a pale round moon that pushes up out of the ground. */
function moonroot(ctx: Ctx, stage: number): void {
  if (stage === 0) { for (const x of [5, 11]) { rect(ctx, DARK, x, 14, 1, 2); disc(ctx, LIGHT, x + 0.5, 13.5, 1.6, 1.2); } return; }
  const top = [0, 10, 6, 3][stage];
  for (const [x, lean] of [[5, -2], [8, 0], [11, 2]]) {
    for (let y = top + (lean ? 2 : 0); y < 16; y++) rect(ctx, DARK, x + Math.round((lean * (16 - y)) / 14), y);
    disc(ctx, lean ? GREEN : LIGHT, x + lean + 0.5, top + (lean ? 3 : 1), 2, 1.8);
  }
  if (stage === 2) disc(ctx, '#e4e9ff', 8, 15, 3, 2);
  if (stage === 3) {
    disc(ctx, '#8f9cd8', 8, 12, 5.6, 4.6);
    disc(ctx, '#e4e9ff', 8, 12, 4.6, 3.8);
    disc(ctx, '#ffffff', 6.5, 10.5, 1.6, 1.2);
    rect(ctx, '#8f9cd8', 9, 13, 3, 1);
  }
}

/** A vine that winds up a stick, and hangs purple pods when ripe. */
function twirlbean(ctx: Ctx, stage: number): void {
  const top = [10, 7, 2, 1][stage];
  rect(ctx, STICK, 7, top, 2, 16 - top);
  const vine = [13, 9, 3, 2][stage];
  for (let y = 15; y >= vine; y--) {
    const x = 7.5 + Math.sin(y * 0.9) * 3;
    rect(ctx, GREEN, Math.round(x), y, 2, 1);
    if (y % 3 === 0) disc(ctx, y % 2 ? LIGHT : DARK, x + (Math.sin(y * 0.9) > 0 ? 2.5 : -1.5), y, 2, 1.4);
  }
  if (stage === 3) {
    for (const [x, y] of [[2, 4], [12, 6], [3, 10], [11, 11]]) {
      rect(ctx, '#5e2f86', x, y, 3, 5);
      rect(ctx, '#b06be0', x + 1, y, 1, 4);
      rect(ctx, '#d9a8ff', x + 1, y + 1);
    }
  }
}

/** A creeping plant with broad leaves, and one great round gourd when ripe. */
function puffgourd(ctx: Ctx, stage: number): void {
  const leaf = (x: number, y: number, r: number) => { rect(ctx, DARK, Math.floor(x), y, 1, 16 - y); disc(ctx, GREEN, x, y, r, r * 0.6); rect(ctx, LIGHT, Math.floor(x), y - 1); };
  if (stage === 0) { leaf(6.5, 14, 2); leaf(10.5, 14, 2); return; }
  if (stage === 1) { leaf(3.5, 12, 3); leaf(12.5, 13, 3); leaf(8, 10, 3); return; }
  if (stage === 2) {
    leaf(3, 9, 3); leaf(13, 10, 3); leaf(8, 6, 3.2);
    disc(ctx, '#6e9a3a', 8, 13, 3.4, 3);
    disc(ctx, '#b5d65a', 7, 12, 1.6, 1.3);
    return;
  }
  disc(ctx, '#b45a1c', 8, 10, 7.4, 6);
  disc(ctx, '#f28c38', 8, 10, 6.6, 5.3);
  for (const x of [4, 8, 12]) rect(ctx, '#d46f24', x, 6 + (x === 8 ? -1 : 0), 1, x === 8 ? 11 : 8);
  disc(ctx, '#ffc070', 5.5, 7.5, 1.8, 1.4);
  rect(ctx, STICK, 7, 1, 2, 4);
  disc(ctx, GREEN, 11.5, 3, 3, 1.8);
}

function sapling(ctx: Ctx, stage: number): void {
  const [trunk, r] = stage ? [8, 5.5] : [5, 3];
  rect(ctx, '#6e4a2a', 7, 16 - trunk, 2, trunk);
  disc(ctx, DARK, 8, 16 - trunk - r * 0.5, r, r * 0.9);
  disc(ctx, GREEN, 7, 16 - trunk - r * 0.8, r * 0.6, r * 0.5);
  rect(ctx, LIGHT, 6, Math.round(16 - trunk - r), 2, 1);
}

/** Furrows in dark earth, seen from above. */
const furrows = (colour: number): Paint => (x, y) => {
  const k = (y % 4 === 0 ? 0.62 : y % 4 === 1 ? 0.8 : y % 4 === 2 ? 1.18 : 1) + hash(41, x >> 1, y) * 0.08;
  const c = (shift: number) => Math.min(255, Math.round(((colour >> shift) & 255) * k));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
};

const SHAPES = { goldtuft, moonroot, twirlbean, puffgourd };

/** The paint for a farm block, or nothing for any other. */
export function farmPaint(block: number): Paint | undefined {
  if (block === B.soil || block === B.wet_soil) return furrows(BLOCKS[block].top);
  if (SAPLING_IDS.includes(block)) return drawn((ctx) => sapling(ctx, SAPLING_IDS.indexOf(block)));
  const crop = CROPS.find((c) => c.stages.includes(block));
  return crop && drawn((ctx) => SHAPES[crop.id](ctx, crop.stages.indexOf(block)));
}

// ---------- items ----------

const bowl = (ctx: Ctx, soup: string) => {
  disc(ctx, '#6e4a2a', 8, 10, 7, 4.5);
  disc(ctx, '#c4935a', 8, 9, 6.5, 2.6);
  disc(ctx, soup, 8, 9, 5, 1.8);
};
const pie = (ctx: Ctx, top: string) => {
  disc(ctx, '#8a5a30', 8, 10, 7.5, 4.5);
  disc(ctx, '#d9a866', 8, 9, 7, 3.8);
  disc(ctx, top, 8, 9, 5, 2.6);
  for (const x of [5, 8, 11]) rect(ctx, '#f0dfb4', x, 7, 1, 5);
};

export const ITEM_ART: Record<string, (ctx: Ctx) => void> = {
  soil: (ctx) => { const paint = furrows(BLOCKS[B.soil].top); for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) rect(ctx, paint(x, y)!, x, y); },
  goldtuft: (ctx) => {
    for (const [x, y] of [[4, 2], [8, 1], [12, 3]]) { rect(ctx, '#c9a43c', x, y + 4, 1, 12 - y); disc(ctx, '#f0c33c', x + 0.5, y + 3, 2, 3.2); rect(ctx, '#fff0a0', x, y + 1, 1, 3); }
    rect(ctx, '#d8483e', 3, 11, 10, 2);
  },
  moonroot: (ctx) => { disc(ctx, GREEN, 6, 3, 2, 2.4); disc(ctx, LIGHT, 10, 3, 2, 2.4); disc(ctx, '#8f9cd8', 8, 10, 6, 5.4); disc(ctx, '#e4e9ff', 8, 10, 5, 4.4); disc(ctx, '#ffffff', 6, 8, 1.6); rect(ctx, '#8f9cd8', 8, 15, 1, 1); },
  twirlbean: (ctx) => {
    for (let i = 0; i < 10; i++) disc(ctx, '#5e2f86', 3.5 + i, 12.5 - i + Math.sin(i / 2.8) * 2, 2.2);
    for (let i = 1; i < 9; i += 2) disc(ctx, '#b06be0', 3.5 + i, 12.2 - i + Math.sin(i / 2.8) * 2, 1.2);
    disc(ctx, GREEN, 13, 3, 2, 1.6);
  },
  puffgourd: (ctx) => { disc(ctx, '#b45a1c', 8, 10, 7, 5.6); disc(ctx, '#f28c38', 8, 10, 6, 4.8); rect(ctx, '#d46f24', 8, 6, 1, 9); disc(ctx, '#ffc070', 5.5, 8, 1.6); rect(ctx, STICK, 7, 2, 2, 4); disc(ctx, GREEN, 11, 3, 2.6, 1.6); },
  sapling: (ctx) => sapling(ctx, 1),
  dough: (ctx) => { disc(ctx, '#c9a86a', 8, 10, 7, 4.8); disc(ctx, '#f0dfb4', 8, 9.5, 6, 4); disc(ctx, '#fff6dc', 6, 8, 2, 1.4); },
  bread: (ctx) => {
    disc(ctx, '#8a5a30', 8, 9.5, 7.5, 5);
    disc(ctx, '#d99a52', 8, 9, 6.8, 4.2);
    for (const x of [5, 8, 11]) { rect(ctx, '#f6d59a', x, 6, 1, 3); rect(ctx, '#f6d59a', x - 1, 9, 1, 1); }
  },
  roast_moonroot: (ctx) => { disc(ctx, '#8a5a30', 8, 9, 6.5, 5.6); disc(ctx, '#e0b46a', 8, 9, 5.5, 4.6); disc(ctx, '#f6dca0', 6, 7, 1.6); for (const x of [6, 9, 11]) rect(ctx, '#8a5a30', x, 10, 1, 3); },
  toasty_beans: (ctx) => {
    disc(ctx, '#5a5f74', 8, 11, 7.5, 3.6);
    for (const [x, y] of [[4, 9], [8, 8], [12, 9], [6, 11], [10, 11]]) { disc(ctx, '#5e2f86', x, y, 2.2, 1.8); rect(ctx, '#e0a060', x, y - 1); }
  },
  garden_soup: (ctx) => { bowl(ctx, '#e8793c'); rect(ctx, '#7fd36c', 6, 8, 2, 1); rect(ctx, '#ffffff', 10, 9, 1, 1); for (const x of [5, 9]) { rect(ctx, '#e4e9ff', x, 3, 1, 2); rect(ctx, '#e4e9ff', x + 1, 1, 1, 2); } },
  soup_pot: (ctx) => { disc(ctx, '#5a5f74', 8, 11, 6.5, 4.5); rect(ctx, '#8d93a8', 2, 6, 12, 2); rect(ctx, '#e4e9ff', 5, 3, 3, 3); rect(ctx, '#9a5cd0', 9, 2, 2, 4); rect(ctx, GREEN, 11, 4, 2, 2); },
  puffgourd_pie: (ctx) => { pie(ctx, '#e8933a'); for (const x of [6, 10]) rect(ctx, '#e4e9ff', x, 2, 1, 3); },
  raw_pie: (ctx) => pie(ctx, '#f6e7c0'),
};
/** One seed of each crop: '#' its colour, '+' the light on it, '-' its shaded side. An outline is drawn round it. */
const SEEDS: Record<string, string[]> = {
  // Long thin grains.
  goldtuft: ['...+#', '..+#-', '.##-.', '#--..'],
  // Small round beads.
  moonroot: ['.+#.', '+##-', '.#-.'],
  // Curved beans.
  twirlbean: ['.++..', '+###.', '##.#-', '...--'],
  // Flat pointed pips.
  puffgourd: ['..#..', '.+##.', '++##-', '+###-', '.#--.'],
};
/** Where the seeds of a loose little pile lie, back ones first. */
const PILE = [[6, 1], [2, 5], [9, 4], [1, 10], [6, 8], [10, 9]];

function seeds(ctx: Ctx, shape: string[], colour: number): void {
  const tone = (by: number) => `rgb(${[16, 8, 0].map((shift) => {
    const v = (colour >> shift) & 255;
    return Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by));
  }).join(',')})`;
  const paint: Record<string, string> = { '#': tone(0), '+': tone(0.55), '-': tone(-0.3) };
  const dark = tone(-0.72);
  for (const [left, top] of PILE) {
    const cells = shape.flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [] : [[left + x, top + y, c] as const])));
    for (const [x, y] of cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) rect(ctx, dark, x + dx, y + dy);
    for (const [x, y, c] of cells) rect(ctx, paint[c], x, y);
  }
}

for (const c of CROPS) ITEM_ART[`${c.id}_seeds`] = (ctx) => seeds(ctx, SEEDS[c.id], c.colour);
