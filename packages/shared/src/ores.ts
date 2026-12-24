/**
 * Ores for generator 2. The world is cut into small cubes, and some hold one cluster that stays inside its cube,
 * so every block can be worked out from its own cube and chunks always agree.
 */
import { B } from './blocks';
import { hash } from './noise';

export interface Ore {
  block: number;
  /** Side of the cube that holds at most one cluster. */
  cell: number;
  chance: number;
  radius: number;
  /** Heights of cluster centres, counted from the sea. */
  from: number;
  to: number;
  /** Only in columns at least this far above the sea. */
  hills?: number;
  /** Only on the walls of caves. */
  wall?: boolean;
}

export const ORES: readonly Ore[] = [
  { block: B.diamond_ore, cell: 8, chance: 0.11, radius: 1.3, from: -30, to: -20 },
  { block: B.iron_ore, cell: 7, chance: 0.2, radius: 1.5, from: -24, to: -3 },
  { block: B.lanternstone_ore, cell: 6, chance: 0.3, radius: 1.8, from: -30, to: -3, wall: true },
  { block: B.coal_ore, cell: 6, chance: 0.2, radius: 1.7, from: -13, to: 24 },
  { block: B.breezestone_ore, cell: 6, chance: 0.55, radius: 1.7, from: 4, to: 28, hills: 8 },
];

const SIZE = 16;
const TOP = 63;
/** A wall is beside a cave, under it or over it. */
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export function placeOres(data: Uint8Array, seed: number, cx: number, cz: number, height: (lx: number, lz: number) => number, sea: number): void {
  const x0 = cx * SIZE;
  const z0 = cz * SIZE;
  const index = (lx: number, y: number, lz: number) => (y * SIZE + lz) * SIZE + lx;
  /** Cave air beside a block. Sides beyond the chunk are not looked at, which is much cheaper. */
  const open = (lx: number, y: number, lz: number) => SIDES.some(([dx, dy, dz]) => {
    const [x, v, z] = [lx + dx, y + dy, lz + dz];
    return x >= 0 && x < SIZE && z >= 0 && z < SIZE && data[index(x, v, z)] === B.air && v <= height(x, z);
  });

  ORES.forEach((ore, n) => {
    const { cell, radius } = ore;
    const salt = seed + 200 + n * 10;
    const from = Math.max(2, sea + ore.from);
    const to = Math.min(TOP, sea + ore.to);
    for (let gx = Math.floor(x0 / cell); gx * cell < x0 + SIZE; gx++) {
      for (let gz = Math.floor(z0 / cell); gz * cell < z0 + SIZE; gz++) {
        for (let gy = Math.floor(from / cell); gy * cell <= to; gy++) {
          if (hash(salt, gx, gy, gz) >= ore.chance) continue;
          const centre = [gx, gy, gz].map((g, a) => g * cell + radius + hash(salt + 1 + a, gx, gy, gz) * (cell - radius * 2));
          if (centre[1] < from || centre[1] > to) continue;
          for (let x = gx * cell; x < (gx + 1) * cell; x++) {
            const lx = x - x0;
            if (lx < 0 || lx >= SIZE) continue;
            for (let z = gz * cell; z < (gz + 1) * cell; z++) {
              const lz = z - z0;
              if (lz < 0 || lz >= SIZE) continue;
              const h = height(lx, lz);
              if (ore.hills && h < sea + ore.hills) continue;
              for (let y = Math.max(2, gy * cell); y < Math.min(TOP, (gy + 1) * cell); y++) {
                if (data[index(lx, y, lz)] !== B.stone) continue;
                const d = (x + 0.5 - centre[0]) ** 2 + (y + 0.5 - centre[1]) ** 2 + (z + 0.5 - centre[2]) ** 2;
                if (d > radius * radius * (0.6 + hash(salt + 4, x, y, z) * 0.8)) continue;
                if (ore.wall && !open(lx, y, lz)) continue;
                data[index(lx, y, lz)] = ore.block;
              }
            }
          }
        }
      }
    }
  });
}
