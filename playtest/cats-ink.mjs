// Pictures of the inked cat people, in a browser nobody sees, to playtest/out/cats-ink.
//   node playtest/cats-ink.mjs                     every set for everybody
//   node playtest/cats-ink.mjs turn,face cat-man   only those sets, only him. Sets: turn, face, talk, walk, far, close, pose, light, all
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
    pose: [[{ pose: 'sit', turn: 30 }, { pose: 'sit', turn: 90 }, { pose: 'sit', turn: 150 }, { pose: 'ground', turn: 40 }, { pose: 'ground', turn: 90 }, { pose: 'reach', turn: 40 }].map((s) => ({ ...whole, w: 560, ...s }))],
    light: [[0, 42, 90, 180, -42].map((turn) => ({ ...whole, turn, light: true })), [0, 38, 90].map((turn) => ({ ...head, turn, light: true }))],
    close: [[{ y: t * 0.72, turn: 20 }, { y: t * 0.47, turn: -35 }, { y: t * 0.16, turn: 30 }].map((s) => ({ ids: [id], w: 760, h: 760, tall: 0.62, ...s }))],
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
    } else if (set === 'cost') console.log(await page.evaluate(() => window.cost()).then((l) => l.map((x) => JSON.stringify(x)).join('\n'))));
    else for (const id of ids) await save(`${id}-${set}`, rows(set, id));
  }
} finally { await browser?.close(); if (lock) fs.rmdirSync(lock); }
