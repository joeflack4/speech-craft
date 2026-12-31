import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { shareOf } from '../e2e/parts.mts';

const FILES = readdirSync(join(import.meta.dirname, '..', 'e2e')).filter((n) => n.endsWith('.test.ts'));

describe('the shares of the browser tests', () => {
  it('cover every file of e2e/ exactly once, into however many they are cut', () => {
    // A file without a known time, as a new one is.
    const files = [...FILES, 'brand-new.test.ts'];
    for (let of = 1; of <= files.length; of++) {
      const shared = Array.from({ length: of }, (_, i) => shareOf([...files, 'harness.ts'], `${i + 1}/${of}`));
      expect(shared.flat().sort()).toEqual([...files].sort());
      expect(shared.every((s) => s.length > 0)).toBe(true);
    }
  });

  it('refuse a share that is not one, rather than run nothing', () => {
    for (const part of ['0/3', '4/3', '1', '1/0', 'one/3']) expect(() => shareOf(FILES, part)).toThrow('E2E_PART');
  });
});
