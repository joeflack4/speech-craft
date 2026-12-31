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

  it('names no mouse or keys in a world, and has a button that leads back to the title screen', async () => {
    const phone = await table.open('Tess', server.url, undefined, PHONE);
    const { page } = phone;
    expect(await page.locator('#touchmenu').isVisible()).toBe(false);
    await page.tap('#play');
    await joined(phone);
    await page.waitForFunction(() => document.getElementById('log')!.textContent!.includes("I'm Pip"));
    const said = async () => [await page.locator('#hint').textContent(), await page.locator('#log').textContent(), await page.locator('#chatinput').getAttribute('placeholder')].join('\n');
    const MOUSE = /click|point somewhere|press|\bEsc\b|\bTab\b/i;
    expect(await said()).not.toMatch(MOUSE);
    // The words that stay when the first ones have gone.
    await page.locator('#hint', { hasText: 'mouse and a keyboard' }).waitFor({ timeout: 30_000 });
    expect(await said()).not.toMatch(MOUSE);
    const box = (await page.locator('#hint').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // Nothing lies over another in the top part of a narrow screen.
    const covered = await page.evaluate(() => {
      const seen = ['compass', 'minimap', 'touchmenu', 'hint'].map((id) => [id, document.getElementById(id)?.getBoundingClientRect()] as const).filter(([, r]) => r && r.width);
      return seen.flatMap(([a, r], i) => seen.slice(i + 1).filter(([, s]) => r!.left < s!.right && s!.left < r!.right && r!.top < s!.bottom && s!.top < r!.bottom).map(([b]) => `${a} and ${b}`));
    });
    expect(covered).toEqual([]);
    await page.tap('#touchmenu');
    await page.tap('#home');
    await page.locator('#worlds button').first().waitFor();
    expect(await page.locator('#start').isVisible()).toBe(true);
    expect(errors(phone)).toEqual([]);
  });

  it('shows a computer with a mouse no such button, and the words about the mouse as before', async () => {
    const desk = await table.join('Dee', server.url);
    expect(await desk.page.locator('#touchmenu').isVisible()).toBe(false);
    await desk.page.locator('#hint', { hasText: 'Point somewhere, press T' }).waitFor();
    expect(await desk.page.locator('#chatinput').getAttribute('placeholder')).toContain('Press T and ask Pip');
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

/** The character editor on windows of several sizes: Done must be there to press. */
describe('a narrow window', () => {
  for (const viewport of [{ width: 390, height: 740 }, { width: 760, height: 600 }, { width: 1280, height: 800 }]) {
    it(`lets a character be finished at ${viewport.width} by ${viewport.height}`, async () => {
      const seat = await table.open('Tess', server.url, undefined, { unnamed: true, options: { viewport } });
      const { page } = seat;
      await page.click('#character');
      await page.click('#charedit');
      await page.fill('#charname', 'Narrow');
      // A click fails when something else lies over the button.
      await page.click('#chardone', { timeout: 10_000 });
      await page.locator('#charclose').click({ timeout: 10_000 });
      await page.locator('#character', { hasText: 'Narrow' }).waitFor();
    });
  }
});

describe('a browser that cannot draw in 3D', () => {
  const NO_WEBGL = "const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); };";
  const APP = "Object.defineProperty(navigator, 'userAgent', { get: () => 'Speech Craft Electron/40' });";

  for (const [where, script, words] of [['a browser', '', 'hardware acceleration'], ['the desktop app', APP, 'graphics driver']]) {
    it(`says so on the title screen of ${where}, with what to try`, async () => {
      const context = await browser.newContext({ viewport: { width: 640, height: 400 } });
      try {
        await context.addInitScript({ content: NO_WEBGL + script });
        const page = await context.newPage();
        await page.goto(server.url);
        const says = page.locator('#cantdraw', { hasText: "can't draw the game" });
        await says.waitFor({ timeout: 15_000 });
        expect(await says.textContent()).toContain(words);
        // All of it on the screen, and nothing to press that would do nothing.
        const box = (await says.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(400);
        expect(await page.locator('#start button:visible').count()).toBe(0);
      } finally { await context.close(); }
    });
  }
});
