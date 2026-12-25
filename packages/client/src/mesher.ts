/** Culled-face voxel mesher with simple ambient occlusion and light. No DOM, so it runs in a worker and in tests. */
import {
  B, BLOCKS, CHUNK_SIZE, FACINGS, FACING_DIR, HEIGHT, blockBoxes, chunkIndex, chunkLight, fenceJoins, furnitureParts, glows, hash, isOpaque, lightCost, lightFrom, lightIndex, unturned,
  type Box, type GetBlock, type Shape, type World,
} from '@speech-craft/shared';
import { Greedy } from './greedy';
import { waterShape } from './water-mesh';

/** 256 tiles: block ids up to 239, then the extra pictures that some blocks need. */
export const ATLAS_COLS = 16;
export const TILE_GRASS_TOP = 240;
export const TILE_LOG_TOP = 241;
export const TILE_WORKBENCH_TOP = 242;
export const TILE_FURNACE_TOP = 243;
export const TILE_CHEST_TOP = 244;
export const TILE_MOSS_TOP = 245;
export const TILE_LITTER_TOP = 246;
export const TILE_JUNGLE_TOP = 247;
export const TILE_AMBER_TOP = 248;
export const TILE_CHEST_SIDE = 249;
export const TILE_FURNACE_SIDE = 250;

/** `light` is sky light and block light for each corner, 0 to 1. `flow`, for water only, is which way it runs at each corner. */
export interface MeshData { positions: Float32Array; normals: Float32Array; uvs: Float32Array; colors: Float32Array; light: Float32Array; indices: Uint32Array; flow?: Float32Array }
export type Layer = 'solid' | 'cutout' | 'water' | 'glass' | 'glow';
export type ChunkMesh = Partial<Record<Layer, MeshData>>;
const LAYERS: Layer[] = ['solid', 'cutout', 'water', 'glass', 'glow'];
/** How much of each edge of a tile is left out, so that its neighbour never shows. */
export const INSET = 0.02;

/** Water this deep, in blocks, looks as deep as any. */
const DEEP = 6;

type V3 = [number, number, number];
/** Sky and block light, 0 to 15, packed as `chunkLight` has them: sky times 16 plus block. */
type Levels = number;
/** The light seen by what faces into a cell. */
type Seen = (x: number, y: number, z: number) => Levels;

// Corners are ordered so that triangles (0,1,2) and (2,1,3) are counter-clockwise seen from outside.
export const FACES: { n: V3; corners: V3[] }[] = [
  { n: [-1, 0, 0], corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]] },
  { n: [1, 0, 0], corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]] },
  { n: [0, -1, 0], corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { n: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]] },
  { n: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] },
  { n: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
];

const FACE_CORNERS = new Map(FACES.map((f) => [f.n, f.corners]));

export function tileFor(block: number, ny: number): number {
  if (block === B.grass) return ny > 0 ? TILE_GRASS_TOP : ny < 0 ? B.dirt : B.grass;
  if (block === B.log && ny !== 0) return TILE_LOG_TOP;
  if (block === B.jungle_log && ny !== 0) return TILE_JUNGLE_TOP;
  if (block === B.amber_log && ny !== 0) return TILE_AMBER_TOP;
  if (block === B.moss_grass) return ny > 0 ? TILE_MOSS_TOP : ny < 0 ? B.dirt : block;
  if (block === B.litter) return ny > 0 ? TILE_LITTER_TOP : ny < 0 ? B.dirt : block;
  // Furrows on top, plain earth round the sides.
  if ((block === B.soil || block === B.wet_soil) && ny <= 0) return B.dirt;
  if (ny !== 0) {
    if (block === B.workbench) return ny > 0 ? TILE_WORKBENCH_TOP : B.planks;
    if (unturned(block) === B.furnace || unturned(block) === B.furnace_lit) return TILE_FURNACE_TOP;
    if (unturned(block) === B.chest) return TILE_CHEST_TOP;
  }
  return BLOCKS[block]?.tile ?? block;
}

/** The tile of a whole block's face: chests and furnaces show their picture on the front only. */
export function faceTile(block: number, [nx, ny, nz]: V3): number {
  const box = BLOCKS[block]?.box;
  if (!box || ny !== 0) return tileFor(block, ny);
  const [fx, fz] = FACING_DIR[FACINGS[box.front]];
  return nx === fx && nz === fz ? tileFor(block, 0) : box.base === B.chest ? TILE_CHEST_SIDE : TILE_FURNACE_SIDE;
}

class Builder {
  private p: number[] = [];
  private n: number[] = [];
  private t: number[] = [];
  private c: number[] = [];
  private l: number[] = [];
  private i: number[] = [];
  private f: number[] = [];

  constructor(private readonly flows = false) {}

  /** `light` is sky then block light for each corner, 0 to 15. A number for `uv` is a joined face, for tiled.ts. */
  quad(corners: V3[], normal: V3, tile: number, uv: [number, number][] | number, shades: number[], light: number[], flow?: V3[], bends = false): void {
    const base = this.p.length / 3;
    const col = tile % ATLAS_COLS;
    const row = Math.floor(tile / ATLAS_COLS);
    for (let k = 0; k < 4; k++) {
      this.p.push(...corners[k]);
      // The long normal of a plant's top corners tells the shader to sway them.
      this.n.push(normal[0], bends && k > 1 ? 2 : normal[1], normal[2]);
      if (typeof uv === 'number') {
        const at = FACE_CORNERS.get(normal)![k];
        this.t.push(-(tile + 1), uv + 2 * (at[0] + 2 * at[1] + 4 * at[2]));
      } else {
        const u = Math.min(1 - INSET, Math.max(INSET, uv[k][0]));
        const v = Math.min(1 - INSET, Math.max(INSET, uv[k][1]));
        this.t.push((col + u) / ATLAS_COLS, 1 - (row + 1 - v) / ATLAS_COLS);
      }
      this.c.push(shades[k], shades[k], shades[k]);
      this.l.push(light[k * 2] / 15, light[k * 2 + 1] / 15);
      if (this.flows) this.f.push(...(flow?.[k] ?? [0, 0, 0]));
    }
    // Split along the diagonal that keeps the occlusion smooth.
    // Weighted by the light, so that its gradient is smooth too.
    if (shades[0] * (light[0] + light[1] + 1) + shades[3] * (light[6] + light[7] + 1) > shades[1] * (light[2] + light[3] + 1) + shades[2] * (light[4] + light[5] + 1)) this.i.push(base, base + 1, base + 3, base, base + 3, base + 2);
    else this.i.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }

  build(): MeshData | undefined {
    if (!this.i.length) return undefined;
    return {
      positions: new Float32Array(this.p), normals: new Float32Array(this.n), uvs: new Float32Array(this.t),
      colors: new Float32Array(this.c), light: new Float32Array(this.l), indices: new Uint32Array(this.i),
      ...(this.flows ? { flow: new Float32Array(this.f) } : {}),
    };
  }
}

/** Where a corner of a box face lands on its picture. A door's runs from the hinge, whichever way it stands. */
function shapeUv(shape: Shape, p: V3, n: V3): [number, number] {
  if (shape.family === 'door' && n[1] === 0) {
    const [fx, fz] = FACING_DIR[FACINGS[shape.facing]];
    const [ax, az] = shape.open ? [fx, fz] : [-fz, fx];
    if (n[0] * ax + n[2] * az === 0) return [(p[0] - 0.5) * ax + (p[2] - 0.5) * az + 0.5, p[1]];
  }
  return n[1] !== 0 ? [p[0], p[2]] : [n[0] !== 0 ? p[2] : p[0], p[1]];
}

/** The same light at all four corners. */
const flatLight = (v: Levels): number[] => [v >> 4, v & 15, v >> 4, v & 15, v >> 4, v & 15, v >> 4, v & 15];

/** A torch in a cell, facing north: its stick and its flame, as boxes in sixteenths. */
const STICK: Box = [7, 0, 7, 9, 10, 9];
const FLAME: Box[] = [[6, 10, 6, 10, 13, 10], [7, 13, 7, 9, 14, 9]];

/** A torch stands in the middle of the floor, or leans out from its wall. The flame is drawn at full brightness. */
function meshTorch(layers: Record<Layer, Builder>, b: number, [wx, y, wz]: V3, light: Levels): void {
  const facing = BLOCKS[b].shape!.facing;
  for (const [box, flame] of [[STICK, false], ...FLAME.map((f) => [f, true] as const)] as const) {
    for (const { n, corners } of FACES) {
      if (n[1] < 0 && (flame ? box[1] > 10 : !facing)) continue;
      const local = corners.map((c): V3 => [box[c[0] * 3] / 16, box[c[1] * 3 + 1] / 16, box[c[2] * 3 + 2] / 16]);
      // The top of the stick and of the flame take their pixels from the middle of the flame's or stick's picture.
      const uv = local.map((p): [number, number] => (n[1] === 0 ? [n[0] !== 0 ? p[2] : p[0], p[1]] : [p[0], flame ? p[2] + 0.3 : p[2]]));
      let normal = n;
      const at = local.map(([px, py, pz]): V3 => {
        if (!facing) return [px, py, pz];
        // Against the far wall, lifted, the top leaning out; then turned to the wall it is on.
        let [ax, az] = [px, pz - 0.41 + py * 0.3];
        for (let turn = 1; turn < facing; turn++) [ax, az] = [1 - az, ax];
        return [ax, py + 0.1875, az];
      });
      if (facing) for (let turn = 1; turn < facing; turn++) normal = [-normal[2], normal[1], normal[0]];
      const shade = flame ? 1 : n[1] > 0 ? 1 : n[1] < 0 ? 0.65 : n[0] !== 0 ? 0.82 : 0.9;
      (flame ? layers.glow : layers.cutout).quad(at.map((p): V3 => [wx + p[0], y + p[1], wz + p[2]]), normal, tileFor(b, n[1]), uv, [shade, shade, shade, shade], flatLight(light));
    }
  }
}

/** Furniture: every part has a picture of its own. */
function meshFurniture(layers: Record<Layer, Builder>, get: GetBlock, b: number, [x, y, z]: V3, [wx, wz]: [number, number], seen: Seen, jitter: number): void {
  for (const { box, tile, fit, glow } of furnitureParts(b, fenceJoins(get, b, x, y, z))) {
    for (const { n, corners } of FACES) {
      const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
      const edge = n[axis] > 0 ? box[axis + 3] === 1 : box[axis] === 0;
      if (edge && isOpaque(get(x + n[0], y + n[1], z + n[2]))) continue;
      const local = corners.map((c): V3 => [box[c[0] * 3], box[c[1] * 3 + 1], box[c[2] * 3 + 2]]);
      const uv = local.map((p): [number, number] => {
        if (n[1] !== 0) return fit ? [(p[0] - box[0]) / (box[3] - box[0]), (p[2] - box[2]) / (box[5] - box[2])] : [p[0], p[2]];
        if (!fit) return [n[0] !== 0 ? p[2] : p[0], p[1]];
        // The right way round to whoever looks at this side.
        const [i, flip] = n[0] !== 0 ? [2, n[0] > 0] : [0, n[2] < 0];
        const u = (p[i] - box[i]) / (box[i + 3] - box[i]);
        return [flip ? 1 - u : u, (p[1] - box[1]) / (box[4] - box[1])];
      });
      const shade = glow ? 1 : (n[1] > 0 ? 1 : n[1] < 0 ? 0.65 : n[0] !== 0 ? 0.82 : 0.9) * jitter;
      // A face on the edge of the cell shows the light in front of it.
      const out = edge ? 1 : 0;
      const light = flatLight(seen(x + n[0] * out, y + n[1] * out, z + n[2] * out));
      layers[glow ? 'glow' : 'solid'].quad(local.map((p): V3 => [wx + p[0], y + p[1], wz + p[2]]), n, tile, uv, [shade, shade, shade, shade], light);
    }
  }
}

/** Doors, stairs and other shaped blocks: the faces of each of their boxes. */
function meshShape(layers: Record<Layer, Builder>, get: GetBlock, seen: Seen, b: number, [x, y, z]: V3, [wx, wz]: [number, number], jitter: number): void {
  if (BLOCKS[b].furniture) return meshFurniture(layers, get, b, [x, y, z], [wx, wz], seen, jitter);
  const shape = BLOCKS[b].shape!;
  if (shape.family === 'torch') return meshTorch(layers, b, [wx, y, wz], seen(x, y, z));
  const layer = shape.family === 'door' || shape.family === 'ladder' || shape.family === 'trapdoor' ? layers.cutout : layers.solid;
  let boxes: readonly Box[] = blockBoxes(b, fenceJoins(get, b, x, y, z));
  // A ladder is one flat picture, just off its wall.
  const flat = shape.family === 'ladder' ? (shape.facing + 2) % 4 : -1;
  if (flat >= 0) {
    const [x0, y0, z0, x1, y1, z1] = boxes[0];
    const mid = (a: number, c: number) => (c - a < 0.5 ? [(a + c) / 2, (a + c) / 2] : [a, c]);
    const [mx0, mx1] = mid(x0, x1);
    const [mz0, mz1] = mid(z0, z1);
    boxes = [[mx0, y0, mz0, mx1, y1, mz1]];
  }
  for (const box of boxes) {
    for (const { n, corners } of FACES) {
      if (flat >= 0 && (n[0] !== FACING_DIR[FACINGS[flat]][0] || n[2] !== FACING_DIR[FACINGS[flat]][1])) continue;
      const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
      const edge = n[axis] > 0 ? box[axis + 3] === 1 : box[axis] === 0;
      if (edge && isOpaque(get(x + n[0], y + n[1], z + n[2]))) continue;
      const local = corners.map((c): V3 => [box[c[0] * 3], box[c[1] * 3 + 1], box[c[2] * 3 + 2]]);
      const shade = (n[1] > 0 ? 1 : n[1] < 0 ? 0.65 : n[0] !== 0 ? 0.82 : 0.9) * jitter;
      // A face on the edge of the cell, or in a cell that keeps light out, shows the light in front of it.
      const out = edge || !lightCost(b) ? 1 : 0;
      const light = seen(x + n[0] * out, y + n[1] * out, z + n[2] * out);
      layer.quad(local.map((p): V3 => [wx + p[0], y + p[1], wz + p[2]]), n, tileFor(b, n[1]), local.map((p) => shapeUv(shape, p, n)), [shade, shade, shade, shade], flatLight(light));
    }
  }
}

/** A chunk and the eight round it, centre fifth. */
export function aroundChunk(world: World, cx: number, cz: number): Uint8Array[] {
  const around: Uint8Array[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) around.push(world.chunk(cx + dx, cz + dz));
  return around;
}

const greedy = new Greedy(FACES.map((f) => f.corners));

/** `join` is false only for tests, to compare joined faces with single ones. */
export function meshChunk(world: World, cx: number, cz: number, around = aroundChunk(world, cx, cz), grid = chunkLight(around), join = true): ChunkMesh {
  greedy.clear();
  /** Block at chunk-local coordinates; may reach one chunk into the neighbours. */
  const get = (x: number, y: number, z: number): number => {
    if (y < 0) return B.stone;
    if (y >= HEIGHT) return B.air;
    const ox = x < 0 ? -1 : x >= CHUNK_SIZE ? 1 : 0;
    const oz = z < 0 ? -1 : z >= CHUNK_SIZE ? 1 : 0;
    return around[(oz + 1) * 3 + ox + 1][chunkIndex(x - ox * CHUNK_SIZE, y, z - oz * CHUNK_SIZE)];
  };

  const layers: Record<Layer, Builder> = { solid: new Builder(), cutout: new Builder(), water: new Builder(true), glass: new Builder(), glow: new Builder() };
  const data = around[4];
  /** How dark the top of water is at a corner: the deeper the water round it, the darker. */
  const depthShade = (x: number, y: number, z: number): number => {
    let sum = 0;
    let wet = 0;
    for (const [cx, cz] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) {
      let d = 0;
      while (d < DEEP && get(cx, y - d, cz) === B.water) d++;
      if (d) { sum += d; wet++; }
    }
    return 1 - 0.5 * Math.min(1, (sum / (wet || 1) - 1) / (DEEP - 1));
  };
  /** The light in a cell, from one outside the chunk. */
  const at = (x: number, y: number, z: number): number => (y < 0 ? 0 : y >= HEIGHT ? 0xf0 : grid[lightIndex(x, y, z)]);
  /** Slabs, stairs and shut doors have no light of their own: what faces into one shows the best light round it. */
  const stops = (b: number) => !lightCost(b) && !lightFrom(b);
  const seen: Seen = (x, y, z) => {
    if (!stops(get(x, y, z))) return at(x, y, z);
    let sky = 0;
    let lamp = 0;
    for (const { n } of FACES) {
      const [nx, nz] = [x + n[0], z + n[2]];
      if (nx < -1 || nx > CHUNK_SIZE || nz < -1 || nz > CHUNK_SIZE) continue;
      const v = at(nx, y + n[1], nz);
      sky = Math.max(sky, v >> 4);
      lamp = Math.max(lamp, v & 15);
    }
    return (sky << 4) | lamp;
  };
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;

  for (let y = 0; y < HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const b = data[chunkIndex(x, y, z)];
        if (b === B.air) continue;
        const kind = BLOCKS[b].kind;
        const wx = x0 + x;
        const wz = z0 + z;

        // Drawn by the entity that stands there.
        if (kind === 'plant') continue;

        if (kind === 'flower' || kind === 'crop') {
          // Crops are drawn at their true height, so a young one is plainly short.
          const tall = kind === 'crop' ? 1 : 0.85;
          for (const [a, c] of [[[0.15, 0.15], [0.85, 0.85]], [[0.15, 0.85], [0.85, 0.15]]]) {
            const corners: V3[] = [
              [wx + a[0], y, wz + a[1]], [wx + c[0], y, wz + c[1]],
              [wx + a[0], y + tall, wz + a[1]], [wx + c[0], y + tall, wz + c[1]],
            ];
            const l = seen(x, y, z);
            layers.cutout.quad(corners, [0, 1, 0], b, [[0, 0], [1, 0], [0, 1], [1, 1]], [1, 1, 1, 1], flatLight(l), undefined, true);
          }
          continue;
        }
        if (kind === 'shape') {
          meshShape(layers, get, seen, b, [x, y, z], [wx, wz], 0.94 + hash(5, wx, y, wz) * 0.1);
          continue;
        }

        if (kind === 'liquid') {
          const water = waterShape(get, b, x, y, z);
          for (const [side, { n, corners }] of FACES.entries()) {
            const face = water.face(n, corners);
            if (!face) continue;
            const l = seen(x + n[0], y + n[1], z + n[2]);
            const lights = flatLight(l);
            // The top of a source is shaded by how deep it is.
            const shades = n[1] > 0 && b === B.water ? corners.map((c) => depthShade(x + c[0], y, z + c[2])) : [1, 1, 1, 1];
            // Only a still surface lies flat enough to be joined.
            if (join && b === B.water && n[1] > 0 && greedy.add(side, x, y, z, { layer: LAYERS.indexOf('water'), tile: faceTile(b, n), shades, lights })) continue;
            layers.water.quad(face.at.map((p): V3 => [wx + p[0], y + p[1], wz + p[2]]), n, faceTile(b, n), face.uv, shades, lights, face.flow);
          }
          continue;
        }

        const layer = b === B.glass ? layers.glass : glows(b) ? layers.glow : layers.solid;
        const jitter = 0.94 + hash(5, wx, y, wz) * 0.1;

        for (const [side, { n, corners }] of FACES.entries()) {
          const nb = get(x + n[0], y + n[1], z + n[2]);
          if (isOpaque(nb) || nb === b) continue;

          const shades: number[] = [];
          const lights: number[] = [];
          const pos: V3[] = [];
          const uv: [number, number][] = [];
          for (const c of corners) {
            pos.push([wx + c[0], y + c[1], wz + c[2]]);
            uv.push(n[1] !== 0 ? [c[0], c[2]] : [n[0] !== 0 ? c[2] : c[0], c[1]]);
            if (glows(b)) { shades.push(1); lights.push(15, 15); continue; }
            // Occlusion from the three cells touching this corner, in the layer outside the face.
            const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
            const [t1, t2] = [0, 1, 2].filter((a) => a !== axis);
            const front: V3 = [x + n[0], y + n[1], z + n[2]];
            const s1: V3 = [...front]; s1[t1] += c[t1] ? 1 : -1;
            const s2: V3 = [...front]; s2[t2] += c[t2] ? 1 : -1;
            const corner: V3 = [...s1]; corner[t2] += c[t2] ? 1 : -1;
            const [b1, b2, b3] = [get(...s1), get(...s2), get(...corner)];
            const a = isOpaque(b1) ? 1 : 0;
            const d = isOpaque(b2) ? 1 : 0;
            const e = isOpaque(b3) ? 1 : 0;
            const ao = a && d ? 0 : 3 - (a + d + e);
            const shade = n[1] > 0 ? 1 : n[1] < 0 ? 0.65 : n[0] !== 0 ? 0.82 : 0.9;
            // Light, blended over the open cells at this corner.
            const here = seen(front[0], front[1], front[2]);
            const v1 = !a && !stops(b1) ? at(s1[0], s1[1], s1[2]) : -1;
            const v2 = !d && !stops(b2) ? at(s2[0], s2[1], s2[2]) : -1;
            const v3 = !e && !(a && d) && !stops(b3) ? at(corner[0], corner[1], corner[2]) : -1;
            let sky = here >> 4;
            let lamp = here & 15;
            let open = 1;
            if (v1 >= 0) { sky += v1 >> 4; lamp += v1 & 15; open++; }
            if (v2 >= 0) { sky += v2 >> 4; lamp += v2 & 15; open++; }
            if (v3 >= 0) { sky += v3 >> 4; lamp += v3 & 15; open++; }
            shades.push([0.52, 0.68, 0.84, 1][ao] * shade);
            lights.push(sky / open, lamp / open);
          }
          const own = !glows(b);
          if (join) {
            const to = LAYERS.indexOf(b === B.glass ? 'glass' : glows(b) ? 'glow' : 'solid');
            if (greedy.add(side, x, y, z, { layer: to, tile: faceTile(b, n), shades, lights })) continue;
          }
          layer.quad(pos, n, faceTile(b, n), uv, own ? shades.map((v) => v * jitter) : shades, lights);
        }
      }
    }
  }

  greedy.each((side, at, span, face) => {
    const { n, corners } = FACES[side];
    const layer = LAYERS[face.layer];
    // Water stands a little lower than a block.
    const height = layer === 'water' ? 0.86 : 1;
    const pos = corners.map((c): V3 => [x0 + at[0] + c[0] * span[0], at[1] + c[1] * (height === 1 ? span[1] : height), z0 + at[2] + c[2] * span[2]]);
    // 1 asks for each block's own slight shade.
    layers[layer].quad(pos, n, face.tile, layer === 'solid' || layer === 'glass' ? 1 : 0, face.shades, face.lights);
  });

  const out: ChunkMesh = {};
  for (const [name, builder] of Object.entries(layers) as [Layer, Builder][]) {
    const mesh = builder.build();
    if (mesh) out[name] = mesh;
  }
  return out;
}
