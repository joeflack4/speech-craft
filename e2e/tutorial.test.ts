/** The tutorial from its button on the title screen to its last task, played with keys, the mouse, chat and the menu. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { B } from '@speech-craft/shared';
import type { Browser, Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error: plain JavaScript, shared with the play tests
import { SPAWN, lawn, writeWorld } from '../playtest/lib/world.mjs';
import { STEPS, TOTAL } from '../packages/client/src/tutorial-steps';
import { REMOTE, Table, joined, launch, startGame, type GameServer, type Seat } from './harness';

const [X, Y, Z] = (SPAWN as number[]).map(Math.floor);
/** A tree trunk to the west of the start, out of the way of what Pip builds. */
const TREE = [X - 7, Y, Z];

let server: GameServer;
let browser: Browser;
let table: Table;

beforeAll(async () => {
  if (REMOTE) return;
  // The world the tutorial makes for itself, made before it: level grass to walk and build on, and a tree.
  server = await startGame({}, (saves) => {
    const dir = join(saves, 'worlds', 'w-00000001');
    writeWorld(dir, { time: 0.4, blocks: [...lawn(9, 22, 5), [...TREE, B.log], [TREE[0], TREE[1] + 1, TREE[2], B.log]] });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'info.json'), JSON.stringify({ name: 'Tutorial world', created: 1, lastPlayed: 1 }));
  });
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

/** Turns the player to look at a place. */
const aim = (page: Page, at: number[]) => page.evaluate(([x, y, z]) => {
  const { player } = (window as any).speechcraft;
  const [dx, dy, dz] = [x - player.eye[0], y - player.eye[1], z - player.eye[2]];
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}, at);
/** The top of the ground this far north of the player, and to the side. */
async function ground(page: Page, ahead: number, side = 0): Promise<number[]> {
  const [x, , z] = await page.evaluate(() => (window as any).speechcraft.player.pos as number[]);
  return [Math.floor(x) + side + 0.5, Y - 0.02, Math.floor(z) - ahead + 0.5];
}
const block = (page: Page, at: number[]) => page.evaluate(([x, y, z]) => (window as any).speechcraft.world.getBlock(x, y, z), at.map(Math.floor));
const click = async (page: Page, button: 'left' | 'right' = 'left') => { await page.mouse.down({ button }); await page.mouse.up({ button }); };

/** Waits for the card to show this task, not yet done. Fails at once on a card that never comes. */
async function task(page: Page, id: string): Promise<void> {
  const at = STEPS.findIndex((s) => s.id === id);
  const part = page.locator('#tutorial small').first();
  await part.filter({ hasText: `(${at + 1} of ${TOTAL})` }).waitFor({ timeout: 30_000 });
  await page.locator('#tutorial b', { hasText: new RegExp(`^${STEPS[at].title.replace(/[?!]/g, '\\$&')}$`) }).waitFor({ timeout: 30_000 });
}
async function say(page: Page, words: string): Promise<void> {
  await page.keyboard.press('KeyT');
  await page.fill('#chatinput', words);
  await page.press('#chatinput', 'Enter');
}
/** Sets "Creative mode" in the menu, which P opens and "Back to the game" closes. */
async function creative(page: Page, on: boolean): Promise<void> {
  await page.keyboard.press('KeyP');
  await page.getByLabel('Creative mode').setChecked(on);
  await page.waitForFunction((mode) => (window as any).speechcraft.game.settings.mode === mode, on ? 'creative' : 'survival');
  await page.click('#resume');
}

describe.skipIf(!!REMOTE)('the tutorial', () => {
  it('goes from its first task to its last, and can be left and carried on', async () => {
    const seat: Seat = await table.open('Ann', server.url);
    const { page } = seat;
    expect(await page.textContent('#tutorialstart')).toBe('Tutorial');
    await page.click('#tutorialstart');
    await joined(seat);
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);

    await task(page, 'look');
    await page.mouse.click(320, 200);
    await page.waitForFunction(() => !!document.pointerLockElement);
    // Across half the window, back to the middle without the game counting that (as the play tests do), and across again.
    await page.mouse.move(620, 200, { steps: 6 });
    await page.evaluate(() => { (window as any).__recentre = true; });
    await page.mouse.move(320, 200);
    await page.mouse.move(620, 200, { steps: 6 });

    await task(page, 'walk');
    await page.evaluate(() => { const { player } = (window as any).speechcraft; player.yaw = 0; player.pitch = 0; });
    await page.keyboard.down('KeyW');
    await page.locator('#tutorial b', { hasText: '✓' }).waitFor({ timeout: 30_000 });
    await page.keyboard.up('KeyW');

    await task(page, 'jump');
    await page.keyboard.press('Space');

    await task(page, 'break');
    const hole = await ground(page, 2);
    await aim(page, hole);
    await click(page);
    await expect.poll(() => block(page, hole)).toBe(B.air);

    await task(page, 'place');
    const spot = await ground(page, 2, 1);
    await aim(page, spot);
    await click(page, 'right');

    await task(page, 'pick');
    await page.keyboard.press('Digit2');

    await task(page, 'fly');
    await page.keyboard.press('KeyF');
    await page.locator('#tutorial b', { hasText: '✓' }).waitFor();
    await page.keyboard.press('KeyF');

    await task(page, 'house');
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);
    await aim(page, await ground(page, 7));
    await say(page, 'build me a house here');

    // The end of the first part: left here, and carried on from the title screen.
    await page.getByRole('button', { name: 'Exit tutorial' }).click({ timeout: 30_000 });
    await page.locator('#tutorial').waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#tutorialstart', { hasText: `Continue tutorial (8 of ${TOTAL})` }).click();
    await joined(seat);
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);
    await page.mouse.click(320, 200);

    await task(page, 'bigger');
    await aim(page, await ground(page, 7));
    await say(page, 'make it bigger');
    await task(page, 'move');
    await aim(page, await ground(page, 6, 6));
    await say(page, 'move it over there');
    await task(page, 'pond');
    await say(page, 'add a pond next to it');
    await task(page, 'night');
    await say(page, 'make it night');
    await task(page, 'undo');
    await say(page, 'undo');

    await page.getByRole('button', { name: 'Continue tutorial' }).click({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Got it' }).click({ timeout: 30_000 });

    await task(page, 'survival');
    await creative(page, false);

    // Beside the tree, whatever was built meanwhile.
    await task(page, 'dig');
    await page.evaluate(([x, y, z]) => { const { player } = (window as any).speechcraft; player.pos = [x + 2.5, y, z + 0.5]; player.vel = [0, 0, 0]; }, TREE);
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);
    const dirt = [TREE[0] + 2.5, TREE[1] - 0.02, TREE[2] - 1.5];
    await aim(page, dirt);
    await page.mouse.down();
    await expect.poll(() => block(page, dirt), { timeout: 30_000 }).toBe(B.air);
    await page.mouse.up();

    await task(page, 'collect');
    const trunk = [TREE[0] + 0.5, TREE[1] + 1.5, TREE[2] + 0.5];
    await aim(page, trunk);
    await page.mouse.down();
    await expect.poll(() => block(page, trunk), { timeout: 30_000 }).toBe(B.air);
    await page.mouse.up();

    await task(page, 'bag');
    await page.keyboard.press('Tab');
    await page.locator('#tutorial b', { hasText: '✓' }).waitFor();
    await page.keyboard.press('Tab');

    await task(page, 'planks');
    await page.keyboard.press('Tab');
    await page.locator('#bag [data-recipe="survival:planks"]').click();
    await page.locator('#tutorial b', { hasText: '✓' }).waitFor();
    await page.keyboard.press('Tab');

    await task(page, 'creative');
    await creative(page, true);

    await page.locator('h2', { hasText: 'You finished the tutorial!' }).waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Start building' }).click();
    await page.locator('#tutorial').waitFor({ state: 'hidden' });
    await page.reload();
    await page.locator('#tutorialstart', { hasText: 'Tutorial ✓' }).waitFor();
  });
});
