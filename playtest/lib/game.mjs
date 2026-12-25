// Starts the real desktop game for a play test and offers the things a player can do.
import { _electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RealInput } from './input.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Radians the view turns for each pixel of mouse movement, at the default sensitivity. */
const TURN = 0.0023;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Options:
 *   name      names the folder under playtest/out that gets the video, pictures and result
 *   window    { x, y, width, height } of the window, in the screen's own units
 *   fullscreen  true makes it full screen on the screen that window is on
 *   oldCapture  true captures the mouse the way the game did before the fix, to show the bug
 *   world     a folder with a saved world to copy in (the copy is played, never the original)
 */
export async function startGame({ name, window, fullscreen = false, oldCapture = false, world } = {}) {
  const out = path.join(root, 'playtest', 'out', name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // Its own settings folder: a fresh world from the fixed seed, and no clash with a game that is being played.
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-craft-playtest-'));
  fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ fullscreen, maximized: false, bounds: window ?? null }));
  if (world) fs.cpSync(world, path.join(data, 'world'), { recursive: true });

  const app = await _electron.launch({
    args: [path.join(root, 'desktop'), `--user-data-dir=${data}`],
    cwd: root,
    env: { ...process.env, AGENT: 'stub' },
    recordVideo: { dir: out, size: { width: 1280, height: 720 } },
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await sleep(1200);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); w.moveTop(); });
  if (oldCapture) {
    await page.evaluate(() => {
      const real = Element.prototype.requestPointerLock;
      Element.prototype.requestPointerLock = function () { return real.call(this); };
    });
  }
  await page.evaluate(() => {
    // A strip of text that ends up in the video, so that it explains itself.
    const strip = document.createElement('div');
    strip.id = 'playtest';
    strip.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;padding:10px 16px;background:rgba(20,16,40,.82);color:#fff;font:600 20px/1.35 system-ui,sans-serif;white-space:pre-wrap;pointer-events:none';
    document.body.append(strip);
    // Counts what the game sends to the server, to see that a click really changed a block.
    window.__sent = { edit: 0 };
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data) {
      try { const type = JSON.parse(data).type; window.__sent[type] = (window.__sent[type] ?? 0) + 1; } catch { /* not ours */ }
      return send.call(this, data);
    };
  });
  return new Game({ app, page, out, data, input: new RealInput(), oldCapture, window: fullscreen ? 'full screen' : window });
}

export class Game {
  constructor(parts) {
    Object.assign(this, parts);
    this.checks = [];
    this.pictures = 0;
  }

  /** Text shown at the top of the window, and so in the video. */
  say(text) {
    console.log(`  ${text.replace(/\n/g, ' | ')}`);
    return this.page.evaluate((t) => { document.getElementById('playtest').textContent = t; }, text);
  }

  async enter() {
    await this.page.click('#play');
    await this.page.waitForFunction(() => window.speechcraft?.player, null, { timeout: 30000 });
    await sleep(2500); // the land around the player is built
  }

  state() {
    return this.page.evaluate(() => {
      const p = window.speechcraft.player;
      return { pos: [...p.pos], yaw: p.yaw, pitch: p.pitch, flying: p.flying, captured: !!document.pointerLockElement, sent: { ...window.__sent } };
    });
  }

  /** Moves the real mouse and reports what the view did, in pixels of mouse movement. */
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
   * The check at the heart of these tests: a real mouse movement in each of the four directions must turn the
   * view by about that much, and must not turn it the other way.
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

  /** Records a check that is not about looking. */
  async expect(what, ok, detail = '') {
    this.checks.push({ when: what, ok, lines: [`${ok ? 'OK ' : 'BAD'} ${what}${detail ? `: ${detail}` : ''}`] });
    await this.say(`${ok ? 'OK ' : 'BAD'} ${what}${detail ? `: ${detail}` : ''}`);
  }

  /** Holds a key for a while, for example KeyW to walk. */
  async hold(code, ms) {
    await this.page.keyboard.down(code);
    await sleep(ms);
    await this.page.keyboard.up(code);
  }

  press(code) { return this.page.keyboard.press(code); }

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
    await sleep(150);
  }

  async picture(label) {
    const file = path.join(this.out, `${String(++this.pictures).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}.png`);
    await this.page.screenshot({ path: file }).catch(() => {});
    return file;
  }

  /** Stops the game, keeps the video, and writes the result. */
  async finish() {
    await sleep(600);
    const video = this.page.video();
    await this.input.close();
    await Promise.race([this.app.close(), sleep(6000)]);
    let videoFile = null;
    try { videoFile = await Promise.race([video?.path(), sleep(4000).then(() => null)]); } catch { /* no video */ }
    if (videoFile && fs.existsSync(videoFile)) { fs.renameSync(videoFile, path.join(this.out, 'video.webm')); videoFile = path.join(this.out, 'video.webm'); }
    const passed = this.checks.every((c) => c.ok);
    fs.writeFileSync(path.join(this.out, 'result.json'), JSON.stringify({ passed, oldCapture: this.oldCapture, window: this.window, checks: this.checks }, null, 2));
    try { fs.rmSync(this.data, { recursive: true, force: true }); } catch { /* still held; the temp folder is cleaned up by Windows */ }
    return { passed, checks: this.checks, out: this.out, video: videoFile };
  }
}

export { sleep, TURN };
