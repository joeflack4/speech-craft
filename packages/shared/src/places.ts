/**
 * Places to find, from generator 4 on: ruins, camps, mine tunnels, rooms under the ground and friendly villages. Where each
 * one is comes from the seed alone, at most one to a region, and every block of it stays inside its region, so any chunk
 * can be made on its own. They are part of the land's first shape, so whatever a player changes there wins.
 */
import { ground3, biome3 } from './biomes';
import { B, isSolid, turnedTo } from './blocks';
import { CROPS } from './crop-table';
import { BED_HEAD } from './furniture-table';
import { hash } from './noise';
import { shapeId } from './shape-table';
import { CHUNK_SIZE, HEIGHT, chunkIndex, findSpawn, heightAt, seaLevel, type Biome } from './terrain';
import { FACING_DIR, type Vec3 } from './types';

export const PLACE_GEN = 4;
/** One place at most in each square this wide. A whole number of chunks. */
export const REGION = 96;
/** Nothing is this close to where a world starts, but the little camp made for the first day. */
export const PLACE_CLEAR = 60;

export type PlaceKind = 'ruins' | 'camp' | 'mine' | 'room' | 'village';
export const PLACE_KINDS: readonly PlaceKind[] = ['village', 'ruins', 'camp', 'mine', 'room'];

/** x0, z0, x1, z1, all included. */
export type Area = readonly [number, number, number, number];
export interface Place {
  id: string;
  kind: PlaceKind;
  /** "an old camp", or the village's own name. */
  name: string;
  /** Where to head for: the middle, or the way in. */
  x: number;
  z: number;
  /** The block that is its ground, or for a room and a tunnel the floor down below. */
  y: number;
  /** Which way a tunnel runs. */
  way: number;
  /** The little camp by the start. */
  small?: boolean;
  /** Every block of it is in here. */
  box: Area;
  /** No trees are rooted in here. */
  open: Area;
}

const VILLAGES = ['Honeyfold', 'Puddleby', 'Bramblewick', 'Marigold Green', 'Dimpledale', 'Thistlecombe', 'Plum Hollow', 'Teacup Cross'];
const NAMES: Record<PlaceKind, string> = { ruins: 'old ruins', camp: 'an old camp', mine: 'an old mine', room: 'a hidden room', village: 'a village' };
const HALF = { ruins: 5, camp: 6, village: 16, small: 4, room: 4 };
const STEPS = 8;
const TUNNEL = 16;

const around = (x: number, z: number, r: number): Area => [x - r, z - r, x + r, z + r];
const inside = ([x0, z0, x1, z1]: Area, x: number, z: number, more = 0) => x >= x0 - more && x <= x1 + more && z >= z0 - more && z <= z1 + more;

/** The heights of an area: undefined if it is more uneven than `rough`, or any of it, or right beside it, is water. */
function lie(seed: number, gen: number, [x0, z0, x1, z1]: Area, rough = HEIGHT): { low: number; high: number; mid: number } | undefined {
  const all: number[] = [];
  const dry = seaLevel(gen) + 1;
  let low = HEIGHT;
  let high = 0;
  // Every other row first, which turns most bad spots down at a quarter of the work.
  for (const [from, step] of [[0, 4], [0, 1]]) {
    all.length = 0;
    for (let x = x0 - 2 + from; x <= x1 + 2; x += step) {
      for (let z = z0 - 2 + from; z <= z1 + 2; z += step) {
        const h = heightAt(seed, x, z, gen);
        low = Math.min(low, h);
        high = Math.max(high, h);
        if (h < dry || high - low > rough) return undefined;
        all.push(h);
      }
    }
  }
  all.sort((a, b) => a - b);
  return { low, high, mid: all[all.length >> 1] };
}

const GROUNDS: Record<'village' | 'camp' | 'ruins', readonly Biome[]> = {
  village: ['meadow', 'valley', 'forest', 'autumn', 'snowfield', 'desert'],
  camp: ['meadow', 'valley', 'forest', 'autumn', 'snowfield', 'desert', 'jungle', 'mountains'],
  ruins: ['meadow', 'valley', 'forest', 'autumn', 'snowfield', 'desert', 'jungle', 'mountains', 'swamp'],
};

/** A place of this kind with its middle at (x, z), if the ground there suits it. */
function fit(seed: number, gen: number, kind: PlaceKind, x: number, z: number, way: number, id: string, small = false): Place | undefined {
  const base = { id, kind, x, z, way, name: NAMES[kind], ...(small ? { small } : {}) };
  if (kind === 'mine') {
    const [dx, dz] = FACING_DIR[(['n', 'e', 's', 'w'] as const)[way]];
    const end = STEPS + TUNNEL;
    const [ex, ez] = [x + dx * end, z + dz * end];
    const box: Area = [Math.min(x, ex) - 3, Math.min(z, ez) - 3, Math.max(x, ex) + 3, Math.max(z, ez) + 3];
    const land = lie(seed, gen, box);
    const top = heightAt(seed, x, z, gen);
    const y = top - STEPS;
    // Flat where one walks up to it, too.
    const before: Area = [Math.min(x, x - dx * 6) - 2, Math.min(z, z - dz * 6) - 2, Math.max(x, x - dx * 6) + 2, Math.max(z, z - dz * 6) + 2];
    const mouth = lie(seed, gen, before, 2);
    if (!land || !mouth || y < 4) return undefined;
    // Ground enough over the level part.
    for (let i = STEPS + 1; i <= end; i++) if (heightAt(seed, x + dx * i, z + dz * i, gen) < y + 5) return undefined;
    return { ...base, y, box, open: around(x, z, 3) };
  }
  if (kind === 'room') {
    const box = around(x, z, HALF.room);
    const land = lie(seed, gen, box, 4);
    const top = heightAt(seed, x, z, gen);
    const y = top - 9;
    if (!land || y < 4 || land.low < y + 7) return undefined;
    return { ...base, y, box, open: around(x, z - 2, 2) };
  }
  const r = small ? HALF.small : HALF[kind];
  const box = around(x, z, r);
  const h = heightAt(seed, x, z, gen);
  if (!GROUNDS[kind].includes(biome3(seed, x, z, h))) return undefined;
  // A village is worth levelling a little more land for.
  const land = lie(seed, gen, box, kind === 'village' ? 6 : 4);
  if (!land) return undefined;
  const name = kind === 'village' ? VILLAGES[Math.floor(hash(seed + 505, x, z) * VILLAGES.length)] : base.name;
  return { ...base, name, y: land.mid, box, open: around(x, z, r + 3) };
}

/** Where a world of places starts: as generator 3 would, so that nothing here depends on the places. */
const starts = new Map<number, Vec3>();
function startOf(seed: number): Vec3 {
  let at = starts.get(seed);
  if (!at) {
    if (starts.size > 200) starts.clear();
    starts.set(seed, (at = findSpawn(seed, 3)));
  }
  return at;
}

/** The camp for the first day, a short walk from the start, ahead of the player if the ground allows. */
const firsts = new Map<number, Place | null>();
export function firstCamp(seed: number): Place | null {
  let found = firsts.get(seed);
  if (found !== undefined) return found;
  const [sx, , sz] = startOf(seed).map(Math.floor);
  found = null;
  search: for (let far = 26; far <= 56; far += 6) {
    for (let turn = 0; turn < 16; turn++) {
      const angle = (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 8);
      const [x, z] = [Math.round(sx + Math.sin(angle) * far), Math.round(sz - Math.cos(angle) * far)];
      const camp = fit(seed, PLACE_GEN, 'camp', x, z, 0, 'first', true);
      if (camp) { found = camp; break search; }
    }
  }
  if (firsts.size > 200) firsts.clear();
  firsts.set(seed, found);
  return found;
}

/** How often each kind turns up in a region. What is left over is wild land. */
const CHANCE: [PlaceKind, number][] = [['village', 0.32], ['ruins', 0.14], ['camp', 0.12], ['mine', 0.14], ['room', 0.14]];

const regions = new Map<string, Place | null>();
/** The place of one region, if it has one. */
export function placeIn(seed: number, rx: number, rz: number): Place | null {
  const key = `${seed}:${rx},${rz}`;
  let found = regions.get(key);
  if (found !== undefined) return found;
  found = null;
  let roll = hash(seed + 501, rx, rz);
  let kind: PlaceKind | undefined;
  for (const [k, chance] of CHANCE) if ((roll -= chance) < 0) { kind = k; break; }
  const [sx, , sz] = startOf(seed);
  for (let t = 0; kind && !found && t < 16; t++) {
    // A village that finds no flat ground becomes ruins.
    if (t === 12 && kind === 'village') kind = 'ruins';
    const way = Math.floor(hash(seed + 504 + t * 7, rx, rz) * 4);
    const margin = kind === 'mine' ? STEPS + TUNNEL + 4 : HALF[kind] + 3;
    const x = rx * REGION + margin + Math.floor(hash(seed + 502 + t * 7, rx, rz) * (REGION - margin * 2));
    const z = rz * REGION + margin + Math.floor(hash(seed + 503 + t * 7, rx, rz) * (REGION - margin * 2));
    const place = fit(seed, PLACE_GEN, kind, x, z, way, `${rx},${rz}`);
    if (!place) continue;
    const [x0, z0, x1, z1] = place.box;
    if (Math.hypot(Math.max(x0 - sx, 0, sx - x1), Math.max(z0 - sz, 0, sz - z1)) >= PLACE_CLEAR) found = place;
  }
  if (regions.size > 5000) regions.clear();
  regions.set(key, found);
  return found;
}

/** The places whose region or box this spot is in. */
function at(seed: number, x: number, z: number): Place[] {
  const found: Place[] = [];
  const own = placeIn(seed, Math.floor(x / REGION), Math.floor(z / REGION));
  if (own) found.push(own);
  const first = firstCamp(seed);
  if (first) found.push(first);
  return found;
}

/** Every place within `reach` of (x, z), nearest first. */
export function placesNear(seed: number, gen: number, x: number, z: number, reach: number): Place[] {
  if (gen < PLACE_GEN) return [];
  const found: Place[] = [];
  for (let rx = Math.floor((x - reach) / REGION); rx <= Math.floor((x + reach) / REGION); rx++) {
    for (let rz = Math.floor((z - reach) / REGION); rz <= Math.floor((z + reach) / REGION); rz++) {
      const place = placeIn(seed, rx, rz);
      if (place) found.push(place);
    }
  }
  const first = firstCamp(seed);
  if (first) found.push(first);
  const far = (p: Place) => Math.hypot(p.x + 0.5 - x, p.z + 0.5 - z);
  return found.filter((p) => far(p) <= reach).sort((a, b) => far(a) - far(b));
}

/** Whether a tree may not be rooted here. */
export const keptOpen = (seed: number, x: number, z: number): boolean => at(seed, x, z).some((p) => inside(p.open, x, z));

/** The ground level of the yard of a camp, ruins or village here, which may be a little off the land's own. */
export function yardAt(seed: number, x: number, z: number): number | undefined {
  return at(seed, x, z).find((p) => p.kind !== 'mine' && p.kind !== 'room' && inside(p.box, x, z))?.y;
}

/** Whether feet at (x, y, z) are somewhere nothing to be afraid of turns up: a village, a tunnel or a hidden room. */
export function calmAt(seed: number, gen: number, x: number, y: number, z: number): boolean {
  if (gen < PLACE_GEN) return false;
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  return at(seed, bx, bz).some((p) => inside(p.box, bx, bz) && (p.kind === 'village' ? y > p.y - 4 && y < p.y + 14 : (p.kind === 'mine' || p.kind === 'room') && y > p.y && y < p.y + 7));
}

// ---------- the blocks ----------

/** Stone wherever the land has left a hole, so that walls under the ground are whole. */
const SEAL = -1;
/** Earth wherever there is nothing to stand on, under a yard. */
const FILL = -2;

export interface Built {
  /** x, y, z, block for each chunk, by "cx,cz". */
  cells: Map<string, number[]>;
  chests: Vec3[];
}

/** Draws with (0, 0) at the place's own spot and heights counted from its ground or floor. */
class Pad {
  private readonly all = new Map<string, [number, number, number, number]>();
  readonly chests: Vec3[] = [];
  constructor(private readonly place: Place) {}

  set(dx: number, dy: number, dz: number, b: number): void {
    const x = this.place.x + dx;
    const y = this.place.y + dy;
    const z = this.place.z + dz;
    if (y > 1 && y < HEIGHT) this.all.set(`${x},${y},${z}`, [x, y, z, b]);
  }
  has(dx: number, dy: number, dz: number): boolean { return this.all.has(`${this.place.x + dx},${this.place.y + dy},${this.place.z + dz}`); }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: number): void {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, b);
  }
  /** `front` faces n, e, s or w, 0 to 3. */
  chest(dx: number, dy: number, dz: number, front = 2): void {
    this.set(dx, dy, dz, turnedTo(B.chest, front));
    this.chests.push([this.place.x + dx, this.place.y + dy, this.place.z + dz]);
  }
  built(): Built {
    const cells = new Map<string, number[]>();
    for (const [x, y, z, b] of this.all.values()) {
      const key = `${Math.floor(x / CHUNK_SIZE)},${Math.floor(z / CHUNK_SIZE)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(x, y, z, b);
    }
    return { cells, chests: this.chests };
  }
}

/** The land around, made level: its own ground on top, earth under it and air above. */
function yard(pad: Pad, seed: number, p: Place): void {
  const [x0, z0, x1, z1] = p.box;
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const [top] = ground3(seed, x, z, p.y, biome3(seed, x, z, p.y));
      for (let down = -6; down < 0; down++) pad.set(dx, down, dz, FILL);
      pad.set(dx, 0, dz, top);
      pad.fill(dx, 1, dz, dx, 9, dz, B.air);
    }
  }
}

const torch = (wall?: 'n' | 'e' | 's' | 'w') => shapeId('torch', wall ? 'nesw'.indexOf(wall) + 1 : 0);

/** A post with a lamp on top. */
function lampPost(pad: Pad, x: number, z: number): void {
  pad.fill(x, 1, z, x, 2, z, shapeId('fence'));
  pad.set(x, 3, z, B.lamp);
}

/** A tent of wool, open toward +z, with its ridge along z. */
function tent(pad: Pad, x: number, z: number, cloth: number, torn: (i: number) => boolean): void {
  for (let dz = -1; dz <= 2; dz++) {
    for (const [dx, h] of [[-2, 1], [-1, 2], [0, 3], [1, 2], [2, 1]]) {
      if (!(dz === 2 && torn(dx * 3 + h))) pad.set(x + dx, h, z + dz, cloth);
    }
  }
  // A back wall, and something to sleep on.
  pad.set(x, 1, z, B.rug_white);
  pad.set(x, 1, z - 1, cloth);
  pad.set(x, 2, z - 1, cloth);
  pad.set(x - 1, 1, z - 1, cloth);
  pad.set(x + 1, 1, z - 1, cloth);
}

function camp(pad: Pad, seed: number, p: Place): void {
  yard(pad, seed, p);
  const roll = (i: number) => hash(seed + 510, p.x + i, p.z);
  const cloth = [B.wool_red, B.wool_blue, B.wool_yellow, B.wool_purple];
  const pick = Math.floor(roll(0) * 4);
  // The fire: a ring of stones round a glow.
  pad.set(0, 1, 1, B.lamp);
  for (const [dx, dz] of [[-1, 0], [0, 0], [1, 0], [-1, 1], [1, 1], [-1, 2], [0, 2], [1, 2]]) pad.set(dx, 1, 1 + dz - 1, shapeId('stone_slab'));
  for (const [dx, dz] of [[-2, 1], [-2, 2], [2, 1], [2, 2]]) pad.set(dx, 1, dz, B.log);
  if (p.small) {
    tent(pad, 0, -3, cloth[pick], (i) => roll(i) < 0.12);
    pad.chest(3, 1, -2);
    lampPost(pad, -3, -1);
    pad.set(3, 1, 3, B.fern);
    return;
  }
  tent(pad, -3, -3, cloth[pick], (i) => roll(i) < 0.2);
  tent(pad, 3, -3, cloth[(pick + 1) % 4], (i) => roll(i + 40) < 0.35);
  pad.chest(0, 1, -4);
  lampPost(pad, -5, 3);
  pad.set(5, 1, 3, B.log);
  pad.set(5, 2, 3, B.log);
  pad.set(5, 3, 3, torch());
  pad.set(4, 1, 3, shapeId('wood_slab'));
  for (const [dx, dz] of [[-4, 4], [2, 5], [5, -1], [-5, -2]]) pad.set(dx, 1, dz, B.fern);
}

function ruins(pad: Pad, seed: number, p: Place): void {
  yard(pad, seed, p);
  const roll = (x: number, y: number, z: number) => hash(seed + 520 + y, p.x + x, p.z + z);
  const stone = (x: number, y: number, z: number) => { const r = roll(x, y + 9, z); return r < 0.5 ? B.cobble : r < 0.85 ? B.stone : B.brick; };
  for (let x = -4; x <= 4; x++) {
    for (let z = -3; z <= 3; z++) {
      const edge = Math.abs(x) === 4 || Math.abs(z) === 3;
      if (roll(x, 0, z) < (edge ? 0.7 : 0.4)) pad.set(x, 0, z, stone(x, 0, z));
      if (!edge || (z === 3 && Math.abs(x) < 2)) continue;
      const corner = Math.abs(x) === 4 && Math.abs(z) === 3;
      const high = corner ? 3 + Math.floor(roll(x, 1, z) * 2) : Math.floor(roll(x, 1, z) * 3.4);
      for (let y = 1; y <= high; y++) pad.set(x, y, z, stone(x, y, z));
      // Green growing over the tops.
      if (high && roll(x, 2, z) < 0.3) pad.set(x, high + 1, z, B.leaves);
    }
  }
  // What is left of a doorway.
  pad.fill(-2, 1, 3, -2, 3, 3, B.cobble);
  pad.fill(2, 1, 3, 2, 3, 3, B.cobble);
  for (let x = -2; x <= 1; x++) pad.set(x, 4, 3, shapeId('stone_slab'));
  // A fallen pillar, and flowers where the floor was.
  pad.fill(-1, 1, -1, 1, 1, -1, B.stone);
  for (const [x, z] of [[-3, 1], [2, 0], [3, -2], [0, 1], [-2, -2], [5, 4], [-5, -4]]) if (!pad.has(x, 1, z) || Math.abs(x) < 5) pad.set(x, 1, z, roll(x, 3, z) < 0.5 ? B.bluebell : B.flower);
  lampPost(pad, 2, -1);
  if (roll(0, 5, 0) < 0.7) pad.chest(-3, 1, -2, 1);
}

function mine(pad: Pad, seed: number, p: Place): void {
  const [ax, az] = FACING_DIR[(['n', 'e', 's', 'w'] as const)[p.way]];
  const [sx, sz] = [-az, ax];
  /** `i` blocks along, `s` to the side. */
  const set = (i: number, y: number, s: number, b: number) => pad.set(ax * i + sx * s, y, az * i + sz * s, b);
  const wallOf = (s: number) => 'nesw'[[[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([x, z]) => x === sx * s && z === sz * s)] as 'n';
  const back = (p.way + 2) % 4;
  // The way down: stairs, with stone beside them.
  for (let i = 1; i <= STEPS; i++) {
    const y = STEPS - i + 1;
    for (const s of [-1, 0, 1]) {
      for (let up = y + 1; up <= y + 4; up++) set(i, up, s, B.air);
      set(i, y, s, shapeId('wood_stairs', back));
      set(i, y - 1, s, B.cobble);
    }
    for (const s of [-2, 2]) for (let up = y - 1; up <= Math.min(y + 4, STEPS); up++) set(i, up, s, SEAL);
    if (y + 5 <= STEPS - 1) for (const s of [-1, 0, 1]) set(i, y + 5, s, SEAL);
  }
  // A frame of timber over the way in.
  for (const s of [-2, 2]) for (let y = STEPS + 1; y <= STEPS + 3; y++) set(0, y, s, B.log);
  for (let s = -2; s <= 2; s++) set(0, STEPS + 4, s, B.planks);
  set(0, STEPS + 5, 0, B.lamp);
  for (const s of [-1, 0, 1]) { set(0, STEPS, s, B.planks); for (let y = 1; y <= 4; y++) set(0, STEPS + y, s, y < 4 ? B.air : B.planks); }
  // The level tunnel.
  for (let i = STEPS + 1; i <= STEPS + TUNNEL; i++) {
    const beam = (i - STEPS) % 4 === 2;
    for (let s = -2; s <= 2; s++) {
      set(i, 4, s, beam ? B.planks : SEAL);
      set(i, 0, s, s === 0 ? B.planks : SEAL);
      for (let y = 1; y <= 3; y++) set(i, y, s, Math.abs(s) < 2 ? B.air : beam ? B.log : SEAL);
    }
    if (beam) for (const s of [-1, 0, 1]) set(i, 3, s, shapeId('wood_slab', 0, 1));
    else if ((i - STEPS) % 6 === 0 || i === STEPS + 1) { const s = i % 2 ? 1 : -1; set(i, 2, s, torch(wallOf(s))); }
  }
  // The far end: what the diggers left.
  const end = STEPS + TUNNEL;
  for (let s = -2; s <= 2; s++) for (let y = 0; y <= 4; y++) set(end + 1, y, s, SEAL);
  set(end + 1, 2, -1, B.coal_ore);
  set(end + 1, 1, 1, B.coal_ore);
  set(end + 1, 2, 1, hash(seed + 530, p.x, p.z) < 0.5 ? B.iron_ore : B.coal_ore);
  pad.chest(ax * end, 1, az * end, back);
  set(end, 1, 1, B.planks);
  set(end, 2, 1, torch());
  set(end - 1, 1, -1, B.planks);
}

function room(pad: Pad, seed: number, p: Place): void {
  const top = heightAt(seed, p.x, p.z, PLACE_GEN) - p.y;
  const wall = (x: number, y: number, z: number) => (hash(seed + 540 + y, p.x + x, p.z + z) < 0.6 ? B.brick : B.cobble);
  for (let x = -3; x <= 3; x++) {
    for (let z = -3; z <= 3; z++) {
      for (let y = 0; y <= 5; y++) {
        const shell = Math.abs(x) === 3 || Math.abs(z) === 3 || y === 0 || y === 5;
        pad.set(x, y, z, shell ? (y === 0 ? B.planks : wall(x, y, z)) : B.air);
      }
    }
  }
  pad.set(0, 5, 0, B.lamp);
  pad.set(-2, 1, -2, B.floor_lamp);
  pad.chest(0, 1, 2, 0);
  pad.set(1, 1, 2, B.table);
  pad.set(-1, 1, 2, B.planks);
  pad.set(-1, 2, 2, torch());
  for (const x of [-1, 0, 1]) for (const z of [0, 1]) pad.set(x, 1, z, B.rug_blue);
  pad.set(2, 3, 0, B.picture);
  pad.set(-2, 3, 0, B.shelf);
  // The way out: a ladder up a narrow shaft, against its north side.
  for (let y = 1; y <= top; y++) {
    pad.set(0, y, -2, shapeId('ladder', 0));
    pad.set(0, y, -3, SEAL);
    if (y > 5) { pad.set(-1, y, -2, SEAL); pad.set(1, y, -2, SEAL); pad.set(0, y, -1, SEAL); }
  }
  pad.set(0, 5, -2, shapeId('ladder', 0));
  // Up on the grass: a ring of stones and a little light to find it by.
  for (const [x, z] of [[-1, -2], [1, -2], [0, -1], [-1, -1], [1, -1], [-1, -3], [1, -3]]) { pad.set(x, top, z, B.cobble); pad.set(x, top + 1, z, B.air); }
  pad.set(0, top, -3, B.cobble);
  for (let y = top + 1; y <= top + 3; y++) pad.set(0, y, -2, B.air);
  pad.fill(2, top, -3, 2, top + 2, -3, B.cobble);
  pad.set(2, top + 3, -3, torch());
}

/** A small house, 7 by 7, with its door toward +z (`south`) or -z. */
function house(pad: Pad, cx: number, cz: number, south: boolean, walls: number, roof: number, cloth: 'red' | 'blue' | 'yellow' | 'green', chest: boolean): void {
  // Drawn with the door to the south, and mirrored for the other row.
  const k = south ? 1 : -1;
  const set = (x: number, y: number, z: number, b: number) => pad.set(cx + x, y, cz + z * k, b);
  for (let x = -3; x <= 3; x++) {
    for (let z = -3; z <= 3; z++) {
      set(x, 0, z, B.planks);
      const edge = Math.abs(x) === 3 || Math.abs(z) === 3;
      const corner = Math.abs(x) === 3 && Math.abs(z) === 3;
      for (let y = 1; y <= 3; y++) set(x, y, z, edge ? (corner ? B.log : walls) : B.air);
      set(x, 4, z, roof);
      if (Math.abs(x) < 3 && Math.abs(z) < 3) set(x, 5, z, roof);
      if (Math.abs(x) < 2 && Math.abs(z) < 2) set(x, 6, z, roof);
    }
  }
  for (const x of [-4, 4]) for (let z = -3; z <= 3; z++) set(x, 4, z, shapeId('wood_slab'));
  for (const [x, z] of [[-3, 0], [3, 0], [-3, -1], [3, -1], [0, -3], [-2, 3], [2, 3]]) set(x, 2, z, B.glass);
  const facing = south ? 0 : 2;
  set(0, 1, 3, shapeId('door', facing, 0));
  set(0, 2, 3, shapeId('door', facing, 1));
  // The bed, its head to the back wall.
  set(-2, 1, -1, B[`bed_${cloth}`]);
  set(-2, 1, -2, BED_HEAD + (south ? 0 : 2));
  set(1, 1, -2, B.table);
  set(2, 1, -2, B.chair + 1);
  set(2, 1, 1, B.floor_lamp);
  set(0, 1, 0, B[`rug_${cloth}`]);
  set(1, 1, 0, B[`rug_${cloth}`]);
  set(2, 3, -2, B.shelf);
  set(-2, 3, 2, B.clock);
  if (chest) pad.chest(cx - 2, 1, cz + 2 * k, 1);
  set(-1, 1, 4, B.flower);
  set(1, 1, 4, B.tulip);
  set(0, 4, 4, shapeId('wood_slab', 0, 1));
}

/** A bed of vegetables with water down the middle and a fence behind. */
function garden(pad: Pad, seed: number, p: Place, cz: number, back: number): void {
  for (let x = -3; x <= 3; x++) {
    for (let z = -2; z <= 2; z++) {
      if (z === 0 && Math.abs(x) < 3) pad.set(x, 0, cz, B.water);
      else {
        pad.set(x, 0, cz + z, B.wet_soil);
        const crop = CROPS[Math.floor(hash(seed + 550, p.x + cz, p.z + z) * CROPS.length)];
        if (Math.abs(x) < 3) pad.set(x, 1, cz + z, crop.stages[crop.stages.length - 1]);
      }
    }
  }
  for (let x = -3; x <= 3; x++) pad.set(x, 1, cz + back * 3, shapeId('fence'));
  for (const x of [-3, 3]) pad.set(x, 1, cz, B.flower);
}

function village(pad: Pad, seed: number, p: Place): void {
  yard(pad, seed, p);
  const roll = (i: number) => hash(seed + 560 + i, p.x, p.z);
  // Paths: across the middle, and up to each door.
  for (let x = -16; x <= 16; x++) for (const z of [-1, 0, 1]) pad.set(x, 0, z, B.cobble);
  for (let z = -16; z <= 16; z++) for (const x of [-1, 0, 1]) if (Math.abs(z) < 5 || z > 13) pad.set(x, 0, z, B.cobble);
  for (const x of [-9, 9]) for (let z = -4; z <= 4; z++) pad.set(x, 0, z, B.cobble);
  const walls = [B.planks, B.brick, B.stone, B.planks];
  const roofs = [B.wool_red, B.wool_blue, B.wool_green, B.wool_yellow];
  const cloths = ['blue', 'yellow', 'red', 'green'] as const;
  const turn = Math.floor(roll(0) * 4);
  const chest = Math.floor(roll(1) * 4);
  [[-9, -8], [9, -8], [-9, 8], [9, 8]].forEach(([x, z], i) => house(pad, x, z, z < 0, walls[(i + turn) % 4], roofs[(i + turn) % 4], cloths[(i + turn) % 4], i === chest));
  garden(pad, seed, p, -10, -1);
  garden(pad, seed, p, 9, 1);
  // The well.
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      const ring = Math.max(Math.abs(x), Math.abs(z)) === 2;
      pad.set(x, 0, z, ring ? B.cobble : B.water);
      pad.set(x, -1, z, B.cobble);
      if (ring) pad.set(x, 1, z, shapeId('stone_slab'));
      pad.set(x, 4, z, ring ? shapeId('wood_slab') : B.planks);
    }
  }
  for (const x of [-2, 2]) for (const z of [-2, 2]) pad.fill(x, 1, z, x, 3, z, shapeId('fence'));
  pad.set(0, 3, 0, B.lamp);
  for (const [x, z] of [[-4, -3], [4, -3], [-4, 3], [4, 3], [-14, -3], [14, 3], [-14, 14], [14, -14]]) lampPost(pad, x, z);
  // Little trees and flower patches round the edge.
  for (const [x, z] of [[-15, -15], [15, 15], [-15, 15], [15, -15], [-15, 6], [15, -6]]) {
    pad.fill(x, 1, z, x, 3, z, B.log);
    pad.fill(x - 1, 3, z - 1, x + 1, 4, z + 1, B.leaves);
    pad.set(x, 5, z, B.leaves);
    pad.set(x, 3, z, B.log);
  }
  for (let i = 0; i < 60; i++) {
    const [x, z] = [Math.floor(roll(10 + i) * 31) - 15, Math.floor(roll(80 + i) * 31) - 15];
    if (!pad.has(x, 1, z) || (Math.abs(z) > 2 && Math.abs(x) > 2 && Math.abs(x) < 4 && Math.abs(z) < 7)) {
      if (Math.abs(z) > 2 && Math.abs(x) > 1) pad.set(x, 1, z, [B.flower, B.tulip, B.bluebell][i % 3]);
    }
  }
  // The way in, with a sign: flags, a lamp and a picture of the sun on each side.
  for (const x of [-3, 3]) {
    pad.fill(x, 1, 15, x, 4, 15, B.log);
    pad.set(x, 5, 15, B.lamp);
    pad.set(x, 2, 16, B.picture);
  }
  for (let x = -2; x <= 2; x++) {
    pad.set(x, 4, 15, B.planks);
    pad.set(x, 5, 15, [B.wool_red, B.wool_yellow, B.wool_green, B.wool_blue, B.wool_purple][x + 2]);
  }
}

const DRAW: Record<PlaceKind, (pad: Pad, seed: number, p: Place) => void> = { camp, ruins, mine, room, village };

const drawn = new Map<string, Built>();
/** The blocks of a place. */
export function buildPlace(seed: number, place: Place): Built {
  const key = `${seed}:${place.id}`;
  let built = drawn.get(key);
  if (!built) {
    const pad = new Pad(place);
    DRAW[place.kind](pad, seed, place);
    if (drawn.size > 100) drawn.clear();
    drawn.set(key, (built = pad.built()));
  }
  return built;
}

/** Puts into a chunk whatever of a place is there. */
export function stampPlaces(data: Uint8Array, seed: number, cx: number, cz: number): void {
  const [x0, z0] = [cx * CHUNK_SIZE, cz * CHUNK_SIZE];
  for (const place of at(seed, x0, z0)) {
    const [ax, az, bx, bz] = place.box;
    if (bx < x0 || bz < z0 || ax >= x0 + CHUNK_SIZE || az >= z0 + CHUNK_SIZE) continue;
    const list = buildPlace(seed, place).cells.get(`${cx},${cz}`);
    for (let i = 0; list && i < list.length; i += 4) {
      const n = chunkIndex(list[i] - x0, list[i + 1], list[i + 2] - z0);
      const b = list[i + 3];
      if (b >= 0) data[n] = b;
      else if (!isSolid(data[n])) data[n] = b === SEAL ? B.stone : B.dirt;
    }
  }
}
