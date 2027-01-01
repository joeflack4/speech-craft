// `npm run villagers`: the villager test room (docs/villager-room.md). Starts the speech service, the game's server
// with the room switched on, and a window; closing the window stops them all and frees the graphics card.
//   --no-window   for another browser: open the address that is printed, and press Ctrl+C to stop
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const require = createRequire(import.meta.url);
const env = process.env;
const port = Number(env.VILLAGER_PORT || 8477);
const own = path.join(root, '.villager-room');
fs.mkdirSync(own, { recursive: true });

const free = await new Promise((resolve) => {
  const probe = net.createServer().once('error', () => resolve(false));
  probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
});
if (!free) {
  console.error(`Something is already on port ${port}: is the villager room open already?`);
  process.exit(3);
}

// The page is built by the watcher below; these two are quick and only read once.
for (const workspace of ['@speech-craft/effects', '@speech-craft/server']) {
  const built = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build', '-w', workspace], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (built.status !== 0) process.exit(1);
}

// ---------- the speech service ----------
const python = env.VILLAGER_PYTHON || 'D:/_Storage/projects/speech-craft-video/work/venv-tts/Scripts/python.exe';
const clips = env.VILLAGER_CLIPS || 'D:/_Storage/projects/speech-craft-voices/voices/speech-craft';
let speech;
if (fs.existsSync(python)) {
  speech = spawn(python, ['-u', path.join('scripts', 'villagers', 'speech.py'), '--clips', clips, '--cache', path.join(own, 'voices'), '--parent', String(process.pid)], {
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...env, HF_HUB_OFFLINE: '1', PYTHONWARNINGS: 'ignore' },
  });
  speech.stderr.pipe(process.stderr, { end: false });
  const at = await new Promise((resolve) => {
    let said = '';
    speech.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      const found = /listening on (\d+)/.exec((said += chunk));
      if (found) { said = ''; resolve(found[1]); }
    });
    speech.once('exit', () => resolve(undefined));
    speech.once('error', () => resolve(undefined));
    setTimeout(() => resolve(undefined), 15_000).unref();
  });
  if (at) env.VILLAGER_TTS_URL = `http://127.0.0.1:${at}`;
  else console.warn('The speech service did not start: the villagers babble instead.');
} else console.warn(`No Python at ${python}: the villagers babble instead. Set VILLAGER_PYTHON.`);

// ---------- the page, rebuilt when a file changes, so that "Reload" shows it ----------
const { build } = await import('vite');
const watcher = await build({ root: path.join(root, 'packages', 'client'), configFile: path.join(root, 'packages', 'client', 'vite.config.ts'), logLevel: 'warn', build: { watch: {} } });
await new Promise((resolve, reject) => {
  watcher.on('event', (event) => {
    if (event.code === 'END') resolve();
    if (event.code === 'ERROR') reject(event.error);
  });
});

// ---------- the server, in this process ----------
Object.assign(env, { VILLAGER_ROOM: '1', PORT: String(port), HOST: '127.0.0.1', CLIENT_DIR: path.join(root, 'packages', 'client', 'dist') });
// Never on the internet, whatever a .env says.
delete env.HOSTED;
require(path.join(root, 'packages', 'server', 'dist', 'server.cjs'));
const url = `http://127.0.0.1:${port}/?villagers`;
for (let i = 0; i < 100; i++) {
  if (await fetch(`http://127.0.0.1:${port}/api/villager-room`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 100));
}
console.log(`The villager room is at ${url}`);

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  speech?.kill();
  void watcher.close();
  // The server's own way out: it saves and leaves.
  process.emit('SIGTERM');
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', stop);
process.on('exit', () => speech?.kill());

if (!process.argv.includes('--no-window')) {
  const electron = path.join(root, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
  if (fs.existsSync(electron)) {
    const window = spawn(electron, [path.join(root, 'scripts', 'villagers', 'window.cjs'), url, path.join(own, 'window')], { stdio: 'inherit' });
    window.once('exit', stop);
  } else console.warn(`No app window (node node_modules/electron/install.js fetches it). Open ${url} yourself.`);
}
