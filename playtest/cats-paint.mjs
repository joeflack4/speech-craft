// Pictures of the watercolour cat people, in a browser nobody sees, to playtest/out/cats-paint.
//   node playtest/cats-paint.mjs                   everything
//   node playtest/cats-paint.mjs cat-woman         only them
//   node playtest/cats-paint.mjs --sets turn,face  only those sets: turn, face, move, pose, far, all
// BROWSER_LOCK names a folder to make while the browser runs, where several helpers take turns.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out', 'cats-paint');
fs.mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const at = args.indexOf('--sets');
const sets = at < 0 ? ['turn', 'face', 'move', 'pose', 'far', 'all'] : args.splice(at, 2)[1].split(',');
const ALL = ['cat-woman', 'cat-man', 'cat-girl', 'cat-boy'];
const ids = args.length ? args : ALL;
const TALL = { 'cat-woman': 1.7, 'cat-man': 1.82, 'cat-girl': 1.3, 'cat-boy': 1.33 };

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', 'cats-paint.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});
const lock = process.env.BROWSER_LOCK;
if (lock) for (;;) { try { fs.mkdirSync(lock); break; } catch { await new Promise((r) => { setTimeout(r, 700); }); } }
const free = () => { if (lock) fs.rmdirSync(lock); };
let browser;
try {
  browser = await startBrowser({ software: false });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 1500)); });
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: outputFiles[0].text });
  const shoot = (s) => page.evaluate((x) => window.shoot(x), s);
  const sheets = {};
  const row = async (name, shots) => { (sheets[name] ??= []).push(await Promise.all(shots.map(shoot))); };
  for (const id of ids) {
    const tall = TALL[id];
    const whole = { ids: [id], w: 480, h: 900, y: tall * 0.54, tall: tall * 1.27 };
    const head = { ids: [id], w: 640, h: 720, y: tall - 0.1, tall: 0.5, above: 0 };
    if (sets.includes('turn')) await row(`${id}-turn`, [{ ...whole, round: 0 }, { ...whole, round: 0.7 }, { ...whole, round: Math.PI / 2 }, { ...whole, round: Math.PI }, { ...whole, round: -0.8 }]);
    if (sets.includes('face')) {
      await row(`${id}-face`, [{ ...head, round: 0 }, { ...head, round: 0.6 }, { ...head, round: 1.45 }]);
      await row(`${id}-face`, [{ ...head, round: 0.15, mouth: 0.9 }, { ...head, round: -0.6, eyes: 2 }, { ...head, round: 2.5 }]);
    }
    if (sets.includes('move')) await row(`${id}-move`, [{ ...whole, round: 0.9, speed: 1.3, seconds: 2.3 }, { ...whole, round: 0.9, speed: 1.3, seconds: 0.25 }, { ...whole, round: 0.5, mouth: 0.7, seconds: 2.4 }, { ...whole, round: 0.3, time: 0.74 }, { ...whole, round: 0.3, time: 0 }]);
    if (sets.includes('pose')) await row(`${id}-pose`, ['block', 'block', 'ground', 'hold', 'lean', 'curl'].map((pose, i) => ({ ...whole, w: 560, h: 700, y: 0.72, tall: 1.75, above: 0.2, round: i === 1 ? 1.4 : 0.6, pose })));
  }
  if (sets.includes('far')) await row('far', ids.flatMap((id) => [0, 0.7].map((round) => ({ ids: [id], w: 240, h: 300, y: 0.95, tall: 2, far: 6, round }))));
  if (sets.includes('all')) { const g = { ids: ALL, w: 1700, h: 900, y: 0.95, tall: 2.2, gap: 0.85 }; await row('all', [{ ...g, round: 0.12 }]); await row('all', [{ ...g, round: -0.35, above: 0.12 }]); await row('all', [{ ...g, round: 0.2, time: 0.72 }]); }
  console.log(JSON.stringify(await page.evaluate(() => window.cost())));
  for (const [name, rows] of Object.entries(sheets)) {
    await page.setContent(`<style>body{margin:0;background:#333;width:max-content}div{display:flex}img{display:block}</style>${rows.map((r) => `<div>${r.map((d) => `<img src="${d}">`).join('')}</div>`).join('')}`);
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
    console.log(path.join(out, `${name}.png`));
  }
} finally { await browser?.close(); free(); }
