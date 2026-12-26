// How much of the browser game's code runs in the play tests? Unit tests can't tell: most of it needs a page.
//   npm run build -w @speech-craft/client -- --sourcemap
//   PLAYTEST_COVERAGE=coverage/browser npm run playtest -- --software
//   node testing/browser-coverage.mjs coverage/browser
// Counts source lines that code was made from. The mesh worker is not counted: a page doesn't report it.
import fs from 'node:fs';
import path from 'node:path';
import { TraceMap, eachMapping } from '@jridgewell/trace-mapping';

const root = path.resolve(import.meta.dirname, '..');
const assets = path.join(root, 'packages', 'client', 'dist', 'assets');
const folder = path.resolve(process.argv[2] ?? 'coverage/browser');
/** By source file: each line, and whether it ran. */
const files = new Map();
const maps = new Map();

/** The mappings of a built file, with their place in it as one number. */
function mapsOf(name) {
  if (maps.has(name)) return maps.get(name);
  const js = path.join(assets, name);
  if (!fs.existsSync(`${js}.map`)) { maps.set(name, []); return []; }
  const starts = [0];
  const code = fs.readFileSync(js, 'utf8');
  for (let i = code.indexOf('\n'); i >= 0; i = code.indexOf('\n', i + 1)) starts.push(i + 1);
  const list = [];
  eachMapping(new TraceMap(fs.readFileSync(`${js}.map`, 'utf8')), (m) => {
    const source = m.source?.replaceAll('\\', '/');
    if (source && !source.includes('node_modules')) list.push({ at: starts[m.generatedLine - 1] + m.generatedColumn, file: source.replace(/^.*?(?=packages\/|src\/)/, ''), line: m.originalLine });
  });
  maps.set(name, list.sort((a, b) => a.at - b.at));
  return maps.get(name);
}

for (const file of fs.readdirSync(folder).filter((f) => f.endsWith('.json'))) {
  for (const { url, functions } of JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8'))) {
    const list = mapsOf(url.split('?')[0].split('/').at(-1));
    if (!list.length) continue;
    // Inner ranges come after the ones around them and have the last word.
    const ran = new Int8Array(list.length);
    const from = (offset) => { let [a, b] = [0, list.length]; while (a < b) { const m = (a + b) >> 1; if (list[m].at < offset) a = m + 1; else b = m; } return a; };
    for (const range of functions.flatMap((f) => f.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset)) ran.fill(range.count > 0 ? 1 : 0, from(range.startOffset), from(range.endOffset));
    list.forEach((m, i) => {
      if (!files.has(m.file)) files.set(m.file, new Map());
      const lines = files.get(m.file);
      lines.set(m.line, (lines.get(m.line) ?? false) || ran[i] === 1);
    });
  }
}

const rows = [...files].map(([file, lines]) => ({ file, all: lines.size, ran: [...lines.values()].filter(Boolean).length }));
const own = rows.filter((r) => !r.file.includes('shared/'));
const sum = (list, key) => list.reduce((n, r) => n + r[key], 0);
console.log(`Browser code: ${sum(own, 'ran')} of ${sum(own, 'all')} lines ran (${((100 * sum(own, 'ran')) / sum(own, 'all')).toFixed(1)}%), in ${own.length} files.\nLeast:`);
for (const r of own.sort((a, b) => a.ran / a.all - b.ran / b.all).slice(0, 20)) console.log(`  ${((100 * r.ran) / r.all).toFixed(0).padStart(3)}%  ${r.ran}/${r.all}  ${r.file}`);
