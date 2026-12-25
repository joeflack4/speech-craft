/** Random changes that can be had again from the same number. */
import type { Vec3 } from '@speech-craft/shared';
import type { Bot } from './bot';

export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Places or breaks one block somewhere in a box, and now and then moves a little. */
export function scribble(bot: Bot, next: () => number, corner: Vec3, size: Vec3, blocks: readonly number[]): void {
  const at = corner.map((v, i) => v + Math.floor(next() * size[i])) as Vec3;
  if (next() < 0.1) bot.moveTo([corner[0] + next() * size[0], bot.pos[1], corner[2] + next() * size[2]]);
  bot.edit(...at, blocks[Math.floor(next() * blocks.length)]);
}
