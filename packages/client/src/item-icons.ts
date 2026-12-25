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
export const atlasCanvas = (): HTMLCanvasElement => (atlas ??= makeAtlas());
export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const WOOD = '#8a6236';

export function itemIcon(id: string): HTMLCanvasElement {
  const item = itemDef(id);
  const paint = painters.get(id);
  if (item?.block !== undefined && !paint) return blockIcon(atlasCanvas(), item.block);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  if (!item) return canvas;
  const ctx = canvas.getContext('2d')!;
  if (paint) paint(ctx, item);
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
