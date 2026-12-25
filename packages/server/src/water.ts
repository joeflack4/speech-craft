import { B, WATER_REACH } from '@speech-craft/shared';

/** Whether there is water near enough to keep the soil here wet. Water doesn't flow, so near is by distance. */
export function wetAt(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): boolean {
  for (let dx = -WATER_REACH; dx <= WATER_REACH; dx++) {
    for (let dz = -WATER_REACH; dz <= WATER_REACH; dz++) {
      for (let dy = -1; dy <= 1; dy++) if (get(x + dx, y + dy, z + dz) === B.water) return true;
    }
  }
  return false;
}
