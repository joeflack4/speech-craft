/**
 * Real pages of the game in a headless browser, on one server.
 * Nothing here may take the real mouse, keyboard, microphone or voice: see `STUBS`.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

const ROOT = resolve(import.meta.dirname, '..');
const ARTIFACTS = join(ROOT, 'e2e', 'artifacts');

/** Another game to test, such as the hosted one, and its invite code. Unset: each run starts its own server. */
export const REMOTE = process.env.E2E_URL?.replace(/\/+$/, '') ?? '';
const CODE = process.env.E2E_CODE ?? '';

/** Runs in the page before any of its scripts. */
const STUBS = `(() => {
  let locked = null;
  const changed = () => queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  Element.prototype.requestPointerLock = function () { locked = this; changed(); return Promise.resolve(); };
  Document.prototype.exitPointerLock = function () { if (locked) { locked = null; changed(); } };
  const speech = { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech });
  window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no microphone in tests'));
  // Little to draw: a browser without a graphics card is slow.
  if (!localStorage.getItem('speech-craft-settings')) {
    localStorage.setItem('speech-craft-settings', JSON.stringify({ detail: 'low', renderDistance: 3, distancePicked: true, music: false, sounds: false, helperVoice: false }));
  }
  window.__stubbed = true;
})();`;

export interface GameServer {
  url: string;
  port: number;
  stop(): Promise<void>;
  /** Stops the server and starts it again on the same port with the same saves. */
  restart(): Promise<void>;
  close(): Promise<void>;
}

export async function startGame(env: Record<string, string> = {}): Promise<GameServer> {
  if (REMOTE) {
    const nothing = async () => {};
    return { url: REMOTE, port: 0, stop: nothing, restart: async () => { throw new Error('cannot restart a remote server'); }, close: nothing };
  }
  const data = mkdtempSync(join(tmpdir(), 'speech-craft-e2e-'));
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
      env: { ...clean, ...env, AGENT: 'stub', HOST: '127.0.0.1', PORT: String(port), DATA_DIR: join(data, 'saves'), CLIENT_DIR: join(ROOT, 'packages/client/dist') },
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
  return {
    get url() { return `http://localhost:${port}`; },
    get port() { return port; },
    stop,
    restart: async () => { await stop(); await run(); },
    close: async () => { await stop(); rmSync(data, { recursive: true, force: true }); },
  };
}

/** A wire between one page and the server, which a test can cut. */
export async function startWire(to: number): Promise<{ url: string; cut(): void; close(): void }> {
  const open = new Set<Socket>();
  const server = createServer((near) => {
    const far = connect(to, '127.0.0.1');
    for (const socket of [near, far]) {
      open.add(socket);
      socket.on('error', () => socket.destroy());
      socket.on('close', () => { open.delete(socket); near.destroy(); far.destroy(); });
    }
    near.pipe(far).pipe(near);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const cut = () => { for (const socket of open) socket.destroy(); };
  return { url: `http://localhost:${(server.address() as { port: number }).port}`, cut, close: () => { cut(); server.close(); } };
}

export function launch(): Promise<Browser> {
  // This PC has Edge already; elsewhere it is the Chromium that `playwright-core install` fetched.
  const channel = process.env.E2E_BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined);
  return chromium.launch({ headless: true, channel, args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

export interface Seat { name: string; page: Page; context: BrowserContext; log: string[] }

/** One test's players, each with a browser profile of their own. */
export class Table {
  readonly seats: Seat[] = [];
  constructor(private readonly browser: Browser) {}

  /** Opens the title screen. */
  async open(name: string, url: string): Promise<Seat> {
    const context = await this.browser.newContext({ viewport: { width: 640, height: 400 } });
    await context.addInitScript(STUBS);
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
    await page.locator('#worlds button').first().waitFor();
    await page.fill('#startname', name);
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
      await page.screenshot({ path: join(ARTIFACTS, `${base}-${name}.png`), timeout: 15_000 }).catch(() => {});
    }
  }

  async clear(): Promise<void> {
    for (const seat of this.seats.splice(0)) await seat.context.close();
  }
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
