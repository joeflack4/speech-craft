/** The app's page on its own server, and the web version's page on a hosted one, in the same world. The codes are made up. */
import { B } from '@speech-craft/shared';
import type { Browser, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REMOTE, Table, blockAt, joined, launch, othersCount, position, startGame, startWire, type GameServer, type Seat } from './harness';

const INVITE = 'made-up-invite-code';

let web: GameServer;
let app: GameServer;
let wire: Awaited<ReturnType<typeof startWire>>;
let browser: Browser;
let table: Table;

beforeAll(async () => {
  if (REMOTE) return;
  web = await startGame({ HOSTED: '1', INVITE_CODE: INVITE });
  wire = await startWire(web.port);
  app = await startGame({ SPEECH_CRAFT_ONLINE_URL: wire.url });
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  wire?.close();
  await app?.close();
  await web?.close();
});
beforeEach(() => { table = new Table(browser); });
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail' || task.result?.errors?.length) await table.keep(task.name);
  await table.clear();
});

const others = (seat: Seat, n: number) => expect.poll(() => othersCount(seat), { timeout: 30_000 }).toBe(n);
const edit = ({ page }: Seat, at: number[], block: number) => page.evaluate(([a, b, c, d]) => (window as any).speechcraft.game.edit([a, b, c, d]), [...at, block]);
const onWeb = (name: string) => table.open(name, web.url, async (page: Page) => { await page.fill('#entrycode', INVITE); await page.press('#entrycode', 'Enter'); });
const say = async ({ page }: Seat, text: string) => {
  // Not by keys, which need the mouse to be captured.
  await page.fill('#chatinput', `/say ${text}`);
  await page.evaluate(() => (document.getElementById('chatform') as HTMLFormElement).requestSubmit());
};
const home = async ({ page }: Seat) => { await Promise.all([page.waitForEvent('load'), page.evaluate(() => document.getElementById('home')!.click())]); await page.locator('#worlds button').first().waitFor(); };

describe.skipIf(!!REMOTE)('the app and the web version', () => {
  it('play in the same world, through the title screen of each', async () => {
    const ann = await table.open('Ann', app.url);
    const { page } = ann;
    // Nothing online before it is asked for.
    expect(await page.locator('#onlineworlds button').count()).toBe(0);
    expect(await page.locator('#worldstitle').textContent()).toBe('Worlds on this computer');
    await page.click('#onlineopen');
    await page.fill('#onlinecode', 'some-other-code');
    await page.press('#onlinecode', 'Enter');
    await page.locator('#onlinesays', { hasText: "isn't right" }).waitFor();
    await page.fill('#onlinecode', INVITE);
    await page.press('#onlinecode', 'Enter');
    await page.locator('#onlineworlds button', { hasText: 'Starter world' }).waitFor();
    expect(await page.locator('#onlineworlds h4').allTextContents()).toEqual(['Ready-made worlds']);
    expect(await page.locator('#worlds button').allTextContents()).toHaveLength(1);

    // A new world, made online.
    await page.click('#newworld');
    await page.fill('#newname', 'Ann online');
    expect(await page.inputValue('#newplace')).toBe('here');
    await page.selectOption('#newplace', 'online');
    await page.click('#play');
    await joined(ann);

    const ben = await onWeb('Ben');
    // The web version's own title screen is as it was.
    expect(await ben.page.locator('#online').count()).toBe(0);
    expect(await ben.page.locator('#worldstitle').textContent()).toBe('Worlds');
    const row = ben.page.locator('#worlds button', { hasText: 'Ann online' });
    expect(await row.textContent()).toMatch(/1 playing now · by Ann/);
    await row.click();
    await ben.page.click('#play');
    await joined(ben);
    await others(ann, 1);
    await others(ben, 1);
    const at = (seat: Seat) => seat.page.evaluate(() => (window as any).speechcraft.world.seed as number);
    expect(await at(ann)).toBe(await at(ben));

    const [x, y, z] = (await position(ann)).map(Math.floor);
    for (const [seat, other, spot] of [[ann, ben, [x + 2, y + 5, z]], [ben, ann, [x - 2, y + 5, z]]] as const) {
      await edit(seat, [...spot], B.planks);
      await expect.poll(() => blockAt(other, [...spot]), { timeout: 30_000 }).toBe(B.planks);
      await say(seat, `hello from ${seat.name}`);
      await other.page.locator('#log', { hasText: `hello from ${seat.name}` }).waitFor();
    }
    expect(await page.locator('#visiting').textContent()).toMatch(/online world.*jf4\.dev\/speech-craft/);
    expect(await page.evaluate(() => ['invite', 'friends'].map((id) => document.getElementById(id)!.hidden))).toEqual([true, false]);
    expect(await page.locator('#friendnames').textContent()).toBe('Here now: you, Ben');

    // A cut line, then a restarted server: she comes back by herself, in the same place in the world.
    wire.cut();
    await page.waitForFunction(() => (window as any).speechcraft.connection !== 'in');
    await page.locator('#netsign', { hasText: 'coming back' }).waitFor();
    await joined(ann);
    await web.restart();
    await page.waitForFunction(() => (window as any).speechcraft.connection !== 'in');
    await joined(ann);
    await joined(ben);
    await others(ann, 1);
    expect(await blockAt(ann, [x + 2, y + 5, z])).toBe(B.planks);

    // The code is remembered, the world stays picked, and she can take it all back.
    await home(ann);
    const mine = page.locator('#onlineworlds button.on', { hasText: 'Ann online' });
    await mine.waitFor();
    expect(await page.locator('#worlds button.on').count()).toBe(0);
    // She left at once: a place that is kept would count for thirty seconds.
    await expect.poll(async () => { await page.click('#onlinerefresh'); return mine.textContent(); }, { timeout: 10_000, interval: 500 }).toMatch(/online1 playing now/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.cookie)).not.toMatch(/made-?up-?invite/i);
    await page.click('#onlineforget');
    await page.click('#onlineforget');
    await page.locator('#onlineopen').waitFor();
    expect(await page.locator('#onlineworlds button').count()).toBe(0);
    await page.locator('#worlds button.on').waitFor();
    await page.click('#play');
    await joined(ann);
    await others(ann, 0);
    await others(ben, 0);
  });

  it('says so when the online game is away, and the worlds here still open; and is gone with the friends switch', async () => {
    await fetch(`${app.url}/api/online/code`, { method: 'DELETE' });
    const ann = await table.open('Ann', app.url);
    const { page } = ann;
    await page.click('#onlineopen');
    await page.fill('#onlinecode', INVITE);
    await page.press('#onlinecode', 'Enter');
    const online = page.locator('#onlineworlds button', { hasText: 'Starter world' });
    await online.click();
    await web.stop();
    await page.click('#play');
    await page.locator('#startproblem', { hasText: "can't be reached" }).waitFor();
    expect(await page.locator('#start').isVisible()).toBe(true);
    await page.locator('#worlds button').first().click();
    await page.click('#play');
    await joined(ann);
    await fetch(`${app.url}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"friends":false}' });
    await home(ann);
    await expect.poll(() => page.locator('#online').isVisible()).toBe(false);
  });
});
