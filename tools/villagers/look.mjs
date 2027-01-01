// Pictures of the realistic villagers in the game's light, through a browser nobody sees.
//   node tools/villagers/look.mjs [--out folder] [--files folder] [--quick] [--cost] [id ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { startBrowser } from '../../playtest/lib/quiet.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const out = path.resolve(option('--out') ?? path.join(root, 'playtest', 'out', 'villagers-real'));
const files = option('--files');
const quick = flag('--quick');
const cost = flag('--cost');
fs.mkdirSync(out, { recursive: true });

const server = await createServer({ root: path.join(root, 'packages', 'client'), configFile: path.join(root, 'packages', 'client', 'vite.config.ts'), cacheDir: path.join(root, 'node_modules', '.vite-villagers'), optimizeDeps: { include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js', 'three/examples/jsm/utils/SkeletonUtils.js'] }, server: { port: 5290, host: '127.0.0.1', watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await startBrowser({ software: false });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 1500)); });
  page.on('pageerror', (e) => { failed = true; console.log(String(e)); });
  if (files) await page.route('**/villagers-dev/*.glb', (r) => r.fulfill({ path: path.join(files, path.basename(new URL(r.request().url()).pathname)) }));
  await page.route('**/villager-look', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await page.goto('http://127.0.0.1:5290/villager-look');
  await page.evaluate((url) => import(url), `/@fs/${here.replace(/\\/g, '/')}/look-page.ts`);
  const all = await page.evaluate(() => window.ids);
  const wanted = args.length ? args : all;
  const shoot = async (name, shot) => {
    await page.evaluate((s) => window.shoot(s), shot);
    await page.locator('canvas').screenshot({ path: path.join(out, `${name}.png`) });
  };
  for (const id of wanted) {
    const child = id === 'girl' || id === 'boy';
    const tall = child ? 1.5 : 2;
    const whole = { ids: [id], w: 420, h: 800, at: [0, tall * 0.46, 0], tall };
    const head = { ids: [id], head: true, w: 620, h: 800, at: [0, 0.07, 0], tall: child ? 0.34 : 0.38 };
    await shoot(`${id}-1-whole`, { ...whole, round: 0 });
    await shoot(`${id}-2-quarter`, { ...whole, round: 0.75 });
    await shoot(`${id}-3-face`, { ...head, round: 0.0, face: { blink: 0, jaw: 0, wide: 0, round: 0, smile: 0.25, brows: 0 } });
    await shoot(`${id}-4-mouth`, { ...head, round: 0.35, face: { blink: 0, jaw: 0.6, wide: 0.1, round: 0 } });
    if (quick) continue;
    await shoot(`${id}-5-side`, { ...head, round: 1.45, tall: head.tall * 1.3, face: { blink: 0 } });
    await shoot(`${id}-6-back`, { ...whole, round: 3.5 });
    await shoot(`${id}-7-blink`, { ...head, round: -0.4, face: { blink: 1, jaw: 0, round: 0.9 } });
    await shoot(`${id}-8-walk`, { ...whole, round: 1.1, speed: 1.3, seconds: 2.3 });
  }
  if (!args.length) {
    await shoot('all', { ids: all, w: 1500, h: 760, at: [0, 0.93, 0], tall: 2.35, round: 0.12 });
    await shoot('all-evening', { ids: all, w: 1500, h: 760, at: [0, 0.93, 0], tall: 2.35, round: -0.2, time: 0.7 });
  }
  if (cost) console.log(JSON.stringify(await page.evaluate(() => window.cost()), null, 1));
  // One sheet of everything: a row for each person.
  const cells = fs.readdirSync(out).filter((f) => /^(girl|woman|old-woman|boy|man|old-man)-\d/.test(f) && wanted.includes(f.replace(/-\d.*/, '')));
  const rows = wanted.map((id) => `<div>${cells.filter((f) => f.replace(/-\d.*/, '') === id).sort().map((f) => `<img src="data:image/png;base64,${fs.readFileSync(path.join(out, f), 'base64')}">`).join('')}</div>`).join('');
  const group = !args.length ? ['all', 'all-evening'].map((f) => `<div><img style="height:760px" src="data:image/png;base64,${fs.readFileSync(path.join(out, `${f}.png`), 'base64')}"></div>`).join('') : '';
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent(`<style>body{margin:0;background:#333;width:max-content}div{display:flex}img{height:640px;display:block}</style>${rows}${group}`);
  await page.screenshot({ path: path.join(out, 'sheet.png'), fullPage: true });
} finally {
  await browser.close();
  await server.close();
}
console.log(out);
process.exit(failed ? 1 : 0);
