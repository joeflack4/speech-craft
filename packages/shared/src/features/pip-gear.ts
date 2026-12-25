/** Pip's hearts and the things it can carry: the numbers, which item goes where, and the "Pip can get hurt" switch. */
import { itemDef } from '../items';
import { registerFeatureSettings } from '../world-settings';

export type PipSlot = 'weapon' | 'tool' | 'helmet' | 'chest' | 'legs' | 'boots';
export const PIP_SLOTS: readonly PipSlot[] = ['weapon', 'tool', 'helmet', 'chest', 'legs', 'boots'];

export const PIP_HEALTH = {
  /** Half hearts: half of what a player has, as Pip is little. */
  max: 10,
  /** Seconds asleep when out of hearts. */
  sleep: 30,
  /** Seconds without being hurt before hearts come back, and seconds for each half heart. */
  calm: 6,
  heal: 8,
  /** Seconds after a blow before the next can count. */
  safe: 1,
};
/** With a sword of its own, Pip hits for this share of the sword: a helper, never as strong as the player. */
export const PIP_WEAPON_SHARE = 0.5;

export function pipCarries(slot: PipSlot, id: string): boolean {
  const item = itemDef(id);
  const kind = item?.tool?.kind;
  if (slot === 'weapon') return kind === 'sword';
  if (slot === 'tool') return kind === 'pickaxe' || kind === 'axe' || kind === 'shovel' || kind === 'hoe' || kind === 'shears';
  return item?.armor?.slot === slot;
}

export const PIP_HURT = 'pip_hurt';
registerFeatureSettings(PIP_HURT, [{ key: 'on', label: 'Pip can get hurt', type: 'toggle', default: false }]);
