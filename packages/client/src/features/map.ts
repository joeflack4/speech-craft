/** The map (M) and the compass that points home. The server says which chunks are on the map; they are drawn here. */
import {
  BLOCKS, B, CHUNK_SIZE, biomeAt, compassWay, hash, heightAt, roughly, seaLevel, type Biome, type MapPlace, type Vec3, type World,
} from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { buttonControl, note } from '../menu';
import './map.css';

const SIZE = 480;
/** Blocks to each sample of the ground. */
const STEP = 2;
const PIXELS = CHUNK_SIZE / STEP;
/** Screen pixels for one block, closest first. */
const ZOOMS = [3, 1.5, 0.75];
const LAND: Record<Biome, number> = {
  meadow: 0x84c96b, forest: 0x4c9a55, desert: 0xe8d28a, snowfield: 0xeef3f6, lake: 0x5b9bd5, coast: 0xecd9a2,
  swamp: 0x738c5c, jungle: 0x2f8f4e, mountains: 0x9ea3ab, autumn: 0xd39049, valley: 0xa6d873,
};
const WOODED: readonly Biome[] = ['forest', 'jungle', 'autumn', 'swamp'];

const seen = new Set<string>();
let places: MapPlace[] = [];
let home: { at: Vec3; bed: boolean } = { at: [0, 0, 0], bed: false };
let zoom = 1;
let open: { canvas: HTMLCanvasElement; list: HTMLElement } | null = null;
const tiles = new Map<string, HTMLCanvasElement>();

const shade = (colour: number, k: number) => [16, 8, 0].map((s) => Math.max(0, Math.min(255, Math.round(((colour >> s) & 255) * k))));

/** One chunk as a small picture: the land, the water and whatever has been built on it. */
function tile(world: World, cx: number, cz: number): HTMLCanvasElement {
  const key = `${cx},${cz}`;
  let canvas = tiles.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = PIXELS;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(PIXELS, PIXELS);
  const sea = seaLevel(world.gen);
  const built = new Map<number, [number, number]>();
  for (const [x, y, z, b] of world.editsIn(cx, cz)) {
    if (b === B.air || y < heightAt(world.seed, x, z, world.gen)) continue;
    const at = Math.floor((z - cz * CHUNK_SIZE) / STEP) * PIXELS + Math.floor((x - cx * CHUNK_SIZE) / STEP);
    if (y >= (built.get(at)?.[0] ?? 0)) built.set(at, [y, b]);
  }
  for (let j = 0; j < PIXELS; j++) {
    for (let i = 0; i < PIXELS; i++) {
      const x = cx * CHUNK_SIZE + i * STEP;
      const z = cz * CHUNK_SIZE + j * STEP;
      const h = heightAt(world.seed, x, z, world.gen);
      const mine = built.get(j * PIXELS + i);
      let colour: number;
      let k = 1;
      if (mine) colour = BLOCKS[mine[1]].top;
      else if (h < sea) { colour = LAND.lake; k = 1 - Math.min(0.35, (sea - h) * 0.04); } else {
        const biome = biomeAt(world.seed, x, z, world.gen);
        colour = LAND[biome];
        // Lit from the north, with a speckle for the woods.
        k = 1 + Math.max(-0.22, Math.min(0.22, (h - heightAt(world.seed, x, z - STEP, world.gen)) * 0.09));
        if (WOODED.includes(biome) && hash(world.seed, x, z) < 0.3) k *= 0.8;
      }
      image.data.set([...shade(colour, k), 255], (j * PIXELS + i) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  tiles.set(key, canvas);
  return canvas;
}

/** Little pictures for what is marked, drawn around (0, 0). */
function mark(ctx: CanvasRenderingContext2D, kind: string): void {
  const shape = (fill: string, points: [number, number][]) => {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  const box = (fill: string, x: number, y: number, w: number, h: number) => shape(fill, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#3b2a4a';
  if (kind === 'village') { box('#fff2d8', -7, -2, 14, 10); shape('#d8564a', [[-10, -1], [0, -10], [10, -1]]); box('#8a5a30', -2, 2, 4, 6); }
  else if (kind === 'camp') { shape('#f2a53a', [[-10, 8], [0, -9], [10, 8]]); shape('#3b2a4a', [[-3, 8], [0, 0], [3, 8]]); }
  else if (kind === 'ruins') { box('#c8ccd8', -9, -6, 5, 14); box('#c8ccd8', 3, -1, 5, 9); box('#c8ccd8', -10, -10, 9, 4); }
  else if (kind === 'mine') { shape('#b98350', [[-10, 8], [-10, -4], [0, -10], [10, -4], [10, 8]]); box('#2b2440', -5, -1, 10, 9); }
  else if (kind === 'room') { box('#c98a4b', -9, -4, 18, 12); box('#e0a866', -9, -8, 18, 5); box('#ffd76a', -2, -5, 4, 5); }
  else if (kind === 'bed') { box('#fff6ee', -10, -2, 20, 7); box('#d8564a', -3, -3, 13, 8); box('#8a5a30', -11, -7, 3, 15); box('#8a5a30', 8, 2, 3, 6); }
  else { box('#8a5a30', -7, -10, 2.5, 19); shape('#ff6f91', [[-4.5, -10], [9, -6], [-4.5, -1]]); }
}

/** A dark ring behind, so that a picture shows on any ground. */
function pin(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 250, 235, 0.88)';
  ctx.fill();
  mark(ctx, kind);
  ctx.restore();
}

function draw(game: ClientGame): void {
  if (!open) return;
  const ctx = open.canvas.getContext('2d')!;
  const [px, , pz] = game.player.pos;
  const scale = ZOOMS[zoom];
  const half = SIZE / 2;
  const screen = (x: number, z: number): [number, number] => [half + (x - px) * scale, half + (z - pz) * scale];
  // Paper where nobody has walked.
  ctx.fillStyle = '#d9c9a0';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#c9b68a';
  for (let x = 8; x < SIZE; x += 24) for (let y = 8; y < SIZE; y += 24) ctx.fillRect(x, y, 2, 2);
  ctx.imageSmoothingEnabled = false;
  const wide = CHUNK_SIZE * scale;
  for (const key of seen) {
    const [cx, cz] = key.split(',').map(Number);
    const [x, y] = screen(cx * CHUNK_SIZE, cz * CHUNK_SIZE);
    if (x + wide < 0 || y + wide < 0 || x > SIZE || y > SIZE) continue;
    ctx.drawImage(tile(game.world, cx, cz), Math.floor(x), Math.floor(y), Math.ceil(wide) + 1, Math.ceil(wide) + 1);
  }
  ctx.imageSmoothingEnabled = true;
  /** Something far off stays at the edge, pointing the way. */
  const edge = ([x, y]: [number, number]): [number, number] => {
    const far = Math.max(Math.abs(x - half), Math.abs(y - half)) / (half - 20);
    return far <= 1 ? [x, y] : [half + (x - half) / far, half + (y - half) / far];
  };
  for (const p of places) pin(ctx, p.kind, ...edge(screen(p.x, p.z)));
  pin(ctx, home.bed ? 'bed' : 'start', ...edge(screen(home.at[0] + 0.5, home.at[2] + 0.5)));
  // You, pointing the way you look.
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(-game.player.yaw);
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
  ctx.fillStyle = '#3b2a4a';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', half, 20);

  const way = (x: number, z: number) => `${compassWay(x - px, z - pz)}, ${roughly(Math.hypot(x - px, z - pz))}`;
  const line = (kind: string, name: string, where: string) => {
    const item = document.createElement('li');
    const icon = document.createElement('canvas');
    icon.width = icon.height = 30;
    pin(icon.getContext('2d')!, kind, 15, 15);
    const words = document.createElement('span');
    const bold = document.createElement('b');
    bold.textContent = name.charAt(0).toUpperCase() + name.slice(1);
    words.append(bold, where);
    item.append(icon, words);
    return item;
  };
  const near = [...places].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz)).slice(0, 8);
  open.list.replaceChildren(
    line(home.bed ? 'bed' : 'start', home.bed ? 'Your bed' : 'Where you started', way(home.at[0], home.at[2])),
    ...near.map((p) => line(p.kind, p.name, way(p.x, p.z))),
  );
}

function show(game: ClientGame): void {
  const panel = document.createElement('div');
  panel.className = 'box mapbox';
  const title = document.createElement('h2');
  title.textContent = 'Your map';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.setAttribute('aria-label', 'Map of where you have walked');
  const list = document.createElement('ul');
  const change = (by: number) => { zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + by)); draw(game); };
  const buttons = document.createElement('div');
  buttons.className = 'controlrow';
  buttons.append(buttonControl('Closer', () => change(-1)), buttonControl('Further', () => change(1)));
  const side = document.createElement('div');
  side.append(buttons, list, note('The map fills in as you walk. Sleep in a bed and the compass points to it. M closes the map.'));
  const row = document.createElement('div');
  row.className = 'maprow';
  row.append(canvas, side);
  panel.append(title, row);
  // Drawn afresh, for what has been built since.
  tiles.clear();
  game.openPanel(panel, () => { open = null; });
  open = { canvas, list };
  draw(game);
}

// ---------- the compass in the corner ----------

const dial = document.createElement('div');
dial.id = 'compass';
dial.innerHTML = '<div class="face"><i></i></div><span></span>';
const needle = dial.querySelector('i')!;
const words = dial.querySelector('span')!;

function point(game: ClientGame): void {
  const [px, , pz] = game.player.pos;
  const dx = home.at[0] + 0.5 - px;
  const dz = home.at[2] + 0.5 - pz;
  const far = Math.hypot(dx, dz);
  // Clockwise from straight ahead.
  needle.style.transform = `rotate(${Math.atan2(dx, -dz) + game.player.yaw}rad)`;
  dial.classList.toggle('there', far < 4);
  const text = `${home.bed ? 'Bed' : 'Start'}${far < 12 ? '' : ` · ${Math.round(far / 5) * 5}`}`;
  if (words.textContent !== text) words.textContent = text;
}

registerServerMessage('map:state', (_game, data: { seen: string[]; found: MapPlace[]; home: typeof home }) => {
  seen.clear();
  tiles.clear();
  for (const chunk of data.seen) seen.add(chunk);
  places = data.found;
  home = data.home;
});
registerServerMessage('map:more', (game, chunks: string[]) => {
  for (const chunk of chunks) seen.add(chunk);
  draw(game);
});
registerServerMessage('map:home', (game, data: typeof home) => { home = data; draw(game); });
registerServerMessage('map:place', (game, place: MapPlace) => {
  places = [...places.filter((p) => p.id !== place.id), place];
  game.hint(`You found ${place.name}! It is on your map (M).`, 5);
  draw(game);
});

registerClientFeature({
  id: 'map',
  entered(game) {
    document.getElementById('hud')!.append(dial);
    point(game);
  },
  frame: point,
  key(game, code, down) {
    if (!down || code !== 'KeyM') return false;
    if (open) game.closePanel();
    else if (!game.panelOpen) show(game);
    return true;
  },
});
