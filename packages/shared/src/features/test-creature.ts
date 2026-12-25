/** A throwaway creature that proves the entity code works. Spawned only from the Developer menu. */
import { registerEntityKind } from '../entities';
import { registerFeatureSettings } from '../world-settings';

export const TEST_CREATURE = 'test_puff';
registerEntityKind({ kind: TEST_CREATURE, name: 'Test puff', width: 0.8, height: 0.9, hp: 8, speed: 2.6, faction: 'hostile' });
registerFeatureSettings('test-creature', [
  { key: 'damage', label: 'Damage', type: 'number', min: 0, max: 20, step: 1, default: 2 },
  { key: 'chase', label: 'Chases players', type: 'toggle', default: true },
], { host: true });
