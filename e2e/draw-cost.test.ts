/**
 * What it costs to draw three fixed places, in counts that don't depend on the graphics card: draw calls, triangles, and
 * the geometries, textures and memory held. Each may be a little over what was approved (e2e/approved/draw-cost.json),
 * and no more. After a change that is meant: npm run draw-cost -- --approve, look at the numbers, and commit them.
 * How long frames take is measured on a computer with a card: npm run frames (docs/testing.md).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error: plain JavaScript, shared with playtest/frames.mjs
import { PLACES, drawn, goTo, openScene, writeScene } from '../playtest/lib/scene.mjs';
import { CHROMIUM, REMOTE, launch, startGame, type GameServer } from './harness';

const VIEW = { viewport: { width: 640, height: 400 }, detail: 'normal', distance: 4 };
/**
 * How far over the approved number each may be. Ten runs give the same counts; memory moves by 7% between runs, and with
 * the browser's version, so it has more room. Under `FLOOR` of the approved number, the place can't all be there.
 */
const MARGIN = { draws: 1.1, triangles: 1.1, geometries: 1.1, textures: 1.1, heapMB: 1.2 };
const FLOOR = 0.5;
const COUNTS = ['draws', 'triangles', 'geometries', 'textures', 'heapMB'] as const;
const NAMES = { draws: 'draw calls', triangles: 'triangles', geometries: 'geometries held', textures: 'textures held', heapMB: 'MB of JavaScript memory' };
type Counts = Record<(typeof COUNTS)[number], number> & { chunks: number };

const APPROVED = join(import.meta.dirname, 'approved', 'draw-cost.json');
const approving = !!process.env.UPDATE_DRAW_LIMITS;
/** To see how steady the numbers are: DRAW_COST_RUNS=10 npm run e2e -- draw-cost */
const RUNS = Number(process.env.DRAW_COST_RUNS ?? 1);

let browser: Browser;
let game: GameServer;
beforeAll(async () => {
  if (REMOTE || !CHROMIUM) return;
  game = await startGame({}, writeScene);
  browser = await launch();
});
afterAll(async () => { await browser?.close(); await game?.close(); });

/** One visit to all three places, in a page of its own. */
async function visit(): Promise<Record<string, Counts>> {
  const { context, page, errors } = await openScene(browser, game.url, VIEW);
  try {
    const cdp = await context.newCDPSession(page);
    const found: Record<string, Counts> = {};
    for (const place of PLACES) {
      await goTo(page, place);
      const counts = await drawn(page, VIEW.distance);
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      found[place.id] = { ...counts, heapMB: Math.round((usedSize / 1e6) * 10) / 10 };
      if (process.env.DRAW_COST_PICTURES) await page.screenshot({ path: join(process.env.DRAW_COST_PICTURES, `${place.id}.png`) });
    }
    expect(errors, 'errors in the page').toEqual([]);
    return found;
  } finally { await context.close(); }
}

const WHY = CHROMIUM ? '' : ' (skipped: Chromium only, memory is counted over CDP and the approved numbers are Chromium\'s)';
describe.skipIf(!!REMOTE || !CHROMIUM)(`drawing three fixed places costs no more than approved${WHY}`, () => {
  it('draw calls, triangles and memory', async () => {
    const runs: Record<string, Counts>[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await visit());
    const lines: string[] = [];
    for (const place of PLACES) {
      for (const key of ['chunks', ...COUNTS] as const) {
        const all = runs.map((r) => r[place.id][key]);
        lines.push(`${place.id.padEnd(8)} ${key.padEnd(10)} ${Math.min(...all)}${Math.min(...all) === Math.max(...all) ? '' : ` to ${Math.max(...all)}`}`);
      }
    }
    console.log(`${RUNS > 1 ? `Over ${RUNS} runs:` : 'Counted:'}\n${lines.join('\n')}`);
    mkdirSync(join(import.meta.dirname, 'artifacts'), { recursive: true });
    writeFileSync(join(import.meta.dirname, 'artifacts', 'draw-cost.json'), JSON.stringify(runs, null, 2));
    if (approving) {
      const most = Object.fromEntries(PLACES.map((p: { id: string }) => [p.id, Object.fromEntries(COUNTS.map((key) => [key, Math.max(...runs.map((r) => r[p.id][key]))]))]));
      writeFileSync(APPROVED, `${JSON.stringify(most, null, 2)}\n`);
      return;
    }
    const approved = JSON.parse(readFileSync(APPROVED, 'utf8')) as Record<string, Counts>;
    const wrong: string[] = [];
    for (const place of PLACES) {
      for (const key of COUNTS) {
        const was = approved[place.id][key];
        const limit = Math.floor(was * MARGIN[key]);
        for (const run of runs) {
          const now = run[place.id][key];
          if (now > limit) wrong.push(`${place.id} (${place.what}): ${NAMES[key]} grew from ${was} to ${now}; the limit is ${limit}`);
          else if (now < was * FLOOR) wrong.push(`${place.id} (${place.what}): ${NAMES[key]} fell from ${was} to ${now}: is all of the place still drawn?`);
        }
      }
    }
    if (wrong.length) throw new Error(`Drawing costs other than approved:\n  ${[...new Set(wrong)].join('\n  ')}\nIf it is meant: npm run draw-cost -- --approve, and commit e2e/approved/draw-cost.json.`);
  });
});
