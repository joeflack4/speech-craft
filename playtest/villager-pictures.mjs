// Pictures of the six villagers of the test room, beside a player, in a browser nobody sees.
//   npm run villager-pictures              the sheet, the faces, more sides and from 8 blocks away, to playtest/out
//   npm run villager-pictures -- faces     only that one: sheet, faces, more or far
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { startBrowser } from './lib/quiet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'playtest', 'out');
const wanted = process.argv.slice(2);
const { outputFiles } = await build({
  entryPoints: [path.join(root, 'e2e', 'pictures', 'villagers.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', tsconfig: path.join(root, 'tsconfig.base.json'),
  loader: { '.css': 'empty' }, define: { 'import.meta.url': '"http://localhost/"', 'import.meta.env': '{}' }, logLevel: 'silent',
});
fs.mkdirSync(out, { recursive: true });
const browser = await startBrowser({ software: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.stack));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error(m.text()); });
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: outputFiles[0].text });
  for (const set of wanted.length ? wanted : ['sheet', 'faces', 'more', 'far']) {
    const data = await page.evaluate((name) => window.villagers(name), set);
    const file = path.join(out, `villagers-${set}.png`);
    fs.writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    console.log(file);
  }
} finally { await browser.close(); }
