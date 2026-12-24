/**
 * Caves for generator 2: winding tunnels where two 3D noise fields are both near their middle, and caverns where a third is high.
 * The fields are read on a lattice of every fourth block and blended between, which is fast and the same from any chunk.
 */
import { B } from './blocks';
import { noise2, noise3 } from './noise';

/** How far beyond a chunk the heights must be known. */
export const CAVE_PAD = 3;
const SIZE = 16;
const STEP = 4;
const TOP = 64;
/** Half-width of a tunnel, in noise units. */
const TUNNEL = 0.07;
const CAVERN = 0.75;
/** Blocks left over a tunnel, except where it opens on a hillside, and over a cavern. */
const ROOF = 5;
const CAVERN_ROOF = 8;

/** Height of a column, by world coordinates. */
type Heights = (x: number, z: number) => number;

// The two tunnel fields and the cavern field at a lattice point.
const tunnelA = (seed: number, i: number, j: number, k: number) => noise3(seed + 61, (i * STEP) / 22, (j * STEP) / 13, (k * STEP) / 22) - 0.5;
const tunnelB = (seed: number, i: number, j: number, k: number) => noise3(seed + 62, (i * STEP) / 22, (j * STEP) / 13, (k * STEP) / 22) - 0.5;
const cavern = (seed: number, i: number, j: number, k: number) => noise3(seed + 63, (i * STEP) / 26, (j * STEP) / 15, (k * STEP) / 26) - CAVERN;

// Columns around one, as pairs of steps: itself and everything within two blocks.
const NEAR = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1, 2, 0, -2, 0, 0, 2, 0, -2, 1, 1, 1, -1, -1, 1, -1, -1];

/** The highest block of a column that a cave may take. */
function caveTop(seed: number, x: number, z: number, height: Heights, sea: number): number {
  const h = height(x, z);
  // Openings are on slopes, in some places only.
  const east = height(x + 3, z);
  const west = height(x - 3, z);
  const south = height(x, z + 3);
  const north = height(x, z - 3);
  const slope = Math.max(h, east, west, south, north) - Math.min(h, east, west, south, north);
  let top = slope >= 3 && noise2(seed + 71, x / 24, z / 24) > 0.4 ? h : h - ROOF;
  // Stay well under the bed of any water nearby, because water doesn't flow and would hang in the air.
  for (let i = 0; i < NEAR.length; i += 2) {
    const n = height(x + NEAR[i], z + NEAR[i + 1]);
    if (n < sea) top = Math.min(top, n - 4);
  }
  return top;
}

/** Blend of the four corners of one level of a lattice cell (x changes fastest, then z, then y). */
const flat = (c: Float64Array, level: number, tx: number, tz: number): number => {
  const a = c[level] + (c[level + 1] - c[level]) * tx;
  const b = c[level + 2] + (c[level + 3] - c[level + 2]) * tx;
  return a + (b - a) * tz;
};

type Field = (seed: number, i: number, j: number, k: number) => number;

/** Whether one block is cave. `carveCaves` agrees with this for every block. */
export function isCave(seed: number, x: number, y: number, z: number, height: Heights, sea: number): boolean {
  if (y < 2 || y > caveTop(seed, x, z, height, sea)) return false;
  const [i, j, k] = [Math.floor(x / STEP), Math.floor(y / STEP), Math.floor(z / STEP)];
  const [tx, ty, tz] = [x / STEP - i, y / STEP - j, z / STEP - k];
  const c = new Float64Array(8);
  const at = (field: Field) => {
    for (let n = 0; n < 8; n++) c[n] = field(seed, i + (n & 1), j + (n >> 2), k + ((n >> 1) & 1));
    const low = flat(c, 0, tx, tz);
    return low + (flat(c, 4, tx, tz) - low) * ty;
  };
  return at(tunnelA) ** 2 + at(tunnelB) ** 2 < TUNNEL ** 2 || (y <= height(x, z) - CAVERN_ROOF && at(cavern) > 0);
}

const POINTS = SIZE / STEP + 1;
const LEVELS = TOP / STEP + 1;

/** The lattice values of one field over a chunk, each worked out once. */
class Lattice {
  private values = new Float64Array(POINTS * POINTS * LEVELS).fill(NaN);
  /** The eight corners of the cell last read, and the range they cover. */
  readonly corners = new Float64Array(8);
  low = 0;
  high = 0;

  constructor(private field: Field, private seed: number, private cx: number, private cz: number) {}

  read(i: number, j: number, k: number): void {
    this.low = Infinity;
    this.high = -Infinity;
    for (let n = 0; n < 8; n++) {
      const u = i + (n & 1);
      const v = j + (n >> 2);
      const w = k + ((n >> 1) & 1);
      const slot = (v * POINTS + w) * POINTS + u;
      let value = this.values[slot];
      if (value !== value) this.values[slot] = value = this.field(this.seed, this.cx * (SIZE / STEP) + u, v, this.cz * (SIZE / STEP) + w);
      this.corners[n] = value;
      if (value < this.low) this.low = value;
      if (value > this.high) this.high = value;
    }
  }
}

export function carveCaves(data: Uint8Array, seed: number, cx: number, cz: number, height: (lx: number, lz: number) => number, sea: number): void {
  const at: Heights = (x, z) => height(x - cx * SIZE, z - cz * SIZE);
  const tops = new Int16Array(SIZE * SIZE);
  let highest = 0;
  for (let lz = 0; lz < SIZE; lz++) {
    for (let lx = 0; lx < SIZE; lx++) {
      const top = caveTop(seed, cx * SIZE + lx, cz * SIZE + lz, at, sea);
      tops[lz * SIZE + lx] = top;
      highest = Math.max(highest, top);
    }
  }

  const a = new Lattice(tunnelA, seed, cx, cz);
  const b = new Lattice(tunnelB, seed, cx, cz);
  const c = new Lattice(cavern, seed, cx, cz);
  const spans = (l: Lattice) => l.low < TUNNEL && l.high > -TUNNEL;

  for (let j = 0; j * STEP <= highest; j++) {
    for (let k = 0; k < POINTS - 1; k++) {
      for (let i = 0; i < POINTS - 1; i++) {
        // A blend stays between its corners, so most cells can be skipped whole.
        a.read(i, j, k);
        let tunnels = spans(a);
        if (tunnels) { b.read(i, j, k); tunnels = spans(b); }
        c.read(i, j, k);
        const caverns = c.high > 0;
        if (!tunnels && !caverns) continue;
        for (let dz = 0; dz < STEP; dz++) {
          for (let dx = 0; dx < STEP; dx++) {
            const lx = i * STEP + dx;
            const lz = k * STEP + dz;
            const top = Math.min(tops[lz * SIZE + lx], j * STEP + STEP - 1);
            const from = Math.max(2, j * STEP);
            if (from > top) continue;
            const deep = height(lx, lz) - CAVERN_ROOF;
            const tx = dx / STEP;
            const tz = dz / STEP;
            // Down a column each field is a straight line between the two levels.
            const a0 = tunnels ? flat(a.corners, 0, tx, tz) : 0;
            const a1 = tunnels ? flat(a.corners, 4, tx, tz) : 0;
            const b0 = tunnels ? flat(b.corners, 0, tx, tz) : 0;
            const b1 = tunnels ? flat(b.corners, 4, tx, tz) : 0;
            const c0 = caverns ? flat(c.corners, 0, tx, tz) : 0;
            const c1 = caverns ? flat(c.corners, 4, tx, tz) : 0;
            for (let y = from; y <= top; y++) {
              const ty = y / STEP - j;
              const u = a0 + (a1 - a0) * ty;
              const v = b0 + (b1 - b0) * ty;
              if ((tunnels && u * u + v * v < TUNNEL * TUNNEL) || (caverns && y <= deep && c0 + (c1 - c0) * ty > 0)) data[(y * SIZE + lz) * SIZE + lx] = B.air;
            }
          }
        }
      }
    }
  }
}
