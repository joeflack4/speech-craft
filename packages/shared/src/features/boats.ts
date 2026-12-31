/**
 * Boats: made from planks, put on water and rowed, with room for one more. The player who rows moves it in their own
 * game and the server checks every move, so it never goes faster than a boat or leaves the water.
 */
import { B, isFlower, isWet } from '../blocks';
import { registerRecipe } from '../crafting';
import { registerEntityKind } from '../entities';
import { registerItem } from '../items';
import type { GetBlock } from '../shapes';
import type { Vec3 } from '../types';

export const BOAT = {
  kind: 'boat',
  /** Blocks a second. */
  speed: 6,
  /** Most boats in one world. */
  limit: 30,
  /** Half the width that has to be over water. */
  hull: 0.35,
  /** How high a boat floats above the bottom of its water block. */
  float: 0.86,
  /** How far off a boat can be put down or got into. */
  reach: 7,
};

registerEntityKind({ kind: BOAT.kind, name: 'Boat', width: 1.2, height: 0.55, hp: 10, speed: 0, faction: 'neutral', saved: true, safe: true, rooted: true, flies: true, pick: true });
registerItem({ id: 'boat', name: 'Boat', stack: 1, colour: 0xb98350 });
registerRecipe({ id: 'boats:boat', name: 'Boat', inputs: { planks: 5 }, output: { item: 'boat', count: 1 }, feature: 'survival', place: 'workbench' });

const open = (b: number) => b === B.air || isFlower(b);

/** Whether a boat floating at (x, y, z) has water under all of it, and room above. */
export function boatFits(get: GetBlock, x: number, y: number, z: number): boolean {
  const water = Math.floor(y - 0.5);
  for (const dx of [-BOAT.hull, BOAT.hull]) {
    for (const dz of [-BOAT.hull, BOAT.hull]) {
      const [bx, bz] = [Math.floor(x + dx), Math.floor(z + dz)];
      if (!isWet(get(bx, water, bz)) || !open(get(bx, water + 1, bz)) || !open(get(bx, water + 2, bz))) return false;
    }
  }
  return true;
}

/** Whether every point of the way is open water. A boat that has been built round may still get out. */
export function boatWayClear(get: GetBlock, from: Vec3, to: Vec3): boolean {
  if (!boatFits(get, ...from)) return boatFits(get, ...to);
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.3) || 1;
  for (let i = 1; i <= steps; i++) {
    if (!boatFits(get, from[0] + ((to[0] - from[0]) * i) / steps, from[1], from[2] + ((to[2] - from[2]) * i) / steps)) return false;
  }
  return true;
}

/** Where the two sit, the one rowing first. A boat with no turn points toward -z. */
export function seatOf([x, y, z]: Vec3, yaw: number, guest: boolean): Vec3 {
  const back = guest ? 0.55 : -0.1;
  return [x + Math.sin(yaw) * back, y - 0.45, z + Math.cos(yaw) * back];
}
