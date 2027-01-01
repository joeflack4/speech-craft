/** Puts every piece of a paper person, for all sides, on one sheet of pixels, and knows where each lies. */
import * as THREE from 'three';
import type { CatId } from '@speech-craft/shared';
import { VIEWS, type Hold, type View } from './paper-body';
import { PAPERS, loosePieces, type Paper } from './paper-people';
import { Pen, type Op, type P } from './paper-pen';

/** Dots to a centimetre at the body. From 1.5 blocks away a centimetre is about 4.7 dots of a 1080-line screen. */
const DOTS = 5.3;
const WIDE = 2048;
/** With its smaller copies, 2048 by 3584 dots take 39 MB. */
const MOST = 3584;
const GAP = 4;

export interface Spot {
  name: string; set?: string; hold: Hold; over: number;
  /** In the piece's own centimetres. */
  box: [left: number, low: number, right: number, high: number];
  /** On the sheet, 0 to 1, with 0 at its foot. */
  uv: [left: number, low: number, right: number, high: number];
  /** How many squares it is cut in, so that it can bend. */
  cuts: [number, number];
}
export interface Sheet { paper: Paper; views: Record<View, Spot[]>; naps: Record<'front' | 'back', Spot>; texture: THREE.Texture; size: [number, number] }

const edge = 0.5;
/** The room a drawing takes. What is clipped lies inside something that isn't. */
export function boxOf(ops: readonly Op[]): Spot['box'] {
  const box: Spot['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const op of ops) if (!op.clips.length) for (const ring of op.rings) for (const [x, y] of ring) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  return [box[0] - edge, box[1] - edge, box[2] + edge, box[3] + edge];
}

const CUTS: Record<Hold['on'], (h: Hold) => [number, number]> = {
  trunk: () => [3, 10], head: (h) => ('hang' in h && h.hang ? [4, 6] : [1, 1]), arm: () => [5, 14], leg: () => [3, 14], hand: () => [1, 1], foot: () => [1, 1], skirt: () => [10, 12], hang: () => [2, 7], tail: () => [30, 2], prop: () => [1, 1], ground: () => [1, 1],
};

type Draw = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'clip' | 'save' | 'restore'> & { fillStyle: unknown; globalAlpha: number };
/** Fills the shapes on a canvas. `to` turns centimetres into dots. */
export function paint(ctx: Draw, ops: readonly Op[], to: (p: P) => P): void {
  const run = (rings: readonly P[][]) => {
    ctx.beginPath();
    for (const ring of rings) {
      ring.forEach((p, i) => { const [x, y] = to(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.closePath();
    }
  };
  for (const op of ops) {
    ctx.save();
    for (const clip of op.clips) { run([clip]); ctx.clip(); }
    ctx.globalAlpha = op.alpha;
    ctx.fillStyle = op.fill;
    run(op.rings);
    ctx.fill(op.rings.length > 1 ? 'evenodd' : 'nonzero');
    ctx.restore();
  }
}

/** Where everything goes, in rows from tall to short, and how high that makes the sheet. */
function lay(boxes: { w: number; h: number }[], scale: number): { at: P[]; high: number } {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].h - boxes[a].h);
  const at: P[] = [];
  let [x, y, row] = [GAP, GAP, 0];
  for (const i of order) {
    const [w, h] = [Math.ceil(boxes[i].w * scale), Math.ceil(boxes[i].h * scale)];
    if (x + w + GAP > WIDE) { x = GAP; y += row + GAP; row = 0; }
    at[i] = [x, y];
    x += w + GAP;
    row = Math.max(row, h);
  }
  return { at, high: y + row + GAP };
}

export function drawSheet(id: CatId): Sheet {
  const paper = PAPERS[id]();
  const loose = loosePieces(paper);
  const wanted = [...VIEWS.flatMap((view) => paper.pieces(view).map((piece) => ({ view, piece }))), ...[...loose.held, loose.naps.front, loose.naps.back].map((piece) => ({ view: undefined, piece }))];
  const all = wanted.map(({ view, piece }) => {
    const pen = new Pen();
    piece.draw(pen);
    const box = boxOf(pen.ops);
    const dots = DOTS * (piece.fine ?? 1);
    return { view, piece, ops: pen.ops, box, dots, w: (box[2] - box[0]) * dots, h: (box[3] - box[1]) * dots };
  });
  let scale = 1;
  let laid = lay(all, scale);
  while (laid.high > MOST) laid = lay(all, (scale *= 0.97));
  const high = Math.ceil(laid.high / 64) * 64;
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = high;
  const ctx = canvas.getContext('2d')!;
  const views = Object.fromEntries(VIEWS.map((v) => [v, [] as Spot[]])) as Record<View, Spot[]>;
  const naps = {} as Sheet['naps'];
  all.forEach(({ view, piece, ops, box, dots, w, h }, i) => {
    const [x, y] = laid.at[i];
    const d = dots * scale;
    paint(ctx, ops, ([a, b]) => [x + (a - box[0]) * d, y + (box[3] - b) * d]);
    const spot: Spot = { name: piece.name, set: piece.set, hold: piece.hold, over: piece.over, box, cuts: CUTS[piece.hold.on](piece.hold), uv: [x / WIDE, 1 - (y + h * scale) / high, (x + w * scale) / WIDE, 1 - y / high] };
    if (piece === loose.naps.front) naps.front = spot;
    else if (piece === loose.naps.back) naps.back = spot;
    else for (const v of view === undefined ? VIEWS : [view]) views[v].push(spot);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // The dots are in the card's memory then, so the canvas can let go of its own.
  texture.onUpdate = () => { texture.onUpdate = null; canvas.width = canvas.height = 1; };
  return { paper, views, naps, texture, size: [WIDE, high] };
}

// ---------- those who look the same share a sheet; it goes with the last of them ----------

const kept = new Map<CatId, { sheet: Sheet; users: number }>();
export function takeSheet(id: CatId): Sheet {
  let one = kept.get(id);
  if (!one) kept.set(id, (one = { sheet: drawSheet(id), users: 0 }));
  one.users++;
  return one.sheet;
}
export function giveSheet(id: CatId): void {
  const one = kept.get(id);
  if (!one || --one.users) return;
  one.sheet.texture.dispose();
  kept.delete(id);
}
/** How many sheets are in use, for tests. */
export const sheetsKept = (): number => kept.size;
