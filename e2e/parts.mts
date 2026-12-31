/**
 * The shares of the browser tests, for jobs side by side: E2E_PART=2/3 is the second of three (vitest.config.mts).
 * Inside one share the files still run one after another. testing/e2e-parts.test.ts holds that none is left out.
 */

/** Seconds each file takes on the build server, to share them out evenly. One that isn't here counts as 40. */
const SECONDS: Record<string, number> = { play: 220, tutorial: 67, fall: 62, pictures: 43, hosted: 40, parents: 39, online: 31, touch: 29, 'draw-cost': 20, voice: 13, screen: 6, blocks: 5 };

/** The test files among `names` that the share `part` (such as "1/3") runs. */
export function shareOf(names: string[], part: string): string[] {
  const [, mine, of] = (/^([1-9]\d*)\/([1-9]\d*)$/.exec(part) ?? []).map(Number);
  if (!mine || mine > of) throw new Error(`E2E_PART takes a share, such as 2/3, not ${part}`);
  const long = (name: string) => SECONDS[name.replace(/\.test\.ts$/, '')] ?? 40;
  const shares = Array.from({ length: of }, () => ({ sum: 0, files: [] as string[] }));
  // The long ones first, each to the share with the least so far.
  for (const file of names.filter((n) => n.endsWith('.test.ts')).sort().sort((a, b) => long(b) - long(a))) {
    const share = shares.reduce((a, b) => (b.sum < a.sum ? b : a));
    share.sum += long(file);
    share.files.push(file);
  }
  return shares[mine - 1].files;
}
