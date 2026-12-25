/** Weather: what there is, where it rains or snows, and what keeps it out. The server decides which, for everyone. */
import { B, BLOCKS } from '../blocks';
import type { WEATHERS } from '../catalogue';
import { lightCost } from '../light';
import { biomeAt, HEIGHT, heightAt, seaLevel } from '../terrain';
import { registerFeatureSettings } from '../world-settings';

export type Weather = (typeof WEATHERS)[number];
export const WEATHER_SETTINGS = 'weather';
registerFeatureSettings(WEATHER_SETTINGS, [{ key: 'on', type: 'toggle', label: 'Weather', default: true }]);

/** Seconds each kind lasts, from and to. */
export const WEATHER_SECONDS: Record<Weather, [number, number]> = { clear: [480, 900], rain: [100, 220], storm: [80, 140] };
/** Of the times the clear sky ends, this share brings a storm rather than rain. */
export const STORM_CHANCE = 0.12;
/** Seconds between rolls of thunder, from and to. */
export const THUNDER_SECONDS: [number, number] = [14, 35];

/** What comes down on the land here when the weather is wet: snow where it is cold, nothing in the desert. */
export function fallsAt(seed: number, gen: number, x: number, z: number): 'rain' | 'snow' | null {
  const biome = biomeAt(seed, x, z, gen);
  if (biome === 'desert') return null;
  if (biome === 'snowfield') return 'snow';
  // The same height at which the ground turns white.
  return heightAt(seed, x, z, gen) > seaLevel(gen) + 16 ? 'snow' : 'rain';
}

/** Rain and snow stop here: whole blocks, glass and leaves, slabs, stairs, shut doors, and water. */
export const keepsRainOut = (block: number): boolean => BLOCKS[block]?.kind === 'cube' || block === B.water || !lightCost(block);

/** Whether nothing is between this cell and the sky. */
export function skyOpen(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): boolean {
  for (let up = y; up < HEIGHT; up++) if (keepsRainOut(get(x, up, z))) return false;
  return true;
}
