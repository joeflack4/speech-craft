// Films the villager test room (docs/villager-room.md): each person of a set in each accent and style says a line, with
// the real sound, and each style begins with a slow turn round one figure. The page is a hidden browser's, drawn at the
// pace of the clock, so the sound is laid on where it was played.
//   npm run build && node playtest/villager-video.mjs [american british] [--set village|cats|people] [--styles ink,paint]
//                                          to playtest/out/villager-video/villagers-<set>.mp4
//   VILLAGER_TTS_URL=http://127.0.0.1:<port>   the speech service, already running
//   ONLY=cat-man,cat-girl                      only those
// The village's film is about 90 seconds of its day, in one style (the first of --styles) and accent (lib/village-film.mjs).
//   VILLAGER_FILM_TALK=<file.json>             { "who", "question", "reply" }: an answer a model gave before, for its talk
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBrowser, startServer } from './lib/quiet.mjs';
import { filmVillage } from './lib/village-film.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(root, 'playtest', 'out', 'villager-video');
const tts = process.env.VILLAGER_TTS_URL;

// ---------- the camera, in blocks unless said ----------
const CAMERA = {
  /** How far from the figure, and for a line a step to its side and above the middle of the picture. */
  distance: 3, side: 0.3, above: 0.12,
  /** Where the top of the head (ears and all) and the feet come, as shares of the picture from its top. Subtitles are below. */
  topAt: 0.09, feetAt: 0.79,
  /** The turn that begins each style: how long, and how many degrees round. */
  turnSeconds: 3, turnDegrees: 140,
  /** How far in front of them the visitor stands, to click. */
  stand: 1.4,
};

if (!tts) throw new Error('VILLAGER_TTS_URL is not set: the villagers would only babble.');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const set = option('--set') ?? 'cats';
const wantedStyles = option('--styles')?.split(',');
if (!['village', 'cats', 'people'].includes(set)) throw new Error('--set is village, cats or people.');
const accents = args.length ? args : set === 'village' ? ['american'] : ['american', 'british'];
const only = process.env.ONLY?.split(',');
// The other set's film stays.
fs.rmSync(path.join(out, 'frames'), { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-craft-playtest-'));
const server = await startServer(data, path.join(out, 'server.log'), undefined, {
  VILLAGER_ROOM: '1', VILLAGER_ROOM_DATA: data, AGENT: 'stub', VILLAGER_TTS_URL: tts, VILLAGER_LINES: path.join(root, 'packages', 'server', 'villager-lines.json'),
  VILLAGER_PEOPLE: path.join(root, 'packages', 'client', 'villagers-dev'), VILLAGER_PERSONALITIES: path.join(root, 'packages', 'server', 'villager-personalities'),
});
const browser = await startBrowser({ software: false });
const size = { width: 1920, height: 1080 };
const parts = [];
const lines = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'server', 'villager-lines.json'), 'utf8'));
let problem;
try {
  for (const accent of accents) {
    const context = await browser.newContext({ viewport: size });
    await context.addInitScript(([a, set, style]) => {
      localStorage.setItem('speech-craft-settings', JSON.stringify({ renderDistance: 6, distancePicked: true, detail: 'high' }));
      localStorage.setItem('speech-craft-villager-room', JSON.stringify({ set, accent: a, speed: 1, time: 'noon', turntable: false, ...(style ? { style } : {}) }));
      window.__played = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer.duration > 1) window.__played.push({ at: Date.now() / 1000, lasts: this.buffer.duration });
        return start.apply(this, args);
      };
    }, [accent, set, wantedStyles?.[0] ?? null]);
    for (const file of ['no-capture.js', 'page-hooks.js']) await context.addInitScript({ path: path.join(here, 'lib', file) });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.log('page error', err.message));
    let wav;
    page.on('response', async (r) => { if (r.url().includes('/speak')) wav = r.status() === 200 ? r.body() : Promise.reject(new Error(`speech ${r.status()}`)); });
    await page.goto(`${server.url}/?villagers`);
    await page.waitForFunction(() => window.speechcraft?.player && window.speechcraft.stats().chunks > 0 && window.speechcraft.stats().pending === 0 && [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast' || e.kind === 'cat-folk').length >= (document.querySelector('.villager-corner')?.textContent.includes('Cat village') ? 4 : 12), null, { timeout: 60000 });
    await page.addStyleTag({ content: `body > *:not(canvas):not(#vv) { visibility: hidden !important } #hud, #hud * { visibility: hidden !important }
      #vv { position: fixed; inset: auto 0 56px 0; z-index: 99999; text-align: center; font: 600 34px/1.5 system-ui, sans-serif; color: #fff6e4; visibility: visible !important }
      #vv div { width: fit-content; max-width: 1300px; margin: 10px auto 0; background: rgba(42,36,48,.82); border-radius: 16px; padding: 8px 28px; visibility: visible !important } #vv .who { font-size: 26px; color: #ffd873 } #vv:empty { display: none }` });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'vv'; document.body.append(d); });
    // A camera of the film's own, as the picture is drawn. Words are in the subtitles, so no signs or bubbles are shown,
    // nor the player's hand or the outline of a block.
    await page.evaluate(() => {
      const { scene } = window.speechcraft.game;
      scene.onBeforeRender = (_renderer, _scene, camera) => {
        const film = window.__film;
        // Names and what is said stand in the village itself; elsewhere the subtitles say them.
        scene.traverse((o) => { if (o.isSprite) o.material.opacity = film?.signs ? 1 : 0; if (o.isLineSegments) o.visible = false; });
        const { eye } = window.speechcraft.player;
        for (const o of scene.children) if (o.isGroup && o.rotation.order === 'YXZ' && Math.hypot(...o.position.toArray().map((v, i) => v - eye[i])) < 0.1) o.visible = false;
        if (!film) return;
        // Only the one being filmed, so that nobody stands in front or beside.
        if (film.id) scene.traverse((o) => { if (o.userData.cast) o.visible = o.userData.cast.id === film.id; });
        // An angle round them, from +z: fixed, or turning with the clock.
        const done = film.turn ? Math.min(1, (Date.now() / 1000 - film.turn.start) / film.turn.seconds) : 0;
        const angle = film.angle + (film.turn ? film.turn.round * (done - 0.5) : 0);
        if (film.watch) {
          // A fixed camera that follows somebody gently with its eyes.
          const seen = [...window.speechcraft.game.entities.values()].find((e) => e.state.who === film.watch);
          if (seen) film.to = film.to.map((v, i) => v + ([seen.pos[0], seen.pos[1] + 0.8, seen.pos[2]][i] - v) * 0.04);
        } else if (!film.signs) film.from = [film.to[0] + film.distance * Math.sin(angle), film.to[1] + film.above, film.to[2] + film.distance * Math.cos(angle)];
        camera.position.set(...film.from);
        camera.lookAt(...film.to);
        camera.zoom = film.tall ? Math.tan((camera.fov / 2) * (Math.PI / 180)) / (film.tall / 2 / Math.hypot(...film.from.map((v, i) => v - film.to[i]))) : 1;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      };
    });
    await page.mouse.click(960, 540);
    await sleep(3000);
    await sleep(1000);
    if (set === 'village') {
      const cdp = await context.newCDPSession(page);
      const frames = [];
      cdp.on('Page.screencastFrame', ({ data: jpeg, metadata, sessionId }) => {
        void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
        const file = path.join(out, 'frames', `${accent}-${String(frames.length).padStart(5, '0')}.jpg`);
        frames.push({ file, at: metadata.timestamp });
        fs.writeFileSync(file, Buffer.from(jpeg, 'base64'));
      });
      const spans = [];
      const record = (on) => cdp.send(on ? 'Page.startScreencast' : 'Page.stopScreencast', on ? { format: 'jpeg', quality: 92, maxWidth: size.width, maxHeight: size.height, everyNthFrame: 1 } : {});
      await filmVillage({ page, spans, record, out, accent, speech: () => wav, forget: () => { wav = undefined; } });
      parts.push({ accent, frames, spans });
      await context.close();
      continue;
    }
    // Who is there, who they are, and where the visitor appeared.
    const cast = await page.evaluate(() => {
      const found = [];
      window.speechcraft.game.scene.traverse((o) => { if (o.userData.cast) found.push({ ...o.userData.cast, pos: window.speechcraft.game.entities.get(o.userData.cast.id)?.pos }); });
      return { found: found.filter((f) => f.pos), home: [...window.speechcraft.player.pos] };
    });
    const styles = [...new Set(cast.found.map((c) => c.style))].filter((s) => !wantedStyles || wantedStyles.includes(s));
    if (!styles.length) throw new Error(`No such style: ${wantedStyles}`);
    const ids = set === 'cats' ? ['cat-girl', 'cat-woman', 'cat-boy', 'cat-man'] : ['girl', 'woman', 'old-woman', 'boy', 'man', 'old-man'];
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
    const styleName = (style) => (style === 'real' ? 'Realistic' : style[0].toUpperCase() + style.slice(1));
    /** Which way they face: the cats' stages face where the visitor appears, the people's rows face south. */
    const facing = (one) => {
      if (set !== 'cats') return [0, 1];
      const stage = cast.found.filter((c) => c.style === one.style);
      const [x, z] = [0, 2].map((i) => cast.home[i] - stage.reduce((sum, c) => sum + c.pos[i], 0) / stage.length);
      return [x / Math.hypot(x, z), z / Math.hypot(x, z)];
    };
    /** Stands the visitor before them and aims the camera by their height. `turn` is the slow turn round them. */
    const frame = async (one, words, turn) => {
      const [fx, fz] = facing(one);
      const top = await page.evaluate((id) => { let top; window.speechcraft.game.scene.traverse((o) => { if (o.userData.cast?.id === id) top = o.userData.cast.top; }); return top; }, one.id);
      const tall = top / (CAMERA.feetAt - CAMERA.topAt);
      await page.evaluate(([one, [fx, fz], tall, words, camera, turn]) => {
        const [x, y, z] = one.pos;
        const p = window.speechcraft.player;
        p.pos = [x + fx * camera.stand, y, z + fz * camera.stand];
        p.vel = [0, 0, 0];
        p.yaw = Math.atan2(fx, fz);
        p.pitch = Math.atan2(0.8 - (p.eye[1] - p.pos[1]), camera.stand);
        window.__film = {
          id: one.id, tall, to: [x, y + (camera.feetAt - 0.5) * tall, z], distance: camera.distance, above: turn ? 0.25 : camera.above,
          angle: Math.atan2(fx, fz) + (turn ? 0 : Math.atan2(camera.side, camera.distance)),
          turn: turn ? { start: Date.now() / 1000, seconds: camera.turnSeconds, round: camera.turnDegrees * Math.PI / 180 } : null,
        };
        document.getElementById('vv').innerHTML = words;
      }, [one, [fx, fz], tall, words, CAMERA, turn]);
    };
    for (const style of styles) {
      const shown = ids.filter((who) => !only || only.includes(who));
      // The turn goes round the woman, or whoever is asked for.
      const star = cast.found.find((c) => c.style === style && c.who === (shown.find((w) => w.endsWith('woman')) ?? shown[0]));
      if (!star) continue;
      const heading = `<div class="who">${accent === 'british' ? 'British' : 'American'}</div><div>${styleName(style)}</div>`;
      await frame(star, heading, false);
      await sleep(1200);
      await frame(star, heading, true);
      const turned = Date.now() / 1000;
      await sleep(CAMERA.turnSeconds * 1000 + 100);
      spans.push({ from: turned, to: turned + CAMERA.turnSeconds, name: `${accent}-${style}-turn` });
      for (const who of shown) {
        const one = cast.found.find((c) => c.who === who && c.style === style);
        const called = { girl: 'Girl', woman: 'Woman', 'old-woman': 'Old woman', boy: 'Boy', man: 'Man', 'old-man': 'Old man' }[who.replace('cat-', '')];
        const label = `${called} · ${accent === 'british' ? 'British' : 'American'} · ${styleName(style).toLowerCase()}`;
        // A click says their next written line, so each style of theirs has a line of its own.
        const list = lines[who][accent];
        const n = styles.indexOf(style) % list.length;
        await frame(one, `<div class="who">${label}</div><div>${list[n]}</div>`, false);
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
  console.log(span.name ?? path.basename(span.sound), `${(shown.length / (span.to - span.from)).toFixed(0)} pictures a second`);
  shown.forEach((f, i) => list.push([f.file, (i + 1 < shown.length ? shown[i + 1].at : span.to) - (i ? f.at : span.from)]));
  for (const { file, at } of span.sounds ?? (span.sound ? [{ file: span.sound, at: span.at }] : [])) {
    inputs.push('-i', file);
    places.push(Math.round((clock + at - span.from) * 1000));
  }
  clock += span.to - span.from;
}
const concat = path.join(out, 'frames.txt');
fs.writeFileSync(concat, `${list.map(([f, d]) => `file '${f.replaceAll('\\', '/')}'\nduration ${d.toFixed(4)}`).join('\n')}\nfile '${list.at(-1)[0].replaceAll('\\', '/')}'\n`);
const mix = `${places.map((ms, i) => `[${i}:a]aresample=48000,adelay=${ms}:all=1[a${i}]`).join(';')};${places.map((_, i) => `[a${i}]`).join('')}amix=inputs=${places.length}:normalize=0,apad=whole_dur=${clock.toFixed(2)}[a]`;
const made = path.join(out, `villagers-${set}.mp4`);
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 300_000 });
// The picture and the sound by themselves: together in one go they can wait for each other for ever.
const [silent, sound] = [path.join(out, 'silent.mp4'), path.join(out, 'sound.wav')];
ffmpeg('-f', 'concat', '-safe', '0', '-i', concat, '-r', '30', '-c:v', 'h264_nvenc', '-cq', '19', '-pix_fmt', 'yuv420p', '-t', clock.toFixed(2), silent);
ffmpeg(...inputs, '-filter_complex', mix, '-map', '[a]', '-t', clock.toFixed(2), sound);
ffmpeg('-i', silent, '-i', sound, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', made);
fs.rmSync(path.join(out, 'frames'), { recursive: true });
console.log(`${made}: ${clock.toFixed(0)} s`);
