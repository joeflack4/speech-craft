// One page with every picture of a run, small, to look over in a minute. Nobody else looks at them.
//   npm run pictures                       playtest/out to playtest/out/pictures.html
//   npm run pictures -- <folder> <page>    another folder, such as the one CI put together
// The page is one file that needs nothing else, so it can be sent or kept.
import fs from 'node:fs';
import path from 'node:path';
import { startBrowser } from './lib/quiet.mjs';

const WIDTH = 480;
const root = path.resolve(import.meta.dirname, '..');
const from = path.resolve(process.argv[2] ?? path.join(root, 'playtest', 'out'));
const to = path.resolve(process.argv[3] ?? path.join(from, 'pictures.html'));
const text = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Folders with a result, in any depth: a second player's is inside the first one's. */
function* results(dir) {
  const inside = fs.readdirSync(dir, { withFileTypes: true });
  if (inside.some((f) => f.name === 'result.json')) yield dir;
  for (const f of inside) if (f.isDirectory()) yield* results(path.join(dir, f.name));
}

const browser = await startBrowser({ software: true });
const page = await browser.newPage();
await page.setContent('<canvas></canvas>');
const small = async (file) => page.evaluate(async ([data, width]) => {
  const image = new Image();
  image.src = `data:image/png;base64,${data}`;
  await image.decode();
  const canvas = document.querySelector('canvas');
  // Never larger than it is, so that small ones stay sharp.
  const scale = Math.min(1, width / image.width);
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}, [fs.readFileSync(file).toString('base64'), WIDTH]);

const parts = [];
let pictures = 0;
let failed = 0;
for (const dir of [...results(from)].sort()) {
  const { passed, seconds, checks } = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8'));
  if (!passed) failed++;
  const shots = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort()) {
    shots.push(`<figure><img src="${await small(path.join(dir, file))}" alt=""><figcaption>${text(file.replace(/^\d+-|\.png$/g, '').replaceAll('-', ' '))}</figcaption></figure>`);
    pictures++;
  }
  const bad = checks.filter((c) => !c.ok).flatMap((c) => c.lines.filter((l) => l.startsWith('BAD')));
  const name = path.relative(from, dir).replaceAll('\\', '/');
  // What went wrong comes first.
  parts.push([passed, `<section class="${passed ? 'pass' : 'fail'}"><h2>${text(name)} <small>${passed ? 'passed' : 'FAILED'}, ${checks.length} checks, ${seconds} s</small></h2>${bad.map((l) => `<p>${text(l)}</p>`).join('')}<div>${shots.join('')}</div></section>`]);
}
await browser.close();
parts.sort((a, b) => a[0] - b[0]);
fs.mkdirSync(path.dirname(to), { recursive: true });
fs.writeFileSync(to, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Play test pictures</title><style>
body{font:15px/1.4 system-ui,sans-serif;background:#1b1d2a;color:#f3f1ea;margin:24px}h1{font-size:22px}h2{font-size:17px;margin:28px 0 8px}small{font-weight:400;opacity:.75}
section div{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:320px}img{width:100%;border-radius:4px;display:block}figcaption{font-size:13px;opacity:.85}
.fail h2{color:#ff9d8a}.fail p{margin:2px 0;font-family:monospace;color:#ff9d8a}</style>
<h1>Play test pictures</h1><p>${parts.length} players' runs, ${failed} failed, ${pictures} pictures.${process.env.GITHUB_SHA ? ` Commit ${text(process.env.GITHUB_SHA.slice(0, 7))}.` : ''} Does everything look right?</p>${parts.map(([, html]) => html).join('\n')}</html>\n`);
console.log(`${to}: ${pictures} pictures of ${parts.length} runs, ${(fs.statSync(to).size / 2 ** 20).toFixed(1)} MB`);
