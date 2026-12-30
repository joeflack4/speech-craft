// How long frames take at three fixed places, on this computer's graphics card, in a browser nobody sees. For numbers
// to compare before and after a change (docs/testing.md). What CI checks without a card is `npm run draw-cost`.
//   npm run frames                          measure, print and save under playtest/out/frames
//   npm run frames -- --compare last        and compare with the result saved before (or with --compare <file>)
//   npm run frames -- --against main        measure that commit and this folder in turns, and compare
//   --rounds 3     times over; the spread between them says what is noise
//   --seconds 15   measured at each place in each round, while the view turns once round
//   --distance 8   --detail normal   --size 1920x1080
//   --software     draw without the card, to try the command where there is none
//   --no-build     the game is built already
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startServer } from './lib/quiet.mjs';
import { PLACES, drawn, goTo, openScene, writeScene } from './lib/scene.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESULTS = path.join(root, 'playtest', 'out', 'frames');
const fail = (why) => { console.error(why); process.exit(2); };

const args = process.argv.slice(2);
const options = { rounds: '3', seconds: '15', distance: '8', detail: 'normal', size: '1920x1080', compare: '', against: '' };
const flags = { software: false, 'no-build': false };
for (let i = 0; i < args.length; i++) {
  const name = args[i].replace(/^--/, '');
  if (name in flags) flags[name] = true;
  else if (name in options && args[i + 1] !== undefined) options[name] = args[++i];
  else fail(`Unknown option ${args[i]}. See the top of playtest/frames.mjs.`);
}
const rounds = Number(options.rounds);
const seconds = Number(options.seconds);
const distance = Number(options.distance);
const [width, height] = options.size.split('x').map(Number);
if (![rounds, seconds, distance, width, height].every((n) => Number.isInteger(n) && n > 0)) fail('--rounds, --seconds, --distance and --size take whole numbers.');
if (!['normal', 'high', 'low'].includes(options.detail)) fail('--detail is normal, high or low.');
if (options.compare && options.against) fail('Use --compare or --against, not both.');
const settings = { detail: options.detail, distance, size: options.size, seconds };

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const build = (dir) => {
  console.log(`Building ${dir === root ? 'this folder' : path.relative(root, dir)}...`);
  const { status, stdout, stderr } = spawnSync('npm run build', { cwd: dir, shell: true, encoding: 'utf8' });
  if (status !== 0) throw new Error(`The build failed:\n${stdout}\n${stderr}`);
};

/** An older commit, built in a folder of its own inside this one, so that it finds the libraries installed here. */
function checkOut(ref) {
  let sha;
  try { sha = git('rev-parse', '--verify', '--short', `${ref}^{commit}`); } catch { fail(`No commit called ${ref}.`); }
  const dir = path.join(root, 'playtest', 'out', 'against', sha);
  const scope = path.join(dir, 'node_modules', '@speech-craft');
  const remove = () => {
    // The links first, so that nothing is followed through them.
    for (const name of fs.existsSync(scope) ? fs.readdirSync(scope) : []) {
      const link = path.join(scope, name);
      if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
    }
    if (fs.existsSync(dir) && spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: root }).status) console.log(`Could not remove ${dir}; remove it with: git worktree remove --force`);
  };
  remove();
  git('worktree', 'add', '--detach', dir, sha);
  try {
    if (spawnSync('git', ['diff', '--quiet', sha, '--', 'package-lock.json'], { cwd: root }).status) console.log(`Note: the libraries have changed since ${ref}; its build uses the ones installed now.`);
    // Its own packages, not this folder's, under their names.
    fs.mkdirSync(scope, { recursive: true });
    for (const folder of fs.readdirSync(path.join(dir, 'packages'))) {
      const file = path.join(dir, 'packages', folder, 'package.json');
      if (!fs.existsSync(file)) continue;
      const { name } = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!name.startsWith('@speech-craft/')) continue;
      const link = path.join(dir, 'node_modules', ...name.split('/'));
      fs.symlinkSync(path.join(dir, 'packages', folder), link, 'junction');
    }
    build(dir);
  } catch (err) { remove(); throw err; }
  return { dir, sha, remove };
}

/** Headless always: a window is never shown. The frame rate isn't held to a screen's, so a frame takes what it takes. */
async function launch() {
  const card = flags.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--enable-gpu', '--force_high_performance_gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : process.platform === 'darwin' ? ['--use-angle=metal'] : [])];
  const quiet = ['--mute-audio', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
  const wanted = process.env.PLAYTEST_BROWSER ? [process.env.PLAYTEST_BROWSER] : process.platform === 'win32' ? ['msedge', 'chrome', 'chromium'] : ['chromium', 'chrome'];
  let last;
  for (const channel of wanted) {
    try { return await chromium.launch({ headless: true, channel, args: [...quiet, ...card] }); } catch (err) { last = err; }
  }
  throw new Error(`No browser to run in. Try "npx playwright-core install chromium". ${last?.message ?? ''}`);
}

const cardName = (page) => page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL';
});

/**
 * Turns the view once round in `ms`, and returns how long each frame took. Each frame waits until the card has drawn it
 * (a dot of the picture is read back), or frames would be handed over in a rush and waited for in one lump.
 */
const turn = (page, place, ms) => page.evaluate(({ yaw, ms }) => new Promise((done) => {
  const gaps = [];
  let first;
  let last;
  let hidden = document.visibilityState !== 'visible';
  const gl = document.getElementById('game').getContext('webgl2');
  const dot = new Uint8Array(4);
  // Asked for after the game's own, so this runs after the game has drawn.
  const step = () => {
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
    const now = performance.now();
    first ??= now;
    if (last !== undefined) gaps.push(now - last);
    last = now;
    hidden ||= document.visibilityState !== 'visible';
    window.speechcraft.player.yaw = yaw + ((now - first) / ms) * Math.PI * 2;
    if (now - first < ms) return requestAnimationFrame(step);
    window.speechcraft.player.yaw = yaw;
    const s = window.speechcraft.stats();
    done({ gaps, hidden, draws: s.draws, triangles: s.triangles });
  };
  requestAnimationFrame(step);
}), { yaw: place.yaw, ms });

function summary({ gaps, hidden, draws, triangles }) {
  const sorted = [...gaps].sort((a, b) => a - b);
  const at = (share) => Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))].toFixed(2));
  const over = (ms) => Number(((100 * gaps.filter((g) => g > ms).length) / gaps.length).toFixed(2));
  return { frames: gaps.length, median: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1), over16: over(16.7), over33: over(33.4), hidden, draws, triangles };
}

/** One visit of the game in `dir` to the three places. */
async function visit(dir) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-craft-frames-'));
  let server;
  let browser;
  try {
    writeScene(data);
    server = await startServer(data, path.join(data, 'server.log'), dir);
    browser = await launch();
    const { page, errors } = await openScene(browser, server.url, { viewport: { width, height }, detail: options.detail, distance, calm: false });
    const card = await cardName(page);
    const places = {};
    for (const place of PLACES) {
      await goTo(page, place);
      await drawn(page, distance, { still: 5, timeout: 300_000 });
      // Warming up: everything round about is sent to the card and the shaders are made.
      await turn(page, place, Math.min(seconds, 5) * 1000);
      places[place.id] = summary(await turn(page, place, seconds * 1000));
    }
    if (errors.length) console.log(`Errors in the page:\n  ${errors.join('\n  ')}`);
    return { card, places };
  } finally {
    await browser?.close();
    await server?.stop();
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const software = (card) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card);
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const spread = (list) => Math.max(...list) - Math.min(...list);
const of = (result, id, key) => result.rounds.map((r) => r[id][key]);
const COLUMNS = [['median', 'median'], ['p95', '95th'], ['p99', '99th'], ['worst', 'worst'], ['over16', '>16.7ms'], ['over33', '>33ms']];

function print(result, title) {
  console.log(`\n${title}: ${result.commit}, ${result.rounds.length} round${result.rounds.length > 1 ? 's' : ''} of ${result.settings.seconds} s a place (milliseconds a frame; the middle round)`);
  console.log(`${'place'.padEnd(9)}${COLUMNS.map(([, name]) => name.padStart(9)).join('')}   frames`);
  for (const { id } of PLACES) {
    const cell = ([key]) => (key.startsWith('over') ? `${middle(of(result, id, key)).toFixed(1)}%` : middle(of(result, id, key)).toFixed(2)).padStart(9);
    console.log(`${id.padEnd(9)}${COLUMNS.map(cell).join('')}   ${Math.round(middle(of(result, id, 'frames')))}`);
  }
}

/**
 * The least a difference must be, in milliseconds and as a share, whatever the rounds say. The same code measured twice
 * differs this much, the slowest frames most of all.
 */
const LEAST = { median: [0.4, 0.1], p95: [1, 0.2], p99: [3, 0.4] };

/** A difference counts if it is over the least, over the rounds' own spread, and no round of one side reaches the other's. */
function compare(before, after) {
  const one = before.rounds.length < 2 || after.rounds.length < 2;
  console.log(`\nBefore (${before.commit}, ${before.when}) and after (${after.commit}), milliseconds a frame:`);
  const differs = ['card', 'detail', 'distance', 'size', 'seconds'].filter((k) => (k === 'card' ? before.card !== after.card : before.settings[k] !== after.settings[k]));
  if (differs.length) console.log(`NOT COMPARABLE: the two differ in ${differs.join(', ')}.`);
  if (one) console.log('With one round there is no spread to judge by, so these verdicts are weak. Use --rounds 3.');
  console.log(`${'place'.padEnd(9)}${'what'.padEnd(8)}${'before'.padStart(8)}${'after'.padStart(8)}${'change'.padStart(8)}  noise  verdict`);
  for (const { id } of PLACES) {
    for (const [key, name] of COLUMNS.slice(0, 3)) {
      const [a, b] = [of(before, id, key), of(after, id, key)];
      const [was, now] = [middle(a), middle(b)];
      const [ms, share] = LEAST[key];
      const noise = Math.max(spread(a), spread(b), ms, was * share);
      const change = now - was;
      const apart = change > 0 ? Math.min(...b) > Math.max(...a) : Math.max(...b) < Math.min(...a);
      const verdict = differs.length ? 'not comparable' : Math.abs(change) <= noise || !apart ? 'inside the noise' : `${change > 0 ? 'SLOWER' : 'faster'} by ${Math.round((Math.abs(change) / was) * 100)}%`;
      console.log(`${id.padEnd(9)}${name.padEnd(8)}${was.toFixed(2).padStart(8)}${now.toFixed(2).padStart(8)}${`${change > 0 ? '+' : ''}${change.toFixed(2)}`.padStart(8)}  ${noise.toFixed(2).padStart(5)}  ${verdict}`);
    }
    console.log(`${id.padEnd(9)}draw calls ${before.rounds[0][id].draws} to ${after.rounds[0][id].draws}, triangles ${before.rounds[0][id].triangles} to ${after.rounds[0][id].triangles} (from the last frame)`);
  }
}

function save(result) {
  fs.mkdirSync(RESULTS, { recursive: true });
  const file = path.join(RESULTS, `${result.when.replace(/[:.]/g, '-')}-${result.commit}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`Saved ${path.relative(root, file)}`);
}

// What to compare with is read before anything is measured, so that a wrong name is told at once.
let earlier;
if (options.compare) {
  const file = options.compare === 'last'
    ? fs.existsSync(RESULTS) && fs.readdirSync(RESULTS).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(RESULTS, f)).at(-1)
    : path.resolve(options.compare);
  if (!file || !fs.existsSync(file)) fail(options.compare === 'last' ? 'No result has been saved yet.' : `No file ${options.compare}.`);
  earlier = JSON.parse(fs.readFileSync(file, 'utf8'));
}

// How busy the card is before we start, where Nvidia's tool can say.
const smi = spawnSync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8' });
const busy = smi.status === 0 ? Math.max(...smi.stdout.trim().split('\n').map(Number)) : undefined;

const now = `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain', '--untracked-files=no') ? '+changes' : ''}`;
let old;
const sides = [];
try {
  if (!flags['no-build']) build(root);
  if (options.against) {
    old = checkOut(options.against);
    sides.push({ dir: old.dir, commit: old.sha, rounds: [] });
  }
  sides.push({ dir: root, commit: now, rounds: [] });
  // Before and after in turns, so that whatever else the computer does falls on both alike.
  for (let round = 1; round <= rounds; round++) {
    for (const side of sides) {
      console.log(`Round ${round} of ${rounds}: ${side.commit}`);
      const { card, places } = await visit(side.dir);
      side.card = card;
      side.rounds.push(places);
    }
  }
} finally {
  old?.remove();
}

const when = new Date().toISOString();
const results = sides.map(({ commit, card, rounds }) => ({ when, commit, card, software: software(card), busyBefore: busy, settings, rounds }));
if (options.against) earlier = results[0];
const result = results.at(-1);

console.log(`\nGraphics: ${result.card}`);
if (result.software) console.log('SOFTWARE DRAWING: no graphics card was used. These times say nothing about how the game runs on a computer with one.');
if (result.rounds.some((r) => Object.values(r).some((p) => p.hidden))) console.log('THE PAGE WAS HIDDEN for part of the time, so the browser may have held it back. Do not trust these times.');
else console.log('The page counted as visible to the browser throughout (no window is shown).');
if (PLACES.some(({ id }) => middle(of(result, id, 'median')) > 500)) console.log('FRAMES CAME ABOUT A SECOND APART OR WORSE: the page looks held back by the browser.');
if (busy !== undefined && busy > 15) console.log(`THE CARD WAS ${busy}% BUSY before this started (a game or a video?). Do not trust these times.`);
else console.log(`${busy === undefined ? 'How busy the card was is not known' : `The card was ${busy}% busy before the start`}. Times taken while somebody plays or does other heavy work are not to be trusted.`);
if (options.against) print(results[0], 'Before');
print(result, options.against ? 'After' : 'Frame times');
if (earlier) compare(earlier, result);
for (const each of results) save(each);
