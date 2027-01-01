// Pictures of the paper cat people in a browser nobody sees, to playtest/out/cats-paper.
//   node playtest/paper-pictures.mjs                 a sheet for each of them, and all four together
//   node playtest/paper-pictures.mjs cat-woman all   only these
//   node playtest/paper-pictures.mjs poses           all that they do, on a sheet for each, and films of some of it as strips
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out', 'cats-paper');
fs.mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2);
const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', 'villagers-paper.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});
const ids = ['cat-girl', 'cat-woman', 'cat-boy', 'cat-man'];
const tall = { 'cat-girl': 1.3, 'cat-woman': 1.7, 'cat-boy': 1.33, 'cat-man': 1.82 };
const rows = (id) => {
  const h = tall[id];
  const whole = { ids: [id], w: 470, h: 900, at: h * 0.56, away: 6, fov: (Math.atan((h * 1.28) / 12) * 360) / Math.PI };
  const face = { ids: [id], w: 620, h: 620, at: h - 0.1, away: 1.5, fov: 19 };
  return [
    [{ ...whole }, { ...whole, round: -45 }, { ...whole, round: -90 }, { ...whole, round: 180 }, { ...whole, round: 45 }, { ...whole, round: -62, speed: 1.6, seconds: 2.2 }, { ...whole, round: 18, mouth: 0.6, seconds: 2.7 }],
    [{ ...face, shown: { eyes: 'open', mouth: 'rest' } }, { ...face, round: -45, shown: { mouth: 'rest' } }, { ...face, round: 22, shown: { eyes: 'open', mouth: 'open' } }, { ...face, round: -90, shown: { mouth: 'little' } }, { ...face, shown: { eyes: 'shut', mouth: 'wide' } }, { ids: [id], w: 620, h: 620, away: 6, eye: 1.6, at: 0.9, fov: 50, round: 30 }],
  ];
};
/** Everything they can be doing, from in front and from the side. */
const POSES = [['stand', 1], ['walk', 1.1, undefined, 1.5], ['sit', 2], ['ground', 2], ['stretch', 2.1], ['stretch', 3.2], ['yawn', 1.9], ['dance', 1.2], ['dance', 2.9], ['reach', 0.58, 'basket'], ['carry', 1.5, 'basket', 1.3], ['carry', 1.5, 'fish'], ['nap', 2], ['fish', 2, 'fish'], ['flute', 2], ['stalk', 1.5, undefined, 0.6], ['pounce', 0.36], ['pounce', 0.75], ['sweep', 1.2, 'broom'], ['stand', 1, 'broom']];
const poseSheet = (id) => [-25, -75, 160].flatMap((round) => [POSES.slice(0, 10), POSES.slice(10)].map((some) => [round, some])).map(([round, some]) => some.map(([pose, seconds, holds, speed = 0]) => ({ ids: [id], w: 330, h: 420, at: tall[id] * 0.55, away: 6, eye: 1.5, fov: (Math.atan((tall[id] * 1.45) / 12) * 360) / Math.PI, round, pose: pose === 'stand' ? undefined : pose, seconds, holds, speed })));
/** One picture after another, as they are drawn: every second one of a dance and a stretch, each one of a leap. */
const strip = (pose, from, every, n) => ids.map((id) => Array.from({ length: n }, (_, i) => ({ ids: [id], w: 250, h: 380, at: tall[id] * 0.62, away: 6, eye: 1.4, fov: (Math.atan((tall[id] * 1.65) / 12) * 360) / Math.PI, round: pose === 'dance' ? -15 : -65, pose, seconds: from + (i * every) / 12 })));
const STRIPS = { 'strip-dance': strip('dance', 0.1, 3, 18), 'strip-pounce': strip('pounce', 0.01, 1, 10), 'strip-stretch': strip('stretch', 0.1, 4, 16) };
const group = { ids, w: 1500, h: 800, at: 0.98, away: 9, eye: 1.5, fov: 15.5, gap: 0.95, turned: [-12, 6, -6, 14] };
const all = [[group, { ...group, turned: [40, -60, 90, -35], speed: 1.4, seconds: 1.4, still: true }], [{ ...group, time: 0.73, turned: [10, -30, 30, 0] }, { ...group, time: 0.95, level: [0.9, 0.75], eye: 2.6 }]];
const browser = await startBrowser({ software: false });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text()); });
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: outputFiles[0].text });
  const pictures = [];
  const names = wanted.flatMap((w) => (w === 'poses' ? [...ids.map((id) => `poses-${id}`), ...Object.keys(STRIPS)] : [w]));
  for (const name of names.length ? names : [...ids, 'all']) {
    const sheet = [];
    for (const row of name === 'all' ? all : STRIPS[name] ?? (name.startsWith('poses-') ? poseSheet(name.slice(6)) : rows(name))) {
      const line = [];
      for (const shot of row) {
        await page.evaluate((s) => window.shoot(s), shot);
        line.push(await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png')));
      }
      sheet.push(line);
    }
    pictures.push([name, sheet]);
  }
  console.log(JSON.stringify(await page.evaluate(() => window.cost())));
  for (const [name, sheet] of pictures) {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.setContent(`<style>body{margin:0;background:#333;width:max-content}div{display:flex}img{display:block}</style>${sheet.map((r) => `<div>${r.map((src) => `<img src="${src}">`).join('')}</div>`).join('')}`);
    await page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
    console.log(path.join(out, `${name}.png`));
  }
} finally { await browser.close(); }
