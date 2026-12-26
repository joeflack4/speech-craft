/** Whether it is dark somewhere, from the shared light (shared/src/light.ts), looked up one cell at a time. */
import { blockLight, lightCell, skyLight, type Vec3 } from '@speech-craft/shared';
import type { Game } from './game';

/** Creatures only appear where lamps and torches give this much or less: a torch keeps them 9 steps away. */
export const DARK_BLOCK = 4;
/** With this much light from the sky or less you are under cover: in a cave or a closed room. */
export const DARK_SKY = 7;

export const isNight = (time: number): boolean => time < 0.22 || time > 0.8;
export const sunIsUp = (time: number): boolean => time >= 0.25 && time < 0.75;

const cellAt = (game: Game, [x, y, z]: Vec3) => lightCell(game.state.wet, x, y, z);

/** Little of the sky's light gets to feet at `pos`. */
export const isCovered = (game: Game, pos: Vec3): boolean => skyLight(game.state.wet, ...cellAt(game, pos), DARK_SKY + 1) <= DARK_SKY;

/** Whether a lamp or a torch is near enough to keep creatures from appearing at `pos`. */
export const isLit = (game: Game, pos: Vec3): boolean => blockLight(game.state.wet, ...cellAt(game, pos), DARK_BLOCK + 1) > DARK_BLOCK;

/** For feet at `pos`: night or under cover, with no light nearby. */
export const isDark = (game: Game, pos: Vec3): boolean => (isNight(game.state.time) || isCovered(game, pos)) && !isLit(game, pos);
