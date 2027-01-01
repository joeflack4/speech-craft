// A quiet run: a game server of its own and a browser nobody sees. Keys, buttons and mouse movement are the browser's
// own input commands, so nothing outside that browser is touched.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
export const SIZE = { width: 1280, height: 720 };

const free = (port) => new Promise((resolve) => {
  const probe = net.createServer().once('error', () => resolve(false));
  probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
});
async function pickPort() {
  for (let port = 8490; port < 8500; port++) if (await free(port)) return port;
  return 0;
}

/** Only these of this computer's variables reach the server, so that no key and no .env file does. */
const KEPT = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LANG'];

/** `from`: the folder of the game to run, when not this one (playtest/frames.mjs runs an older commit's). */
export async function startServer(data, log, from = root, more = {}) {
  // Somebody else may take the port between the look and the start: then any free one.
  try { return await serve(data, log, await pickPort(), from, more); } catch (err) {
    if (!/stopped/.test(err.message)) throw err;
    return serve(data, log, 0, from, more);
  }
}

async function serve(data, log, port, from, more) {
  const bundle = path.join(from, 'packages', 'server', 'dist', 'server.cjs');
  if (!fs.existsSync(bundle)) throw new Error('No built game. Run "npm run build" first.');
  const env = Object.fromEntries(KEPT.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  const child = spawn(process.execPath, [bundle], {
    // The server reads .env from the folder it starts in, and the data folder has none.
    cwd: data,
    env: { ...env, PORT: String(port), HOST: '127.0.0.1', FRIENDS_HOST: '127.0.0.1', DATA_DIR: data, CLIENT_DIR: path.join(from, 'packages', 'client', 'dist'), EFFECTS_DECIDERS: 'rules', EFFECTS_REPLIES: 'templates', ...more },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = fs.createWriteStream(log);
  child.stdout.pipe(lines, { end: false });
  child.stderr.pipe(lines, { end: false });
  const url = await new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error(`The game server didn't start. See ${log}`)), 20000);
    let said = '';
    child.stdout.on('data', (chunk) => {
      const port = /server on http:\/\/localhost:(\d+)/.exec((said += chunk))?.[1];
      if (port) { clearTimeout(late); resolve(`http://127.0.0.1:${port}`); }
    });
    child.once('exit', () => { clearTimeout(late); reject(new Error(`The game server stopped. See ${log}`)); });
  });
  return { url, stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill(); }) };
}

/** The Chromium that Playwright has, else the Edge or Chrome of this computer. PLAYTEST_BROWSER names one. */
export async function startBrowser({ software }) {
  // Software drawing is what a computer with no graphics card does, such as the one in CI.
  const args = ['--mute-audio', '--enable-unsafe-swiftshader', ...(software ? ['--use-angle=swiftshader'] : [])];
  const wanted = process.env.PLAYTEST_BROWSER;
  let last;
  for (const channel of wanted ? [wanted] : ['chromium', 'msedge', 'chrome']) {
    try { return await chromium.launch({ headless: true, args, ...(channel === 'chromium' ? {} : { channel }) }); } catch (err) { last = err; }
  }
  throw new Error(`No browser to run in. Try "npx playwright-core install chromium". ${last?.message ?? ''}`);
}

/** A page of its own, as a player's own computer, with a video. */
export async function openPage(browser, url, out, { software }) {
  const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: out, size: SIZE } });
  // Looks less far, so that a slow computer keeps up.
  await context.addInitScript(([detail]) => {
    if (!localStorage.getItem('speech-craft-settings')) localStorage.setItem('speech-craft-settings', JSON.stringify({ renderDistance: detail === 'low' ? 3 : 5, distancePicked: true, detail }));
  }, [software ? 'low' : 'auto']);
  await context.addInitScript({ path: path.join(here, 'no-capture.js') });
  await context.addInitScript({ path: path.join(here, 'page-hooks.js') });
  const page = await context.newPage();
  // For testing/browser-coverage.mjs: which of the game's code runs.
  if (process.env.PLAYTEST_COVERAGE) await page.coverage.startJSCoverage({ resetOnNavigation: false });
  await page.goto(url);
  return { context, page };
}

/** How far from the middle the pointer may go before it is put back. */
const MARGIN = 200;

/** Mouse movement and Esc through the browser. The pointer rests in the middle, under the crosshair. */
export class BrowserInput {
  constructor(page) {
    this.page = page;
    this.middle = [SIZE.width / 2, SIZE.height / 2];
    this.at = [...this.middle];
  }

  /** After a click on a button, the pointer is there and not in the middle. */
  clicked() {
    this.at = [NaN, NaN];
    return this.recentre();
  }

  async recentre() {
    if (this.at[0] === this.middle[0] && this.at[1] === this.middle[1]) return;
    await this.page.evaluate(() => { window.__recentre = true; });
    this.at = [...this.middle];
    await this.page.mouse.move(...this.at);
  }

  /** Moves by (dx, dy) in all, in steps, like a hand. */
  async move(dx, dy) {
    const count = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 80));
    const done = [0, 0];
    for (let i = 1; i <= count; i++) {
      const step = [Math.round((dx * i) / count) - done[0], Math.round((dy * i) / count) - done[1]];
      if (step.some((v, k) => Math.abs(this.at[k] + v - this.middle[k]) > MARGIN)) await this.recentre();
      this.at = [this.at[0] + step[0], this.at[1] + step[1]];
      await this.page.mouse.move(...this.at);
      done[0] += step[0];
      done[1] += step[1];
    }
    await this.recentre();
    return done;
  }

  /** A Windows virtual key code, as the real input takes. Only Esc is used. */
  key(code) {
    if (code !== 27) throw new Error(`No browser key for ${code}`);
    return this.page.keyboard.press('Escape');
  }

  async close() {}
}
