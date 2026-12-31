/** Things that are only drawn: what Pip has on, and the clouds. */
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REMOTE, Table, launch, startGame, unfold, type GameServer, type Seat } from './harness';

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

/** How much hangs on each place where Pip can wear or hold something, on both of its looks. */
const worn = ({ page }: Seat) => page.evaluate(() => {
  const { lantern, hands, friend } = (window as any).speechcraft.pip.parts;
  let person = 0;
  friend.person.root.traverse((o: any) => { if (o.isMesh && o.visible) person++; });
  return { lantern: lantern.children.length, lanternHand: hands[0].children.length, friendHand: friend.hands[1].children.length, person, armed: friend.armed as boolean };
});

describe('what is drawn', () => {
  it("Pip's things are put on, on both of its looks, and taken off again", async () => {
    const ann = await table.join('Ann', server.url);
    const { page } = ann;
    await page.keyboard.press('KeyP');
    await unfold(page, 'pip');
    const pick = (label: string, option: string) => page.getByLabel(label).selectOption({ label: option });
    const bare = await worn(ann);
    expect(bare.armed).toBe(false);

    await pick("Pip's sword", 'Iron sword');
    await expect.poll(() => worn(ann)).toMatchObject({ lanternHand: bare.lanternHand + 1, friendHand: bare.friendHand + 1, armed: true });
    await pick("Pip's tool", 'Iron pickaxe');
    await expect.poll(async () => (await worn(ann)).lantern).toBe(bare.lantern + 1);
    await pick("Pip's armor", 'Iron');
    // Three pieces for a helmet, four for a breastplate, two for leg guards and four for boots, round the lantern.
    await expect.poll(async () => (await worn(ann)).lantern).toBe(bare.lantern + 1 + 13);
    expect((await worn(ann)).person).toBeGreaterThan(bare.person);

    await pick("Pip's sword", 'Nothing');
    await pick("Pip's tool", 'Nothing');
    await pick("Pip's armor", 'Nothing');
    await expect.poll(() => worn(ann)).toEqual(bare);
  });

  it.skipIf(!!REMOTE)('the clouds: heaps with sky between them, a cover for rain, and no seam', async () => {
    const root = resolve(import.meta.dirname, '..');
    const { outputFiles } = await build({
      entryPoints: [join(root, 'packages/client/src/clouds.ts')], bundle: true, write: false, format: 'iife', globalName: 'clouds', platform: 'browser', tsconfig: join(root, 'tsconfig.base.json'), logLevel: 'silent',
    });
    const page = await browser.newPage();
    try {
      await page.addScriptTag({ content: outputFiles[0].text });
      const found = await page.evaluate(() => {
        const canvas = (window as any).clouds.cloudPicture().image as HTMLCanvasElement;
        const S = canvas.width;
        const data = canvas.getContext('2d')!.getImageData(0, 0, S, S).data;
        const at = (x: number, y: number, channel: number) => data[(y * S + x) * 4 + channel];
        const share = (channel: number) => { let n = 0; for (let i = 0; i < S * S; i++) if (data[i * 4 + channel] > 128) n++; return n / (S * S); };
        // How far apart two neighbouring columns or rows are, on average. The first and last are neighbours too, when
        // the picture is laid beside itself.
        const apart = (a: number, b: number) => { let sum = 0; for (let i = 0; i < S; i++) for (const c of [0, 1]) sum += Math.abs(at(a, i, c) - at(b, i, c)) + Math.abs(at(i, a, c) - at(i, b, c)); return sum / (S * 4); };
        let inside = 0;
        for (let i = 1; i < S; i++) inside = Math.max(inside, apart(i - 1, i));
        return { fair: share(0), rain: share(1), seam: apart(S - 1, 0), inside };
      });
      expect(found.fair).toBeGreaterThan(0.15);
      expect(found.fair).toBeLessThan(0.6);
      expect(found.rain).toBeGreaterThan(0.8);
      expect(found.seam).toBeLessThanOrEqual(found.inside);
    } finally { await page.close(); }
  });
});
