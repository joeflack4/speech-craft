/** How fancy the picture is just now, and the clock of everything that sways or drifts. No DOM. */
export type Level = 'low' | 'normal' | 'high';

export const look: { level: Level; calm: boolean } = { level: 'normal', calm: false };

/** Seconds of drifting, for shaders. It stands still with Less movement, and `sway` is 0 then. */
export const drift = { value: 0 };
export const sway = { value: 1 };

export function move(dt: number): void {
  sway.value = look.calm ? 0 : 1;
  if (!look.calm) drift.value += dt;
}
