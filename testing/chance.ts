/**
 * Chance in tests can be had again. Every test starts `Math.random` from TEST_SEED and its own name, so it draws the
 * same numbers alone as in the whole suite. A failure says how to run it once more with the same luck.
 *
 * TEST_SEED is 1 unless it is given. `npm run steady` tries many.
 */
import { relative } from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { random } from '../packages/bot/src/random';

export const SEED = process.env.TEST_SEED?.trim() || '1';

/** A number from words (FNV-1a). */
export function numberFrom(words: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

const seeded = (words: string) => { Math.random = random(numberFrom(`${SEED}|${words}`)); };
/** While a file loads, and for what runs before all of its tests. */
seeded('');

beforeEach(({ task }) => { seeded(task.name); });

afterEach(({ task }) => {
  if (!task.result?.errors?.length) return;
  const file = relative(process.cwd(), task.file.filepath).replaceAll('\\', '/');
  console.error(`Chance: again with the same luck: TEST_SEED=${SEED} npx vitest run ${file} -t ${JSON.stringify(task.name)}`);
});
