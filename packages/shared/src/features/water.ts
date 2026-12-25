/**
 * Flowing water: its numbers, the switch, the buckets, and how high it stands and which way it runs, which the server and
 * the client both work out from the blocks. Spreading and drying are in server/src/water.ts.
 */
import { B, FALLING, isFlow, isWet } from '../blocks';
import { registerRecipe } from '../crafting';
import { registerItem } from '../items';
import type { GetBlock } from '../shapes';
import type { Vec3 } from '../types';
import { registerFeatureSettings } from '../world-settings';

export const WATER = {
  /** Game ticks between one block of spreading and the next, at 15 ticks a second. */
  ticks: 5,
  /** Most cells worked out in one tick in one world. */
  budget: 64,
  /** Most cells of flowing water in one world, and in the 5 by 5 chunks round a player. */
  world: 3000,
  near: 1500,
  /** Most cells waiting to be worked out. */
  waiting: 8000,
  /** Water further than this from every player waits. */
  range: 48,
  /** How fast it carries whoever stands in it, in blocks a second. Walking is 4.5. */
  push: 1.1,
  /** Water a player may pour in a world with friends: this many at once, and then so many a second. */
  pour: 5,
  pourRate: 1.5,
};

export const WATER_SETTINGS = 'water';
/** Off for worlds saved before water flowed; new worlds start with `NEW_WORLD_WATER`. */
registerFeatureSettings(WATER_SETTINGS, [{ key: 'on', type: 'toggle', label: 'Water flows', default: false }]);
export const NEW_WORLD_WATER = { features: { [WATER_SETTINGS]: { on: true } } };

export const BUCKET = 'bucket';
export const WATER_BUCKET = 'water_bucket';
registerItem({ id: BUCKET, name: 'Bucket', stack: 16, colour: 0xd9d4cc });
registerItem({ id: WATER_BUCKET, name: 'Bucket of water', stack: 1, block: B.water, colour: 0x3b82d6 });
registerRecipe({ id: 'water:bucket', name: 'Bucket', inputs: { iron: 3 }, output: { item: BUCKET, count: 1 }, feature: 'survival', place: 'workbench' });

/** How far up its cell the water stands, when there is none above it. */
export const waterHeight = (id: number): number => (id === B.water ? 0.86 : id === FALLING ? 1 : isFlow(id) ? 0.86 - (id - 230) * 0.125 : 0);
/** Deep enough to swim in. Water near the end of its reach is only paddled through. */
export const deepWater = (id: number): boolean => waterHeight(id) > 0.6;

export const SIDES: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Which way the water in a cell is running, as a step of length 1 along x and z, or none. */
export function flowDir(get: GetBlock, x: number, y: number, z: number): [number, number] {
  const here = get(x, y, z);
  if (!isFlow(here) || here === FALLING) return [0, 0];
  const mine = here - 230;
  let dx = 0;
  let dz = 0;
  for (const [sx, sz] of SIDES) {
    const b = get(x + sx, y, z + sz);
    // A drop beside it pulls as the next step down would.
    const under = b === B.air ? get(x + sx, y - 1, z + sz) : undefined;
    const level = b === B.water || b === FALLING ? 0 : isFlow(b) ? b - 230 : under !== undefined && (under === B.air || isWet(under)) ? mine + 1 : mine;
    dx += sx * (level - mine);
    dz += sz * (level - mine);
  }
  const length = Math.hypot(dx, dz);
  return length ? [dx / length, dz / length] : [0, 0];
}

/** How fast the water carries something with its feet at `pos`, along x and z. */
export function flowPush(get: GetBlock, [x, y, z]: Vec3): [number, number] {
  const [dx, dz] = flowDir(get, Math.floor(x), Math.floor(y + 0.1), Math.floor(z));
  return [dx * WATER.push, dz * WATER.push];
}
