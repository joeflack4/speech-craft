/** Two or three real pages playing on one server: what each player sees of the others. */
import { B } from '@speech-craft/shared';
import type { Browser } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REMOTE, Table, blockAt, joined, launch, othersCount, position, startGame, startWire, type GameServer, type Seat } from './harness';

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
// Before the pages close, so a failed test still has them for its screenshot.
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail' || task.result?.errors?.length) await table.keep(task.name);
  await table.clear();
});

/** A spot in the air a few steps from a player, so a block there is new. */
async function airNear(seat: Seat): Promise<number[]> {
  const [x, y, z] = (await position(seat)).map(Math.floor);
  for (let up = 3; up < 8; up++) if ((await blockAt(seat, [x + 2, y + up, z])) === B.air) return [x + 2, y + up, z];
  throw new Error('no free spot');
}

const place = ({ page }: Seat, at: number[], block: number) => page.evaluate(([x, y, z, b]) => (window as any).speechcraft.game.edit([x, y, z, b]), [...at, block]);
const sees = (seat: Seat, at: number[], block: number) => expect.poll(() => blockAt(seat, at), { timeout: 30_000 }).toBe(block);
const hasOthers = (seat: Seat, n: number) => expect.poll(() => othersCount(seat), { timeout: 30_000 }).toBe(n);

async function say({ page }: Seat, text: string): Promise<void> {
  await page.keyboard.press('KeyT');
  await page.fill('#chatinput', `/say ${text}`);
  await page.press('#chatinput', 'Enter');
}
const hears = ({ page }: Seat, line: string) => page.locator('#log', { hasText: line }).waitFor();

/** Flies up out of the way of hills and trees, then forward. */
async function walk({ page }: Seat): Promise<void> {
  const before = await position({ page } as Seat);
  await page.keyboard.press('KeyF');
  await page.keyboard.down('Space');
  await page.waitForFunction((y) => (window as any).speechcraft.player.pos[1] > y + 6, before[1]);
  await page.keyboard.up('Space');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(([x, z]) => {
    const [px, , pz] = (window as any).speechcraft.player.pos;
    return Math.hypot(px - x, pz - z) > 4;
  }, [before[0], before[2]]);
  await page.keyboard.up('KeyW');
}

describe('playing together', () => {
  it('a block one places, the other sees, and breaking it too', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    await hasOthers(ann, 1);
    const at = await airNear(ann);
    await place(ann, at, B.brick);
    await sees(ben, at, B.brick);
    await place(ben, at, B.air);
    await sees(ann, at, B.air);
  });

  it('chat reaches the other player', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    await say(ann, 'hello from the other side');
    await hears(ben, 'Ann: hello from the other side');
    await say(ben, 'hi Ann');
    await hears(ann, 'Ben: hi Ann');
  });

  it('a third joins late and sees everything', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    const first = await airNear(ann);
    await place(ann, first, B.brick);
    const second = [first[0], first[1], first[2] + 1];
    await place(ben, second, B.glass);
    await sees(ann, second, B.glass);
    const cat = await table.join('Cat', server.url);
    await sees(cat, first, B.brick);
    await sees(cat, second, B.glass);
    await hasOthers(cat, 2);
    await hasOthers(ann, 2);
    await place(ann, first, B.air);
    await place(ann, second, B.air);
    await sees(cat, second, B.air);
  });

  it('when one walks, the other sees them move', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    const drawn = () => ben.page.evaluate(() => (window as any).speechcraft.others.find((p: any) => p.name === 'Ann')?.pos as number[] | undefined);
    await hasOthers(ben, 1);
    const start = await position(ann);
    await walk(ann);
    const end = await position(ann);
    expect(Math.hypot(end[0] - start[0], end[2] - start[2])).toBeGreaterThan(3);
    await expect.poll(async () => {
      const at = await drawn();
      return at ? Math.hypot(at[0] - end[0], at[2] - end[2]) : Infinity;
    }, { timeout: 30_000 }).toBeLessThan(0.5);
  });

  it('another character picked in the menu is seen by the other at once', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    await hasOthers(ben, 1);
    const names = () => ben.page.evaluate(() => (window as any).speechcraft.others.map((p: any) => p.name));
    await ann.page.evaluate(() => { document.getElementById('menu')!.hidden = false; });
    await ann.page.click('#menucharacter');
    await ann.page.click('#charnew');
    await ann.page.fill('#charname', 'Wren');
    await ann.page.press('#charname', 'Enter');
    await expect.poll(names, { timeout: 15_000 }).toEqual(['Wren']);
    await ann.page.click('.character:first-child');
    await expect.poll(names, { timeout: 15_000 }).toEqual(['Ann']);
    await ann.page.click('#charclose');
    expect(await ann.page.evaluate(() => JSON.parse(localStorage.getItem('speech-craft-characters')!).list.length)).toBe(2);
  });

  it('the day goes on at its own pace on a page that draws slowly', async () => {
    const ann = await table.join('Ann', server.url);
    // A quarter of a second lost in every frame, for some seconds.
    const [day, real] = await ann.page.evaluate(() => new Promise<[number, number]>((done) => {
      const time = () => (window as any).speechcraft.game.dayTime as number;
      requestAnimationFrame((began) => {
        const from = time();
        const slow = (now: number) => {
          for (const until = performance.now() + 250; performance.now() < until;);
          if (now - began < 6000) requestAnimationFrame(slow);
          else done([(((time() - from + 1) % 1) * 600), (now - began) / 1000]);
        };
        requestAnimationFrame(slow);
      });
    }));
    expect(real).toBeGreaterThan(5);
    expect(Math.abs(day - real), `${day.toFixed(1)} s of the day in ${real.toFixed(1)} s`).toBeLessThan(1);
  });

  it('a page that draws slowly flies as fast, and counts a tap', async () => {
    const ann = await table.join('Ann', server.url);
    const { page } = ann;
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);
    // More than a tenth of a second lost in every frame from here on.
    await page.evaluate(() => {
      const times: number[] = ((window as any).keyTimes = []);
      for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => { if ((e as KeyboardEvent).code === 'KeyW') times.push(e.timeStamp); });
      const slow = () => {
        for (const until = performance.now() + 120; performance.now() < until;);
        requestAnimationFrame(slow);
      };
      requestAnimationFrame(slow);
    });

    await page.keyboard.press('Space');
    await page.waitForFunction(() => (window as any).speechcraft.player.jumps === 1);
    await page.waitForFunction(() => (window as any).speechcraft.player.onGround);

    // High over hills and trees, so that nothing is in the way.
    await page.keyboard.press('KeyF');
    await page.keyboard.down('Space');
    await page.waitForFunction((y) => (window as any).speechcraft.player.pos[1] > y + 12, (await position(ann))[1]);
    await page.keyboard.up('Space');
    await page.waitForTimeout(600);
    const from = await position(ann);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(600);
    const to = await position(ann);
    const held = await page.evaluate(() => ((window as any).keyTimes[1] - (window as any).keyTimes[0]) / 1000);
    const speed = Math.hypot(to[0] - from[0], to[2] - from[2]) / held;
    // Flying is 12 blocks a second.
    expect(speed, `${speed.toFixed(1)} blocks a second over ${held.toFixed(2)} s`).toBeGreaterThan(11);
    expect(speed).toBeLessThan(13);
  });

  // A server of its own, with room for one. A remote one can't be filled on purpose.
  it.skipIf(!!REMOTE)('a full server says so kindly', async () => {
    const small = await startGame({ MAX_PLAYERS: '1' });
    try {
      await table.join('Ann', small.url);
      const ben = await table.open('Ben', small.url);
      await ben.page.click('#play');
      await ben.page.locator('#startproblem', { hasText: 'The game is full just now. Try again in a little while!' }).waitFor();
      expect(await ben.page.locator('#start').isVisible()).toBe(true);
    } finally {
      await table.clear();
      await small.close();
    }
  });

  // The wire is in front of a server started here.
  it.skipIf(!!REMOTE)('a page whose connection is cut comes back in the same place', async () => {
    const wire = await startWire(server.port);
    try {
      const ann = await table.join('Ann', wire.url);
      const ben = await table.join('Ben', server.url);
      await walk(ann);
      const before = await position(ann);
      const id = await ann.page.evaluate(() => { (window as any).sameLoad = true; return (window as any).speechcraft.game.me.id; });
      wire.cut();
      await expect.poll(() => ann.page.evaluate(() => (window as any).speechcraft.connection), { timeout: 30_000 }).not.toBe('in');
      await joined(ann);
      const at = await airNear(ben);
      await place(ben, at, B.brick);
      await sees(ann, at, B.brick);
      expect(await ann.page.evaluate(() => [(window as any).sameLoad, (window as any).speechcraft.game.me.id])).toEqual([true, id]);
      const after = await position(ann);
      expect(Math.hypot(after[0] - before[0], after[2] - before[2])).toBeLessThan(1);
      await hasOthers(ben, 1);
      await place(ben, at, B.air);
    } finally { wire.close(); }
  });

  // Only a server started here can be restarted.
  it.skipIf(!!REMOTE)('after the server restarts, everyone comes back', async () => {
    const ann = await table.join('Ann', server.url);
    const ben = await table.join('Ben', server.url);
    const at = await airNear(ann);
    await place(ann, at, B.brick);
    await sees(ben, at, B.brick);
    await server.stop();
    // Both pages have to notice before they can be seen to come back.
    const state = (seat: Seat) => expect.poll(() => seat.page.evaluate(() => (window as any).speechcraft.connection), { timeout: 30_000 });
    await state(ann).not.toBe('in');
    await state(ben).not.toBe('in');
    await server.restart();
    await joined(ann);
    await joined(ben);
    await hasOthers(ann, 1);
    await hasOthers(ben, 1);
    await sees(ann, at, B.brick);
    await place(ben, at, B.air);
    await sees(ann, at, B.air);
  });
});

describe('the tutorial', () => {
  it('has its card clear of the compass', async () => {
    const ann = await table.open('Ann', server.url);
    await ann.page.click('#tutorialstart');
    await joined(ann);
    const compass = (await ann.page.locator('#compass').boundingBox())!;
    const card = (await ann.page.locator('#tutorial').boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(compass.y + compass.height);
  });
});
