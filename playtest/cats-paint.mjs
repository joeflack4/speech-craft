// Pictures of the watercolour cat people, in a browser nobody sees, to playtest/out/cats-paint.
//   node playtest/cats-paint.mjs                   everything
//   node playtest/cats-paint.mjs cat-woman         only them
//   node playtest/cats-paint.mjs --sets turn,face  only those sets: turn, face, move, poses, strips, hands, talk, far, all, light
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
const sets = at < 0 ? ['turn', 'face', 'move', 'poses', 'strips', 'hands', 'talk', 'far', 'all', 'light'] : args.splice(at, 2)[1].split(',');
const ALL = ['cat-woman', 'cat-man', 'cat-girl', 'cat-boy'];
const ids = args.length ? args : ALL;
const TALL = { 'cat-woman': 1.7, 'cat-man': 1.82, 'cat-girl': 1.3, 'cat-boy': 1.33 };

/** Every pose, at a moment that tells what it is. */
const POSES = {
  stand: { seconds: 1 }, walk: { speed: 1.3, seconds: 1.3, round: 0.9 }, sit: { seconds: 2, round: 0.75 }, ground: { seconds: 2 }, stretch: { seconds: 2.2 },
  yawn: { seconds: 1.5 }, dance: { seconds: 1.45 }, reach: { seconds: 0.6, round: 1 }, carry: { speed: 1, seconds: 1.2, holds: 'basket' }, nap: { seconds: 2, above: 0.4, round: 0.1, y: 0.25, tall: 1.3 },
  fish: { seconds: 2, holds: 'fish', round: 1.1, more: 1.8 }, flute: { seconds: 2, holds: 'flute' }, stalk: { speed: 0.35, seconds: 1.4, round: 1 }, pounce: { seconds: 0.42, round: 1.1, more: 1.6 }, sweep: { seconds: 1.2, holds: 'broom', round: 0.5 },
};
const HELD = [['walk', 'fish', { speed: 1, seconds: 1 }], ['walk', 'broom', { speed: 1, seconds: 1.2 }], ['stand', 'flute', {}], ['reach', 'basket', { seconds: 0.62, round: 1 }], ['fish', 'fish', { seconds: 9, round: 1.1, tall: 2.2 }]];
const STRIPS = [['dance', 0.17, 0.43], ['pounce', 0.084, 0.084], ['stretch', 0.4, 0.5]];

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
    const posed = { ids: [id], w: 430, h: 470, y: tall * 0.46, tall: tall * 1.35, above: 0.16, round: 0.55 };
    if (sets.includes('poses')) {
      const list = Object.entries(POSES);
      for (let i = 0; i < list.length; i += 5) await row(`${id}-poses`, list.slice(i, i + 5).map(([pose, more]) => ({ ...posed, pose, ...more, ...(more.more ? { tall: tall * more.more } : {}) })));
      await row(`${id}-poses`, HELD.map(([pose, holds, more]) => ({ ...posed, pose, holds, ...more })));
    }
    if (sets.includes('strips')) for (const [pose, from, step] of STRIPS) await row(`${id}-strips`, Array.from({ length: 10 }, (_, i) => ({ ...posed, w: 250, h: 330, tall: tall * 1.6, y: tall * 0.56, round: pose === 'pounce' ? 1.1 : 0.45, pose, at: [i ? from + (i - 1) * step : 0, from + i * step] })));
    if (sets.includes('hands')) for (const cells of [[['flute', 'flute', 0.8], ['sweep', 'broom', 0.62], ['carry', 'basket', 0.68], ['stand', 'fish', 0.68], ['walk', 'broom', 0.66]], [['yawn', undefined, 0.88], ['fish', 'fish', 0.36], ['sit', undefined, 0.45], ['dance', undefined, 0.75], ['nap', undefined, 0.15]]]) await row(`${id}-hands`, cells.map(([pose, holds, y]) => ({ ...posed, pose, holds, y: tall * y, tall: tall * 0.42, round: 0.4, above: pose === 'nap' ? 0.9 : 0.12, seconds: 1.5 })));
    if (sets.includes('talk')) await row(`${id}-talk`, ['sit', 'ground', 'fish', 'flute', 'carry', 'sweep'].map((pose) => ({ ...posed, pose, mouth: 0.8, seconds: 1.9, round: 0.35, holds: { carry: 'basket', flute: 'flute', fish: 'fish', sweep: 'broom' }[pose] })));
  }
  if (sets.includes('far')) await row('far', ids.flatMap((id) => [0, 0.7].map((round) => ({ ids: [id], w: 240, h: 300, y: 0.95, tall: 2, far: 6, round }))));
  if (sets.includes('all')) { const g = { ids: ALL, w: 1700, h: 900, y: 0.95, tall: 2.2, gap: 0.85 }; await row('all', [{ ...g, round: 0.12 }]); await row('all', [{ ...g, round: -0.35, above: 0.12 }]); await row('all', [{ ...g, round: 0.2, time: 0.72 }]); }
  if (sets.includes('light')) { const g = { ids: ALL, w: 1700, h: 900, y: 0.95, tall: 2.2, gap: 0.85, round: 0.12, light: true }; await row('light', [g]); await row('light', ALL.map((id) => ({ ids: [id], w: 425, h: 480, y: TALL[id] - 0.1, tall: 0.5, above: 0, round: 0.5, light: true }))); }
  console.log(JSON.stringify(await page.evaluate(() => window.cost())));
  for (const [name, rows] of Object.entries(sheets)) {
    await page.setContent(`<style>body{margin:0;background:#333;width:max-content}div{display:flex}img{display:block}</style>${rows.map((r) => `<div>${r.map((d) => `<img src="${d}">`).join('')}</div>`).join('')}`);
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
    console.log(path.join(out, `${name}.png`));
  }
} finally { await browser?.close(); free(); }
