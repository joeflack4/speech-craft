/** Original pictures for the furniture: the few tiles of its own, and its icons, drawn from the same boxes as the pieces. */
import { B, BED_HEAD, BLOCKS, WARDROBE_TOP, furnitureParts, type Part } from '@speech-craft/shared';
import { ATLAS_COLS } from './mesher';

type Paint = (x: number, y: number) => string;

const WOOD = '#a5713f';
const DARK = '#6e4a2a';
const PALE = '#c4935a';
const GOLD = '#ffd76a';

/** Two panelled doors, with their knobs near the top or the bottom so that the halves make one tall pair. */
const doors = (knobs: number): Paint => (x, y) => {
  if (x === 7 || x === 8 || x === 0 || x === 15) return DARK;
  if ((x === 6 || x === 9) && Math.abs(y - knobs) < 2) return GOLD;
  const panel = x > 1 && x < 14 && x !== 6 && x !== 9 && y > 1 && y < 14;
  return panel && (x === 2 || x === 10 || y === 2) ? DARK : panel ? PALE : WOOD;
};

const SPINES = ['#d64545', '#3f66cf', '#52b55a', '#f2c531', '#8e56c2', '#e9e2d0'];
const books: Paint = (x, y) => {
  const i = Math.floor(x / 2.3);
  const top = [2, 4, 1, 3, 2, 5, 1][i % 7];
  if (y < top) return '#4a3320';
  if (x % 7 === 6) return '#4a3320';
  return y === top + 2 ? '#fff6df' : SPINES[(i * 5 + 1) % SPINES.length];
};

/** A sunny day over two round hills. */
const landscape: Paint = (x, y) => {
  if (Math.hypot(x - 11.5, y - 4) < 2.4) return GOLD;
  if (Math.hypot((x - 4) / 1.3, y - 16) < 8) return '#57c27a';
  if (Math.hypot((x - 13) / 1.4, y - 17) < 7) return '#2f9a62';
  if (y > 12) return '#3b82d6';
  return Math.hypot((x - 5) / 1.8, y - 4) < 1.6 ? '#ffffff' : '#8fd0ff';
};

const face: Paint = (x, y) => {
  const d = Math.hypot(x - 7.5, y - 7.5);
  if (d > 7.6) return PALE;
  if (d > 6.2) return DARK;
  // Two hands, at a cheerful ten past ten, and four marks.
  if ((x === 7 && y > 3 && y < 9) || (y === 8 && x > 7 && x < 11)) return '#1f2544';
  if (((x === 7 || x === 8) && (y === 2 || y === 13)) || ((y === 7 || y === 8) && (x === 2 || x === 13))) return '#d64545';
  return '#fff6df';
};

const shade: Paint = (x, y) => (y < 2 || y > 13 ? '#e79a4b' : x % 4 === 0 ? '#ffd98a' : '#ffedb8');

const PAINTS: Record<number, Paint> = { [B.wardrobe]: doors(1), [WARDROBE_TOP]: doors(14), [B.floor_lamp]: shade, [B.shelf]: books, [B.picture]: landscape, [B.clock]: face };
export const furniturePaint = (id: number): Paint | undefined => PAINTS[id];

/** A 16 by 16 icon: each piece from the side that says most about it. */
export function furnitureIcon(ctx: CanvasRenderingContext2D, atlas: HTMLCanvasElement, block: number): void {
  const piece = BLOCKS[block].furniture!.piece;
  /** `u`, `v`, `w` and `h` are parts of the icon, from its top left; `from` is the part of the picture used. */
  const draw = (tile: number, u: number, v: number, w: number, h: number, from: [number, number, number, number]) => {
    const sx = (tile % ATLAS_COLS) * 16 + from[0] * 16;
    const sy = Math.floor(tile / ATLAS_COLS) * 16 + from[1] * 16;
    ctx.drawImage(atlas, sx, sy, Math.max(1, from[2] * 16), Math.max(1, from[3] * 16), Math.round(u * 16), Math.round(v * 16), Math.max(1, Math.round(w * 16)), Math.max(1, Math.round(h * 16)));
  };
  /** Draws parts looking along `depth`, with `across` to the right, the furthest first. */
  const view = (parts: Part[], across: 0 | 2, depth: 0 | 1 | 2, place: (a0: number, a1: number, top: number, bottom: number) => [number, number, number, number]) => {
    const up = depth === 1 ? 2 : 1;
    for (const { box, tile, fit } of [...parts].sort((a, b) => a.box[depth + 3] - b.box[depth + 3])) {
      const [a0, a1, top, bottom] = depth === 1 ? [box[across], box[across + 3], box[up], box[up + 3]] : [box[across], box[across + 3], 1 - box[4], 1 - box[1]];
      draw(tile, ...place(a0, a1, top, bottom), fit ? [0, 0, 1, 1] : [a0, top, a1 - a0, bottom - top]);
    }
  };
  if (piece === 'bed') {
    // Both halves from the side, the headboard on the left.
    for (const [id, along] of [[BED_HEAD, 0], [block, 1]]) view(furnitureParts(id), 2, 0, (a0, a1, top, bottom) => [(a0 + along) / 2, 0.1 + top * 0.8, (a1 - a0) / 2, (bottom - top) * 0.8]);
  } else if (piece === 'wardrobe') {
    for (const [id, low] of [[block, 1], [WARDROBE_TOP, 0]]) view(furnitureParts(id), 0, 2, (a0, a1, top, bottom) => [0.15 + a0 * 0.7, (top + low) / 2, (a1 - a0) * 0.7, (bottom - top) / 2]);
  } else {
    const [across, depth] = piece === 'chair' ? [2, 0] as const : piece === 'rug' ? [0, 1] as const : [0, 2] as const;
    view(furnitureParts(block), across, depth, (a0, a1, top, bottom) => [a0, top, a1 - a0, bottom - top]);
  }
}
