/**
 * Tools of +1 to +4: the wooden, stone and iron ones, a step better each time. They can't be made, only found
 * (enemy-drops.ts). They are tools like any other, so digging, swinging, wear, Pip, chests and saves need nothing extra.
 */
import { itemDef, registerItem } from '../items';
import { KINDS, type HandKind } from './tools';

export const LEVELS = [1, 2, 3, 4] as const;
export type Level = (typeof LEVELS)[number];
export const UPGRADED_MATERIALS = ['wooden', 'stone', 'iron'] as const;
export type UpgradedMaterial = (typeof UPGRADED_MATERIALS)[number];

/** Damage to creatures and blocks, and how long it lasts, times the plain tool's. */
export const boostOf = (level: Level): number => 1 + level / 10;
/** How many times faster it digs and recharges, on top of that for digging. */
export const HASTE: Readonly<Record<Level, number>> = { 1: 1, 2: 1.15, 3: 1.25, 4: 1.35 };

export const upgradedId = (material: UpgradedMaterial, kind: HandKind, level: Level): string => `${material}_${kind}_plus${level}`;
const round = (v: number) => Math.round(v * 100) / 100;

for (const material of UPGRADED_MATERIALS) {
  for (const kind of Object.keys(KINDS) as HandKind[]) {
    const plain = itemDef(`${material}_${kind}`)!;
    const tool = plain.tool!;
    for (const level of LEVELS) {
      const boost = boostOf(level);
      registerItem({
        id: upgradedId(material, kind, level), name: `${plain.name} +${level}`, colour: plain.colour,
        tool: { ...tool, level, boost, haste: HASTE[level], damage: round(tool.damage * boost), speed: round(tool.speed * boost * HASTE[level]), uses: Math.round(tool.uses * boost) },
      });
    }
  }
}
