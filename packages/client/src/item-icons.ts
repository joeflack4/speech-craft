/** Little pictures of items: blocks use their own tile, the rest are drawn here, 16 by 16. */
import { itemDef, type ItemDef } from '@speech-craft/shared';
import { blockIcon, makeAtlas } from './textures';

export type IconPainter = (ctx: CanvasRenderingContext2D, item: ItemDef) => void;
const painters = new Map<string, IconPainter>();
/** Gives an item its own picture. */
export function registerItemIcon(id: string, paint: IconPainter): void {
  if (painters.has(id)) throw new Error(`Icon for "${id}" is registered twice`);
  painters.set(id, paint);
}

let atlas: HTMLCanvasElement | undefined;
export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const WOOD = '#8a6236';

export function itemIcon(id: string): HTMLCanvasElement {
  const item = itemDef(id);
  const paint = painters.get(id);
  if (item?.block !== undefined && !paint) return blockIcon((atlas ??= makeAtlas()), item.block);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  if (!item) return canvas;
  const ctx = canvas.getContext('2d')!;
  if (paint) paint(ctx, item);
  else if (item.tool) drawTool(ctx, item);
  else {
    // A pale rim, so that dark things such as coal show on the dark windows.
    dot(ctx, 8, 8, 6, '#cfd6ee');
    dot(ctx, 8, 8, 5, css(item.colour ?? 0xbbbbbb));
    dot(ctx, 6, 6, 1.7, 'rgba(255, 255, 255, 0.45)');
  }
  return canvas;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
const squares = (ctx: CanvasRenderingContext2D, colour: string, list: number[][]) => {
  ctx.fillStyle = colour;
  for (const [x, y, w = 2, h = 2] of list) ctx.fillRect(x, y, w, h);
};
/** A stick from bottom left toward top right. */
const handle = (ctx: CanvasRenderingContext2D, length: number) => squares(ctx, WOOD, Array.from({ length }, (_, i) => [2 + i, 12 - i]));

function drawTool(ctx: CanvasRenderingContext2D, item: ItemDef): void {
  const colour = css(item.colour ?? 0xc4935a);
  const kind = item.tool!.kind;
  if (kind === 'sword') {
    handle(ctx, 4);
    squares(ctx, colour, [[5, 7], [6, 8], [8, 6], [9, 5], [10, 4], [11, 3], [12, 2], [13, 1], [3, 7], [4, 8], [7, 11], [8, 12]]);
    return;
  }
  handle(ctx, 9);
  if (kind === 'pickaxe') squares(ctx, colour, [[4, 2, 3, 2], [7, 1, 5, 2], [11, 3, 3, 2], [12, 5, 2, 3], [13, 8, 2, 2], [3, 3, 2, 2]]);
  else if (kind === 'axe') squares(ctx, colour, [[7, 1, 4, 3], [6, 2, 2, 5], [8, 4, 3, 3], [11, 2, 2, 2]]);
  else squares(ctx, colour, [[10, 1, 5, 5], [9, 3, 2, 3]]);
}

registerItemIcon('stick', (ctx) => handle(ctx, 11));
registerItemIcon('berries', (ctx) => {
  squares(ctx, '#2f9a62', [[7, 1, 2, 4], [9, 2, 3, 2]]);
  for (const [x, y] of [[5, 7], [11, 8], [8, 12]]) { dot(ctx, x, y, 3, '#c2417a'); dot(ctx, x - 1, y - 1, 1, '#f08fb6'); }
});
registerItemIcon('apple', (ctx) => {
  dot(ctx, 6, 9, 5, '#d8483e');
  dot(ctx, 10, 9, 5, '#d8483e');
  dot(ctx, 5, 7, 1.5, '#ff9a8a');
  squares(ctx, WOOD, [[7, 2, 2, 4]]);
  squares(ctx, '#52b55a', [[9, 2, 4, 2]]);
});
