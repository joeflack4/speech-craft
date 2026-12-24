/** What Pip's lantern notices: natural rare ore close by, even through rock. No drawing here, so it can be tested. */
import { B, type Vec3, type World } from '@speech-craft/shared';

/**
 * Only diamond. Underground, about 4 places in 100 have it within reach; lanternstone is within reach of half of
 * them and breezestone of most places in its hills, so with those the flicker would hardly stop.
 */
export const RARE: readonly number[] = [B.diamond_ore];
export const LANTERN_REACH = 8;
/** Seconds for one slow dim and brighten. */
export const PERIOD = 2.6;
/** How much of its light the lantern loses at the bottom of a flicker, when the ore is very close. */
const DIP = 0.55;

/** Three steps only, so it hints without giving the place away. */
export const closeness = (distance: number): number => (distance <= 3.5 ? 1 : distance <= 5.5 ? 0.65 : distance <= LANTERN_REACH ? 0.35 : 0);

/** 1 to 0 and back, once every PERIOD. */
export const lanternSwell = (time: number): number => 0.5 + 0.5 * Math.cos((time * Math.PI * 2) / PERIOD);
export const lanternLight = (strength: number, time: number): number => 1 - strength * DIP * (1 - lanternSwell(time));

/** Looks through the blocks around someone one slice at a time, leaving out ore that was placed. */
export class RareSearch {
  /** From the last whole look. */
  nearest = Infinity;
  private from: Vec3 = [0, 0, 0];
  private slice = -LANTERN_REACH;
  private best = Infinity;

  step(world: Pick<World, 'getBlock' | 'placed'>, [px, py, pz]: Vec3): void {
    const r = LANTERN_REACH;
    // Measured from the middle of the body, where the pass began.
    if (this.slice === -r) this.from = [px, py + 1, pz];
    const [x, y, z] = this.from;
    const bx = Math.floor(x) + this.slice;
    for (let by = Math.floor(y) - r; by <= Math.floor(y) + r; by++) {
      for (let bz = Math.floor(z) - r; bz <= Math.floor(z) + r; bz++) {
        const d = Math.hypot(bx + 0.5 - x, by + 0.5 - y, bz + 0.5 - z);
        if (d <= r && d < this.best && RARE.includes(world.getBlock(bx, by, bz)) && !world.placed(bx, by, bz)) this.best = d;
      }
    }
    if (++this.slice <= r) return;
    this.nearest = this.best;
    this.best = Infinity;
    this.slice = -r;
  }
}
