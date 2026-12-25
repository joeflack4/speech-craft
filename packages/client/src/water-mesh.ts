/**
 * The shape of the water in one cell: how high each corner stands and which way it runs there. A source is as flat as
 * ever; flowing water slopes down from it. Neighbouring cells work out the same height for a corner they share. No DOM.
 */
import { B, FALLING, flowDir, isOpaque, isWet, waterHeight, type GetBlock } from '@speech-craft/shared';

type V3 = [number, number, number];
export interface WaterFace { at: V3[]; uv: [number, number][]; flow: V3[] }

export function waterShape(get: GetBlock, b: number, x: number, y: number, z: number) {
  const top = (cx: number, cz: number) => (isWet(get(cx, y + 1, cz)) ? 1 : waterHeight(get(cx, y, cz)));
  /** The height at a corner of the grid for flowing water: that of a source or of water running down, else their mean. */
  const corner = (cx: number, cz: number): number => {
    let sum = 0;
    let count = 0;
    let source = false;
    for (let dx = -1; dx <= 0; dx++) {
      for (let dz = -1; dz <= 0; dz++) {
        const n = get(cx + dx, y, cz + dz);
        if (!isWet(n)) continue;
        if (isWet(get(cx + dx, y + 1, cz + dz))) return 1;
        if (n === B.water) source = true;
        else { sum += waterHeight(n); count++; }
      }
    }
    return source || !count ? waterHeight(B.water) : sum / count;
  };
  /** Which way it runs at a corner: the mean of the water meeting there. Down, where it falls. */
  const run = (cx: number, cz: number): V3 => {
    const sum: V3 = [0, 0, 0];
    let count = 0;
    for (let dx = -1; dx <= 0; dx++) {
      for (let dz = -1; dz <= 0; dz++) {
        const n = get(cx + dx, y, cz + dz);
        if (!isWet(n)) continue;
        const [fx, fz] = flowDir(get, cx + dx, y, cz + dz);
        sum[0] += fx;
        sum[1] -= n === FALLING ? 1 : 0;
        sum[2] += fz;
        count++;
      }
    }
    return count ? [sum[0] / count, sum[1] / count, sum[2] / count] : sum;
  };
  const still = b === B.water;
  // Indexed by x + 2z.
  const heights = [0, 1, 2, 3].map((i) => (still ? top(x, z) : corner(x + (i & 1), z + (i >> 1))));
  const runs = [0, 1, 2, 3].map((i) => run(x + (i & 1), z + (i >> 1)));
  const [dx, dz] = flowDir(get, x, y, z);

  return {
    /** The face on one side, within the cell, or nothing if it can't be seen. */
    face(n: V3, corners: V3[]): WaterFace | undefined {
      const [nx, ny, nz] = [x + n[0], y + n[1], z + n[2]];
      const beside = get(nx, ny, nz);
      if (isOpaque(beside) || beside === B.glass) return undefined;
      let low = corners.map(() => 0);
      if (isWet(beside)) {
        if (ny !== y) return undefined;
        // Only the strip by which this stands higher than the water beside it.
        low = corners.map((c) => {
          const [cx, cz] = [x + c[0], z + c[2]];
          return beside === B.water ? top(nx, nz) : corner(cx, cz);
        });
        if (corners.every((c, i) => !c[1] || heights[c[0] + 2 * c[2]] <= low[i] + 0.001)) return undefined;
      }
      const at = corners.map((c, i): V3 => [c[0], c[1] ? heights[c[0] + 2 * c[2]] : low[i], c[2]]);
      const uv = corners.map((c, i): [number, number] => {
        // The ripples of a surface lie across the way it runs.
        if (n[1] !== 0) return Math.abs(dx) > Math.abs(dz) ? [c[2], c[0]] : [c[0], c[2]];
        return [n[0] !== 0 ? c[2] : c[0], still && !isWet(beside) ? c[1] : at[i][1]];
      });
      return { at, uv, flow: corners.map((c) => runs[c[0] + 2 * c[2]]) };
    },
  };
}
