/** Items lying on the ground, and whether a player keeps their bag when they run out of hearts. */
import { registerEntityKind } from '../entities';
import { registerFeatureSettings } from '../world-settings';

/** `state` is { item, count }, `used` for a worn tool, and `owner` for what fell from a player's bag. */
export const DROPPED_ITEM = 'dropped_item';

registerEntityKind({ kind: DROPPED_ITEM, name: 'Item', width: 0.25, height: 0.25, hp: 1, speed: 0, faction: 'neutral', saved: true, item: true });

export const KEEP_BAG_LABEL = 'Keep your bag when you run out of hearts';
registerFeatureSettings('survival', [{ key: 'keepBag', label: KEEP_BAG_LABEL, type: 'toggle', default: true }]);
