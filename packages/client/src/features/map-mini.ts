/** The small map in the corner: what is close by, north up or turning with you, and markers held at its edge if far off. */
import type { ClientGame } from '../hooks';
import { markerPin, PAPER, INK, pin, you } from './map-icons';
import { data, stored, usable } from './map-state';
import { drawGround, work, type Tile } from './map-tiles';

/** Screen pixels for one block, for a minimap 160 pixels across. */
const ZOOM = 1;

export const minimap = document.createElement('canvas');
minimap.id = 'minimap';
minimap.hidden = true;
minimap.setAttribute('aria-label', 'Minimap');

let turns = stored.get<boolean>('turns') ?? false;
export const minimapTurns = (): boolean => turns;
export function setMinimapTurns(on: boolean): void { turns = on; stored.set('turns', on); drawn = ''; }

let drawn = '';
let last = 0;
let tiles: Tile[] = [];

/** Draws again only when you have moved or turned, or something on the map has changed. */
export function frameMinimap(game: ClientGame): void {
  const show = usable(game);
  if (minimap.hidden === show) minimap.hidden = !show;
  if (!show || game.panelOpen || game.menuOpen) return;
  const painted = work(tiles, game.world, 2);
  const [px, , pz] = game.player.pos;
  const yaw = game.player.yaw;
  const size = minimap.clientWidth;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const state = `${Math.round(px * 2)},${Math.round(pz * 2)},${Math.round(yaw * 40)},${data.version},${size},${ratio}`;
  const now = performance.now();
  if (!size || (state === drawn && !painted) || now - last < 50) return;
  drawn = state;
  last = now;
  if (minimap.width !== Math.round(size * ratio)) minimap.width = minimap.height = Math.round(size * ratio);
  const ctx = minimap.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, size, size);
  const scale = (ZOOM * size) / 160;
  const turn = turns ? yaw : 0;
  const half = size / 2;
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(turn);
  // Wide enough that the corners stay covered while it turns.
  const reach = turns ? size * Math.SQRT2 : size;
  tiles = drawGround(ctx, { x: px, z: pz, scale }, reach, reach);
  ctx.restore();
  const small = Math.max(0.55, Math.min(0.75, size / 220));
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  /** Where a place comes out, and no nearer the edge than `margin`. */
  const spot = (x: number, z: number, margin: number): [number, number] => {
    const [dx, dz] = [(x - px) * scale, (z - pz) * scale];
    const [sx, sy] = [dx * cos - dz * sin, dx * sin + dz * cos];
    const far = Math.max(1, Math.max(Math.abs(sx), Math.abs(sy)) / (half - margin));
    return [half + sx / far, half + sy / far];
  };
  for (const p of data.places) if (Math.max(Math.abs(p.x - px), Math.abs(p.z - pz)) * scale < half) pin(ctx, p.kind, ...spot(p.x, p.z, 10), small);
  pin(ctx, data.home.bed ? 'bed' : 'start', ...spot(data.home.at[0] + 0.5, data.home.at[2] + 0.5, 12), small);
  for (const m of data.markers) {
    const [x, y] = spot(m.x + 0.5, m.z + 0.5, 11);
    // The point stands on the spot; at the edge it is kept inside the frame.
    markerPin(ctx, m, x, Math.max(y, 30 * small), small);
  }
  you(ctx, half, half, turn - yaw, small);
  // North, on the edge.
  const nx = sin;
  const ny = -cos;
  const out = (half - 9) / Math.max(Math.abs(nx), Math.abs(ny));
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff6dd';
  ctx.strokeText('N', half + nx * out, half + ny * out);
  ctx.fillStyle = INK;
  ctx.fillText('N', half + nx * out, half + ny * out);
}
