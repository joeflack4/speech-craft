/** A device with a touch screen and no mouse, such as a phone or a tablet. The game has no touch controls. */
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ENGINE, Table, joined, launch, position, startGame, type GameServer, type Seat } from './harness';

let server: GameServer;
let browser: Browser;
let table: Table;

beforeAll(async () => {
  server = await startGame();
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});
beforeEach(() => { table = new Table(browser); });
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail' || task.result?.errors?.length) await table.keep(task.name);
  await table.clear();
});

/** A phone held upright. No mouse capture, as in an iPhone's browser. Firefox has no `isMobile`. */
const PHONE = {
  // The character editor's Done button is covered on a screen this narrow, so nobody is named here.
  unnamed: true,
  options: { viewport: { width: 390, height: 740 }, hasTouch: true, ...(ENGINE === 'firefox' ? {} : { isMobile: true }) },
  script: 'delete Document.prototype.exitPointerLock; delete Element.prototype.requestPointerLock; delete HTMLCanvasElement.prototype.requestPointerLock;',
};
const WORDS = 'you need a mouse and a keyboard';

const look = ({ page }: Seat) => page.evaluate(() => { const { player } = (window as any).speechcraft; return [player.yaw, player.pitch] as number[]; });
const errors = ({ log }: Seat) => log.filter((line) => line.startsWith('pageerror'));

describe('a touch screen', () => {
  it('says that the game needs a mouse and a keyboard, which a computer with a mouse does not see', async () => {
    const phone = await table.open('Tess', server.url, undefined, PHONE);
    await phone.page.locator('#needsmouse', { hasText: WORDS }).waitFor();
    expect(await phone.page.locator('#needsmouse').isVisible()).toBe(true);
    const desk = await table.open('Dee', server.url);
    expect(await desk.page.locator('#needsmouse').isVisible()).toBe(false);
  });

  // What happens today, so that a change to it is noticed.
  it('gets into the world, where tapping neither moves nor turns the player, and nothing breaks', async () => {
    const phone = await table.open('Tess', server.url, undefined, PHONE);
    const { page } = phone;
    await page.tap('#play');
    await joined(phone);
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);
    const [at, facing] = [await position(phone), await look(phone)];
    for (const x of [100, 300, 200]) await page.touchscreen.tap(x, 300);
    await page.waitForTimeout(1000);
    expect(await position(phone)).toEqual(at);
    expect(await look(phone)).toEqual(facing);
    // Words can still be typed, with the keyboard on the screen.
    await page.tap('#chatinput');
    await page.fill('#chatinput', '/say hello from a phone');
    await page.tap('#chatform button[type=submit]');
    await page.locator('#log', { hasText: 'hello from a phone' }).waitFor();
    expect(errors(phone)).toEqual([]);
  });

  it('opens the menu and the chat where the browser can capture no mouse', async () => {
    const phone = await table.open('Tess', server.url, undefined, PHONE);
    const { page } = phone;
    await page.tap('#play');
    await joined(phone);
    // A keyboard with a tablet.
    await page.keyboard.press('Escape');
    await page.locator('#menu').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#menu').waitFor({ state: 'hidden' });
    await page.keyboard.press('KeyT');
    await page.waitForFunction(() => document.activeElement?.id === 'chatinput');
    expect(errors(phone)).toEqual([]);
  });
});
