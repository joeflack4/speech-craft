/**
 * The map over the whole screen: drag it, zoom with the wheel towards the pointer or with the buttons, click to put a
 * marker, drag a marker to move it. Where it was looked at is kept for next time.
 */
import { compassWay, roughly, type MapMarker } from '@speech-craft/shared';
import type { ClientGame } from '../hooks';
import { buttonControl, toggleControl } from '../menu';
import { markerPin, PAPER, INK, pin, you } from './map-icons';
import { markerForm, type Draft } from './map-markers';
import { minimapTurns, setMinimapTurns } from './map-mini';
import { data, stored } from './map-state';
import { paintTime } from './map-pace';
import { drawGround, work, type View } from './map-tiles';

const CLOSEST = 8;
const FURTHEST = 1 / 512;
/** How the map was left. While `follow`, the middle is you. */
type Kept = View & { follow: boolean };

interface Open {
  canvas: HTMLCanvasElement;
  list: HTMLElement;
  side: HTMLElement;
  view: Kept;
  key: string;
  drawn: string;
  dirty: boolean;
  form?: HTMLElement;
  draft?: Draft;
  /** How many milliseconds the last drawing took. */
  cost: number;
  /** When painting was last done, while some is left to do; else 0. */
  painted: number;
}
let open: Open | null = null;
export const mapIsOpen = (): boolean => !!open;
/** For tests and for measuring. */
export const mapStats = () => open && { ...open.view, cost: open.cost, waiting: waiting };
let waiting = 0;

const keep = () => { if (open) stored.set(open.key, open.view); };
const dirty = () => { if (open) open.dirty = true; };

/** The furthest out that is needed: enough to show everything explored. */
function fit(width: number, height: number): View {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  const add = (x: number, z: number, w = 0) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x + w); z0 = Math.min(z0, z); z1 = Math.max(z1, z + w); };
  for (const [region, rows] of Object.entries(data.land)) {
    const [rx, rz] = region.split(',').map(Number);
    let [bits, first, past] = [0, -1, 0];
    rows.forEach((row, z) => { if (!row) return; bits |= row; if (first < 0) first = z; past = z + 1; });
    if (first < 0) continue;
    const low = 31 - Math.clz32(bits & -bits);
    const high = 32 - Math.clz32(bits);
    add((rx * 32 + low) * 16, (rz * 32 + first) * 16);
    add((rx * 32 + high) * 16, (rz * 32 + past) * 16);
  }
  for (const m of data.markers) add(m.x, m.z);
  for (const p of data.places) add(p.x, p.z);
  if (x0 > x1) add(0, 0);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale: Math.min(1, (width * 0.85) / Math.max(1, x1 - x0), (height * 0.85) / Math.max(1, z1 - z0)) };
}

const size = () => [open!.canvas.clientWidth, open!.canvas.clientHeight] as const;
const furthest = () => Math.min(FURTHEST, fit(...size()).scale);
const clamp = (scale: number) => Math.max(furthest(), Math.min(CLOSEST, scale));

/** The block under a point of the canvas. */
function under(e: { offsetX: number; offsetY: number }): [number, number] {
  const { view } = open!;
  const [w, h] = size();
  return [view.x + (e.offsetX - w / 2) / view.scale, view.z + (e.offsetY - h / 2) / view.scale];
}

/** Zooms, keeping the block under (px, py), counted from the middle, where it is. */
function zoom(by: number, px = 0, py = 0): void {
  const { view } = open!;
  const scale = clamp(view.scale * by);
  if (px || py) {
    view.x += px / view.scale - px / scale;
    view.z += py / view.scale - py / scale;
    view.follow = false;
  }
  view.scale = scale;
  dirty();
  keep();
}

function closeForm(): void {
  if (!open) return;
  open.form?.remove();
  open.form = open.draft = undefined;
  open.dirty = true;
}

function edit(game: ClientGame, draft: Draft): void {
  closeForm();
  const form = markerForm(draft, {
    save(d) { game.tell('map:mark', d); closeForm(); },
    remove: draft.id ? () => { game.tell('map:unmark', { id: draft.id }); closeForm(); } : undefined,
    close: closeForm,
    redraw: dirty,
  });
  open!.form = form;
  open!.draft = draft;
  open!.canvas.parentElement!.append(form);
  open!.dirty = true;
}

/** The marker drawn under a point of the canvas, the top one first. */
function markerAt(e: { offsetX: number; offsetY: number }): MapMarker | undefined {
  const { view } = open!;
  const [w, h] = size();
  return [...data.markers].reverse().find((m) => {
    const x = w / 2 + (m.x + 0.5 - view.x) * view.scale;
    const y = h / 2 + (m.z + 0.5 - view.z) * view.scale;
    return Math.abs(e.offsetX - x) <= 14 && e.offsetY >= y - 32 && e.offsetY <= y + 4;
  });
}

function pointer(game: ClientGame, canvas: HTMLCanvasElement): void {
  let down: { x: number; y: number; cx: number; cz: number; moved: boolean; marker?: MapMarker } | null = null;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || !open) return;
    canvas.setPointerCapture(e.pointerId);
    down = { x: e.clientX, y: e.clientY, cx: open.view.x, cz: open.view.z, moved: false, marker: markerAt(e) };
  };
  canvas.onpointermove = (e) => {
    if (!open) return;
    if (!down) { canvas.style.cursor = markerAt(e) ? 'pointer' : 'grab'; return; }
    const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
    if (!down.moved && Math.hypot(dx, dy) < 5) return;
    down.moved = true;
    canvas.style.cursor = 'grabbing';
    if (down.marker) {
      const [x, z] = under(e);
      open.draft = { ...down.marker, x: Math.floor(x), z: Math.floor(z) };
    } else {
      open.view.x = down.cx - dx / open.view.scale;
      open.view.z = down.cz - dy / open.view.scale;
      open.view.follow = false;
    }
    open.dirty = true;
  };
  canvas.onpointerup = (e) => {
    if (!open || !down) return;
    const { moved, marker } = down;
    down = null;
    if (moved && marker) {
      if (open.draft) game.tell('map:mark', open.draft);
      closeForm();
    } else if (!moved && marker) edit(game, { ...marker });
    else if (!moved) {
      const [x, z] = under(e);
      edit(game, { x: Math.floor(x), z: Math.floor(z), label: '', colour: 0, icon: 'flag' });
    }
    keep();
  };
  canvas.onpointercancel = () => { down = null; };
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [w, h] = size();
    // A wheel may count in lines rather than pixels.
    const turned = e.deltaY * (e.deltaMode === 1 ? 40 : 1);
    zoom(Math.exp(-Math.max(-300, Math.min(300, turned)) * 0.002), e.offsetX - w / 2, e.offsetY - h / 2);
  }, { passive: false });
}

/** The list beside the map: home, your markers and the nearest places. Choosing one brings it to the middle. */
function fill(game: ClientGame): void {
  const [px, , pz] = game.player.pos;
  const line = (icon: (ctx: CanvasRenderingContext2D) => void, name: string, x: number, z: number, then?: () => void) => {
    const item = document.createElement('li');
    const button = buttonControl('', () => { Object.assign(open!.view, { x, z, follow: false }); dirty(); keep(); then?.(); });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    icon(canvas.getContext('2d')!);
    const words = document.createElement('span');
    const bold = document.createElement('b');
    bold.textContent = name.charAt(0).toUpperCase() + name.slice(1);
    words.append(bold, `${compassWay(x - px, z - pz)}, ${roughly(Math.hypot(x - px, z - pz))}`);
    button.append(canvas, words);
    item.append(button);
    return item;
  };
  const near = <T extends { x: number; z: number }>(list: T[]) => [...list].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz));
  const { home } = data;
  open!.list.replaceChildren(
    line((c) => pin(c, home.bed ? 'bed' : 'start', 16, 16), home.bed ? 'Your bed' : 'Where you started', home.at[0], home.at[2]),
    ...near(data.markers).map((m) => line((c) => markerPin(c, m, 16, 31), m.label || 'Marker', m.x, m.z, () => edit(game, { ...m }))),
    ...near(data.places).slice(0, 8).map((p) => line((c) => pin(c, p.kind, 16, 16), p.name, p.x, p.z)),
  );
}

function draw(game: ClientGame): void {
  const started = performance.now();
  const { canvas, view } = open!;
  const [w, h] = size();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const [px, , pz] = game.player.pos;
  if (view.follow) Object.assign(view, { x: px, z: pz });
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  // Paper where nobody has walked.
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  const tiles = drawGround(ctx, view, w, h);
  ctx.restore();
  const at = (x: number, z: number): [number, number] => [w / 2 + (x - view.x) * view.scale, h / 2 + (z - view.z) * view.scale];
  const inside = ([x, y]: [number, number]) => x > -30 && y > -30 && x < w + 30 && y < h + 40;
  for (const p of data.places) { const s = at(p.x, p.z); if (inside(s)) pin(ctx, p.kind, ...s); }
  pin(ctx, data.home.bed ? 'bed' : 'start', ...at(data.home.at[0] + 0.5, data.home.at[2] + 0.5));
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  const marker = (m: Draft) => {
    const s = at(m.x + 0.5, m.z + 0.5);
    if (!inside(s)) return;
    markerPin(ctx, m, ...s);
    if (!m.label) return;
    ctx.strokeStyle = '#fff6dd';
    ctx.strokeText(m.label, s[0], s[1] + 15);
    ctx.fillStyle = INK;
    ctx.fillText(m.label, s[0], s[1] + 15);
  };
  const draft = open!.draft;
  for (const m of data.markers) if (m.id !== draft?.id) marker(m);
  if (draft) marker(draft);
  you(ctx, ...at(px, pz), -game.player.yaw);
  ctx.fillStyle = INK;
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.strokeStyle = '#fff6dd';
  ctx.strokeText('N', w / 2, 22);
  ctx.fillText('N', w / 2, 22);
  open!.cost = performance.now() - started;
  waiting = tiles.reduce((n, t) => n + t.todo.length, 0);
  if (waiting) work(tiles, game.world, paintTime(open!.painted ? started - open!.painted : 0));
  open!.painted = waiting ? started : 0;
  // What was painted just now is shown on the next frame.
  open!.dirty = waiting > 0;
}

/** Every frame while it is open; it draws only when something is different. */
export function frameMap(game: ClientGame): void {
  if (!open) return;
  const [px, , pz] = game.player.pos;
  const [w, h] = size();
  const state = `${data.version},${w},${h},${Math.round(px)},${Math.round(pz)},${Math.round(game.player.yaw * 20)}`;
  if (state === open.drawn && !open.dirty) return;
  if (open.drawn.split(',')[0] !== String(data.version)) fill(game);
  open.drawn = state;
  draw(game);
}

export function openMap(game: ClientGame): void {
  const panel = document.createElement('div');
  panel.className = 'mapbox';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Map of where you have walked');
  const title = document.createElement('h2');
  title.textContent = 'Your map';
  const side = document.createElement('aside');
  const list = document.createElement('ul');
  const hint = document.createElement('p');
  hint.textContent = 'Drag to look around. Click to put a marker, and drag a marker to move it. M closes the map.';
  side.append(title, toggleControl('Minimap turns with you', minimapTurns(), setMinimapTurns), list, hint);
  const bar = document.createElement('div');
  bar.className = 'mapbar';
  const named = (words: string, label: string, press: () => void) => {
    const button = buttonControl(words, press);
    button.setAttribute('aria-label', label);
    button.title = label;
    return button;
  };
  bar.append(
    named('+', 'Closer', () => zoom(1.6)),
    named('−', 'Further', () => zoom(1 / 1.6)),
    named('You', 'Back to you', () => { open!.view.follow = true; open!.view.scale = Math.max(open!.view.scale, 1); dirty(); keep(); }),
    named('All', 'Show everything', () => { Object.assign(open!.view, fit(...size()), { follow: false }); dirty(); keep(); }),
    named('List', 'Show or hide the list', () => { side.hidden = !side.hidden; stored.set('list', !side.hidden); dirty(); }),
    named('✕', 'Close the map', () => game.closePanel()),
  );
  panel.append(canvas, bar, side);
  side.hidden = !(stored.get<boolean>('list') ?? innerWidth >= 700);
  const key = `view:${game.worldId}:${game.world.seed}`;
  const view = stored.get<Kept>(key);
  const sound = view && [view.x, view.z, view.scale].every(Number.isFinite) && view.scale > 0;
  game.openPanel(panel, () => { keep(); open = null; });
  open = { canvas, list, side, key, view: sound ? { ...view } : { x: 0, z: 0, scale: 1.5, follow: true }, drawn: '', dirty: true, cost: 0, painted: 0 };
  pointer(game, canvas);
  frameMap(game);
}
