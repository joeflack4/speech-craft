import { B, BLOCKS, isCrop, isFlow, isFlower, isLeaves, isLog, isPlant, isWet } from './blocks';
import { isShaped, rayBoxes, blockBoxes, fenceJoins } from './shapes';
import { PLACE_GEN, yardAt } from './places';
import { CHUNK_SIZE, GENERATOR, HEIGHT, chunkIndex, generateChunk, heightAt } from './terrain';
import type { Edit, Vec3 } from './types';

export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
const mod = (n: number, m: number) => ((n % m) + m) % m;
/** Chunks kept ready. The oldest goes first, and is made again if it is looked at. */
export const MAX_CHUNKS = 4096;

/** The cells of one chunk's edits or water, where they are in the world. */
function cellsOf(key: string, cells: ReadonlyMap<number, number>): Edit[] {
  const [cx, cz] = key.split(',').map(Number);
  return Array.from(cells, ([i, b]): Edit => [cx * CHUNK_SIZE + (i % CHUNK_SIZE), Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE)), cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE), b]);
}

/** World = seed + edit map. Chunks are generated lazily and cached. */
export class World {
  private chunks = new Map<string, Uint8Array>();
  private edits = new Map<string, Map<number, number>>();
  /** Flowing water, only ever where there is air. Apart from the edits, so that it is never saved or undone as one. */
  private flows = new Map<string, Map<number, number>>();
  /** Chunks' edits and water that a save is reading: they are copied before they are changed. */
  private held?: Set<Map<number, number>>;
  /** How many cells of flowing water there are in all. */
  flowTotal = 0;
  // Most lookups hit the same chunk as the one before; skip building a key for those.
  private last?: { cx: number; cz: number; data: Uint8Array };
  /** How many blocks differ from the land as it was made. */
  editCount = 0;

  constructor(readonly seed: number, readonly gen = GENERATOR) {}

  chunk(cx: number, cz: number): Uint8Array {
    const key = chunkKey(cx, cz);
    let data = this.chunks.get(key);
    if (!data) {
      data = generateChunk(this.seed, cx, cz, this.gen);
      for (const [i, b] of this.edits.get(key) ?? []) data[i] = b;
      for (const [i, b] of this.flows.get(key) ?? []) data[i] = b;
      this.chunks.set(key, data);
      if (this.chunks.size > MAX_CHUNKS) {
        this.last = undefined;
        this.chunks.delete(this.chunks.keys().next().value!);
      }
    }
    return data;
  }

  /** The edits or the water of a chunk, to change. */
  private own(all: Map<string, Map<number, number>>, key: string): Map<number, number> {
    let cells = all.get(key);
    if (!cells || this.held?.has(cells)) all.set(key, (cells = new Map(cells)));
    return cells;
  }

  /**
   * The edits and the flowing water as they are now, a chunk at a time. They stay so while the world goes on, until
   * `release`. It costs no more than the chunks there are: only one that changes meanwhile is copied.
   */
  hold(): { edits(): Generator<Edit[]>; flows(): Generator<Edit[]>; release(): void } {
    if (this.held) throw new Error('held already');
    const [edits, flows] = [[...this.edits], [...this.flows]];
    this.held = new Set([...edits, ...flows].map(([, cells]) => cells));
    const each = function* (all: typeof edits) { for (const [key, cells] of all) yield cellsOf(key, cells); };
    return { edits: () => each(edits), flows: () => each(flows), release: () => { this.held = undefined; } };
  }

  /** Drop a cached chunk (edits are kept). */
  unload(cx: number, cz: number): void {
    this.last = undefined;
    this.chunks.delete(chunkKey(cx, cz));
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0) return B.stone;
    if (y >= HEIGHT) return B.air;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    if (!this.last || this.last.cx !== cx || this.last.cz !== cz) this.last = { cx, cz, data: this.chunk(cx, cz) };
    return this.last.data[chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
  }

  setBlock(x: number, y: number, z: number, b: number): boolean {
    if (y < 1 || y >= HEIGHT) return false;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const key = chunkKey(cx, cz);
    const i = chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE));
    const chunkEdits = this.own(this.edits, key);
    if (!chunkEdits.has(i)) this.editCount++;
    chunkEdits.set(i, b);
    if (this.flows.get(key)?.has(i) && this.own(this.flows, key).delete(i)) this.flowTotal--;
    const data = this.chunks.get(key);
    if (data) data[i] = b;
    return true;
  }

  /** Puts flowing water into air, or takes it away again (`b` air). False if nothing changed. */
  setFlow(x: number, y: number, z: number, b: number): boolean {
    const now = this.getBlock(x, y, z);
    if (y < 1 || y >= HEIGHT || now === b || !(now === B.air || isFlow(now)) || !(b === B.air || isFlow(b))) return false;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const key = chunkKey(cx, cz);
    const i = chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE));
    const flows = this.own(this.flows, key);
    this.flowTotal -= flows.size;
    if (b === B.air) flows.delete(i); else flows.set(i, b);
    this.flowTotal += flows.size;
    this.chunk(cx, cz)[i] = b;
    return true;
  }

  /** How many cells of flowing water a chunk has. */
  flowsIn(cx: number, cz: number): number { return this.flows.get(chunkKey(cx, cz))?.size ?? 0; }

  *flowCells(): Generator<Edit> {
    for (const [key, cells] of this.flows) yield* cellsOf(key, cells);
  }

  /** Whether the block here has ever been changed. */
  edited(x: number, y: number, z: number): boolean {
    return !!this.edits.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)))?.has(chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE)));
  }

  /** Whether a player or Pip put the block here, rather than the land. */
  placed(x: number, y: number, z: number): boolean {
    const b = this.edits.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)))?.get(chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE)));
    return b !== undefined && b !== B.air;
  }

  /** Everything put somewhere within `r` blocks of (x, z), a little generously. */
  *placedNear(x: number, z: number, r: number): Generator<Vec3> {
    for (let cx = Math.floor((x - r) / CHUNK_SIZE); cx <= Math.floor((x + r) / CHUNK_SIZE); cx++) {
      for (let cz = Math.floor((z - r) / CHUNK_SIZE); cz <= Math.floor((z + r) / CHUNK_SIZE); cz++) {
        for (const [i, b] of this.edits.get(chunkKey(cx, cz)) ?? []) {
          if (b === B.air) continue;
          const at: Vec3 = [cx * CHUNK_SIZE + (i % CHUNK_SIZE), Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE)), cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE)];
          if (Math.abs(at[0] - x) <= r && Math.abs(at[2] - z) <= r) yield at;
        }
      }
    }
  }

  /** What has been changed in one chunk, without making the chunk. */
  *editsIn(cx: number, cz: number): Generator<Edit> {
    for (const [i, b] of this.edits.get(chunkKey(cx, cz)) ?? []) {
      yield [cx * CHUNK_SIZE + (i % CHUNK_SIZE), Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE)), cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE), b];
    }
  }

  apply(edits: readonly Edit[]): void {
    for (const [x, y, z, b] of edits) this.setBlock(x, y, z, b);
  }

  serializeEdits(): Edit[] {
    const out: Edit[] = [];
    for (const [key, chunkEdits] of this.edits) for (const cell of cellsOf(key, chunkEdits)) out.push(cell);
    return out;
  }

  /** Highest "ground" block in a column: ignores air, plants, leaves, tree trunks and torches. */
  groundY(x: number, z: number): number {
    for (let y = HEIGHT - 1; y > 0; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== B.air && !isFlow(b) && !isLeaves(b) && !isLog(b) && !isFlower(b) && !isPlant(b) && !isCrop(b) && BLOCKS[b].shape?.family !== 'torch') return this.overCave(x, y, z);
    }
    return 0;
  }

  /** Where a cave opens to the sky, the ground is still the hillside, not the cave floor. */
  private overCave(x: number, y: number, z: number): number {
    if (this.gen < 2) return y;
    const h = (this.gen >= PLACE_GEN ? yardAt(this.seed, x, z) : undefined) ?? heightAt(this.seed, x, z, this.gen);
    if (y >= h) return y;
    const edits = this.edits.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)));
    return edits?.has(chunkIndex(mod(x, CHUNK_SIZE), h, mod(z, CHUNK_SIZE))) ? y : h;
  }
}

export interface RayHit {
  /** The block that was hit. */
  block: Vec3;
  /** The empty cell just in front of the hit face (where a new block would go). */
  adjacent: Vec3;
  /** Exactly where the ray met it. */
  point: Vec3;
}

/** Voxel DDA. `dir` need not be normalised. */
export function raycast(world: World, origin: Vec3, dir: Vec3, maxDist: number, hitLiquid = true): RayHit | null {
  const len = Math.hypot(...dir) || 1;
  const d = dir.map((v) => v / len);
  const cell: Vec3 = [Math.floor(origin[0]), Math.floor(origin[1]), Math.floor(origin[2])];
  const step = d.map((v) => Math.sign(v));
  const tDelta = d.map((v) => (v === 0 ? Infinity : Math.abs(1 / v)));
  const tMax = d.map((v, i) => (v === 0 ? Infinity : (v > 0 ? cell[i] + 1 - origin[i] : origin[i] - cell[i]) / Math.abs(v)));
  let prev: Vec3 = [...cell];
  let t = 0;
  const at = (s: number): Vec3 => [origin[0] + d[0] * s, origin[1] + d[1] * s, origin[2] + d[2] * s];
  while (t <= maxDist) {
    const b = world.getBlock(cell[0], cell[1], cell[2]);
    if (isShaped(b)) {
      // Only its real shape counts, so the ray can pass through an open door or between fence posts.
      const hit = rayBoxes(blockBoxes(b, fenceJoins((x, y, z) => world.getBlock(x, y, z), b, ...cell)), cell, origin, d as Vec3);
      if (hit && hit.t <= maxDist) {
        const adjacent: Vec3 = hit.normal ? [cell[0] + hit.normal[0], cell[1] + hit.normal[1], cell[2] + hit.normal[2]] : prev;
        return { block: [...cell], adjacent, point: at(hit.t) };
      }
    } else if (b !== B.air && (hitLiquid || !isWet(b))) return { block: [...cell], adjacent: prev, point: at(t) };
    const axis = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : tMax[1] < tMax[2] ? 1 : 2;
    prev = [...cell];
    t = tMax[axis];
    cell[axis] += step[axis];
    tMax[axis] += tDelta[axis];
  }
  return null;
}
