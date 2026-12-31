/** A short load test. `npm run soak` is the long one, with tighter limits. */
import { describe, expect, it } from 'vitest';
import { LIMITS, failures, soak } from '../../bot/src/soak';

describe('ten players in three worlds, briefly', () => {
  it('keeps the beat, saves quickly and fits in memory', async () => {
    const report = await soak({ seconds: 6, prefill: 2000 });
    // Loose, as other tests run beside this one and take the processor.
    expect(failures(report, { ...LIMITS, beatLateP99Ms: 500, saveHeldWorstMs: 1500 })).toEqual([]);
    expect(report.messagesPerSecond).toBeGreaterThan(200);
  }, 90_000);
});
