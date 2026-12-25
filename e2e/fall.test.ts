/** A player falls when somebody else breaks the block under them, and both pages show it. */
import { B } from '@speech-craft/shared';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Table, blockAt, launch, othersCount, position, startGame, type GameServer, type Seat } from './harness';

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

const place = ({ page }: Seat, at: number[], block: number) => page.evaluate(([x, y, z, b]) => (window as any).speechcraft.game.edit([x, y, z, b]), [...at, block]);
const put = ({ page }: Seat, pos: number[]) => page.evaluate((p) => { const { player } = (window as any).speechcraft; player.pos = p; player.vel = [0, 0, 0]; }, pos);
const seenHeight = ({ page }: Seat, name: string): Promise<number> => page.evaluate((n) => (window as any).speechcraft.others.find((o: any) => o.name === n)?.pos[1], name);
const height = async (seat: Seat) => (await position(seat))[1];
const soon = { timeout: 30_000 };

/** Ann and Ben, and a lone block in the air within Ben's reach, with `top` the height of its upper face. */
async function ledge() {
  const ann = await table.join('Ann', server.url);
  const ben = await table.join('Ben', server.url);
  await expect.poll(() => othersCount(ben), soon).toBe(1);
  const [x, y, z] = (await position(ben)).map(Math.floor);
  const at = [x + 2, y + 5, z];
  expect(await blockAt(ben, at)).toBe(B.air);
  await place(ben, at, B.brick);
  await expect.poll(() => blockAt(ann, at), soon).toBe(B.brick);
  return { ann, ben, at, top: at[1] + 1, above: [at[0] + 0.5, at[1] + 1, at[2] + 0.5] };
}

/** Ann is standing on the block, and Ben sees it. Ben breaks it. Both must see Ann fall. */
async function breakUnder({ ann, ben, at, top }: Awaited<ReturnType<typeof ledge>>) {
  await expect.poll(() => seenHeight(ben, 'Ann'), soon).toBeCloseTo(top, 1);
  await place(ben, at, B.air);
  await expect.poll(() => height(ann), soon).toBeLessThan(top - 2);
  await expect.poll(() => seenHeight(ben, 'Ann'), soon).toBeLessThan(top - 2);
}

describe('the ground goes from under somebody', () => {
  it('who is standing still', async () => {
    const scene = await ledge();
    await put(scene.ann, scene.above);
    await breakUnder(scene);
  });

  it('who flew there and came down on it', async () => {
    const scene = await ledge();
    const { page } = scene.ann;
    await page.keyboard.press('KeyF');
    await put(scene.ann, [scene.above[0], scene.top + 1, scene.above[2]]);
    await page.keyboard.down('ShiftLeft');
    await expect.poll(() => height(scene.ann), soon).toBeCloseTo(scene.top, 2);
    await page.keyboard.up('ShiftLeft');
    await breakUnder(scene);
  });

  it('whose game is not in front, so it draws no frames', async () => {
    const scene = await ledge();
    await put(scene.ann, scene.above);
    await expect.poll(() => seenHeight(scene.ben, 'Ann'), soon).toBeCloseTo(scene.top, 1);
    // What a browser does with a tab behind another, or a window that is covered or minimised.
    await scene.ann.page.evaluate(() => { window.requestAnimationFrame = () => 0; });
    await scene.ann.page.waitForTimeout(1500);
    await breakUnder(scene);
  });
});
