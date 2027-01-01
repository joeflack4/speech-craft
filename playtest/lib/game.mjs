// Starts the game for a play test, quiet or real, and offers the things a player can do.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserInput, openPage, startBrowser, startServer } from './quiet.mjs';
import { openDesktop } from './real.mjs';
import { writeWorld } from './world.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Radians the view turns for each pixel of mouse movement, at the default sensitivity. */
const TURN = 0.0023;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ESC = 27;

/** Set by the runner: { real, software, world, oldCapture }. */
export const run = { real: false, software: false, world: undefined, oldCapture: false };
/** Every game started and not yet finished, so that the runner can close what a failed scenario left. */
export const open = new Set();

/**
 * Options:
 *   name        names the folder under playtest/out that gets the video, pictures and result
 *   world       what to make the saved world of (lib/world.mjs); without it the game makes a new one
 *   window      for a real run: { x, y, width, height } of the window, in the screen's own units
 *   fullscreen  for a real run: full screen on the screen that window is on
 */
export async function startGame({ name, world, window, fullscreen = false, env, query = '' } = {}) {
  const out = path.join(root, 'playtest', 'out', name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // A folder of its own: no clash with a game that is being played.
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-craft-playtest-'));
  const saved = run.real ? path.join(data, 'world') : data;
  if (run.world) fs.cpSync(run.world, saved, { recursive: true });
  else if (world) writeWorld(saved, world);

  let parts;
  if (run.real) {
    parts = await openDesktop(data, out, { window, fullscreen, oldCapture: run.oldCapture });
    parts.window = fullscreen ? 'full screen' : window;
  } else {
    // `env` adds to the server's variables, and `query` to the address the page opens.
    const server = await startServer(data, path.join(out, 'server.log'), undefined, env);
    const browser = await startBrowser(run);
    const { context, page } = await openPage(browser, server.url + query, out, run);
    parts = { server, browser, context, page, input: new BrowserInput(page) };
  }
  return new Game({ ...parts, out, data });
}

export class Game {
  constructor(parts) {
    Object.assign(this, parts);
    this.checks = [];
    this.pictures = 0;
    this.started = Date.now();
    this.strip = '';
    this.page.on('pageerror', (err) => this.checks.push({ when: 'No errors in the page', ok: false, lines: [`BAD page error: ${err.message}`] }));
    this.page.setDefaultTimeout(20000);
    open.add(this);
  }

  /** Another player on the same server, with a browser of their own. Quiet runs only. */
  async join(name) {
    const out = path.join(this.out, name.toLowerCase());
    fs.mkdirSync(out, { recursive: true });
    const { context, page } = await openPage(this.browser, this.server.url, out, run);
    return new Game({ context, page, input: new BrowserInput(page), out, data: this.data, name });
  }

  /** Text shown at the top of the window, and so in the video. */
  say(text) {
    console.log(`  ${this.name ? `[${this.name}] ` : ''}${text.replace(/\n/g, ' | ')}`);
    this.strip = text;
    return this.caption(text);
  }

  caption(text) {
    return this.page.evaluate((t) => {
      let strip = document.getElementById('playtest');
      if (!strip) {
        strip = document.createElement('div');
        strip.id = 'playtest';
        strip.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;padding:6px 14px;background:rgba(20,16,40,.82);color:#fff;font:600 17px/1.35 system-ui,sans-serif;white-space:pre-wrap;pointer-events:none';
        document.body.append(strip);
      }
      strip.textContent = t;
    }, text).catch(() => {});
  }

  /** On the title screen: gives the character another name, which is the player's name. */
  async rename(name) {
    await this.page.click('#character');
    await this.page.click('#charedit');
    await this.page.fill('#charname', name);
    await this.page.click('#chardone');
    await this.page.click('#charclose');
  }

  /** Presses Play and waits for the land around the player. */
  async enter(button = '#play') {
    await this.page.click(button);
    await this.page.waitForFunction(() => {
      const c = window.speechcraft;
      return c?.player && c.stats().chunks > 0 && c.stats().pending === 0;
    }, null, { timeout: 45000 });
    await this.waitFor(() => window.speechcraft.player.onGround || window.speechcraft.player.flying);
    await this.input.clicked?.();
    // A reload took the strip away.
    if (this.strip) await this.caption(this.strip);
  }

  /** Waits until `fn` is true in the page. */
  async waitFor(fn, arg, timeout = 20000) {
    try {
      const found = await this.page.waitForFunction(fn, arg, { timeout, polling: 100 });
      return await found.jsonValue();
    } catch (err) {
      // What was waited for, to explain a failure on a computer nobody can look at.
      err.message += `\n  Waited for: ${String(fn).replace(/\s+/g, ' ').slice(0, 300)}${arg === undefined ? '' : ` with ${JSON.stringify(arg)}`.slice(0, 200)}`;
      throw err;
    }
  }

  /** What is on the screen and where the player is, for the report of a failure. */
  seen() {
    return this.page.evaluate(() => {
      const c = window.speechcraft;
      const shown = (id) => { const e = document.getElementById(id); return !!e && !e.hidden; };
      return {
        pos: c?.player?.pos.map((v) => Math.round(v * 100) / 100), fps: c?.stats().fps, mouse: !!document.pointerLockElement,
        title: shown('start'), menu: shown('menu'), panel: shown('panel') ? document.getElementById('panel').textContent.slice(0, 80) : false,
        typing: document.activeElement?.tagName === 'INPUT', hint: document.getElementById('hint')?.textContent, map: window.speechcraftMap?.() ?? null,
        hotbar: [...document.querySelectorAll('#hotbar .slot')].map((s, i) => `${s.classList.contains('selected') ? '*' : ''}${s.ariaLabel}`).join(', '),
      };
    }).catch((err) => `not to be seen: ${err.message.split('\n')[0]}`);
  }

  /** Records a check. */
  async expect(what, ok, detail = '') {
    this.checks.push({ when: what, ok, lines: [`${ok ? 'OK ' : 'BAD'} ${what}${detail ? `: ${detail}` : ''}`] });
    await this.say(`${ok ? 'OK ' : 'BAD'} ${what}${detail ? `: ${detail}` : ''}`);
  }

  /** Waits for something that the rest of the scenario depends on, and records it. Ends the scenario if it never comes. */
  async need(what, fn, arg, timeout = 20000) {
    let value;
    try { value = await this.waitFor(fn, arg, timeout); } catch (err) {
      await this.expect(what, false, err.name === 'TimeoutError' ? `not after ${timeout / 1000} s` : err.message);
      await this.picture(what);
      throw new Error(`Gave up at: ${what}`);
    }
    await this.expect(what, true);
    return value;
  }

  state() {
    return this.page.evaluate(() => {
      const p = window.speechcraft.player;
      return { pos: [...p.pos], eye: p.eye, yaw: p.yaw, pitch: p.pitch, flying: p.flying, captured: !!document.pointerLockElement, sent: { ...window.__play.sent } };
    });
  }

  /** Moves the mouse and reports what the view did, in pixels of mouse movement. */
  async look(dx, dy) {
    const before = await this.state();
    const [sx, sy] = await this.input.move(dx, dy);
    await sleep(120);
    const after = await this.state();
    return {
      sent: [sx, sy],
      turned: [Math.round((before.yaw - after.yaw) / TURN), Math.round((before.pitch - after.pitch) / TURN)],
      captured: after.captured,
    };
  }

  /** Turns the view with the mouse until it points at a place in the world. */
  async aim([x, y, z]) {
    for (let i = 0; i < 6; i++) {
      const { eye, yaw, pitch } = await this.state();
      const [dx, dy, dz] = [x - eye[0], y - eye[1], z - eye[2]];
      const turn = Math.atan2(Math.sin(yaw - Math.atan2(-dx, -dz)), Math.cos(yaw - Math.atan2(-dx, -dz)));
      const tip = pitch - Math.atan2(dy, Math.hypot(dx, dz));
      if (Math.abs(turn) < 0.015 && Math.abs(tip) < 0.015) return;
      await this.input.move(Math.round(turn / TURN), Math.round(tip / TURN));
      await sleep(60);
    }
  }

  /**
   * Walks toward (x, z) until that close, jumping if something is in the way. `done`, a function run in the page, may
   * end the walk sooner.
   */
  async walkTo([x, z], { near = 0.4, timeout = 20000, done } = {}) {
    const until = Date.now() + timeout;
    let last = null;
    let held = false;
    let stuck = 0;
    try {
      while (Date.now() < until) {
        const { pos, eye, yaw } = await this.state();
        const far = Math.hypot(x - pos[0], z - pos[2]);
        if (far <= near || (done && await this.page.evaluate(done))) return true;
        const want = Math.atan2(-(x - pos[0]), -(z - pos[2]));
        if (Math.abs(Math.atan2(Math.sin(yaw - want), Math.cos(yaw - want))) > 0.08) {
          if (held) { await this.page.keyboard.up('KeyW'); held = false; }
          await this.aim([x, eye[1], z]);
        }
        if (!held) { await this.page.keyboard.down('KeyW'); held = true; }
        stuck = last && Math.hypot(pos[0] - last[0], pos[2] - last[2]) < 0.05 ? stuck + 1 : 0;
        if (stuck > 4) { await this.page.keyboard.press('Space', { delay: 100 }); stuck = 0; }
        last = pos;
        // A short step near the end, so as not to overshoot.
        await sleep(far < 1.5 ? 40 : 150);
        if (far < 1.5) { await this.page.keyboard.up('KeyW'); held = false; }
      }
      return false;
    } finally {
      if (held) await this.page.keyboard.up('KeyW');
    }
  }

  /** Brings the view back near level, so that looking up or down has room. */
  async level() {
    for (let i = 0; i < 3; i++) {
      const { pitch } = await this.state();
      if (Math.abs(pitch) < 0.15) return;
      await this.input.move(0, Math.round(pitch / TURN));
      await sleep(120);
    }
  }

  /**
   * A mouse movement in each of the four directions must turn the view by about that much, and must not turn it the
   * other way. In a real run this is the check of the mouse capture.
   */
  async checkLook(when) {
    await this.level();
    const moves = [['right', 600, 0], ['left', -600, 0], ['down', 0, 240], ['up', 0, -240]];
    const lines = [];
    let ok = true;
    for (const [dir, dx, dy] of moves) {
      const r = await this.look(dx, dy);
      const along = dx ? r.turned[0] / r.sent[0] : r.turned[1] / r.sent[1];
      const across = Math.abs(dx ? r.turned[1] : r.turned[0]);
      // The plain capture adds the pointer speed setting of Windows, so the view may turn somewhat more.
      const good = r.captured && along > 0.75 && along < 1.45 && across < 60;
      ok &&= good;
      lines.push(`${good ? 'OK ' : 'BAD'} ${dir.padEnd(5)} mouse ${String(dx || dy).padStart(5)} px, view turned ${String(dx ? r.turned[0] : r.turned[1]).padStart(5)} px` + (across >= 60 ? `, and ${across} px the other way` : '') + (r.captured ? '' : ', mouse not captured'));
      await this.say(`${when}\n${lines.join('\n')}`);
    }
    this.checks.push({ when, ok, lines });
    await this.picture(when);
    return ok;
  }

  /** Holds a key for a while, for example KeyW to walk. */
  async hold(code, ms) {
    await this.page.keyboard.down(code);
    await sleep(ms);
    await this.page.keyboard.up(code);
  }

  press(code) { return this.page.keyboard.press(code); }
  esc() { return this.input.key(ESC); }

  /** 'creative' or 'survival'. */
  mode() { return this.page.evaluate(() => window.speechcraft.game.settings.mode); }

  /** How many messages that change something the game has sent to the server (not where the player stands). */
  async acted() {
    const { sent } = await this.state();
    return Object.entries(sent).filter(([type]) => type !== 'state').reduce((n, [, count]) => n + count, 0);
  }

  /** A mouse button in the game: left breaks or hits, right places or uses. */
  async button(button = 'left', ms = 60) {
    await this.page.mouse.down({ button });
    await sleep(ms);
    await this.page.mouse.up({ button });
    await sleep(120);
  }

  /** How many messages have come, to wait for ones after this. */
  heard() { return this.page.evaluate(() => window.__play.got.length); }

  /** Types in the chat box and sends it. */
  async type(text) {
    await this.press('KeyT');
    await this.page.waitForFunction(() => document.activeElement?.id === 'chatinput');
    await this.page.keyboard.type(text);
    await this.press('Enter');
    await this.waitFor(() => document.activeElement?.id !== 'chatinput');
  }

  /** Asks Pip, and waits for the answer: { reply, results }. */
  async ask(text) {
    await this.say(`Asking Pip: "${text}"`);
    const from = await this.heard();
    await this.type(text);
    return this.waitFor((from) => window.__play.got.slice(from).find((m) => m.type === 'agent_event' && m.stage === 'result'), from);
  }

  async openMenu() {
    await this.press('KeyP');
    await this.page.waitForSelector('#menu:not([hidden])');
  }

  async closeMenu() {
    await this.page.click('#resume');
    await this.page.waitForSelector('#menu', { state: 'hidden' });
    await this.waitFor(() => !!document.pointerLockElement);
  }

  /** Presses a button of the menu, opening the folded part that holds it. */
  async menuButton(name) {
    // Not by role: what is folded away has none until it is opened.
    const button = this.page.locator('#menu button', { hasText: new RegExp(`^${name}$`) });
    await this.unfold(button);
    await button.click();
  }

  /** Opens every folded part around an element, by clicking its heading as a player would. */
  async unfold(locator) {
    const folded = () => locator.evaluate((el) => {
      const shut = [];
      for (let d = el.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) shut.unshift(d);
      shut[0]?.querySelector(':scope > summary').setAttribute('data-playtest-open', '');
      return shut.length > 0;
    });
    while (await folded()) {
      const summary = this.page.locator('[data-playtest-open]');
      await summary.click();
      await summary.evaluate((el) => el.removeAttribute('data-playtest-open'));
    }
  }

  async picture(label) {
    const file = path.join(this.out, `${String(++this.pictures).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}.png`);
    await this.page.screenshot({ path: file }).catch(() => {});
    return file;
  }

  /** Stops the game, keeps the video, and writes the result. */
  async finish() {
    if (!open.delete(this)) return this.result;
    await sleep(600);
    if (process.env.PLAYTEST_COVERAGE && !run.real) {
      const ran = await this.page.coverage.stopJSCoverage();
      fs.mkdirSync(process.env.PLAYTEST_COVERAGE, { recursive: true });
      fs.writeFileSync(path.join(process.env.PLAYTEST_COVERAGE, `${path.relative(path.join(root, 'playtest', 'out'), this.out).replace(/[\\/]/g, '-')}.json`), JSON.stringify(ran.map(({ url, functions }) => ({ url, functions }))));
    }
    const video = this.page.video();
    await this.input.close();
    if (this.app) await Promise.race([this.app.close(), sleep(6000)]);
    else await this.context.close();
    let videoFile = null;
    try { videoFile = await Promise.race([video?.path(), sleep(4000).then(() => null)]); } catch { /* no video */ }
    if (videoFile && fs.existsSync(videoFile)) { fs.renameSync(videoFile, path.join(this.out, 'video.webm')); videoFile = path.join(this.out, 'video.webm'); }
    await this.browser?.close();
    await this.server?.stop();
    const passed = this.checks.every((c) => c.ok);
    const seconds = Math.round((Date.now() - this.started) / 1000);
    fs.writeFileSync(path.join(this.out, 'result.json'), JSON.stringify({ passed, seconds, quiet: !run.real, oldCapture: run.oldCapture, window: this.window, checks: this.checks }, null, 2));
    // A second player plays on the first one's server, which keeps the folder.
    if (!this.name) try { fs.rmSync(this.data, { recursive: true, force: true }); } catch { /* still held; the temp folder is cleaned up by the system */ }
    return (this.result = { passed, seconds, checks: this.checks, out: this.out, video: videoFile });
  }
}

export { sleep, TURN };
