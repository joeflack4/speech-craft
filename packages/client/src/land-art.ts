/** Pictures of the newer lands, all our own: their woods and leaves, grounds and small plants. */
import { B, BLOCKS, hash } from '@speech-craft/shared';
import { disc, drawn, rect, type Ctx } from './farm-art';
import { TILE_AMBER_TOP, TILE_JUNGLE_TOP, TILE_LITTER_TOP, TILE_MOSS_TOP } from './mesher';

const colour = (hex: number, k = 1): string => {
  const c = (shift: number) => Math.max(0, Math.min(255, Math.round(((hex >> shift) & 255) * k)));
  return `rgb(${c(16)},${c(8)},${c(0)})`;
};
/** A disc that wraps round the edges, so that tiles join. */
function spot(ctx: Ctx, fill: string, x: number, y: number, rx: number, ry = rx): void {
  for (const dx of [-16, 0, 16]) for (const dy of [-16, 0, 16]) disc(ctx, fill, x + dx, y + dy, rx, ry);
}
function scatter(ctx: Ctx, seed: number, count: number, draw: (x: number, y: number, k: number) => void): void {
  // One to a cell of a loose grid, so that nothing bunches up.
  const side = Math.ceil(Math.sqrt(count));
  for (let i = 0; i < count; i++) {
    draw(((i % side) + 0.2 + hash(seed, i, 1) * 0.7) * (16 / side), (Math.floor(i / side) + 0.2 + hash(seed, i, 2) * 0.7) * (16 / side), hash(seed, i, 3));
  }
}

/** Leaves, each kind with its own shape on a darker back. */
const foliage = (block: number, leaf: (ctx: Ctx, x: number, y: number, light: string, shine: string) => void, count: number) => drawn((ctx) => {
  const c = BLOCKS[block].top;
  rect(ctx, colour(c, 0.66), 0, 0, 16, 16);
  scatter(ctx, block, count, (x, y, k) => leaf(ctx, x, y, colour(c, 0.88 + k * 0.22), colour(c, 1.2 + k * 0.1)));
});
const roundLeaf = (ctx: Ctx, x: number, y: number, light: string, shine: string) => { spot(ctx, light, x, y, 2.3); spot(ctx, shine, x - 0.7, y - 0.7, 0.9); };
/** Long strands. */
const strand = (ctx: Ctx, x: number, y: number, light: string, shine: string) => { spot(ctx, light, x, y, 0.9, 3.2); spot(ctx, shine, x, y - 1.6, 0.7, 1); };
/** Broad pointed leaves, lying this way and that, each with a middle rib. */
const broad = (ctx: Ctx, x: number, y: number, light: string, shine: string) => {
  const lean = Math.floor(x + y) % 2 ? 1 : -1;
  for (let i = -3; i <= 3; i++) spot(ctx, light, x + i * 0.8, y + i * 0.7 * lean, 2 - Math.abs(i) * 0.4);
  for (let i = -2; i <= 2; i++) rect(ctx, shine, Math.floor(x + i * 0.8 + 16) % 16, Math.floor(y + i * 0.7 * lean + 16) % 16);
};
const needle = (ctx: Ctx, x: number, y: number, light: string) => {
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) rect(ctx, light, (Math.floor(x) + side * i + 16) % 16, (Math.floor(y) + i) % 16);
};

const bark = (block: number, band: boolean) => drawn((ctx) => {
  const c = BLOCKS[block].side;
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 16; y++) {
      // Rings round the jungle wood; soft wavy grain on the amber wood.
      // The rings of the jungle wood dip in the middle.
      const line = band ? (y + Math.round(Math.sin((x * Math.PI) / 16) * 2)) % 5 === 0 : (x + Math.round(Math.sin(y / 2) * 1.4) + 16) % 6 === 0;
      rect(ctx, colour(c, line ? (band ? 0.84 : 0.72) : 1 + hash(block, x >> 1, y >> 2) * 0.12), x, y);
    }
  }
});
const logEnd = (block: number) => (x: number, y: number) => {
  const d = Math.hypot(x - 7.5, y - 7.5);
  return d > 7 ? colour(BLOCKS[block].side) : colour(BLOCKS[block].top, Math.floor(d) % 2 ? 0.85 : 1.05);
};

/** A cover's own top, and its side with a scalloped edge over earth. */
const mossTop = drawn((ctx) => {
  const c = BLOCKS[B.moss_grass].top;
  rect(ctx, colour(c), 0, 0, 16, 16);
  scatter(ctx, 41, 16, (x, y, k) => spot(ctx, colour(c, k > 0.5 ? 1.2 : 0.82), x, y, 1.5));
});
const litterTop = drawn((ctx) => {
  rect(ctx, colour(0xa56f3c), 0, 0, 16, 16);
  const tones = [0xe08a3a, 0xc9582f, 0xe8b13a, 0xb8793c];
  scatter(ctx, 42, 16, (x, y, k) => {
    const wide = k > 0.5;
    spot(ctx, colour(tones[Math.floor(k * 3.99)]), x, y, wide ? 2.2 : 1.3, wide ? 1.3 : 2.2);
  });
});
const side = (top: (x: number, y: number) => string | null) => (x: number, y: number) => {
  const edge = 3 + Math.round(Math.abs(Math.sin(((x + 0.5) * Math.PI) / 8)) * 3);
  if (y < edge) return top(x, y);
  return colour(BLOCKS[B.dirt].top, y === edge ? 0.75 : hash(21, x >> 1, y >> 1) > 0.85 ? 1.18 : 1);
};
const mud = drawn((ctx) => {
  const c = BLOCKS[B.mud].top;
  rect(ctx, colour(c), 0, 0, 16, 16);
  scatter(ctx, 43, 9, (x, y, k) => { spot(ctx, colour(c, 0.84), x, y, 2.4, 1.5); if (k > 0.5) spot(ctx, colour(c, 1.3), x - 0.8, y - 0.6, 0.8, 0.5); });
});

const STEM = '#3f8f4a';
const fern = drawn((ctx) => {
  for (const [lean, tall, fill] of [[-6, 9, '#3fa65c'], [6, 10, '#3fa65c'], [-2, 13, '#63c474'], [3, 12, '#63c474']] as const) {
    for (let i = 0; i <= tall; i++) {
      const x = Math.round(7.5 + lean * (i / tall) ** 2);
      const y = 15 - i;
      rect(ctx, fill, x, y);
      if (i > 3 && i % 2 === 0 && i < tall) { rect(ctx, fill, x - 2, y, 2, 1); rect(ctx, fill, x + 1, y, 2, 1); }
    }
  }
});
const toadstool = drawn((ctx) => {
  for (const [x, y, r] of [[5.5, 9, 3.8], [11.5, 12, 2.8]] as const) {
    rect(ctx, '#f3e6d0', Math.round(x - 1), Math.round(y), 2, 16 - Math.round(y));
    disc(ctx, '#a94d6d', x, y, r, r * 0.75);
    disc(ctx, '#d9728f', x, y - 0.5, r - 0.8, r * 0.6);
    rect(ctx, '#fff1e8', Math.round(x - 2), Math.round(y - 1));
    rect(ctx, '#fff1e8', Math.round(x + 1), Math.round(y - 2));
  }
});
const reeds = drawn((ctx) => {
  for (const [i, x] of [2, 5, 8, 11, 13].entries()) {
    const top = [4, 1, 6, 2, 8][i];
    rect(ctx, i % 2 ? '#7f9a45' : '#a9bd5e', x, top, 1, 16 - top);
    if (i % 2 || i === 2) rect(ctx, '#8a5a35', x, top + 1, 2, 4);
    else rect(ctx, '#a9bd5e', x + 1, top + 5, 1, 4);
  }
});
const bluebell = drawn((ctx) => {
  for (const [x, top] of [[4, 4], [11, 2]] as const) {
    rect(ctx, STEM, x, top, 1, 16 - top);
    rect(ctx, STEM, x + 1, top - 1, 2, 1);
    for (const [dx, dy] of [[3, 1], [-2, 4], [2, 7]] as const) {
      disc(ctx, '#5566c8', x + dx, top + dy + 1.5, 1.9, 2);
      disc(ctx, '#8fa4ff', x + dx - 0.3, top + dy + 1, 1.1, 1.3);
    }
  }
});
const tulip = drawn((ctx) => {
  for (const [x, top, fill] of [[4, 6, '#f0527a'], [11, 4, '#ff8a5c'], [8, 9, '#f0527a']] as const) {
    rect(ctx, STEM, x, top, 1, 16 - top);
    disc(ctx, fill, x + 0.5, top, 2.4, 2.4);
    for (const dx of [-2, 0, 2]) rect(ctx, fill, x + dx, top - 3, 1, 2);
    rect(ctx, '#ffc4d2', x - 1, top - 1, 1, 2);
  }
  for (const x of [6, 10]) disc(ctx, '#63c474', x, 13, 1.2, 2.6);
});
const seashell = drawn((ctx) => {
  disc(ctx, '#d99a8c', 8, 13, 6, 4.6);
  disc(ctx, '#f9d4c2', 8, 13, 5, 3.8);
  for (const [x, y] of [[4, 11], [6, 9], [8, 9], [10, 9], [12, 11]] as const) for (let i = 0; i <= 8; i++) rect(ctx, '#e7ac9b', Math.round(x + ((8 - x) * i) / 8), Math.round(y + ((15 - y) * i) / 8));
  rect(ctx, '#d99a8c', 6, 15, 5, 1);
});

const PAINT: Record<number, () => ((x: number, y: number) => string | null)> = {
  [B.willow_leaves]: () => foliage(B.willow_leaves, strand, 16),
  [B.jungle_leaves]: () => foliage(B.jungle_leaves, broad, 9),
  [B.amber_leaves]: () => foliage(B.amber_leaves, roundLeaf, 16),
  [B.gold_leaves]: () => foliage(B.gold_leaves, roundLeaf, 25),
  [B.pine_needles]: () => foliage(B.pine_needles, needle, 25),
  [B.jungle_log]: () => bark(B.jungle_log, true),
  [B.amber_log]: () => bark(B.amber_log, false),
  [B.mud]: () => mud,
  [B.moss_grass]: () => side(mossTop),
  [B.litter]: () => side(litterTop),
  [B.fern]: () => fern,
  [B.toadstool]: () => toadstool,
  [B.reeds]: () => reeds,
  [B.bluebell]: () => bluebell,
  [B.tulip]: () => tulip,
  [B.seashell]: () => seashell,
};
export const landPaint = (block: number) => PAINT[block]?.();
export const landTops = [[TILE_MOSS_TOP, mossTop], [TILE_LITTER_TOP, litterTop], [TILE_JUNGLE_TOP, logEnd(B.jungle_log)], [TILE_AMBER_TOP, logEnd(B.amber_log)]] as const;
