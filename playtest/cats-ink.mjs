// Pictures of the inked cat people, in a browser nobody sees, to playtest/out/cats-ink.
//   node playtest/cats-ink.mjs                     every set for everybody
//   node playtest/cats-ink.mjs turn,face cat-man   only those sets, only him. Sets: turn, face, talk, walk, far, close, poses,
//   around, sun, light, cost, film-<pose>, all
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out', 'cats-ink');
fs.mkdirSync(out, { recursive: true });
const [sets = 'turn,face,talk,walk,far,all', ...who] = process.argv.slice(2);
const ids = who.length ? who : ['cat-girl', 'cat-woman', 'cat-boy', 'cat-man'];
const TALL = { 'cat-girl': 1.3, 'cat-woman': 1.7, 'cat-boy': 1.33, 'cat-man': 1.82 };

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', 'cats-ink.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});

/** What they do, when to look, what they hold, and how fast they go. */
const POSES = [['stand', 1], ['walk', 1.3, undefined, 1.4], ['sit', 2], ['ground', 2], ['stretch', 1.3], ['yawn', 1.4], ['dance', 0.9], ['reach', 0.6], ['carry', 1.2, 'basket', 1.2], ['nap', 3], ['fish', 2, 'fish'], ['flute', 2, 'flute'], ['stalk', 1.5, undefined, 0.6], ['sweep', 0.7, 'broom'], ['pounce', 0.33]];
const STEP = { pounce: 0.6, reach: 0.8, walk: 1, carry: 1, sweep: 1.5, fish: 5, nap: 4, yawn: 3, stretch: 3 };
function rows(set, id) {
  const t = TALL[id];
  const whole = { ids: [id], w: 430, h: 900, y: t * 0.555, tall: t * 1.2 };
  const head = { ids: [id], w: 520, h: 560, y: t - 0.1, tall: 0.48 };
  return {
    turn: [[0, 42, 90, 180, -42].map((turn) => ({ ...whole, turn }))],
    face: [[{ turn: 0 }, { turn: 38 }, { turn: 90 }, { turn: -38 }].map((s) => ({ ...head, ...s })), [{ turn: 15, face: ['ahead', 'wide'] }, { turn: -25, face: ['left', 'open'] }, { turn: 0, face: ['shut', 'rest'] }, { turn: 25, face: ['glad', 'grin'] }].map((s) => ({ ...head, ...s }))],
    talk: [[0.5, 1.1, 1.7, 2.3, 2.9].map((seconds, i) => ({ ...whole, turn: [0, 20, -30, 40, 0][i], mouth: 0.8, seconds: 0.6 }))],
    walk: [[70, 70, 30, -60, 160].map((turn) => ({ ...whole, turn, speed: 1.3, seconds: 0.85 }))],
    far: [[0, 42, 90, 180].map((turn) => ({ ids: [id], w: 300, h: 330, y: t / 2, tall: 2, far: 6, above: 0.1, turn, plain: false })), [0, 42].map((turn) => ({ ids: [id], w: 600, h: 660, y: t * 0.6, tall: 2, far: 2.6, above: 0.1, turn, plain: false, time: turn ? 0.0 : 0.4 }))],
    poses: [POSES.slice(0, 7), POSES.slice(7)].map((r) => r.map(([pose, seconds, holds, speed = 0]) => ({ ...whole, w: 460, h: 620, y: t * 0.56, tall: t * 1.36, turn: 32, pose, seconds, holds, speed }))),
    around: [['sit', 2], ['ground', 2], ['nap', 2], ['fish', 2, 'fish']].map(([pose, seconds, holds]) => [0, 90, 180, -60].map((turn) => ({ ...whole, w: 560, h: 430, y: t * 0.33, tall: t * 0.95, turn, pose, seconds, holds }))),
    sun: [20, 200].map((turn) => [0.27, 0.35, 0.45, 0.6, 0.73, 0.9].map((time) => ({ ...whole, w: 360, h: 640, turn, time, plain: false }))),
    light: [[0, 42, 90, 180, -42].map((turn) => ({ ...whole, turn, light: true })), [0, 38, 90].map((turn) => ({ ...head, turn, light: true }))],
    close: [[{ y: t * 0.72, turn: 20 }, { y: t * 0.47, turn: -35 }, { y: t * 0.16, turn: 30 }].map((s) => ({ ids: [id], w: 760, h: 760, tall: 0.62, ...s }))],
    ...Object.fromEntries(POSES.map(([pose, , holds, speed = 0]) => [`film-${pose}`, [0, 1].map((row) => Array.from({ length: 10 }, (_, i) => ({ ...whole, w: 300, h: 420, y: t * 0.56, tall: t * 1.4, turn: 32, pose, holds, speed, seconds: (row * 10 + i + 0.5) * (STEP[pose] ?? 2) / 12 })))])),
  }[set];
}

const lock = process.env.BROWSER_LOCK;
const bolt = async () => { for (;;) { try { fs.mkdirSync(lock); return; } catch { await new Promise((r) => setTimeout(r, 1000)); } } };
if (lock) await bolt();
let browser;
try {
  browser = await startBrowser({ software: false });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 3000)); });
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: outputFiles[0].text });
  const save = async (name, r) => {
    const data = await page.evaluate((x) => window.sheet(x), r);
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    console.log(path.join(out, `${name}.png`));
  };
  for (const set of sets.split(',')) {
    if (set === 'all') {
      const group = { ids: ['cat-girl', 'cat-woman', 'cat-man', 'cat-boy'], w: 1700, h: 1000, y: 0.98, tall: 2.25, gap: 0.95 };
      await save('all', [[{ ...group, turn: 8 }], [{ ...group, turn: -35, h: 900, plain: false, time: 0.4 }]]);
    } else if (set === 'cost') console.log(await page.evaluate(() => window.cost()).then((l) => l.map((x) => JSON.stringify(x)).join('\n')));
    else for (const id of ids) await save(`${id}-${set}`, rows(set, id));
  }
} finally { await browser?.close(); if (lock) fs.rmdirSync(lock); }
