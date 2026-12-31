/**
 * The pictures of every item, every creature and the first characters, against approved ones in e2e/approved. They are
 * drawn in software, on their own, with nothing moving. After a change that is meant: UPDATE_PICTURES=1 npm run e2e -- pictures,
 * look at what changed in e2e/approved, and commit it.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { B } from '@speech-craft/shared';
// @ts-expect-error: plain JavaScript, shared with the play tests
import { lawn, writeWorld } from '../playtest/lib/world.mjs';
import { CHROMIUM, REMOTE, Table, launch, startGame } from './harness';

/** The share of a square that may differ. Round shapes in the small icons come out a little otherwise on another system: 5% at most. */
const ICONS = 0.08;
const REST = 0.003;

const HERE = import.meta.dirname;
const png = (data: string) => Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
const url = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;

let browser: Browser;
let page: Page;
const said: string[] = [];

beforeAll(async () => {
  if (REMOTE || !CHROMIUM) return;
  const { outputFiles } = await build({
    entryPoints: [join(HERE, 'pictures', 'sheets.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: resolve(HERE, '..', 'tsconfig.base.json'),
    loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
  });
  browser = await launch();
  page = await browser.newPage();
  page.on('pageerror', (e) => said.push(String(e.stack)));
  // An address of its own, as the features read the settings a browser keeps.
  await page.route('**/*', (route) => (route.request().url() === 'http://localhost/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }) : route.abort()));
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: outputFiles[0].text });
});
afterAll(async () => { await browser?.close(); });

const WHY = CHROMIUM ? '' : ' (skipped: the approved pictures are drawn by Chromium, and another engine draws edges and letters its own way)';
describe.skipIf(!!REMOTE || !CHROMIUM)(`the pictures look as approved${WHY}`, () => {
  for (const name of ['items', 'creatures', 'people']) {
    it(name, async () => {
      const sheet = await page.evaluate((n) => (window as any).sheets[n](), name).catch((err) => { throw new Error(`${err.message}\n${said.join('\n')}`); }) as { names: string[]; size: number; data: string };
      await check(name, sheet.data, sheet.size, sheet.names);
    });
  }

  // Letters differ from system to system, so the windows are only compared on the build server, where they were approved.
  it.skipIf(!process.env.CI)('windows', async () => {
    const chest = [30, 37, -32];
    const bag = [['stone_sword', 1], ['dirt', 40], ['apple', 9], ['iron_helmet', 1], ['stick', 12], ['planks', 20], ['coal', 3]];
    const game = await startGame({}, (saves: string) => writeWorld(saves, { time: 0.4, settings: { mode: 'survival', peaceful: true }, blocks: [...lawn(6, 8), [...chest, B.chest]], players: { Ann: { bag } } }));
    const table = new Table(browser);
    try {
      const ann = await table.join('Ann', game.url);
      await ann.page.setViewportSize({ width: 1280, height: 800 });
      // Only the window: not the world behind it, nor the player's own picture in it, who is somebody else each time.
      await ann.page.addStyleTag({ content: 'body{background:#1b1d2a}body>canvas,#hud,#panel canvas[width="220"]{visibility:hidden!important}*{transition:none!important;animation:none!important;caret-color:transparent!important}' });
      const shoot = async (name: string) => {
        await ann.page.mouse.move(2, 2);
        const shot = await ann.page.locator('#panel .card').screenshot();
        await check(name, `data:image/png;base64,${shot.toString('base64')}`, 40);
      };
      await ann.page.waitForFunction(() => document.querySelectorAll('#hotbar .slot[aria-label^="Stone"]').length > 0);
      await ann.page.keyboard.press('KeyE');
      await ann.page.locator('#bag').waitFor();
      await shoot('window-bag');
      await ann.page.keyboard.press('KeyE');
      await ann.page.locator('#panel').waitFor({ state: 'hidden' });
      await ann.page.evaluate((at) => (window as any).speechcraft.game.send({ type: 'interact', block: at }), chest);
      await ann.page.locator('#panel .box.chest').waitFor();
      await shoot('window-chest');
    } catch (err) { await table.keep('windows'); throw err; } finally { await table.clear(); await game.close(); }
  });
});

/** Fails if a picture is not as approved. `names`: what is in each square of `size`. */
async function check(name: string, data: string, size: number, names?: string[]): Promise<void> {
  const approved = join(HERE, 'approved', `${name}.png`);
  if (process.env.UPDATE_PICTURES) { mkdirSync(join(HERE, 'approved'), { recursive: true }); writeFileSync(approved, png(data)); return; }
  if (!existsSync(approved)) {
    mkdirSync(join(HERE, 'artifacts'), { recursive: true });
    writeFileSync(join(HERE, 'artifacts', `${name}-now.png`), png(data));
  }
  expect(existsSync(approved), `there is no approved picture ${approved}`).toBe(true);
  const { resized, squares, diff, worst } = await page.evaluate(([now, was, size, most]) => (window as any).compareSheets(now, was, size, most), [data, url(approved), size, name === 'items' ? ICONS : REST] as const);
  console.log(`${name}: the square furthest from the approved one has ${(worst * 100).toFixed(2)}% of its dots off`);
  if (!resized && !squares.length) return;
  const out = join(HERE, 'artifacts');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${name}-now.png`), png(data));
  writeFileSync(join(out, `${name}-difference.png`), png(diff));
  throw new Error(`${resized ? `The sheet has another size (${resized}): something was added or taken away.` : `These look different: ${names ? squares.map((i: number) => names[i]).join(', ') : name}.`} See e2e/artifacts/${name}-difference.png. If it is meant: UPDATE_PICTURES=1 npm run e2e -- pictures`);
}
