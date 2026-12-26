/** Players hurting each other, in survival: the switch, and how much of a player can be hit. */
import type { Box } from '../shapes';
import { featureSettings, registerFeatureSettings, type WorldSettings } from '../world-settings';

export const FRIENDLY_FIRE = 'friendly-fire';
registerFeatureSettings(FRIENDLY_FIRE, [{ key: 'on', type: 'toggle', label: 'Friendly fire: players can hurt each other', default: true }]);

export const friendlyFire = (settings: WorldSettings): boolean => settings.mode === 'survival' && featureSettings(settings, FRIENDLY_FIRE).on === true;

/** A player's box, by their feet. Somebody sitting is lower. */
export const playerBox = (sitting: boolean): Box[] => [[-0.3, 0, -0.3, 0.3, sitting ? 1.4 : 1.8, 0.3]];
