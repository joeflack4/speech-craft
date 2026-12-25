/** Pip planting a field: open grass and dirt round a spot are tilled and sown. In survival the seeds come from the bag. */
import { B, CROPS, FARM_LIMIT, FIELD_SIZE, seedsOf, type Vec3, isEarth, isFlower, isTilled } from '@speech-craft/shared';
import { countItems, type Slots } from './inventory';
import type { GameState, Transaction } from './state';
import { wetAt } from './water';

const tillable = (b: number) => isEarth(b) || isTilled(b);

/** How many were planted, or why none could be. The bag is only counted here: `settle` takes the seeds. */
export function plantField(state: GameState, [cx, cy, cz]: Vec3, wanted: string, step: Transaction, bag?: Slots): number | string {
  const named = CROPS.filter((c) => c.id === wanted);
  const crops = named.length ? named : CROPS;
  const have = bag && countItems(bag);
  const left = new Map(crops.map((c) => [c, have ? (have[seedsOf(c.id)] ?? 0) : Infinity]));
  if (![...left.values()].some((n) => n > 0)) return `You have no ${named.length ? `${named[0].name.toLowerCase()} ` : ''}seeds yet. Dig grass or flowers to find some`;
  const half = Math.floor(FIELD_SIZE / 2);
  let planted = 0;
  for (let row = 0; row < FIELD_SIZE; row++) {
    for (let i = 0; i < FIELD_SIZE; i++) {
      // A row of each, as far as the seeds go.
      const crop = [...crops.slice(row % crops.length), ...crops].find((c) => left.get(c)! > 0);
      const x = Math.floor(cx) - half + i;
      const z = Math.floor(cz) - half + row;
      const y = state.ground(x, z);
      const above = state.get(x, y + 1, z);
      if (!crop || state.farm.size >= FARM_LIMIT - 1 || Math.abs(y + 1 - cy) > 3 || state.ownerOf(x, y, z)) continue;
      if (!tillable(state.get(x, y, z)) || (above !== B.air && !isFlower(above))) continue;
      // Ground and flowers that somebody placed stay as they are.
      if ((state.byHand(x, y, z) && !isTilled(state.get(x, y, z))) || state.byHand(x, y + 1, z)) continue;
      state.set(x, y, z, wetAt(state.wet, x, y, z) ? B.wet_soil : B.soil, step);
      state.set(x, y + 1, z, crop.stages[0], step);
      left.set(crop, left.get(crop)! - 1);
      planted++;
    }
  }
  return planted || "I couldn't find open grass or dirt there";
}
