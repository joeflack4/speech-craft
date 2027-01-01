// Films the villager test room (docs/villager-room.md): each person in each accent and style says a line, with the real
// sound. The page is a hidden browser's, drawn at the pace of the clock, so the sound is laid on where it was played.
//   npm run build && node playtest/villager-video.mjs [american british]     to playtest/out/villager-video/villagers.mp4
//   VILLAGER_TTS_URL=http://127.0.0.1:<port>   the speech service, already running
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBrowser, startServer } from './lib/quiet.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'playtest', 'out', 'villager-video');
const tts = process.env.VILLAGER_TTS_URL;
if (!tts) throw new Error('VILLAGER_TTS_URL is not set: the villagers would only babble.');
const accents = process.argv.slice(2).length ? process.argv.slice(2) : ['american', 'british'];
const only = process.env.ONLY?.split(',');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-craft-playtest-'));
const server = await startServer(data, path.join(out, 'server.log'), undefined, {
  VILLAGER_ROOM: '1', VILLAGER_ROOM_DATA: data, AGENT: 'stub', VILLAGER_TTS_URL: tts, VILLAGER_LINES: path.join(root, 'packages', 'server', 'villager-lines.json'),
  VILLAGER_PEOPLE: path.join(root, 'packages', 'client', 'villagers-dev'),
});
const browser = await startBrowser({ software: false });
const size = { width: 1920, height: 1080 };
const parts = [];
const lines = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'server', 'villager-lines.json'), 'utf8'));
let problem;
try {
  for (const accent of accents) {
    const context = await browser.newContext({ viewport: size });
    await context.addInitScript(([a]) => {
      localStorage.setItem('speech-craft-settings', JSON.stringify({ renderDistance: 6, distancePicked: true, detail: 'high' }));
      localStorage.setItem('speech-craft-villager-room', JSON.stringify({ accent: a, speed: 1 }));
      window.__played = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer.duration > 1) window.__played.push({ at: Date.now() / 1000, lasts: this.buffer.duration });
        return start.apply(this, args);
      };
    }, [accent]);
    for (const file of ['no-capture.js', 'page-hooks.js']) await context.addInitScript({ path: path.join(here, 'lib', file) });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.log('page error', err.message));
    let wav;
    page.on('response', async (r) => { if (r.url().includes('/speak')) wav = r.status() === 200 ? r.body() : Promise.reject(new Error(`speech ${r.status()}`)); });
    await page.goto(`${server.url}/?villagers`);
    await page.waitForFunction(() => window.speechcraft?.player && window.speechcraft.stats().chunks > 0 && window.speechcraft.stats().pending === 0 && window.speechcraft.game.entities.size >= 12, null, { timeout: 60000 });
    await page.addStyleTag({ content: `body > *:not(canvas):not(#vv) { visibility: hidden !important } #hud, #hud * { visibility: hidden !important }
      #vv { position: fixed; inset: auto 0 56px 0; z-index: 99999; text-align: center; font: 600 34px/1.5 system-ui, sans-serif; color: #fff6e4; visibility: visible !important }
      #vv div { width: fit-content; max-width: 1300px; margin: 10px auto 0; background: rgba(42,36,48,.82); border-radius: 16px; padding: 8px 28px; visibility: visible !important } #vv .who { font-size: 26px; color: #ffd873 } #vv:empty { display: none }` });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'vv'; document.body.append(d); });
    // A camera of the film's own, as the picture is drawn. Words are in the subtitles, so no signs or bubbles are shown,
    // nor the player's hand or the outline of a block.
    await page.evaluate(() => {
      const { scene } = window.speechcraft.game;
      scene.onBeforeRender = (_renderer, _scene, camera) => {
        scene.traverse((o) => { if (o.isSprite) o.material.opacity = 0; if (o.isLineSegments) o.visible = false; });
        const { eye } = window.speechcraft.player;
        for (const o of scene.children) if (o.isGroup && o.rotation.order === 'YXZ' && Math.hypot(...o.position.toArray().map((v, i) => v - eye[i])) < 0.1) o.visible = false;
        const film = window.__film;
        if (!film) return;
        camera.position.set(...film.from);
        camera.lookAt(...film.to);
        camera.zoom = Math.tan((camera.fov / 2) * (Math.PI / 180)) / (film.tall / 2 / Math.hypot(...film.from.map((v, i) => v - film.to[i])));
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      };
    });
    await page.mouse.click(960, 540);
    await sleep(3000);
    const cast = await page.evaluate(() => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').map((e) => ({ id: e.id, who: e.state.who, style: e.state.style, pos: e.pos })));
    const cdp = await context.newCDPSession(page);
    const frames = [];
    cdp.on('Page.screencastFrame', ({ data: jpeg, metadata, sessionId }) => {
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      const file = path.join(out, 'frames', `${accent}-${String(frames.length).padStart(5, '0')}.jpg`);
      frames.push({ file, at: metadata.timestamp });
      fs.writeFileSync(file, Buffer.from(jpeg, 'base64'));
    });
    const spans = [];
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: size.width, maxHeight: size.height, everyNthFrame: 1 });
    for (const who of ['girl', 'woman', 'old-woman', 'boy', 'man', 'old-man']) {
      if (only && !only.includes(who)) continue;
      for (const style of ['chibi', 'real']) {
        const one = cast.find((c) => c.who === who && c.style === style);
        const child = who === 'girl' || who === 'boy';
        // The middle of the picture and how much of the height it shows, in blocks.
        const [middle, tall] = style === 'chibi' ? (child ? [0.58, 1.6] : who === 'woman' ? [0.98, 2.2] : [0.82, 1.95]) : child ? [0.95, 1.05] : who.startsWith('old') ? [1.27, 1.15] : who === 'man' ? [1.42, 1.25] : [1.32, 1.2];
        await page.evaluate(([[x, y, z], middle, tall, words]) => {
          const p = window.speechcraft.player;
          p.pos = [x, y, z + 1.4];
          p.yaw = 0;
          p.pitch = Math.atan2(0.8 - (p.eye[1] - p.pos[1]), 1.4);
          window.__film = { from: [x + 0.25, y + middle + 0.12, z + 3], to: [x, y + middle, z], tall };
          document.getElementById('vv').innerHTML = words;
        }, [one.pos, middle, tall, `${{ girl: 'Girl', woman: 'Woman', 'old-woman': 'Old woman', boy: 'Boy', man: 'Man', 'old-man': 'Old man' }[who]} · ${accent === 'british' ? 'British' : 'American'} · ${style === 'chibi' ? 'chibi' : 'realistic'}`].map((who_, i) => (i === 3 ? `<div class="who">${who_}</div><div>${lines[who][accent][style === 'chibi' ? 0 : 1]}</div>` : who_)));
        // They turn to whoever comes, and the picture settles.
        await sleep(900);
        const from = Date.now() / 1000;
        const before = await page.evaluate(() => window.__played.length);
        wav = undefined;
        await page.mouse.down();
        await page.mouse.up();
        while (!wav) await sleep(20);
        const line = await wav;
        // The game has sounds of its own: the line is the one as long as its file.
        const lasts = (line.length - 44) / line.readUInt32LE(28);
        const played = await (await page.waitForFunction(([n, s]) => window.__played.slice(n).find((p) => Math.abs(p.lasts - s) < 0.1), [before, lasts], { timeout: 30000 })).jsonValue();
        const file = path.join(out, `${accent}-${who}-${style}.wav`);
        fs.writeFileSync(file, line);
        await sleep((played.lasts + 0.5) * 1000);
        spans.push({ from: Math.max(from, played.at - 0.45), to: played.at + played.lasts + 0.45, sound: file, at: played.at });
        console.log(accent, who, style, played.lasts.toFixed(1), 's');
      }
    }
    await cdp.send('Page.stopScreencast');
    parts.push({ accent, frames, spans });
    await context.close();
  }
} catch (err) { problem = err; } finally {
  await browser.close();
  await server.stop();
  fs.rmSync(data, { recursive: true, force: true });
}
if (problem) throw problem;

// One list of pictures with how long each shows, and the sounds at their places.
const list = [];
const inputs = [];
const places = [];
let clock = 0;
for (const { frames, spans } of parts) for (const span of spans) {
  const shown = frames.filter((f) => f.at >= span.from && f.at <= span.to);
  console.log(path.basename(span.sound), `${(shown.length / (span.to - span.from)).toFixed(0)} pictures a second`);
  shown.forEach((f, i) => list.push([f.file, (i + 1 < shown.length ? shown[i + 1].at : span.to) - (i ? f.at : span.from)]));
  inputs.push('-i', span.sound);
  places.push(Math.round((clock + span.at - span.from) * 1000));
  clock += span.to - span.from;
}
const concat = path.join(out, 'frames.txt');
fs.writeFileSync(concat, `${list.map(([f, d]) => `file '${f.replaceAll('\\', '/')}'\nduration ${d.toFixed(4)}`).join('\n')}\nfile '${list.at(-1)[0].replaceAll('\\', '/')}'\n`);
const mix = `${places.map((ms, i) => `[${i}:a]aresample=48000,adelay=${ms}:all=1[a${i}]`).join(';')};${places.map((_, i) => `[a${i}]`).join('')}amix=inputs=${places.length}:normalize=0,apad=whole_dur=${clock.toFixed(2)}[a]`;
const made = path.join(out, 'villagers.mp4');
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 300_000 });
// The picture and the sound by themselves: together in one go they can wait for each other for ever.
const [silent, sound] = [path.join(out, 'silent.mp4'), path.join(out, 'sound.wav')];
ffmpeg('-f', 'concat', '-safe', '0', '-i', concat, '-r', '30', '-c:v', 'h264_nvenc', '-cq', '19', '-pix_fmt', 'yuv420p', '-t', clock.toFixed(2), silent);
ffmpeg(...inputs, '-filter_complex', mix, '-map', '[a]', '-t', clock.toFixed(2), sound);
ffmpeg('-i', silent, '-i', sound, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', made);
fs.rmSync(path.join(out, 'frames'), { recursive: true });
console.log(`${made}: ${clock.toFixed(0)} s`);
