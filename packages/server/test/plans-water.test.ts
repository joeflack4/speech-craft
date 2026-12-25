/** Every ready-made plan at every size on watery ground. */
import { describe, expect, it } from 'vitest';
import { PLAN_IDS } from '@speech-craft/shared';
import { MAX_EDITS } from '../src/executor';
import '../src/features';
import { heightOf, built, walk, shutOut, hollows, floating, inside } from './plans-kit';

describe('ready-made plans', () => {
  const sizes = [1, 2, 3, 4, 5];
  it.each(PLAN_IDS.flatMap((id) => sizes.flatMap((size) => (['water'] as const).map((land) => [id, size, land] as const))))(
    'a %s of size %i on %s ground has a way in, reaches every door and floats nowhere', (id, size, land) => {
      const { state, obj, message, out } = built(id, size, land);
      expect(hollows(state, obj, (x, z) => heightOf(land, x, z))).toBe(0);
      expect(message).not.toContain('left out');
      expect(out.stages.flat().length).toBeLessThanOrEqual(MAX_EDITS);
      expect(floating(state, obj)).toEqual([]);
      const reach = walk(state, obj, true);
      expect(shutOut(state, obj, reach)).toEqual([]);
      expect(inside(obj, reach)).toBe(true);
    }, 30_000);
});
