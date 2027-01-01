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
});
const browser = await startBrowser({ software: false });
const size = { width: 1920, height: 1080 };
const parts = [];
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
      #vv { position: fixed; inset: auto 0 56px 0; z-index: 99999; text-align: center; font: 600 40px system-ui, sans-serif; color: #fff6e4; visibility: visible !important }
      #vv span { background: rgba(42,36,48,.82); border-radius: 18px; padding: 12px 30px; visibility: visible !important } #vv:empty { display: none }` });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'vv'; document.body.append(d); });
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
        const far = Number(process.env.FAR || (child ? 1.35 : 1.45));
        await page.evaluate(([[x, y, z], d, tall, words]) => {
          const p = window.speechcraft.player;
          p.pos = [x, y, z + d];
          p.yaw = 0;
          p.pitch = Math.atan2(y + tall - (p.eye[1] - p.pos[1] + y), d);
          document.getElementById('vv').innerHTML = `<span>${words}</span>`;
        }, [one.pos, far, style === 'chibi' ? (child ? 1.0 : 1.35) : (child ? 1.12 : 1.5), `${{ girl: 'Girl', woman: 'Woman', 'old-woman': 'Old woman', boy: 'Boy', man: 'Man', 'old-man': 'Old man' }[who]} · ${accent === 'british' ? 'British' : 'American'} · ${style === 'chibi' ? 'chibi' : 'realistic'}`]);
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
const mix = `${places.map((ms, i) => `[${i + 1}:a]aresample=48000,adelay=${ms}:all=1[a${i}]`).join(';')};${places.map((_, i) => `[a${i}]`).join('')}amix=inputs=${places.length}:normalize=0,apad=whole_dur=${clock.toFixed(2)}[a]`;
const made = path.join(out, 'villagers.mp4');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concat, ...inputs, '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-r', '30', '-c:v', 'h264_nvenc', '-cq', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-t', clock.toFixed(2), '-movflags', '+faststart', made], { stdio: 'inherit' });
fs.rmSync(path.join(out, 'frames'), { recursive: true });
console.log(`${made}: ${clock.toFixed(0)} s`);
