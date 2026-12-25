/**
 * Joins neighbouring faces that look alike into longer strips and bigger rectangles, so there are far fewer triangles to
 * draw. Faces are joined along an axis only if nothing but the picture and each block's own slight shade changes along
 * it: their shade and light are then drawn exactly as before. tiled.ts repeats the picture and gives the slight shades
 * back. No DOM.
 */
import { CHUNK_SIZE, HEIGHT } from '@speech-craft/shared';

export interface Face {
  layer: number;
  tile: number;
  /** For each corner, as the mesher's FACES has them, before the block's own slight shade. */
  shades: number[];
  /** Sky then block light for each corner. */
  lights: number[];
}
interface Kind extends Face { wide: boolean; tall: boolean }

const CELLS = CHUNK_SIZE * CHUNK_SIZE * HEIGHT;
const STRIDE = [1, CHUNK_SIZE * CHUNK_SIZE, CHUNK_SIZE];
const SIZE = [CHUNK_SIZE, HEIGHT, CHUNK_SIZE];

/** For each side of a block, the two axes that its face lies along (0 x, 1 y, 2 z). */
const ALONG: [number, number][] = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];

export class Greedy {
  private readonly cells = new Int32Array(CELLS * 6);
  private readonly kinds: Kind[] = [];
  private readonly known = new Map<string, number>();
  /** For each side, the pairs of corners that differ only along its first axis, and only along its second. */
  private readonly pairs: [number[][], number[][]][];

  constructor(corners: number[][][]) {
    this.pairs = corners.map((of, side) => ALONG[side].map((axis) =>
      of.flatMap((c, i) => of.flatMap((d, j) => (i < j && c.every((v, k) => (v === d[k]) === (k !== axis)) ? [[i, j]] : [])))) as [number[][], number[][]]);
  }

  clear(): void {
    this.cells.fill(0);
    this.kinds.length = 0;
    this.known.clear();
  }

  /** Takes a face of the block at chunk-local (x, y, z), or says false if nothing about it could be joined. */
  add(side: number, x: number, y: number, z: number, face: Face): boolean {
    const { shades, lights } = face;
    const same = ([i, j]: number[]) => shades[i] === shades[j] && lights[i * 2] === lights[j * 2] && lights[i * 2 + 1] === lights[j * 2 + 1];
    const [wide, tall] = this.pairs[side].map((pairs) => pairs.every(same));
    if (!wide && !tall) return false;
    const key = `${side},${face.layer},${face.tile},${shades},${lights}`;
    let id = this.known.get(key);
    if (id === undefined) this.known.set(key, (id = this.kinds.push({ ...face, wide, tall })));
    this.cells[side * CELLS + (y * CHUNK_SIZE + z) * CHUNK_SIZE + x] = id;
    return true;
  }

  /** Every rectangle: its side, its lowest block, how many blocks it spans along x, y and z, and what it looks like. */
  each(rect: (side: number, at: [number, number, number], span: [number, number, number], face: Face) => void): void {
    const { cells } = this;
    for (let side = 0; side < 6; side++) {
      const [a, b] = ALONG[side];
      const base = side * CELLS;
      for (let i = 0; i < CELLS; i++) {
        const id = cells[base + i];
        if (!id) continue;
        const face = this.kinds[id - 1];
        const at: [number, number, number] = [i % CHUNK_SIZE, Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE)), Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE];
        let wide = 1;
        while (face.wide && at[a] + wide < SIZE[a] && cells[base + i + wide * STRIDE[a]] === id) wide++;
        let tall = 1;
        rows: while (face.tall && at[b] + tall < SIZE[b]) {
          for (let k = 0; k < wide; k++) if (cells[base + i + tall * STRIDE[b] + k * STRIDE[a]] !== id) break rows;
          tall++;
        }
        for (let v = 0; v < tall; v++) for (let u = 0; u < wide; u++) cells[base + i + v * STRIDE[b] + u * STRIDE[a]] = 0;
        const span: [number, number, number] = [1, 1, 1];
        span[a] = wide;
        span[b] = tall;
        rect(side, at, span, face);
      }
    }
  }
}
