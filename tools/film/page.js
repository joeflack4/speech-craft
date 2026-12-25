// Put into the page before the game's own code. No mouse, no voice; the page's clock can be held and moved a frame at a time.
(() => {
  if (window.film || window !== top) return;
  HTMLCanvasElement.prototype.requestPointerLock = () => Promise.resolve();
  if (window.speechSynthesis) speechSynthesis.speak = () => {};
  const real = { now: performance.now.bind(performance), date: Date.now, raf: window.requestAnimationFrame.bind(window), st: window.setTimeout.bind(window), si: window.setInterval.bind(window), ct: window.clearTimeout.bind(window) };
  let held = false, t = 0, dateAt = 0, next = 1e9;
  const jobs = new Map();
  let frames = [];
  performance.now = () => (held ? t : real.now());
  Date.now = () => (held ? Math.floor(dateAt + t) : real.date());
  window.requestAnimationFrame = (f) => { if (held) { frames.push(f); return frames.length; } return real.raf((n) => (held ? frames.push(f) : f(n))); };
  window.setTimeout = (f, ms = 0, ...a) => { if (!held) return real.st(f, ms, ...a); jobs.set(++next, { due: t + ms, run: () => f(...a) }); return next; };
  window.setInterval = (f, ms = 0, ...a) => { if (!held) return real.si(f, ms, ...a); jobs.set(++next, { due: t + ms, every: Math.max(1, ms), run: () => f(...a) }); return next; };
  window.clearTimeout = window.clearInterval = (id) => { jobs.delete(id); real.ct(id); };

  const film = (window.film = { seen: 0, park: null, free: false, cam: null, socket: null });
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...a) {
      super(...a);
      film.socket = this;
      this.addEventListener('message', (e) => { if (typeof e.data === 'string' && e.data.includes('"film:sync"')) film.seen = JSON.parse(e.data).data; });
    }
    send(data) {
      // The camera is a player too. Where the server thinks it is: out of the way.
      if (film.park && typeof data === 'string' && data.startsWith('{"type":"state"')) data = JSON.stringify({ type: 'state', ...film.park });
      super.send(data);
    }
  };
  const wait = (ms) => new Promise((r) => real.st(r, ms));
  // A turn of the page's own work, much shorter than a timer's least wait.
  const channel = new MessageChannel();
  const turns = [];
  channel.port1.onmessage = () => turns.shift()?.();
  const turn = () => new Promise((r) => { turns.push(r); channel.port2.postMessage(0); });

  let encoder, chunks = [], small, ctx, frameNo = 0, three = null, last = null;
  film.setup = () => {
    const { game } = speechcraft;
    game.scene.onBeforeRender = (renderer, scene, camera) => {
      three = { renderer, scene, camera };
      // Your own hand hangs in front of the camera.
      if (!film.hand) for (const o of scene.children) if (o.type === 'Group' && o.position.equals(camera.position)) o.visible = false;
      // Name signs are for playing.
      if (!film.tags) for (const o of scene.children) { if (o.isSprite) o.visible = false; else if (o.type === 'Group') for (const p of o.children) if (p.isSprite) p.visible = false; }
      if (film.free || !film.cam) return;
      if (film.cam.roll) { camera.rotation.z = film.cam.roll; camera.updateMatrixWorld(true); }
    };
    // The lines round the block that is aimed at.
    for (const o of game.scene.children) if (o.isLineSegments && o.material.color.getHex() === 0xffe28a) o.material.visible = false;
    film.sun = game.scene.children.find((o) => o.isDirectionalLight);
  };
  film.hold = () => { t = real.now(); dateAt = real.date() - t; held = true; };
  film.info = () => { const gl = document.createElement('canvas').getContext('webgl2'); const x = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(x.UNMASKED_RENDERER_WEBGL); };

  const eye = [0, 0, 0];
  let owned = false;
  function aim() {
    const { player } = speechcraft;
    if (film.free) { if (owned) { delete player.eye; delete player.update; owned = false; } return; }
    if (!owned) { Object.defineProperty(player, 'eye', { configurable: true, get: () => [...eye] }); player.update = () => {}; owned = true; }
    const c = film.cam;
    eye[0] = c.pos[0]; eye[1] = c.pos[1]; eye[2] = c.pos[2];
    // Its feet are far up, or its own soft shadow would run along the ground.
    player.pos = [c.pos[0], c.pos[1] + 90, c.pos[2]];
    player.yaw = c.yaw; player.pitch = c.pitch; player.flying = true;
    if (three && three.camera.fov !== c.fov) { three.camera.fov = c.fov; three.camera.updateProjectionMatrix(); }
  }
  function runFrame() { const list = frames; frames = []; for (const f of list) f(t); }
  function runTimers(end) {
    for (;;) {
      let id, job;
      for (const [k, j] of jobs) if (j.due <= end && (!job || j.due < job.due)) { id = k; job = j; }
      if (!job) return;
      t = Math.max(t, job.due);
      if (job.every) job.due += job.every; else jobs.delete(id);
      job.run();
    }
  }
  /** One step: `subs` game steps of `dt` ms (their server messages are here once `seen` reaches `sync`), then the picture. */
  film.step = async ({ cam, dt, subs = 1, sync, shoot }) => {
    const until = real.now() + 15000;
    while (film.seen < sync) { await turn(); if (real.now() > until) throw new Error(`no news from the server: ${film.seen} of ${sync}`); }
    if (cam) film.cam = cam;
    aim();
    const end = t + dt;
    const from = t;
    for (let i = 1; i <= subs; i++) { runTimers(from + (dt * i) / subs); t = from + (dt * i) / subs; if (i < subs) runFrame(); }
    t = end;
    runFrame();
    // Nothing half built: wait for every piece of land and draw the same moment again.
    let again = 0;
    while (speechcraft.stats().pending) { await wait(1); runFrame(); again++; if (real.now() > until) throw new Error('the land was never ready'); }
    if (shoot) await film.shoot();
    return again;
  };
  /** How long a frame takes on this computer when nothing waits for anything: the game's own work and the drawing, to the last dot. */
  film.bench = async (n = 90) => {
    const gl = three.renderer.getContext();
    const dot = new Uint8Array(4);
    const times = [];
    for (let i = 0; i < n; i++) {
      const at = real.now();
      t += 1000 / 60;
      runFrame();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      times.push(real.now() - at);
      if (i % 10 === 9) await turn();
    }
    times.sort((a, b) => a - b);
    return { average: times.reduce((a, b) => a + b, 0) / n, median: times[n >> 1], worst5percent: times[Math.floor(n * 0.95)], calls: three.renderer.info.render.calls, triangles: three.renderer.info.render.triangles, canvas: [three.renderer.domElement.width, three.renderer.domElement.height] };
  };
  film.start = async ({ width, height, bitrate, probe }) => {
    chunks = []; frameNo = 0; last = null;
    small = new OffscreenCanvas(width, height);
    ctx = small.getContext('2d', { alpha: false, desynchronized: false });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    film.config = null;
    encoder = new VideoEncoder({
      output(chunk, meta) { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); chunks.push(b); if (meta?.decoderConfig) film.config = meta.decoderConfig; },
      error(e) { film.error = String(e); },
    });
    const config = { codec: 'avc1.640034', width, height, bitrate, framerate: 60, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: 'prefer-hardware', avc: { format: 'annexb' } };
    const ok = await VideoEncoder.isConfigSupported(config);
    encoder.configure(config);
    return ok.supported;
  };
  /** The game's canvas is twice as big each way, so four of its dots make one of the film's. It must be read in the same turn it was drawn. */
  film.shoot = async () => {
    three.renderer.render(three.scene, three.camera);
    ctx.drawImage(three.renderer.domElement, 0, 0, small.width, small.height);
    const frame = new VideoFrame(small, { timestamp: Math.round((frameNo * 1e6) / 60), duration: 16667 });
    encoder.encode(frame, { keyFrame: frameNo % 60 === 0 });
    frame.close();
    frameNo++;
    while (encoder.encodeQueueSize > 3) await turn();
    if (film.error) throw new Error(film.error);
  };
  const b64 = (list) => {
    const n = list.reduce((a, b) => a + b.length, 0);
    let s = '';
    for (const b of list) for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    return n ? btoa(s) : '';
  };
  film.take = () => { const out = b64(chunks); chunks = []; return out; };
  film.finish = async () => { await encoder.flush(); encoder.close(); return film.take(); };
  film.still = async () => {
    three.renderer.render(three.scene, three.camera);
    const c = new OffscreenCanvas(innerWidth, innerHeight);
    const x = c.getContext('2d', { alpha: false }); x.imageSmoothingQuality = 'high';
    x.drawImage(three.renderer.domElement, 0, 0, innerWidth, innerHeight);
    return b64([new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())]);
  };
  Object.defineProperty(film, 'three', { get: () => three });
})();
