/**
 * What beaten enemies leave behind, besides the food or seeds in their line of CREATURES: a little more for some, and now
 * and then an upgraded tool. Diamond, breezestone and lanternstone never come from them.
 */
import { LEVELS, upgradedId, type Level, type UpgradedMaterial } from './tool-upgrades';
import { KINDS, type HandKind } from './tools';

/** Left as well as the creature's own `drop`. */
export const ALSO_DROPS: Readonly<Record<string, readonly { item: string; min: number; max: number }[]>> = {
  glumcap: [{ item: 'moonroot_seeds', min: 1, max: 1 }],
};

/** The harder the enemy, the better the material. One not listed goes by its strength. */
export const DROP_MATERIAL: Readonly<Record<string, UpgradedMaterial>> = { dustnip: 'wooden', mossling: 'wooden', glumcap: 'stone', grumblestone: 'iron' };
export const dropMaterial = (kind: string, strength: number): UpgradedMaterial =>
  DROP_MATERIAL[kind] ?? (strength >= 5 ? 'iron' : strength >= 3 ? 'stone' : 'wooden');

/** The chance of each level for one enemy beaten. At most one tool comes. */
export const RARE_CHANCES: Readonly<Record<Level, number>> = { 1: 0.1, 2: 0.01, 3: 0.001, 4: 0.0001 };

/** The level one roll (0 to 1) gives, if any. The rarest are lowest. */
export function rareLevel(roll: number): Level | undefined {
  let upTo = 0;
  for (const level of [...LEVELS].reverse()) if (roll < (upTo += RARE_CHANCES[level])) return level;
  return undefined;
}

/** The tool a beaten enemy leaves, if any: one roll for the level, and one more for which kind, all equally likely. */
export function rareDrop(material: UpgradedMaterial, roll: () => number): string | undefined {
  const level = rareLevel(roll());
  if (!level) return undefined;
  const kinds = Object.keys(KINDS) as HandKind[];
  return upgradedId(material, kinds[Math.min(kinds.length - 1, Math.floor(roll() * kinds.length))], level);
}
