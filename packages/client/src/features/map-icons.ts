/** The little pictures on the map: found places, where the compass points, markers and the player. */
import { MARKER_COLOURS, type MarkerIcon } from '@speech-craft/shared';

export const INK = '#3b2a4a';
export const PAPER = '#d9c9a0';

type Points = [number, number][];
function shape(ctx: CanvasRenderingContext2D, fill: string, points: Points, line = true): void {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) ctx.stroke();
}
const box = (ctx: CanvasRenderingContext2D, fill: string, x: number, y: number, w: number, h: number, line = true) =>
  shape(ctx, fill, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], line);

function mark(ctx: CanvasRenderingContext2D, kind: string): void {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK;
  if (kind === 'village') { box(ctx, '#fff2d8', -7, -2, 14, 10); shape(ctx, '#d8564a', [[-10, -1], [0, -10], [10, -1]]); box(ctx, '#8a5a30', -2, 2, 4, 6); }
  else if (kind === 'camp') { shape(ctx, '#f2a53a', [[-10, 8], [0, -9], [10, 8]]); shape(ctx, INK, [[-3, 8], [0, 0], [3, 8]]); }
  else if (kind === 'ruins') { box(ctx, '#c8ccd8', -9, -6, 5, 14); box(ctx, '#c8ccd8', 3, -1, 5, 9); box(ctx, '#c8ccd8', -10, -10, 9, 4); }
  else if (kind === 'mine') { shape(ctx, '#b98350', [[-10, 8], [-10, -4], [0, -10], [10, -4], [10, 8]]); box(ctx, '#2b2440', -5, -1, 10, 9); }
  else if (kind === 'room') { box(ctx, '#c98a4b', -9, -4, 18, 12); box(ctx, '#e0a866', -9, -8, 18, 5); box(ctx, '#ffd76a', -2, -5, 4, 5); }
  else if (kind === 'bed') { box(ctx, '#fff6ee', -10, -2, 20, 7); box(ctx, '#d8564a', -3, -3, 13, 8); box(ctx, '#8a5a30', -11, -7, 3, 15); box(ctx, '#8a5a30', 8, 2, 3, 6); }
  else { box(ctx, '#8a5a30', -7, -10, 2.5, 19); shape(ctx, '#ff6f91', [[-4.5, -10], [9, -6], [-4.5, -1]]); }
}

/** A found place or home, with a pale ring behind so that it shows on any ground. */
export function pin(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, size = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 250, 235, 0.88)';
  ctx.fill();
  mark(ctx, kind);
  ctx.restore();
}

/** The picture on a marker, in white, about 12 across. */
function glyph(ctx: CanvasRenderingContext2D, icon: MarkerIcon): void {
  const white = '#ffffff';
  const poly = (points: Points) => shape(ctx, white, points, false);
  const circle = (x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = white; ctx.fill(); };
  if (icon === 'flag') { box(ctx, white, -4, -6, 1.8, 12, false); poly([[-2.5, -6], [6, -3], [-2.5, 0]]); }
  else if (icon === 'star') poly(Array.from({ length: 10 }, (_, i): [number, number] => { const a = (i * Math.PI) / 5; const r = i % 2 ? 2.8 : 6.8; return [Math.sin(a) * r, -Math.cos(a) * r]; }));
  else if (icon === 'house') { poly([[-7, -0.5], [0, -6.5], [7, -0.5]]); box(ctx, white, -4.5, -1, 9, 7, false); }
  else if (icon === 'heart') { circle(-2.8, -2, 3.4); circle(2.8, -2, 3.4); poly([[-5.9, -0.6], [5.9, -0.6], [0, 6]]); }
  else if (icon === 'tree') { poly([[-6, 2.5], [0, -7], [6, 2.5]]); box(ctx, white, -1.3, 2, 2.6, 4.5, false); }
  else if (icon === 'gem') poly([[-6, -2], [-3, -5.5], [3, -5.5], [6, -2], [0, 6]]);
  else if (icon === 'pick') { ctx.strokeStyle = white; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-6, -1); ctx.quadraticCurveTo(0, -8, 6, -1); ctx.moveTo(0, -4); ctx.lineTo(0, 7); ctx.stroke(); }
  else { box(ctx, white, -1.4, -6.5, 2.8, 8, false); circle(0, 4.8, 1.8); }
}

/** A marker: a round head in its colour on a point that stands on the spot. */
export function markerPin(ctx: CanvasRenderingContext2D, marker: { colour: number; icon: MarkerIcon }, x: number, y: number, size = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, -18, 11, Math.PI * 0.75, Math.PI * 2.25);
  ctx.closePath();
  ctx.fillStyle = MARKER_COLOURS[marker.colour] ?? MARKER_COLOURS[0];
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fill();
  ctx.translate(0, -18);
  glyph(ctx, marker.icon);
  ctx.restore();
}

/** The player: an arrow pointing `turn` radians clockwise from up. */
export function you(ctx: CanvasRenderingContext2D, x: number, y: number, turn: number, size = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 10);
  ctx.lineTo(0, 5);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.fillStyle = '#ff4f7b';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
