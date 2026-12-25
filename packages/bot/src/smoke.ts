/**
 * Two players against a running server: they join, build, see each other's block and put the world back.
 *   SMOKE_URL=https://… INVITE_CODE=… npm run smoke        (or: npm run smoke -- https://…)
 * The code is only ever read from the environment, and never printed.
 */
import { pathToFileURL } from 'node:url';
import { B, type Vec3 } from '@speech-craft/shared';
import { Bot, addressOf, enterCode, type BotOptions } from './bot';

const TIMEOUT = 30_000;

/** A server that was asleep takes a little while to answer. */
async function awake(address: string, limitMs: number): Promise<void> {
  const until = Date.now() + limitMs;
  for (;;) {
    let why: string;
    try {
      const res = await fetch(`${address}/api/health`, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) return;
      why = `it answered ${res.status}`;
    } catch (err) {
      why = (err as Error).message;
    }
    if (Date.now() > until) throw new Error(`${address} did not answer: ${why}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** Joins the first world where blocks are free to place. */
async function joinCreative(address: string, cookie: string, options: BotOptions): Promise<Bot> {
  const res = await fetch(`${address}/api/worlds`, { headers: { Cookie: cookie } });
  if (!res.ok) throw new Error(`the list of worlds was refused (${res.status}). Is INVITE_CODE set?`);
  const worlds = (await res.json()) as { id: string }[];
  for (const { id } of worlds) {
    const bot = await Bot.join(address, { ...options, world: id });
    if (bot.welcome.settings.mode === 'creative') return bot;
    await bot.leave();
  }
  throw new Error('there is no creative world to build in');
}

export async function smoke(where: number | string, code?: string, log: (line: string) => void = () => {}): Promise<void> {
  const address = addressOf(where);
  await awake(address, 90_000);
  log('the server answers');
  const cookie = code ? await enterCode(address, code) : '';
  const options: BotOptions = { headers: cookie ? { Cookie: cookie } : {}, timeout: TIMEOUT };
  const bots: Bot[] = [];
  const built: { at: Vec3; before: number }[] = [];
  try {
    bots.push(await joinCreative(address, cookie, { ...options, name: 'Smoke one' }));
    bots.push(await Bot.join(address, { ...options, name: 'Smoke two', world: bots[0].welcome.world }));
    const [one, two] = bots;
    log('two players joined');

    // Up in the air, where nothing of anyone's is likely to be.
    const [x, y, z] = one.welcome.spawn.map(Math.floor);
    for (const bot of bots) bot.moveTo([x + 0.5, y + 6, z + 0.5]);
    const free: Vec3[] = [];
    for (let dy = 7; dy <= 11 && free.length < 2; dy++) {
      for (let dx = -2; dx <= 2 && free.length < 2; dx++) if (one.world.getBlock(x + dx, y + dy, z) === B.air) free.push([x + dx, y + dy, z]);
    }
    if (free.length < 2) throw new Error('there is no empty spot above the spawn to build in');

    for (const [i, bot] of bots.entries()) {
      const at = free[i];
      const other = bots[1 - i];
      built.push({ at, before: B.air });
      bot.place(...at, B.glass);
      await other.next('edits', (m) => m.edits.some((e) => e[0] === at[0] && e[1] === at[1] && e[2] === at[2] && e[3] === B.glass));
    }
    log('each sees the block the other placed');

    one.chat('smoke test, back in a moment');
    await two.next('chat', (m) => m.role === 'user');
  } finally {
    // Whatever happened, take away what was put there.
    const [one, two] = bots;
    if (one && built.length) {
      for (const { at, before } of built) one.edit(...at, before);
      await one.barrier();
      if (two) {
        await two.barrier();
        const left = built.filter(({ at, before }) => two.world.getBlock(...at) !== before);
        for (const bot of bots) await bot.leave();
        if (left.length) throw new Error(`could not put the world back: ${left.length} block(s) are still there`);
        log('the world is as it was');
      }
    }
    for (const bot of bots) await bot.leave();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const address = process.argv[2] || process.env.SMOKE_URL;
  if (!address) {
    console.error('Give the address: SMOKE_URL=https://… npm run smoke');
    process.exit(2);
  }
  smoke(address, process.env.INVITE_CODE, (line) => console.log(`smoke: ${line}`)).then(
    () => { console.log('smoke: passed'); process.exit(0); },
    (err) => { console.error(`smoke: FAILED: ${(err as Error).message}`); process.exit(1); },
  );
}
