/** The list of all blocks in creative: groups, search by pausing or Enter, and the keys that do something else there. */
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Table, launch, startGame, type GameServer } from './harness';

let server: GameServer;
let browser: Browser;
let table: Table;
let page: Page;

beforeAll(async () => {
  server = await startGame();
  browser = await launch();
  table = new Table(browser);
});
afterAll(async () => {
  await table?.clear();
  await browser?.close();
  await server?.close();
});

const names = () => page.locator('#panel .picker button:visible span').allTextContents();
const heads = () => page.locator('#panel .blocklist h3:visible').allTextContents();

it('is grouped, and searched by typing', async () => {
  ({ page } = await table.join('Ana', server.url));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#panel .blocklist');
  expect((await heads()).slice(0, 3)).toEqual(['Ground and water', 'Wood and leaves', 'Building']);
  const all = (await names()).length;
  expect(all).toBeGreaterThan(80);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/blocks-all.png` });

  // Typing begins the search by itself, with an E in it too. Enter searches at once.
  await page.keyboard.type('red');
  expect(await page.inputValue('#panel .blocksearch')).toBe('red');
  await page.keyboard.press('Enter');
  expect(await names()).toEqual(['Red Wool', 'Red Bed', 'Red Rug', 'Red Curtains']);
  expect(await heads()).toEqual(['Wool', 'Furniture']);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/blocks-red.png` });

  // A pause searches as well.
  await page.fill('#panel .blocksearch', 'stairs');
  expect(await names()).toHaveLength(4);
  await expect.poll(names, { timeout: 2000 }).toEqual(['Wood Stairs', 'Stone Stairs']);

  // The numbers still pick a slot, and a click fills it.
  await page.keyboard.press('Digit3');
  expect(await page.inputValue('#panel .blocksearch')).toBe('stairs');
  await page.locator('#panel .picker button:visible', { hasText: 'Stone Stairs' }).click();

  await page.fill('#panel .blocksearch', '');
  await expect.poll(async () => (await names()).length).toBe(all);
  await page.keyboard.press('Tab');
  await page.waitForSelector('#panel', { state: 'hidden' });
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#panel .blocklist');
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#panel', { state: 'hidden' });
});
