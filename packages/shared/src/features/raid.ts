/** The enemy raid: waves of the creatures that go for what has been built. Every number about it is here. */
import { registerItem } from '../items';
import { registerFeatureSettings } from '../world-settings';
import { CREATURES, GRUMBLESTONE, creature } from './creatures';

/** Limits that keep the server quick, whatever the settings say. */
export const RAID_MAX_TOTAL = 60;
export const RAID_MAX_AT_ONCE = 24;
/** Blocks waiting to be repaired. When there are this many, raiders break no more, so none is ever forgotten. */
export const RAID_MAX_BROKEN = 400;
/** Seconds to get ready before the first wave. */
export const RAID_WARNING = 5;
/** What winning gives in survival. It makes nothing, so raids are no way to get things. */
export const RAID_BADGE = 'raid_badge';

export type RaidOptions = {
  raiders: number; extra: number; waves: number; seconds: number; strength: number;
  damage: boolean; toughness: number; atOnce: number; hunt: boolean;
  health: number; hits: number; notice: number;
};

registerFeatureSettings('raid', [
  { key: 'raiders', label: 'Raiders (for one player)', type: 'number', min: 3, max: 40, step: 1, default: 12 },
  { key: 'extra', label: 'More for each extra player', type: 'number', min: 0, max: 100, step: 10, default: 50, unit: '%' },
  { key: 'waves', label: 'Waves', type: 'number', min: 1, max: 5, step: 1, default: 3 },
  { key: 'seconds', label: 'Length', type: 'number', min: 30, max: 600, step: 30, default: 180, unit: 'seconds' },
  { key: 'strength', label: 'Raider strength', type: 'number', min: 50, max: 200, step: 10, default: 100, unit: '%' },
  { key: 'health', label: 'Raider health', type: 'number', min: 50, max: 300, step: 10, default: 100, unit: '%' },
  { key: 'hits', label: 'Raider damage', type: 'number', min: 50, max: 300, step: 10, default: 100, unit: '%' },
  { key: 'atOnce', label: 'Most raiders at once', type: 'number', min: 3, max: RAID_MAX_AT_ONCE, step: 1, default: 16 },
  { key: 'damage', label: 'Raiders can damage buildings', type: 'toggle', default: true },
  { key: 'toughness', label: 'How tough blocks are', type: 'number', min: 2, max: 60, step: 2, default: 12 },
  { key: 'hunt', label: 'Raiders go after players (survival)', type: 'toggle', default: true },
  { key: 'notice', label: 'How close you are when they turn on you (survival)', type: 'number', min: 2, max: 24, step: 1, default: 8, unit: 'blocks' },
]);

registerItem({ id: RAID_BADGE, name: 'Brave Badge', colour: 0xffd76a });

/** How many raiders each wave brings with this many players: later waves are bigger. */
export function waveSizes(options: Pick<RaidOptions, 'raiders' | 'extra' | 'waves'>, players: number): number[] {
  const total = Math.min(RAID_MAX_TOTAL, Math.round(options.raiders * (1 + (options.extra / 100) * Math.max(0, players - 1))));
  const waves = Math.max(1, Math.min(options.waves, total));
  const whole = (waves * (waves + 5)) / 2;
  const upTo = (w: number) => Math.round((total * ((w * (w + 5)) / 2)) / whole);
  return Array.from({ length: waves }, (_, w) => upTo(w + 1) - upTo(w));
}

/** Which creatures make up a wave: their strengths add up to about what the wave and the setting ask for. */
export function waveKinds(size: number, wave: number, waves: number, strength: number): string[] {
  let budget = size * (1.7 + 1.3 * (waves > 1 ? wave / (waves - 1) : 0)) * (strength / 100);
  const out: string[] = [];
  // The last wave of a full-strength raid brings a big one.
  if (wave === waves - 1 && waves > 1 && strength >= 100 && size >= 3) {
    out.push(GRUMBLESTONE);
    budget -= CREATURES.find((c) => c.kind === GRUMBLESTONE)!.strength;
  }
  while (out.length < size) {
    const target = Math.max(1, budget / (size - out.length));
    const off = (s: number) => Math.abs(s - target);
    // Throwers break nothing, so only one in four is one.
    const throwing = out.filter((k) => creature(k)!.throws).length;
    const kinds = CREATURES.filter((c) => !c.throws || throwing < Math.floor(size / 4));
    const nearest = Math.min(...kinds.map((c) => off(c.strength)));
    const near = kinds.filter((c) => off(c.strength) <= Math.max(1.6, nearest));
    const pick = near[(out.length + wave) % near.length];
    out.push(pick.kind);
    budget -= pick.strength;
  }
  return out;
}
