/**
 * The pictures of the ground that the map and the minimap are put together from. A tile is 128 pixels square; at level 0
 * a pixel is 2 blocks, and each level further out doubles that, so a view takes about as many tiles however far out it
 * is. Tiles are painted a little at a time, only where the player has been, and kept.
 */
import { BLOCKS, B, CHUNK_SIZE, MAP, biomeAt, chunksIn, hash, heightAt, seaLevel, type Biome, type World } from '@speech-craft/shared';
import { data } from './map-state';

export const TILE = 128;
export const MAX_LEVEL = 12;
/** Most tiles kept, the ones used longest ago going first (about 40 MB), or twice what one view takes if that is more. */
const KEPT = 640;
let kept = KEPT;

const LAND: Record<Biome, number> = {
  meadow: 0x84c96b, forest: 0x4c9a55, desert: 0xe8d28a, snowfield: 0xeef3f6, lake: 0x5b9bd5, coast: 0xecd9a2,
  swamp: 0x738c5c, jungle: 0x2f8f4e, mountains: 0x9ea3ab, autumn: 0xd39049, valley: 0xa6d873,
};
const WOODED: readonly Biome[] = ['forest', 'jungle', 'autumn', 'swamp'];

export const blocksPerPixel = (level: number): number => 2 << level;
/** Blocks along one side of a tile. */
export const span = (level: number): number => TILE * blocksPerPixel(level);
/** The level whose pixels come out about one screen pixel wide, at `scale` screen pixels to a block. */
export const levelFor = (scale: number): number => Math.max(0, Math.min(MAX_LEVEL, Math.ceil(Math.log2(0.7 / (2 * scale)))));

export interface Tile {
  level: number;
  tx: number;
  tz: number;
  /** Made when the first pixel is painted: most of a wide view may be empty. */
  canvas?: HTMLCanvasElement;
  image?: ImageData;
  /** Pixels waiting to be painted, and which those are. */
  todo: number[];
  waiting: Uint8Array;
}

const tiles = new Map<string, Tile>();
let world: World | null = null;
const name = (level: number, tx: number, tz: number) => `${level}:${tx},${tz}`;

/** A new world: nothing painted before is of use. */
export function forget(): void { tiles.clear(); }

/** Puts the pixels of one chunk in line to be painted. */
function want(tile: Tile, cx: number, cz: number): void {
  const chunks = span(tile.level) / CHUNK_SIZE;
  const [i, j] = [cx - tile.tx * chunks, cz - tile.tz * chunks];
  if (i < 0 || j < 0 || i >= chunks || j >= chunks) return;
  const each = TILE / chunks;
  const [left, top] = [Math.floor(i * each), Math.floor(j * each)];
  for (let y = top; y < top + Math.max(1, each); y++) {
    for (let x = left; x < left + Math.max(1, each); x++) {
      const at = y * TILE + x;
      if (!tile.waiting[at]) { tile.waiting[at] = 1; tile.todo.push(at); }
    }
  }
}

/** The kept tile, without making one. */
export const peek = (level: number, tx: number, tz: number): Tile | undefined => tiles.get(name(level, tx, tz));

export function tileAt(level: number, tx: number, tz: number): Tile {
  const key = name(level, tx, tz);
  let tile = tiles.get(key);
  if (tile) {
    tiles.delete(key);
    tiles.set(key, tile);
    return tile;
  }
  tile = { level, tx, tz, todo: [], waiting: new Uint8Array(TILE * TILE) };
  const chunks = span(level) / CHUNK_SIZE;
  const [x0, z0] = [tx * chunks, tz * chunks];
  for (const [region, rows] of Object.entries(data.land)) {
    const [rx, rz] = region.split(',').map(Number);
    if ((rx + 1) * MAP.region <= x0 || rx * MAP.region >= x0 + chunks || (rz + 1) * MAP.region <= z0 || rz * MAP.region >= z0 + chunks) continue;
    chunksIn(region, rows, (cx, cz) => want(tile!, cx, cz));
  }
  tiles.set(key, tile);
  if (tiles.size > kept) tiles.delete(tiles.keys().next().value!);
  return tile;
}

/** Newly walked by, so every kept tile that shows it gains those pixels. */
export function learned(cx: number, cz: number): void {
  for (const tile of tiles.values()) want(tile, cx, cz);
}

/** Something was built or dug. Only the closer levels show what is built. */
export function rebuilt(cx: number, cz: number): void {
  for (const tile of tiles.values()) if (tile.level <= 1) want(tile, cx, cz);
}

/** The highest block placed by hand above the ground, in each square of `step` blocks of a chunk. */
type Built = Map<number, [number, number]>;
function builtIn(w: World, cx: number, cz: number, step: number): Built {
  const built: Built = new Map();
  for (const [x, y, z, b] of w.editsIn(cx, cz)) {
    if (b === B.air || y < heightAt(w.seed, x, z, w.gen)) continue;
    const at = Math.floor((z - cz * CHUNK_SIZE) / step) * CHUNK_SIZE + Math.floor((x - cx * CHUNK_SIZE) / step);
    if (y >= (built.get(at)?.[0] ?? 0)) built.set(at, [y, b]);
  }
  return built;
}

function paint(w: World, tile: Tile, at: number, cache: Map<string, Built>): void {
  const step = blocksPerPixel(tile.level);
  const x = tile.tx * span(tile.level) + (at % TILE) * step;
  const z = tile.tz * span(tile.level) + Math.floor(at / TILE) * step;
  let mine: [number, number] | undefined;
  if (tile.level <= 1) {
    const [cx, cz] = [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
    const key = `${cx},${cz},${step}`;
    let built = cache.get(key);
    if (!built) cache.set(key, (built = builtIn(w, cx, cz, step)));
    mine = built.get(Math.floor((z - cz * CHUNK_SIZE) / step) * CHUNK_SIZE + Math.floor((x - cx * CHUNK_SIZE) / step));
  }
  // Far out, the middle of the square stands for all of it.
  const [sx, sz] = tile.level ? [x + step / 2, z + step / 2] : [x, z];
  const sea = seaLevel(w.gen);
  let colour: number;
  let k = 1;
  if (mine) colour = BLOCKS[mine[1]].top;
  else {
    const h = heightAt(w.seed, sx, sz, w.gen);
    if (h < sea) { colour = LAND.lake; k = 1 - Math.min(0.35, (sea - h) * 0.04); } else {
      const biome = biomeAt(w.seed, sx, sz, w.gen);
      colour = LAND[biome];
      if (tile.level <= 2) {
        // Lit from the north, with a speckle for the woods.
        k = 1 + Math.max(-0.22, Math.min(0.22, (h - heightAt(w.seed, sx, sz - 2, w.gen)) * 0.09));
        if (WOODED.includes(biome) && hash(w.seed, sx, sz) < 0.3) k *= 0.8;
      }
    }
  }
  const pixels = tile.image!.data;
  const o = at * 4;
  pixels[o] = Math.min(255, ((colour >> 16) & 255) * k);
  pixels[o + 1] = Math.min(255, ((colour >> 8) & 255) * k);
  pixels[o + 2] = Math.min(255, (colour & 255) * k);
  pixels[o + 3] = 255;
}

/** Paints what these tiles are waiting for, for at most `ms` milliseconds. True if anything was painted. */
export function work(wanted: readonly Tile[], w: World, ms: number): boolean {
  world = w;
  const until = performance.now() + ms;
  const cache = new Map<string, Built>();
  let painted = false;
  for (const tile of wanted) {
    if (!tile.todo.length) continue;
    if (!tile.canvas) {
      tile.canvas = document.createElement('canvas');
      tile.canvas.width = tile.canvas.height = TILE;
      tile.image = tile.canvas.getContext('2d')!.createImageData(TILE, TILE);
    }
    do {
      for (let i = 0; i < 64 && tile.todo.length; i++) {
        const at = tile.todo.pop()!;
        tile.waiting[at] = 0;
        paint(world, tile, at, cache);
      }
    } while (tile.todo.length && performance.now() < until);
    tile.canvas.getContext('2d')!.putImageData(tile.image!, 0, 0);
    painted = true;
    if (performance.now() >= until) break;
  }
  return painted;
}

/** A view of the map: the block in the middle and how many screen pixels one block is. */
export interface View { x: number; z: number; scale: number }

/**
 * Draws the ground of a view into a `width` by `height` area whose middle is (0, 0), and returns the tiles in it, the
 * ones nearest the middle first. Where a tile is not ready, one from further out stands in.
 */
export function drawGround(ctx: CanvasRenderingContext2D, view: View, width: number, height: number): Tile[] {
  const level = levelFor(view.scale);
  const size = span(level);
  const left = view.x - width / 2 / view.scale;
  const top = view.z - height / 2 / view.scale;
  const sx = (x: number) => Math.round((x - view.x) * view.scale);
  const sz = (z: number) => Math.round((z - view.z) * view.scale);
  const found: Tile[] = [];
  // A very large window must not drop the tiles it has just asked for.
  kept = Math.max(kept, 2 * (Math.ceil(width / view.scale / size) + 1) * (Math.ceil(height / view.scale / size) + 1));
  ctx.imageSmoothingEnabled = view.scale * blocksPerPixel(level) < 1;
  for (let tx = Math.floor(left / size); tx * size < left + width / view.scale; tx++) {
    for (let tz = Math.floor(top / size); tz * size < top + height / view.scale; tz++) {
      const tile = tileAt(level, tx, tz);
      found.push(tile);
      const [x, y] = [sx(tx * size), sz(tz * size)];
      const [w, h] = [sx((tx + 1) * size) - x, sz((tz + 1) * size) - y];
      if (tile.todo.length) {
        for (let up = 1; up <= 3 && level + up <= MAX_LEVEL; up++) {
          const parts = 1 << up;
          const wide = peek(level + up, Math.floor(tx / parts), Math.floor(tz / parts));
          if (!wide?.canvas) continue;
          const part = TILE / parts;
          ctx.drawImage(wide.canvas, (tx - wide.tx * parts) * part, (tz - wide.tz * parts) * part, part, part, x, y, w, h);
          break;
        }
      }
      if (tile.canvas) ctx.drawImage(tile.canvas, x, y, w, h);
    }
  }
  const far = (t: Tile) => Math.hypot((t.tx + 0.5) * size - view.x, (t.tz + 0.5) * size - view.z);
  return found.sort((a, b) => far(a) - far(b));
}
