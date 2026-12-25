/**
 * Plays one fixed scene in headless Edge (software drawing) and measures it. Nothing shows on screen.
 *   npx tsx packages/client/bench/run.ts <scene> [--root <built copy>] [--detail low|normal|auto] [--port 8320] [--shots <folder>] [--frames 60] [--slow 4]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { GENERATOR } from '@speech-craft/shared';
import { SCENES, SEED, setup, type Scene } from './scenes';

const arg = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : or; };
const scene = process.argv[2] as Scene;
if (!SCENES.includes(scene)) throw new Error(`scene: ${SCENES.join(', ')}`);
const root = resolve(arg('root', '.'));
const port = Number(arg('port', '8320'));
const shots = arg('shots', '');
const frames = Number(arg('frames', '60'));
const detail = arg('detail', 'normal');
const [width, height] = arg('size', '1280,720').split(',').map(Number);
// For trying things out: a script run in the page before it loads, and one run once the view is complete.
const pre = arg('pre', '');
const probe = arg('probe', '');
// Times over how much slower the page's own thread is made to run.
const slow = Number(arg('slow', '1'));
const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A game already on the port would be measured instead of this one.
if (await fetch(`http://127.0.0.1:${port}/api/health`).then(() => true, () => false)) throw new Error(`port ${port} is in use`);
const s = setup(scene);
const dir = mkdtempSync(join(tmpdir(), 'sc-bench-'));
writeFileSync(join(dir, 'world.json'), JSON.stringify({ version: 1, seed: SEED, generator: GENERATOR, time: 0.45, edits: s.edits }));
const server = spawn('node', [join(root, 'packages/server/dist/server.cjs')], {
  env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, AGENT: 'stub', FRIENDS_HOST: '127.0.0.1', CLIENT_DIR: join(root, 'packages/client/dist') },
  stdio: ['ignore', 'ignore', 'inherit'],
});
await sleep(1200);
// Port 0: Edge picks its own debugging port and writes it in the profile.
const profile = join(dir, 'edge');
const browser = spawn(EDGE, ['--headless=new', '--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-gpu-vsync', '--disable-frame-rate-limit',
  '--enable-precise-memory-info', `--window-size=${width},${height}`, '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
try {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 40 && !existsSync(portFile); i++) await sleep(300);
  await sleep(300);
  const debug = readFileSync(portFile, 'utf8').split('\n')[0];
  const tab = ((await (await fetch(`http://127.0.0.1:${debug}/json`)).json()) as any[]).find((t) => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0;
  const waiting = new Map<number, (v: any) => void>();
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); waiting.get(m.id)?.(m.result); };
  const cmd = (method: string, params = {}) => new Promise<any>((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (x: string) => {
    const r = await cmd('Runtime.evaluate', { expression: x, userGesture: true, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result?.value;
  };
  // Never take the real mouse or speak aloud.
  const quiet = 'HTMLCanvasElement.prototype.requestPointerLock=()=>Promise.resolve();if(window.speechSynthesis)speechSynthesis.speak=()=>{};';
  const hooks = `(()=>{
    localStorage.setItem('speech-craft-settings', JSON.stringify({ avatar: false, music: false, sounds: false, lantern: false, detail: '${detail}' }));
    // What moves by itself on the server is left out, so that every run sees the same.
    const Socket = WebSocket;
    window.WebSocket = class extends Socket {
      set onmessage(f) {
        window.deliver = (m) => f({ data: JSON.stringify(m) });
        super.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'welcome') window.deliver({ ...m, entities: [] }); else if (!/^(entity_|time|agent|feature|chat)/.test(m.type)) f(e); };
      }
    };
    // Reading a pixel back after each frame waits for the drawing to be done, so frames can't pile up unseen.
    // Freezing the clock stops everything that moves, for pictures.
    const raf = requestAnimationFrame.bind(window), one = new Uint8Array(4);
    let gl;
    window.requestAnimationFrame = (cb) => raf((t) => {
      const t0 = performance.now();
      cb(window.frozen ?? t);
      // The page's own share of the frame: working out and handing over the drawing.
      window.own = (window.own ?? 0) + performance.now() - t0;
      gl ??= document.getElementById('game')?.getContext('webgl2');
      gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
    });
  })();`;
  await cmd('Page.enable');
  // The same picture size every time, whatever the window comes out as.
  await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: quiet + hooks + pre });
  await cmd('Page.navigate', { url: `http://127.0.0.1:${port}` });
  await sleep(1500);
  await ev(quiet);
  await cmd('Emulation.setCPUThrottlingRate', { rate: slow });

  const first = scene === 'critters' ? s.views[0] : s.path(0);
  const pose = `(p)=>{const g=speechcraft.player;g.flying=true;g.pos=[...p.pos];g.vel=[0,0,0];g.yaw=p.yaw;g.pitch=p.pitch;}`;
  const viewMs = await ev(`new Promise((done)=>{
    const t0=performance.now(); let posed=false, calm=0, at=0;
    document.getElementById('play').click();
    const step=()=>{ const st=speechcraft.player&&speechcraft.stats();
      if(st){ if(!posed){(${pose})(${JSON.stringify(first)});posed=true;} else if(st.pending===0&&st.chunks>0){ if(!calm++) at=performance.now(); if(calm>3) return done(Math.round(at-t0)); } else calm=0; }
      if(performance.now()-t0>40000) return done(-1); requestAnimationFrame(step); };
    requestAnimationFrame(step); })`);
  await ev(`window.deliver({type:'entity_spawn',entities:${JSON.stringify(s.entities)}})`);
  if (probe) await ev(probe);
  await sleep(500);

  const poses = Array.from({ length: frames }, (_, i) => s.path(i / frames));
  const run = await ev(`new Promise((done)=>{
    const poses=${JSON.stringify(poses)}, pose=${pose}; let i=0, last=0; const ms=[], own=[], draws=[], tris=[]; const t0=performance.now();
    const step=()=>{ const t=performance.now(); if(i>2){ms.push(t-last); own.push(window.own); const st=speechcraft.stats(); draws.push(st.draws); tris.push(st.triangles);} last=t; window.own=0;
      if(i<poses.length&&performance.now()-t0<25000){pose(poses[i++]); requestAnimationFrame(step);} else done({ms,own,draws,tris}); };
    requestAnimationFrame(step); })`);
  const at = (list: number[], q: number) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(q * list.length))] * 10) / 10;

  // From a block changed to the frame that shows it.
  await ev(`(${pose})(${JSON.stringify(first)})`);
  const edits: number[] = await ev(`(async()=>{ const g=speechcraft.game, p=speechcraft.player, out=[];
    const frame=()=>new Promise((r)=>requestAnimationFrame(r));
    const settle=async()=>{ for(let i=0;i<60&&speechcraft.stats().pending>0;i++) await frame(); };
    const x=Math.floor(p.pos[0]), y=Math.floor(p.pos[1])-1, z=Math.floor(p.pos[2])-4;
    for(let i=0;i<8;i++){ await settle(); await frame();
      const before=new Set(g.scene.children), t0=performance.now(); g.edit([x+(i%4),y,z,speechcraft.world.getBlock(x+(i%4),y,z)?0:4]);
      // Until a chunk has a new mesh, and the frame with it has been drawn.
      for(let k=0;k<600&&g.scene.children.every((c)=>before.has(c));k++) await new Promise((r)=>setTimeout(r,1));
      await frame(); out.push(performance.now()-t0); }
    return out; })()`);

  const memory = await ev(`(()=>{let bytes=0,meshes=0;const seen=new Set();speechcraft.game.scene.traverse((o)=>{const g=o.geometry;if(!o.isMesh&&!o.isPoints)return;meshes++;if(seen.has(g))return;seen.add(g);
    for(const a of Object.values(g.attributes))bytes+=a.array.byteLength; if(g.index)bytes+=g.index.array.byteLength;});return {heapMB:Math.round(performance.memory.usedJSHeapSize/1e6),geometryMB:+(bytes/1e6).toFixed(1),meshes,chunks:speechcraft.stats().chunks};})()`);

  if (shots) {
    mkdirSync(shots, { recursive: true });
    await ev(`document.head.insertAdjacentHTML('beforeend','<style>#hud,#tint,#hurt{display:none!important}</style>')`);
    // By day, and by night. The cave is the same either way, but is taken both times.
    for (const [name, time] of [['day', 0.45], ['night', 0.02]] as const) {
      for (let v = 0; v < s.views.length; v++) {
        await ev(`window.frozen=undefined; (${pose})(${JSON.stringify(s.views[v])}); window.deliver({type:'time',time:${time}})`);
        await ev(`new Promise((done)=>{let k=0,calm=0;const step=()=>{k++; calm=speechcraft.stats().pending?0:calm+1; if(calm>6||k>300) done(); else requestAnimationFrame(step);};requestAnimationFrame(step);})`);
        // The same moment for everything that moves.
        await ev(`window.frozen=1e9; new Promise((r)=>setTimeout(r,600))`);
        const shot = await cmd('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(shots, `${scene}-${name}-${v}.png`), Buffer.from(shot.data, 'base64'));
      }
    }
  }

  console.log(JSON.stringify({
    scene, detail, frames: run.ms.length, median: at(run.ms, 0.5), p95: at(run.ms, 0.95), page: at(run.own, 0.5), draws: at(run.draws, 0.5), triangles: at(run.tris, 0.5),
    edit: at(edits, 0.5), editWorst: at(edits, 1), firstView: viewMs, ...memory,
  }));
  ws.send(JSON.stringify({ id: ++n, method: 'Browser.close' }));
  await sleep(400);
} finally {
  browser.kill();
  server.kill();
}
process.exit(0);
