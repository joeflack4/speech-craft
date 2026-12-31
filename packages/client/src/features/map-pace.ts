/**
 * How long (ms) of a frame goes into painting, `gap` ms after the last one: a quarter of the time, so that a computer that
 * draws few frames has its map about as soon. At 30 frames a second and more it is 8 ms.
 */
export const paintTime = (gap: number): number => Math.max(8, Math.min(60, gap / 4));
