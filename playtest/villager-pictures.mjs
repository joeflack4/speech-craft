// Pictures of the six villagers of the test room, in a browser nobody sees, to playtest/out.
//   npm run villager-pictures                    beside a player: the sheet, the faces, more sides and from 8 blocks away
//   npm run villager-pictures -- faces           only that one: sheet, faces, more or far
//   npm run villager-pictures -- real            the realistic ones in the game's light: villagers-real/sheet.png
//   npm run villager-pictures -- real boy man    only those. --cost also says what six of them cost to draw,
//                                                --files <folder> takes the .glb files from elsewhere
//   npm run villager-pictures -- cats semi       the cat people in one style, all or those named: cats-semi/sheet.png
//                                                --light takes the light version of them, --poses shows each of them in
//                                                every pose instead, from two sides: cats-semi/poses-<who>.png,
//                                                --mouths their faces while they talk: cats-semi/mouths.png
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out');
const wanted = process.argv.slice(2);
const cats = wanted[0] === 'cats' && wanted.splice(0, 2)[1];
const real = !!cats || (wanted[0] === 'real' && !!wanted.shift());
const option = (name, much) => { const i = wanted.indexOf(name); return i < 0 ? undefined : wanted.splice(i, much)[much - 1]; };
const files = option('--files', 2) ?? path.join(root, 'packages', 'client', 'villagers-dev');
const cost = option('--cost', 1);
const light = option('--light', 1);
const poses = option('--poses', 1);
const mouths = option('--mouths', 1);

/** On the edge of a block, with both hands held out in front. */
const legs = { thighL: [1.5, 0, 0.1], thighR: [1.4, 0, -0.1], shinL: [-1.5, 0, 0], shinR: [-1.3, 0, 0], footL: [0, 0, 0], footR: [0, 0, 0] };
const GROUND = { ...legs, thighL: [1.95, 0, 0.25], thighR: [1.95, 0, -0.25], shinL: [-2.2, 0, 0], shinR: [-2.2, 0, 0], waist: [-0.35, 0, 0], armL: [0.9, 0, 0], armR: [0.9, 0, 0], foreL: [1.9, 0, 0.3], foreR: [1.9, 0, -0.3], tail0: [1.2, 0, 0.9], tail1: [0.1, 0, 0.5], tail2: [0, 0, 0.4] };
const SIT = { ...legs, armL: [0.5, 0, 0], armR: [0.5, 0, 0], foreL: [1.1, 0, 0], foreR: [1.1, 0, 0], gripL: [0, 0, 0], tail0: [0.9, 0, 0.5], tail1: [0.3, 0, 0.4], tail2: [0.3, 0, 0.3] };

const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', real ? 'villagers-real.ts' : 'villagers.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});
fs.mkdirSync(out, { recursive: true });
const browser = await startBrowser({ software: !real });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text()); });
  if (real) {
    // An address of its own that nothing answers but this, so that the page can ask for the files as it does in the game.
    await page.route('http://villagers.test/**', (r) => {
      const { pathname } = new URL(r.request().url());
      return pathname.endsWith('.glb') ? r.fulfill({ path: path.join(files, path.basename(pathname)) }) : r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
    });
    await page.goto('http://villagers.test/');
  } else await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: outputFiles[0].text });
  if (real) await realOnes(page);
  else for (const set of wanted.length ? wanted : ['sheet', 'faces', 'more', 'far']) {
    const data = await page.evaluate((name) => window.villagers(name), set);
    const file = path.join(out, `villagers-${set}.png`);
    fs.writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    console.log(file);
  }
} finally { await browser.close(); }

/** A row of pictures for each person, and all six together by day and towards evening. */
async function realOnes(page) {
  const folder = path.join(out, cats ? `cats-${cats}${light ? '-light' : ''}` : 'villagers-real');
  fs.mkdirSync(folder, { recursive: true });
  const all = await page.evaluate((c) => (c ? window.cats : window.ids), !!cats);
  const shoot = async (name, shot) => {
    await page.evaluate((s) => window.shoot(s), cats ? { style: cats, light: !!light, ...shot } : shot);
    await page.locator('canvas').screenshot({ path: path.join(folder, `${name}.png`) });
    return path.join(folder, `${name}.png`);
  };
  if (poses) {
    // What they do, when it is looked at, and how fast they go.
    const shown = [['stand', 2], ['walk', 2.3, 1.3], ['sit', 2], ['ground', 2], ['stretch', 1.5], ['stretch', 3.3], ['yawn', 2.3], ['dance', 1.4], ['dance', 3.1], ['reach', 0.6], ['reach', 0.6, 0, 'basket'], ['carry', 1.9, 1.1],
      ['nap', 3], ['fish', 3, 0, 'fish'], ['fish', 8.9, 0, 'fish'], ['flute', 3, 0, 'flute'], ['stalk', 2.2, 0.6], ['pounce', 0.3], ['pounce', 0.72], ['sweep', 2.2, 0, 'broom'], ['sweep', 3.1, 0, 'broom'], ['stand', 2, 0, 'fish'], ['stand', 2, 0, 'flute'], ['stand', 2, 0, 'broom']];
    const only = process.env.POSES?.split(',');
    if (only) shown.splice(0, shown.length, ...shown.filter(([pose]) => only.includes(pose)));
    for (const id of wanted.length ? wanted : all) {
      const files = [];
      for (const [pose, seconds, speed = 0, holds] of shown) for (const round of [0.55, pose === 'nap' ? Math.PI : 2.1]) {
        await page.evaluate((s) => window.shoot(s), { style: cats, light: !!light, ids: [id], now: { pose: 'stand' }, seconds: 1, w: 8, h: 8, at: [0, 1, 0], tall: 2, round: 0 });
        const child = /girl|boy/.test(id);
        files.push(await shoot(`pose-${id}-${files.length}`, { ids: [id], w: 310, h: 330, at: [0, pose === 'nap' ? 0.2 : child ? 0.72 : 0.9, 0], tall: pose === 'nap' ? 1.25 : child ? 1.85 : 2.4, round, above: pose === 'nap' ? 0.8 : 0.22, now: { pose, holds }, speed, seconds, seat: pose === 'sit' }));
      }
      const image = (f) => `<img src="data:image/png;base64,${fs.readFileSync(f, 'base64')}">`;
      const sheet = await browser.newPage();
      await sheet.setViewportSize({ width: 1860, height: 600 });
      await sheet.setContent(`<style>body{margin:0;background:#333;font:13px sans-serif;display:flex;flex-wrap:wrap}div{position:relative}img{display:block;height:330px}b{position:absolute;left:5px;top:4px}</style>${files.map((f, i) => `<div><b>${shown[i >> 1][0]}${shown[i >> 1][3] ? `, ${shown[i >> 1][3]}` : ''}</b>${image(f)}</div>`).join('')}`);
      await sheet.screenshot({ path: path.join(folder, `poses-${id}.png`), fullPage: true });
      await sheet.close();
      for (const f of files) fs.rmSync(f);
      console.log(path.join(folder, `poses-${id}.png`));
    }
    return;
  }
  const rows = [];
  for (const id of wanted.length ? wanted : all) {
    const child = /girl|boy/.test(id);
    const tall = child ? 1.5 : 2;
    const whole = { ids: [id], w: 420, h: 800, at: [0, tall * 0.46, 0], tall };
    const head = { ids: [id], head: true, w: 620, h: 800, at: [0, cats ? 0.09 : 0.07, 0], tall: (child ? 0.34 : 0.38) * (cats ? 1.15 : 1) };
    if (mouths) {
      const near = { ...head, h: 620, tall: head.tall * 0.68, at: [0, 0.055, 0] };
      const row = [];
      for (const [i, [round, face]] of [[0, { jaw: 0 }], [0, { jaw: 0.1 }], [0, { jaw: 0.3 }], [0, { jaw: 0.62 }], [0.4, { jaw: 0.45 }], [-0.4, { jaw: 0, round: 0.9 }], [0, { blink: 1 }]].entries()) row.push(await shoot(`mouth-${id}-${i}`, { ...near, round, face: { blink: 0, jaw: 0, wide: 0, round: 0, smile: 0.2, brows: 0, ...face } }));
      rows.push(row);
      continue;
    }
    rows.push([
      await shoot(`${id}-1-whole`, { ...whole, round: 0 }),
      await shoot(`${id}-2-quarter`, { ...whole, round: 0.75 }),
      await shoot(`${id}-3-face`, { ...head, round: 0, face: { blink: 0, jaw: 0, wide: 0, round: 0, smile: 0.25, brows: 0 } }),
      await shoot(`${id}-4-mouth`, { ...head, round: 0.35, face: { blink: 0, jaw: 0.6, wide: 0.1, round: 0 } }),
      await shoot(`${id}-5-side`, { ...head, round: 1.45, tall: head.tall * 1.3, face: { blink: 0, jaw: 0 } }),
      await shoot(`${id}-6-back`, { ...whole, round: 3.5 }),
      await shoot(`${id}-7-blink`, { ...head, round: -0.4, face: { blink: 1, jaw: 0, round: 0.9 } }),
      await shoot(`${id}-8-walk`, { ...whole, round: 1.1, speed: 1.3, seconds: 2.3 }),
      ...(cats ? [await shoot(`${id}-9-sit`, { ...whole, round: 0.8, above: 0.2, drop: child ? 0.24 : 0.38, pose: SIT }), await shoot(`${id}-10-ground`, { ...whole, round: 0.9, above: 0.2, drop: child ? 0.52 : 0.78, pose: GROUND })] : []),
    ]);
  }
  if (!wanted.length && !mouths) {
    const group = { ids: all, w: 1640, h: 760, at: [0, 0.93, 0], tall: 2.35 };
    rows.push([await shoot('all', { ...group, round: 0.12 }), await shoot('all-evening', { ...group, round: -0.2, time: 0.7 })]);
  }
  if (cost) console.log(JSON.stringify(await page.evaluate(() => window.cost()), null, 1));
  const image = (f) => `<img src="data:image/png;base64,${fs.readFileSync(f, 'base64')}">`;
  await page.setViewportSize({ width: 800, height: 600 });
  await page.setContent(`<style>body{margin:0;background:#333;width:max-content}div{display:flex}img{height:${mouths ? 300 : 640}px;display:block}</style>${rows.map((r) => `<div>${r.map(image).join('')}</div>`).join('')}`);
  const sheet = path.join(folder, mouths ? 'mouths.png' : 'sheet.png');
  await page.screenshot({ path: sheet, fullPage: true });
  if (mouths) for (const f of rows.flat()) fs.rmSync(f);
  console.log(sheet);
}
