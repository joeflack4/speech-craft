/** The game as a host runs it (docs/hosting.md), with made-up codes: friends with the invite code, and the owner. */
import { B } from '@speech-craft/shared';
import type { Browser, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REMOTE, TLS, Table, blockAt, grownUp, joined, launch, othersCount, position, startGame, startWire, type GameServer, type Seat } from './harness';

const INVITE = 'made-up-invite-code';
const OWNER = 'made-up-owner-code-for-tests';

let server: GameServer;
let browser: Browser;
let table: Table;

beforeAll(async () => {
  if (REMOTE) return;
  server = await startGame({ HOSTED: '1', INVITE_CODE: INVITE, OWNER_CODE: OWNER });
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

const type = async (page: Page, code: string) => {
  await page.fill('#entrycode', code);
  await page.press('#entrycode', 'Enter');
};
const hotbar = ({ page }: Seat) => page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('#hotbar .slot')).map((s) => s.ariaLabel).filter((title) => title && title !== 'Empty'));
const others = (seat: Seat, n: number) => expect.poll(() => othersCount(seat), { timeout: 30_000 }).toBe(n);

/** The remote one has no made-up codes, and can't be restarted. */
describe.skipIf(!!REMOTE)('a hosted game', () => {
  it('lets friends in by the code only, and they see each other and what they build', async () => {
    const ann = await table.open('Ann', server.url, async (page) => {
      await page.locator('#entrycode').waitFor();
      expect(await page.locator('#play').isVisible()).toBe(false);
      await type(page, 'some-other-code');
      await page.locator('#startproblem', { hasText: "isn't right" }).waitFor();
      expect(await page.locator('#play').isVisible()).toBe(false);
      await type(page, INVITE);
    });
    const ben = await table.open('Ben', server.url, (page) => type(page, INVITE));
    for (const seat of [ann, ben]) { await seat.page.click('#play'); await joined(seat); }
    await others(ann, 1);
    await others(ben, 1);
    const [x, y, z] = (await position(ann)).map(Math.floor);
    const spot = [x + 2, y + 5, z];
    await ann.page.evaluate(([a, b, c, block]) => (window as any).speechcraft.game.edit([a, b, c, block]), [...spot, B.planks]);
    await expect.poll(() => blockAt(ben, spot), { timeout: 30_000 }).toBe(B.planks);
  });

  it('Play with a name typed makes that world, which is its own, stays in the list, and can be deleted by its maker', async () => {
    const eve = await table.open('Eve', server.url, (page) => type(page, INVITE));
    const { page } = eve;
    const picked = () => page.locator('#worlds button.on b').textContent();
    const home = async () => { await Promise.all([page.waitForEvent('load'), page.evaluate(() => document.getElementById('home')!.click())]); await page.locator('#worlds button').first().waitFor(); };
    const land = () => page.evaluate(() => { const { world } = (window as any).speechcraft; return world.seed as number; });
    await page.click('#newworld');
    await page.fill('#newname', 'Eve land');
    // Not "Create": this is what sent people into the Starter world.
    await page.click('#play');
    await joined(eve);
    const [x, y, z] = (await position(eve)).map(Math.floor);
    const spot = [x + 2, y + 5, z];
    const seed = await land();
    await page.evaluate(([a, b, c, block]) => (window as any).speechcraft.game.edit([a, b, c, block]), [...spot, B.planks]);
    await expect.poll(() => blockAt(eve, spot)).toBe(B.planks);

    await home();
    expect(await picked()).toBe('Eve land');
    await page.locator('#worlds button', { hasText: 'Starter world' }).click();
    await page.click('#play');
    await joined(eve);
    expect(await land()).not.toBe(seed);
    expect(await blockAt(eve, spot)).not.toBe(B.planks);

    // Over a restart too, with what was built.
    await home();
    await server.restart();
    await page.reload();
    await page.locator('#worlds button', { hasText: 'Eve land' }).click();
    await page.click('#play');
    await joined(eve);
    expect(await land()).toBe(seed);
    await expect.poll(() => blockAt(eve, spot), { timeout: 30_000 }).toBe(B.planks);

    await home();
    await page.locator('#worldtools').getByRole('button', { name: 'Delete', exact: true }).click();
    await grownUp(page, '#worlddialog', 'Delete this world');
    await page.locator('#worlddialog').waitFor({ state: 'hidden' });
    expect(await page.locator('#worlds button', { hasText: 'Eve land' }).count()).toBe(0);
    await page.locator('#worldtools').getByRole('button', { name: 'Deleted worlds' }).waitFor();
  });

  it('keeps a survival world and a bag over a restart, and a cut wire is mended', async () => {
    const wire = await startWire(server.port, TLS);
    try {
      const cat = await table.open('Cat', wire.url, (page) => type(page, INVITE));
      const { page } = cat;
      // Cat runs this game, so may make a world.
      await page.click('#owneropen');
      await page.fill('#ownercode', OWNER);
      await Promise.all([page.waitForEvent('load'), page.press('#ownercode', 'Enter')]);
      await page.click('#newworld');
      await page.fill('#newname', 'Kept');
      await page.selectOption('#newmode', 'survival');
      await page.click('#newcreate');
      await page.locator('#worlds button', { hasText: 'Kept' }).waitFor();
      if (await page.locator('#start').isVisible()) await page.click('#play');
      await joined(cat);

      const [x, y, z] = (await position(cat)).map(Math.floor);
      // A flower underfoot, as the land may have by itself: it goes into the bag before the ground is reached.
      const mode = (to: string) => page.evaluate((m) => (window as any).speechcraft.game.send({ type: 'settings', patch: { mode: m } }), to);
      await mode('creative');
      await page.waitForFunction(() => (window as any).speechcraft.game.settings.mode === 'creative');
      await page.evaluate(([a, b, c, block]) => (window as any).speechcraft.game.edit([a, b, c, block]), [x, y, z, B.flower]);
      await mode('survival');
      await page.waitForFunction(() => (window as any).speechcraft.game.settings.mode === 'survival');
      // Digs the ground underfoot as a player does: in survival an edit alone is refused.
      await page.evaluate(() => { (window as any).speechcraft.player.pitch = -1.55; });
      const hole = [x, y - 1, z];
      expect(await blockAt(cat, hole)).not.toBe(0);
      await page.mouse.move(320, 200);
      await page.mouse.down();
      await expect.poll(() => blockAt(cat, hole), { timeout: 60_000 }).toBe(0);
      await page.mouse.up();
      await expect.poll(() => hotbar(cat), { timeout: 30_000 }).toContain('Dirt');
      // Seeds found in the grass come in a message of their own, right after the dirt. The answer to a later question
      // comes after both.
      await page.evaluate(() => (window as any).speechcraft.game.send({ type: 'settings', patch: { peaceful: false } }));
      await page.waitForFunction(() => (window as any).speechcraft.game.settings.peaceful === false);
      await page.evaluate(() => (window as any).speechcraft.game.send({ type: 'settings', patch: { peaceful: true } }));
      await page.waitForFunction(() => (window as any).speechcraft.game.settings.peaceful === true);
      const bag = await hotbar(cat);

      wire.cut();
      await page.waitForFunction(() => (window as any).speechcraft.connection !== 'in');
      await joined(cat);
      expect(await hotbar(cat)).toEqual(bag);

      await server.restart();
      await page.waitForFunction(() => (window as any).speechcraft?.connection !== 'in');
      await joined(cat);
      await expect.poll(() => hotbar(cat), { timeout: 30_000 }).toEqual(bag);
      expect(await blockAt(cat, hole)).toBe(0);
    } finally { wire.close(); }
  });

  it('fills the code in from a join link, and tells a wrong owner code from the right one', async () => {
    const lin = await table.open('Lin', `${server.url}/#code=${INVITE}`, async (page) => {
      await page.locator('#entrycode').waitFor();
      expect(await page.inputValue('#entrycode')).toBe(INVITE);
      await page.press('#entrycode', 'Enter');
    });
    const { page } = lin;
    await page.click('#owneropen');
    await page.fill('#ownercode', 'some-other-code');
    await page.press('#ownercode', 'Enter');
    await page.locator('#startproblem', { hasText: /\S/ }).waitFor();
    expect(await page.locator('#ownerform').isVisible()).toBe(true);

    // The switches of "For parents" belong to the computer that runs the game: a guest can read them and no more.
    await page.click('#ownercancel');
    await page.click('#parentsopen');
    await grownUp(page, '#forparents', 'Show the switches');
    for (const name of ['helper', 'voice', 'chat', 'friends']) expect(await page.locator(`#switch-${name}`).isDisabled(), name).toBe(true);
    expect(await page.evaluate(async () => (await fetch('/api/parents', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"chat":false}' })).status)).toBe(403);
  });

  it('lets somebody go who does nothing, and says why', async () => {
    const brief = await startGame({ HOSTED: '1', INVITE_CODE: INVITE, OWNER_CODE: OWNER, IDLE_MINUTES: '0.1' });
    try {
      const dan = await table.open('Dan', brief.url, (page) => type(page, INVITE));
      await dan.page.click('#play');
      await joined(dan);
      await dan.page.locator('#startproblem', { hasText: 'away for a while' }).waitFor({ timeout: 60_000 });
      expect(await dan.page.locator('#play').isVisible()).toBe(true);
    } finally { await brief.close(); }
  });
});
