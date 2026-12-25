/** Whether it is dark somewhere. A stand-in until there are light levels, which can replace `isDark`. */
import { B, HEIGHT, isOpaque, type Vec3 } from '@speech-craft/shared';
import type { Game } from './game';

/** How far a lamp or a lanternstone keeps the dark away. */
export const LIGHT_REACH = 7;
/** This many blocks overhead is underground. */
const COVER = 3;

export const isNight = (time: number): boolean => time < 0.22 || time > 0.8;
export const sunIsUp = (time: number): boolean => time >= 0.25 && time < 0.75;

/** Enough rock or roof overhead to shut the sky out. Trees don't count, as for the shading on screen. */
export function isCovered(game: Game, [x, y, z]: Vec3): boolean {
  let above = 0;
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  for (let by = Math.floor(y) + 1; by < HEIGHT && above < COVER; by++) {
    const id = game.getBlock(bx, by, bz);
    if (id !== B.leaves && id !== B.log && isOpaque(id)) above++;
  }
  return above >= COVER;
}

function lit(game: Game, [x, y, z]: Vec3): boolean {
  const shines = [B.lamp, B.floor_lamp, B.lanternstone_block, B.lanternstone_ore, B.furnace_lit];
  const [cx, cy, cz] = [Math.floor(x), Math.floor(y) + 1, Math.floor(z)];
  const r = LIGHT_REACH;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (dx * dx + dy * dy + dz * dz <= r * r && shines.includes(game.getBlock(cx + dx, cy + dy, cz + dz))) return true;
      }
    }
  }
  return false;
}

/** For feet at `pos`: night under the sky or deep under it, with no light nearby. */
export const isDark = (game: Game, pos: Vec3): boolean => (isNight(game.state.time) || isCovered(game, pos)) && !lit(game, pos);
