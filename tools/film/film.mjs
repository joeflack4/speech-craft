// Films the real game: its server and page run at the film's pace, so each frame is exactly 1/60 s of play after the last,
// however long it takes to draw. See README.md.
import { fork, spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
export const OUT = process.env.FILM_OUT || 'D:/_Storage/projects/speech-craft-video/clips';
export const TMP = process.env.FILM_TMP || 'D:/_Storage/projects/speech-craft-video/tmp';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FRAME = 1000 / 60;
const ENCODE = ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq', '-rc', 'vbr', '-cq', '18', '-b:v', '34M', '-maxrate', '42M', '-bufsize', '80M', '-bf', '2', '-g', '60', '-profile:v', 'high', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart'];

export function buildServer() {
  fs.mkdirSync(TMP, { recursive: true });
  execFileSync(process.execPath, [path.join(root, 'node_modules/esbuild/bin/esbuild'), path.join(here, 'server.ts'), '--bundle', '--platform=node', '--target=node22', '--format=cjs', `--outfile=${TMP}/film-server.cjs`, '--log-level=error', '--log-override:direct-eval=silent'], { stdio: 'inherit' });
}

/** Moves in a script: smooth from 0 to 1. */
export const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * k * (k * (k * 6 - 15) + 10); };
/** Speeds up at the start and slows at the end, and goes evenly in between. `soft` is the share of each end. */
export const glide = (k, soft = 0.2) => {
  k = Math.min(1, Math.max(0, k));
  const top = 1 / (1 - soft);
  if (k < soft) return (top * k * k) / (2 * soft);
  if (k > 1 - soft) return 1 - (top * (1 - k) ** 2) / (2 * soft);
  return top * (k - soft / 2);
};
export const lerp = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k);
/** A smooth line through points, at even speed. */
export function spline(points) {
  const n = points.length - 1;
  const at = (u) => {
    const i = Math.min(n - 1, Math.max(0, Math.floor(u)));
    const f = u - i;
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n, i + 2)]];
    return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3));
  };
  const table = [0];
  const STEPS = 400;
  let prev = at(0);
  for (let i = 1; i <= STEPS; i++) { const p = at((i / STEPS) * n); table.push(table[i - 1] + Math.hypot(...p.map((v, k) => v - prev[k]))); prev = p; }
  return (k) => {
    const want = Math.min(1, Math.max(0, k)) * table[STEPS];
    let i = 1;
    while (i < STEPS && table[i] < want) i++;
    const f = (want - table[i - 1]) / (table[i] - table[i - 1] || 1);
    return at(((i - 1 + f) / STEPS) * n);
  };
}
/** A camera at `pos` that looks at `to`. */
export function look(pos, to, fov = 50, roll = 0) {
  const [x, y, z] = to.map((v, i) => v - pos[i]);
  return { pos, yaw: Math.atan2(-x, -z), pitch: Math.max(-1.55, Math.min(1.55, Math.atan2(y, Math.hypot(x, z)))), fov, roll };
}
export const orbit = (middle, radius, height, angle) => [middle[0] + Math.cos(angle) * radius, middle[1] + height, middle[2] + Math.sin(angle) * radius];

/** Another player: speaks the game's messages, as packages/bot does. */
class Actor {
  constructor(film, ws, name) { Object.assign(this, { film, ws, name, pos: [0, 0, 0], yaw: 0, pitch: 0, inbox: [] }); }
  send(msg) { this.ws.send(JSON.stringify(msg)); }
  tell(name, data) { this.send({ type: 'feature', name, data }); }
  at(pos, yaw = this.yaw, pitch = this.pitch) { this.pos = [...pos]; this.yaw = yaw; this.pitch = pitch; this.send({ type: 'state', pos: this.pos, yaw, pitch }); return this; }
  face(to) { const e = [this.pos[0], this.pos[1] + 1.62, this.pos[2]]; const c = look(e, to); return this.at(this.pos, c.yaw, c.pitch); }
  /** Says it to Pip, pointing at a block. Resolves with Pip's answer, while the film goes on or in `film.pass`. */
  ask(text, hit) {
    const from = this.inbox.length;
    this.send({ type: 'agent_request', text, view: { pos: this.pos, yaw: this.yaw, pitch: this.pitch, hit: hit ? { block: hit, adjacent: [hit[0], hit[1] + 1, hit[2]] } : null } });
    return { text, answer: () => this.inbox.slice(from).find((m) => m.type === 'agent_event' && m.stage === 'result' && m.requesterId === this.id) };
  }
}

export class Film {
  /** `world`: what is written as the saved world. `tall`: 1080x1920. `hud`: keeps the page's own parts, filmed as the page shows them. */
  static async open({ port = 8530, world = {}, tall = false, hud = false, name = 'Sam', distance = 10, pip = false, dir, seed = 1337, detail = 'high' } = {}) {
    const f = new Film();
    Object.assign(f, { port, tall, hud, width: tall ? 1080 : 1920, height: tall ? 1920 : 1080, actors: [], clock: 0, log: [] });
    f.dir = dir ?? fs.mkdtempSync(`${TMP}/run-`);
    fs.mkdirSync(f.dir, { recursive: true });
    if (!dir || !fs.existsSync(`${f.dir}/world.json`)) world.saved ? fs.writeFileSync(`${f.dir}/world.json`, JSON.stringify(world.saved)) : writeWorld(f.dir, world, seed);
    const env = { ...process.env, PORT: String(port), DATA_DIR: f.dir, CLIENT_DIR: path.join(root, 'packages/client/dist'), AGENT: '', EFFECTS_DECIDERS: 'rules', EFFECTS_REPLIES: 'templates', FRIENDS_HOST: '127.0.0.1', WORLD_SEED: String(seed) };
    f.server = fork(`${TMP}/film-server.cjs`, [], { cwd: f.dir, env, execArgv: ['--require', path.join(here, 'clock.cjs')], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const waiting = new Map();
    let n = 0;
    await new Promise((ok, no) => {
      f.server.on('exit', (code) => no(new Error(`the server stopped (${code})`)));
      f.server.on('message', (m) => { if (m.ready) return ok(); const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error)) : w.ok(m.result); });
    });
    f.call = (op, arg) => new Promise((ok, no) => { waiting.set(++n, { ok, no }); f.server.send({ id: n, op, arg }); });

    const profile = `${f.dir}/edge`;
    f.edge = spawn(EDGE, ['--headless=new', '--mute-audio', '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--force_high_performance_gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=user-gesture-required',
      `--window-size=${f.width},${f.height}`, `--remote-debugging-port=${port + 1000}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
    let target;
    for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port + 1000}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not yet */ } }
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    let k = 0;
    const asked = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { asked.get(m.id)?.(m); asked.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.log('PAGE', m.params.exceptionDetails.exception?.description?.slice(0, 400));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('PAGE error', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
    };
    f.cmd = (method, params = {}) => new Promise((ok, no) => { asked.set(++k, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result))); ws.send(JSON.stringify({ id: k, method, params })); });
    f.ev = async (expression) => {
      const r = await f.cmd('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result?.value;
    };
    const settings = { name, renderDistance: distance, distancePicked: true, detail, calm: false, avatar: pip, helperVoice: false, sounds: false, music: false, brightness: 0.25 };
    const source = `${fs.readFileSync(path.join(here, 'page.js'), 'utf8')};try{localStorage.setItem('speech-craft-settings', JSON.stringify(${JSON.stringify(settings)}));localStorage.setItem('speech-craft-raid-tint','off')}catch{}`;
    await f.cmd('Page.enable');
    await f.cmd('Runtime.enable');
    await f.ev(source);
    await f.cmd('Page.addScriptToEvaluateOnNewDocument', { source });
    await f.cmd('Emulation.setDeviceMetricsOverride', { width: f.width, height: f.height, deviceScaleFactor: hud ? 1 : 2, mobile: false });
    await f.cmd('Page.navigate', { url: `http://127.0.0.1:${port}` });
    for (let i = 0; i < 80; i++) { await sleep(150); if (await f.ev('!!window.speechcraft && !!document.querySelector("#worlds button")').catch(() => false)) break; }
    f.renderer = await f.ev('film.info()');
    if (!/NVIDIA/.test(f.renderer)) throw new Error(`not the real graphics card: ${f.renderer}`);
    await f.ev("document.getElementById('play').click()");
    for (let i = 0; i < 100; i++) { await sleep(100); if (await f.ev('!!speechcraft.player && speechcraft.stats().chunks > 0')) break; }
    if (!hud) await f.ev("document.head.append(Object.assign(document.createElement('style'),{textContent:'body>*:not(#game){display:none!important}'}))");
    await sleep(400);
    await f.ev('film.setup()');
    f.id = await f.ev('speechcraft.me');
    await f.call('hold');
    await f.ev('film.hold()');
    f.sync = 0;
    return f;
  }

  /** Runs code in the server with `game` and what server.ts offers. */
  async run(code) { const { sync, result } = await this.call('run', code); this.sync = sync; return result; }
  /** Where the server has the camera's player: out of everybody's way. */
  async park(pos, yaw = 0) { await this.ev(`film.park=${JSON.stringify({ pos, yaw, pitch: 0 })};film.socket.send('{"type":"state"}')`); await sleep(60); }

  async actor(name) {
    const ws = new WebSocket(`ws://127.0.0.1:${this.port}/ws`);
    const a = new Actor(this, ws, name);
    await new Promise((r) => { ws.onopen = r; });
    const PROTOCOL = Number(/PROTOCOL = (\d+)/.exec(fs.readFileSync(path.join(root, 'packages/shared/src/protocol.ts'), 'utf8'))[1]);
    const welcomed = new Promise((r) => { ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'welcome') { a.id = m.id; a.pos = m.spawn; r(); }
      if (m.type === 'teleport') a.pos = m.pos;
      if (m.type === 'vitals') a.vitals = m.vitals;
      if (['agent_event', 'feature', 'chat', 'error', 'player_damage'].includes(m.type)) { a.inbox.push(m); if (m.type === 'agent_event' && m.stage === 'result') this.log.push(`${name}: Pip answered "${m.reply}"`); if (m.type === 'error') console.log(name, 'error', m.message); }
    }; });
    a.send({ type: 'hello', name, session: `film-${name.toLowerCase()}-${process.pid}0000`, v: PROTOCOL });
    await Promise.race([welcomed, (async () => { for (let i = 0; i < 100; i++) await sleep(50); throw new Error('no welcome'); })()]);
    a.tell('pip:options', { fights: true, shown: true, look: 'lantern' });
    this.actors.push(a);
    return a;
  }

  /** One frame of film, or of waiting: `speed` is how much play goes by in it. */
  async frame(cam, { speed = 1, shoot = false } = {}) {
    // Slow motion too: the server is told of small times, and ticks when one is due.
    const ms = FRAME * speed;
    this.sync = await this.call('advance', { ms });
    this.clock += ms / 1000;
    const subs = Math.max(1, Math.ceil(speed / 2));
    return this.ev(`film.step(${JSON.stringify({ cam, dt: ms, subs, sync: this.sync, shoot: shoot && !this.hud })})`);
  }
  /** Lets time go by unfilmed. */
  async pass(seconds, cam, each) { const n = Math.round(seconds * 30); for (let i = 0; i < n; i++) { await each?.(i / 30); await this.frame(cam, { speed: 2 }); } }
  async answer(asked, cam, limit = 20) { for (let i = 0; i < limit * 30; i++) { const a = asked.answer(); if (a) return a.reply; await this.frame(cam, { speed: 2 }); await sleep(2); } throw new Error(`no answer to "${asked.text}"`); }
  async still(file, cam) { if (cam) await this.frame(cam); const b = this.hud ? (await this.cmd('Page.captureScreenshot', { format: 'png' })).data : await this.ev('film.still()'); fs.writeFileSync(file, Buffer.from(b, 'base64')); }

  /**
   * Films `seconds` into clips/<id>.mp4. `camera(t, k)` gives the camera at t seconds (k: 0 to 1); `each(t)` runs before
   * a frame; `speed` is a number or a function of t: above 1 is a time-lapse, below 1 slow motion.
   */
  async shoot(id, seconds, camera, { each, speed = 1, bitrate = 110e6, out = OUT } = {}) {
    const file = `${out}/${id}${this.tall ? '-tall' : ''}.mp4`;
    // Made aside and moved in place when it is whole: somebody may be reading the old one.
    const made = `${TMP}/new-${id}${this.tall ? '-tall' : ''}.mp4`;
    const raw = `${TMP}/${id}${this.tall ? '-tall' : ''}.h264`;
    const n = Math.round(seconds * 60);
    const began = Date.now();
    let slowest = 0;
    let ff;
    let fd;
    if (this.hud) {
      ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', '60', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', ...ENCODE, made], { stdio: ['pipe', 'inherit', 'inherit'] });
    } else {
      if (!(await this.ev(`film.start(${JSON.stringify({ width: this.width, height: this.height, bitrate })})`))) throw new Error('this encoder will not do');
      fd = fs.openSync(raw, 'w');
    }
    for (let i = 0; i < n; i++) {
      const at = Date.now();
      const t = i / 60;
      this.filmAt = t;
      await each?.(t, i);
      await this.frame(camera(t, n > 1 ? i / (n - 1) : 0), { speed: typeof speed === 'function' ? speed(t) : speed, shoot: true });
      if (this.hud) { const png = Buffer.from((await this.cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64'); if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r)); }
      else if (i % 20 === 19) fs.writeSync(fd, Buffer.from(await this.ev('film.take()'), 'base64'));
      slowest = Math.max(slowest, Date.now() - at);
    }
    if (this.hud) { ff.stdin.end(); await new Promise((r) => ff.on('close', r)); } else {
      fs.writeSync(fd, Buffer.from(await this.ev('film.finish()'), 'base64'));
      fs.closeSync(fd);
      // The browser's encoder has no good way to say how fine it should be, so it is given plenty, and this makes the clip.
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-r', '60', '-f', 'h264', '-i', raw, '-vf', 'setpts=N/60/TB,scale=in_range=pc:out_range=tv:flags=accurate_rnd,format=yuv420p', '-r', '60', ...ENCODE, made], { stdio: 'inherit' });
      fs.rmSync(raw);
    }
    for (let i = 0; ; i++) { try { fs.renameSync(made, file); break; } catch (err) { if (i > 40) throw err; await sleep(500); } }
    const took = (Date.now() - began) / 1000;
    console.log(`${path.basename(file)}: ${n} frames, ${(took / n * 1000).toFixed(0)} ms each (slowest ${slowest}), ${(fs.statSync(file).size / 1e6).toFixed(0)} MB`);
    return file;
  }

  /** `keep`: the world stays in `film.dir`, to open again. */
  async close(keep = false) {
    for (const a of this.actors) a.ws.close();
    await Promise.race([this.cmd('Browser.close').catch(() => {}), sleep(1500)]);
    this.server.removeAllListeners('exit');
    this.server.kill();
    this.edge.kill();
    for (let i = 0; i < 20; i++) { await sleep(500); try { fs.rmSync(keep ? `${this.dir}/edge` : this.dir, { recursive: true, force: true }); break; } catch { /* still closing */ } }
    process.disconnect?.();
  }
}

/** A saved world for the film: the time, weather, settings, bags by name and blocks it starts with. */
export function writeWorld(dir, { time = 0.4, weather = 'clear', settings = {}, players = {}, blocks = [], days = 0 } = {}, seed = 1337) {
  const survival = { players: Object.fromEntries(Object.entries(players).map(([name, { bag = [], ...rest }]) => [`@${name.toLowerCase()}`, { bag: Array.from({ length: 36 }, (_, i) => (bag[i] ? { item: bag[i][0], count: bag[i][1] ?? 1 } : null)), seen: [], ...rest }])) };
  fs.writeFileSync(`${dir}/world.json`, JSON.stringify({ version: 1, seed, generator: 4, time, weather: { kind: weather, left: 1e9 }, edits: blocks, hands: [], game: { settings, data: { survival, creatures: { seconds: days * 600 } } } }));
}

/** A sheet of evenly spaced frames, to look over a clip. */
export function sheet(file, n = 12, cols = 4, out = `${TMP}/sheet-${path.basename(file, '.mp4')}.jpg`) {
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
  const tall = file.includes('-tall');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', `fps=${n / seconds},scale=${tall ? 270 : 480}:-2,tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', '-q:v', '3', out]);
  return out;
}

/** Many small pictures on one sheet, for finding places. `list`: [camera, time of day][]. */
export async function scout(film, list, out, cols = 3) {
  const files = [];
  for (const [cam, time, name] of list) {
    if (time !== undefined) await film.run(`game.state.setTime(${time}); game.broadcast({type:'time',time:${time}})`);
    for (let i = 0; i < 3; i++) await film.frame(cam, { speed: 2 });
    const file = `${TMP}/scout-${files.length}.png`;
    await film.still(file, cam);
    files.push([file, name ?? files.length]);
  }
  const inputs = files.flatMap(([f]) => ['-i', f]);
  const w = film.tall ? 360 : 640;
  const rows = Math.ceil(files.length / cols);
  const labels = files.map(([, name], i) => `[${i}]scale=${w}:-2,drawtext=text='${name}':x=8:y=8:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.6:fontfile='C\\:/Windows/Fonts/arial.ttf'[v${i}]`).join(';');
  const h = film.tall ? 640 : 360;
  const layout = files.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', files.length > 1 ? `${labels};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}:fill=black` : labels.replace('[v0]', ''), '-frames:v', '1', '-q:v', '3', out]);
  for (const [f] of files) fs.rmSync(f);
  void rows;
}

/**
 * A low flight: follows `points` ([x, z]) over the land, `over` blocks above whatever stands there, rising in good time and
 * never dipping quickly. Gives a function of k (0 to 1) for the camera's place.
 */
export async function skim(film, points, over = 6, { ahead = 14, soft = 16, wide = 3, least = 0 } = {}) {
  const line = spline(points);
  const N = 500;
  const flat = Array.from({ length: N + 1 }, (_, i) => line(i / N));
  const tops = await film.ev(`(() => { const w = speechcraft.world, keep = new Map(); const top = (x, z) => { const k = x + ',' + z; if (!keep.has(k)) { let y = 63; while (y > 0 && !w.getBlock(x, y, z)) y--; keep.set(k, y + 1); } return keep.get(k); };
    return ${JSON.stringify(flat.map((p) => p.map((v) => Math.round(v * 10) / 10)))}.map(([x, z]) => { let m = 0; for (let a = -${wide}; a <= ${wide}; a++) for (let b = -${wide}; b <= ${wide}; b++) m = Math.max(m, top(Math.floor(x) + a, Math.floor(z) + b)); return m; }); })()`);
  let length = 0;
  for (let i = 1; i <= N; i++) length += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]);
  const per = length / N;
  const reach = Math.ceil(ahead / per);
  let h = tops.map((_, i) => Math.max(least, ...tops.slice(Math.max(0, i - reach), i + reach + 1)) + over);
  const s = Math.max(1, Math.round(soft / per));
  for (let pass = 0; pass < 3; pass++) h = h.map((_, i) => { let a = 0; let n = 0; for (let j = i - s; j <= i + s; j++) { a += h[Math.min(N, Math.max(0, j))]; n++; } return a / n; });
  return (k) => {
    const u = Math.min(1, Math.max(0, k)) * N;
    const i = Math.min(N - 1, Math.floor(u));
    const [x, z] = line(k);
    return [x, h[i] + (h[i + 1] - h[i]) * (u - i), z];
  };
}
/** The camera along a flight, looking `on` (share of the way) ahead and `down` blocks lower, leaning into turns. */
export const pilot = (way, k, { on = 0.08, down = 4, fov = 62, lean = 0.6 } = {}) => {
  const here = way(k);
  const there = k + on <= 1 ? way(k + on) : way(1).map((v, i) => v + (way(1)[i] - way(1 - on)[i]) * ((k + on - 1) / on));
  const c = look(here, [there[0], there[1] - down, there[2]], fov);
  const a = way(Math.max(0, k - 0.02));
  const b = way(Math.min(1, k + 0.02));
  const turn = Math.atan2(-(there[0] - here[0]), -(there[2] - here[2])) - Math.atan2(-(b[0] - a[0]), -(b[2] - a[2]));
  c.roll = Math.max(-0.2, Math.min(0.2, Math.atan2(Math.sin(turn), Math.cos(turn)) * lean));
  return c;
};
export const setTime = (film, t) => film.run(`game.state.setTime(${t}); game.broadcast({ type: 'time', time: ${t} })`);

/** The last thing Pip built: its name and corners. */
export const lastBuild = (film) => film.run('const o=[...game.state.objects.values()].filter(o=>!o.natural).at(-1);return o&&{name:o.name,min:o.min,max:o.max}');

/**
 * The best way round a build: circles it at a few angles and takes the one where least stands in between, the light comes
 * from the side or the front, and nothing touches the camera. Gives a function of k (0 to 1).
 */
export async function around(film, { min, max }, { fov = 50, sweep = 70, rise = [0.35, 0.8], close = 1.12, from, sun = 1, aim = 0.5, flip = false } = {}) {
  const mid = min.map((v, i) => (v + max[i] + 1) / 2);
  const size = min.map((v, i) => max[i] + 1 - v);
  const aspect = film.width / film.height;
  const half = Math.tan((fov * Math.PI) / 360);
  const wide = Math.hypot(size[0], size[2]);
  const far = Math.max((size[1] * 0.62) / half, (wide * 0.5) / (half * aspect)) * close + wide * 0.32;
  const target = [mid[0], min[1] + size[1] * aim, mid[2]];
  const place = (a, k) => [mid[0] + Math.cos(a) * far, min[1] + 1.5 + size[1] * (rise[0] + (rise[1] - rise[0]) * k) + far * 0.1 * k, mid[2] + Math.sin(a) * far];
  const turn = (sweep * Math.PI) / 180;
  let start = from;
  if (start === undefined) {
    const list = Array.from({ length: 36 }, (_, i) => (i / 36) * Math.PI * 2);
    const scores = await film.ev(`(() => { const w = speechcraft.world; const solid = (p) => { const b = w.getBlock(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])); return b && b !== 10 && !(b >= 200 && b <= 215 && b > 209) && b !== 20 && b !== 21; };
      const box = ${JSON.stringify([min, max])}; const inBox = (p) => p.every((v, i) => v >= box[0][i] - 0.5 && v <= box[1][i] + 1.5);
      return ${JSON.stringify(list.map((a) => [0, 0.33, 0.66, 1].map((k) => place(a + turn * k * (flip ? -1 : 1), k))))}.map((spots) => { let bad = 0; for (const s of spots) {
        for (const d of [[0,0,0],[1.4,0,0],[-1.4,0,0],[0,1.2,0],[0,-1.2,0],[0,0,1.4],[0,0,-1.4]]) if (solid(s.map((v, i) => v + d[i]))) bad += 6;
        for (const t of [[.5,.5,.5],[.1,.3,.5],[.9,.3,.5],[.5,.3,.1],[.5,.3,.9],[.5,.9,.5],[.2,.7,.2],[.8,.7,.8]]) { const to = t.map((v, i) => box[0][i] + (box[1][i] + 1 - box[0][i]) * v); const n = 80; for (let i = 2; i < n; i++) { const p = s.map((v, j) => v + (to[j] - v) * i / n); if (inBox(p)) break; if (solid(p)) { bad += 1; break; } } } } return bad; }); })()`);
    // The sun is in the east (+x) in the morning and in the west in the evening, always a little to the south (+z).
    const light = await film.run('return game.state.time');
    const sunAt = Math.atan2(0.35, light < 0.5 ? 1 : -1);
    const score = (i) => scores[i] - sun * 2.2 * Math.cos(list[i] + (turn / 2) * (flip ? -1 : 1) - sunAt - 0.7);
    start = list[list.map((_, i) => i).sort((a, b) => score(a) - score(b))[0]];
    film.blocked = Math.min(...scores);
  }
  return (k) => look(place(start + turn * k * (flip ? -1 : 1), k), target, fov);
}
