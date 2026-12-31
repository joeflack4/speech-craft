/**
 * Real pages of the game in a headless browser, on one server.
 * Nothing here may take the real mouse, keyboard, microphone or voice: see `STUBS`.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer as createTlsServer } from 'node:tls';
import { chromium, firefox, webkit, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';

const ROOT = resolve(import.meta.dirname, '..');
const ARTIFACTS = join(ROOT, 'e2e', 'artifacts');

/** Another game to test, such as the hosted one, and its invite code. Unset: each run starts its own server. */
export const REMOTE = process.env.E2E_URL?.replace(/\/+$/, '') ?? '';
const CODE = process.env.E2E_CODE ?? '';

const engine = process.env.E2E_BROWSER || 'chromium';
if (engine !== 'chromium' && engine !== 'firefox' && engine !== 'webkit') throw new Error(`E2E_BROWSER is chromium, firefox or webkit, not ${engine}`);
/** Which browser engine plays: E2E_BROWSER. */
export const ENGINE: 'chromium' | 'firefox' | 'webkit' = engine;
/** For what needs something only Chromium has (docs/testing.md). */
export const CHROMIUM = ENGINE === 'chromium';
/**
 * A hosted game marks its cookies Secure, and WebKit keeps none of those from plain http, not even from this computer.
 * So there its pages come over https, with a certificate made up for the run, as the real one comes over https.
 */
export const TLS = ENGINE === 'webkit';

/** Run in the page before any of its scripts. The first is shared with the play tests. */
const STUBS = [readFileSync(join(ROOT, 'playtest', 'lib', 'no-capture.js'), 'utf8'), `(() => {
  // Little to draw: a browser without a graphics card is slow.
  if (!localStorage.getItem('speech-craft-settings')) {
    localStorage.setItem('speech-craft-settings', JSON.stringify({ detail: 'low', renderDistance: 3, distancePicked: true, music: false, sounds: false, helperVoice: false }));
  }
  window.__stubbed = true;
})();`];

export interface GameServer {
  url: string;
  port: number;
  stop(): Promise<void>;
  /** Stops the server and starts it again on the same port with the same saves. */
  restart(): Promise<void>;
  close(): Promise<void>;
}

/** `prepare` may put a made-up world in the folder of the saves first. */
export async function startGame(env: Record<string, string> = {}, prepare?: (saves: string) => void): Promise<GameServer> {
  if (REMOTE) {
    const nothing = async () => {};
    return { url: REMOTE, port: 0, stop: nothing, restart: async () => { throw new Error('cannot restart a remote server'); }, close: nothing };
  }
  const data = mkdtempSync(join(tmpdir(), 'speech-craft-e2e-'));
  prepare?.(join(data, 'saves'));
  let child: ChildProcess | undefined;
  let port = 0;
  const run = () => new Promise<void>((done, fail) => {
    const clean = { ...process.env };
    // No test may reach a model.
    delete clean.TYPESAFE_API_KEY;
    delete clean.HF_TOKEN;
    child = spawn(process.execPath, ['--require', join(ROOT, 'e2e/stop.cjs'), join(ROOT, 'packages/server/dist/server.cjs')], {
      // Its own folder, so that no .env is read.
      cwd: data,
      // Nor may one reach the real online game: port 9 answers nobody.
      env: { ...clean, SPEECH_CRAFT_ONLINE_URL: 'http://127.0.0.1:9', ...env, AGENT: 'stub', HOST: '127.0.0.1', PORT: String(port), DATA_DIR: join(data, 'saves'), CLIENT_DIR: join(ROOT, 'packages/client/dist') },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let out = '';
    const read = (chunk: Buffer) => {
      out += chunk;
      const found = /http:\/\/localhost:(\d+)/.exec(out);
      if (found) { port = Number(found[1]); done(); }
    };
    child.stdout!.on('data', read);
    child.stderr!.on('data', read);
    child.on('exit', (code) => fail(new Error(`server ended (${code}): ${out}`)));
  });
  const stop = async () => {
    const running = child;
    if (!running || running.exitCode !== null || running.signalCode !== null) return;
    const ended = new Promise((done) => running.once('exit', done));
    // Asked, so that it saves first; ended if it does not.
    running.send('stop');
    const late = setTimeout(() => running.kill(), 10_000);
    await ended;
    clearTimeout(late);
  };
  await run();
  // The front stays over a restart, as the port behind it does.
  const front = TLS && env.HOSTED ? await startWire(port, true) : undefined;
  return {
    get url() { return front?.url ?? `http://localhost:${port}`; },
    get port() { return port; },
    stop,
    restart: async () => { await stop(); await run(); },
    close: async () => { front?.close(); await stop(); rmSync(data, { recursive: true, force: true }); },
  };
}

let made: { key: Buffer; cert: Buffer } | undefined;
function certificate(): { key: Buffer; cert: Buffer } {
  if (made) return made;
  const folder = mkdtempSync(join(tmpdir(), 'speech-craft-cert-'));
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  made = { key: readFileSync(key), cert: readFileSync(cert) };
  rmSync(folder, { recursive: true, force: true });
  return made;
}

/** A wire between one page and the server, which a test can cut. `secure`: the page's end of it is https. */
export async function startWire(to: number, secure = false): Promise<{ url: string; cut(): void; close(): void }> {
  const open = new Set<Socket>();
  const carry = (near: Socket) => {
    const far = connect(to, '127.0.0.1');
    for (const socket of [near, far]) {
      open.add(socket);
      socket.on('error', () => socket.destroy());
      socket.on('close', () => { open.delete(socket); near.destroy(); far.destroy(); });
    }
    near.pipe(far).pipe(near);
  };
  const server = secure ? createTlsServer(certificate(), carry) : createServer(carry);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const cut = () => { for (const socket of open) socket.destroy(); };
  return { url: `http${secure ? 's' : ''}://localhost:${(server.address() as { port: number }).port}`, cut, close: () => { cut(); server.close(); } };
}

export function launch(): Promise<Browser> {
  // Silent, and WebGL even without a graphics card.
  // On Linux it has no WebGL unless there is an X display to ask, though headless still: xvfb gives one (nightly.yml).
  if (ENGINE === 'firefox') return firefox.launch({ headless: true, firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true } });
  if (ENGINE === 'webkit') return webkit.launch({ headless: true });
  // This PC has Edge already; elsewhere it is the Chromium that `playwright-core install` fetched.
  const channel = process.env.E2E_BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined);
  return chromium.launch({ headless: true, channel, args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

export interface Seat { name: string; page: Page; context: BrowserContext; log: string[] }

/** One test's players, each with a browser profile of their own. */
export class Table {
  readonly seats: Seat[] = [];
  /** `scripts` run in each page after the stubs, such as a pretend microphone. */
  constructor(private readonly browser: Browser, private readonly scripts: string[] = []) {}

  /** Opens the title screen. `door` gets past what a hosted game asks first; `device` is another kind of computer. */
  async open(name: string, url: string, door?: (page: Page) => Promise<void>, device: { options?: BrowserContextOptions; script?: string; unnamed?: boolean } = {}): Promise<Seat> {
    const context = await this.browser.newContext({ viewport: { width: 640, height: 400 }, ...(TLS ? { ignoreHTTPSErrors: true } : {}), ...(process.env.E2E_VIDEO ? { recordVideo: { dir: join(process.env.E2E_VIDEO, name), size: { width: 640, height: 400 } } } : {}), ...device.options });
    for (const content of [...STUBS, ...this.scripts, ...(device.script ? [device.script] : [])]) await context.addInitScript({ content });
    const page = await context.newPage();
    const seat: Seat = { name, page, context, log: [] };
    this.seats.push(seat);
    page.on('console', (m) => seat.log.push(`${m.type()}: ${m.text()}`));
    page.on('pageerror', (e) => seat.log.push(`pageerror: ${e.stack ?? e.message}`));
    await page.goto(url);
    if (!(await page.evaluate(() => (window as any).__stubbed))) throw new Error('the stubs are not in place');
    if (REMOTE && CODE) {
      await page.locator('#entrycode, #worlds button').first().waitFor();
      if (await page.locator('#entrycode').isVisible()) {
        await page.fill('#entrycode', CODE);
        await page.press('#entrycode', 'Enter');
      }
    }
    await door?.(page);
    await page.locator('#worlds button').first().waitFor();
    if (device.unnamed) return seat;
    // The name of the character is the player's name.
    await page.click('#character');
    await page.click('#charedit');
    await page.fill('#charname', name);
    await page.click('#chardone');
    await page.click('#charclose');
    return seat;
  }

  /** Opens the game and presses Play. */
  async join(name: string, url: string): Promise<Seat> {
    const seat = await this.open(name, url);
    await seat.page.click('#play');
    await joined(seat);
    return seat;
  }

  /** A screenshot and what the page printed, for each player. */
  async keep(test: string): Promise<void> {
    mkdirSync(ARTIFACTS, { recursive: true });
    const base = test.replace(/[^a-z0-9]+/gi, '-').slice(0, 60);
    for (const { name, page, log } of this.seats) {
      writeFileSync(join(ARTIFACTS, `${base}-${name}.log`), log.join('\n'));
      // In the report too, so that a run on the build server says why without its files.
      const wrong = log.filter((line) => /^(pageerror|error):/.test(line));
      if (wrong.length) console.log(`${ENGINE}, ${test}, ${name}'s page said:\n${wrong.slice(0, 10).join('\n')}`);
      await page.screenshot({ path: join(ARTIFACTS, `${base}-${name}.png`), timeout: 15_000 }).catch(() => {});
    }
  }

  /**
   * Everybody goes home first: a page that is only closed can go without a goodbye, and the server then keeps its
   * player's place for half a minute, so that the next test's Ann would be "Ann 2".
   */
  async clear(): Promise<void> {
    await Promise.all(this.seats.splice(0).map(async ({ page, context }) => {
      const gone = page.waitForEvent('framenavigated', { timeout: 3000 }).catch(() => {});
      await page.evaluate(() => document.getElementById('home')?.click()).catch(() => {});
      await gone;
      await context.close();
    }));
  }
}

/**
 * Does `cut`, which breaks this player's line, and waits until they are back in the world. By what the log says, which
 * stays: the line may be away for half a second only, which a page that draws slowly can miss.
 */
export async function comesBack(seat: Seat, cut: () => unknown): Promise<void> {
  const times = () => seat.page.evaluate(() => (document.getElementById('log')!.textContent!.match(/Back in the world\./g) ?? []).length);
  const before = await times();
  await cut();
  await seat.page.waitForFunction((n) => (document.getElementById('log')!.textContent!.match(/Back in the world\./g) ?? []).length > n, before, { timeout: 30_000 });
  await joined(seat);
}

export const joined = async ({ page }: Seat): Promise<void> => {
  await page.waitForFunction(() => {
    const game = (window as any).speechcraft;
    return game?.connection === 'in' && !!game.world && !!game.player && document.getElementById('start')!.hidden;
  });
};

export const position = ({ page }: Seat): Promise<[number, number, number]> => page.evaluate(() => [...(window as any).speechcraft.player.pos] as [number, number, number]);
export const blockAt = ({ page }: Seat, at: number[]): Promise<number> => page.evaluate(([x, y, z]) => (window as any).speechcraft.world.getBlock(x, y, z), at);
/** How many other players this page draws. */
export const othersCount = ({ page }: Seat): Promise<number> => page.evaluate(() => (window as any).speechcraft.stats().others);

/** Answers the sum that keeps small children out, in the form with this button, and presses it. */
export async function grownUp(page: Page, scope: string, button: string): Promise<void> {
  const form = page.locator(`${scope} form.sum`, { hasText: button });
  const [a, b] = (await form.locator('label span').textContent())!.match(/\d+/g)!.map(Number);
  await form.locator('input').fill(String(a * b));
  await form.getByRole('button', { name: button, exact: true }).click();
}

/** Holds V, does what `meanwhile` waits for, and lets go. */
export async function holdToTalk(page: Page, meanwhile: () => Promise<unknown>): Promise<void> {
  await page.keyboard.down('KeyV');
  await page.locator('#listening').waitFor();
  await meanwhile();
  await page.keyboard.up('KeyV');
}

/** Unfolds a group of the menu. One that was left open stays so. */
export async function unfold(page: Page, group: string): Promise<void> {
  if (!(await page.locator(`#group-${group}`).evaluate((el) => (el as HTMLDetailsElement).open))) await page.click(`#group-${group} > summary`);
}
