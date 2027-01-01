// Pictures of the lifelike cat people, in a browser nobody sees, to playtest/out/cats-life.
//   node playtest/cats-life.mjs                       everybody, every set, and all four together
//   node playtest/cats-life.mjs cat-woman face body   only these sets: face, body, near, mouth, bend
//   --look armL,0.5,0.4,dance                         one place close by: a bone, from which side, how tall, in which pose
//   --files <folder> takes the .glb files from elsewhere, --name <name> names the sheet, --high 560 is the height of a row
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out', 'cats-life');
const wanted = process.argv.slice(2);
const option = (name) => { const i = wanted.indexOf(name); return i < 0 ? undefined : wanted.splice(i, 2)[1]; };
const files = option('--files') ?? path.join(root, 'packages', 'client', 'villagers-dev');
const looks = option('--look')?.split(';').map((l) => l.split(','));
const name = option('--name') ?? 'sheet';
const high = Number(option('--high') ?? 560);
const ids = wanted.filter((w) => w.startsWith('cat-'));
const sets = wanted.filter((w) => !w.startsWith('cat-'));
const has = (s) => !looks && !sets.length || sets.includes(s);

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', 'cats-life.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});
fs.mkdirSync(out, { recursive: true });
const rows = [];
// One hidden browser at a time over all helpers, where there is a lock for it.
const lock = process.env.BROWSER_LOCK;
if (lock) for (;;) { try { fs.mkdirSync(lock); break; } catch { await new Promise((r) => setTimeout(r, 700)); } }
let browser;
try {
  browser = await startBrowser({ software: false });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text().slice(0, 900)); });
  await page.route('http://villagers.test/**', (r) => {
    const { pathname } = new URL(r.request().url());
    return pathname.endsWith('.glb') ? r.fulfill({ path: path.join(files, path.basename(pathname)) }) : r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
  });
  await page.goto('http://villagers.test/');
  await page.addScriptTag({ content: outputFiles[0].text });
  const shoot = async (file, shot) => {
    await page.evaluate((s) => window.shoot(s), shot);
    await page.locator('canvas').screenshot({ path: path.join(out, `${file}.png`) });
    return path.join(out, `${file}.png`);
  };
  const all = ['cat-girl', 'cat-woman', 'cat-boy', 'cat-man'];
  const calm = { blink: 0, jaw: 0, wide: 0, round: 0, smile: 0.25, brows: 0 };
  for (const id of ids.length ? ids : all) {
    const child = id === 'cat-girl' || id === 'cat-boy';
    const k = child ? 0.77 : id === 'cat-man' ? 1.07 : 1;
    const whole = { ids: [id], w: 440, h: 800, at: [0, 0.98 * k, 0], tall: 2.15 * k };
    const head = { ids: [id], bone: 'head', w: 660, h: 800, at: [0, 0.1, 0], tall: child ? 0.42 : 0.47 };
    const set = async (title, shots) => { const row = []; for (const [n, s] of shots) row.push(await shoot(`${id}-${title}-${n}`, s)); rows.push(row); };
    if (looks) await set('look', looks.map(([bone, round, tall, pose], i) => [i, { ids: [id], bone, w: 800, h: 800, at: [0, 0, 0], round: +round, tall: +tall, pose }]));
    if (has('body')) await set('body', [['front', { ...whole, round: 0 }], ['quarter', { ...whole, round: 0.7 }], ['side', { ...whole, round: 1.5 }], ['back', { ...whole, round: 3.5 }], ['behind', { ...whole, round: -2.3 }], ['walk', { ...whole, round: 1.0, speed: 1.3, seconds: 2.3 }]]);
    if (has('face')) await set('face', [['front', { ...head, round: 0, face: calm }], ['quarter', { ...head, round: 0.65, face: calm }], ['side', { ...head, round: 1.5, face: calm }], ['speaking', { ...head, round: 0.3, face: { ...calm, jaw: 0.5, wide: 0.1 } }], ['oh', { ...head, round: -0.4, face: { ...calm, jaw: 0.35, round: 0.8, blink: 1 } }]]);
    if (has('mouth')) await set('mouth', [[0.35, 0], [0.6, 0], [0.45, 0.6]].map(([jaw, oh], i) => [i, { ...head, at: [0, 0.01, 0], tall: 0.14, round: 0.3, face: { ...calm, jaw, round: oh } }]));
    if (has('near')) await set('near', [['eyes', { ...head, at: [0, 0.07, 0], tall: 0.2, round: 0.15, face: calm }], ['ear', { ...head, at: [0, 0.2, 0], tall: 0.25, round: 0.5, face: calm }], ['hand', { ids: [id], bone: 'handL', w: 660, h: 800, at: [0, 0.02, 0], tall: 0.42, round: 1.3 }], ['tail', { ids: [id], bone: 'tail2', w: 660, h: 800, at: [0, -0.1, 0], tall: 0.75, round: 2.6 }], ['nape', { ...head, at: [0, 0, 0], round: 3.0, tall: 0.62 }]]);
    if (has('bend')) await set('bend', ['sit', 'ground', 'curl', 'stretch', 'hold', 'dance'].map((p, i) => [p, { ...whole, w: 600, at: [0, (p === 'stretch' ? 1.1 : p === 'hold' || p === 'dance' ? 0.95 : 0.65) * k, 0], tall: (p === 'stretch' ? 2.4 : 2) * k, round: [0.8, 0.8, 1.2, 0.5, 0.4, 0.5][i], pose: p, seconds: 2 }]));
  }
  if (!ids.length && !looks) {
    const group = { ids: all, w: 1640, h: 900, at: [0, 0.93, 0], tall: 2.15, gap: 0.95 };
    rows.push([await shoot('all', { ...group, round: 0.1 }), await shoot('all-evening', { ...group, round: -0.25, time: 0.7 })]);
  }
  console.log(JSON.stringify(await page.evaluate(() => window.drawn())));
} finally { await browser?.close(); if (lock) fs.rmdirSync(lock); }

// One sheet of all of them, joined with what makes the people too (Python with Pillow).
const sheet = path.join(out, `${name}.jpg`);
const join = `
import json, sys
from PIL import Image
rows, to, high = json.loads(sys.stdin.read())
rows = [[Image.open(f).convert('RGB') for f in r] for r in rows]
rows = [[i.resize((i.width * high // i.height, high), Image.LANCZOS) for i in r] for r in rows]
whole = Image.new('RGB', (max(sum(i.width for i in r) for r in rows), high * len(rows)))
for y, r in enumerate(rows):
    x = 0
    for i in r:
        whole.paste(i, (x, y * high))
        x += i.width
whole.save(to, quality=90)
`;
const joined = spawnSync('python', ['-c', join], { input: JSON.stringify([rows, sheet, high]), encoding: 'utf8' });
if (joined.status !== 0) console.error(`No sheet, only single pictures: ${joined.stderr ?? joined.error}`);
else console.log(sheet);
