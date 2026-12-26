// Runs the tests many times over, each time with other luck, and lists the ones that don't always pass.
//   npm run steady                                          the whole suite, 10 times
//   npm run steady -- packages/server/test/raid.test.ts     one file (or more)
//   --times 50        how many times
//   --at-once 4       that many runs side by side: finds tests that mind a busy computer
//   --seed 100        the first TEST_SEED; each run takes the next one
//   --e2e             the browser tests instead (run "npm run build" first)
// Ends with 1 if anything was unsteady.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const VALUES = ['--times', '--at-once', '--seed'];
const number = (name, usual) => {
  if (!args.includes(name)) return usual;
  const n = Number(args[args.indexOf(name) + 1]);
  if (!Number.isInteger(n) || n < 1) { console.error(`${name} takes a whole number of 1 or more.`); process.exit(2); }
  return n;
};
const [times, atOnce, first] = [number('--times', 10), number('--at-once', 1), number('--seed', 1)];
const files = args.filter((a, i) => !a.startsWith('--') && !VALUES.includes(args[i - 1]));
const e2e = args.includes('--e2e');
const root = path.resolve(import.meta.dirname, '..');
const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'steady-'));

/** By test: what went wrong in which runs, and how long it took at most. */
const tests = new Map();
let broken = 0;

function run(seed) {
  const file = path.join(out, `${seed}.json`);
  const more = e2e ? ['--config', 'e2e/vitest.config.mts'] : [];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [vitest, 'run', ...more, ...files, '--reporter=json', `--outputFile=${file}`], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, AGENT: 'stub', TEST_SEED: String(seed) } });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { said = (said + chunk).slice(-4000); });
    child.once('exit', (code) => {
      let report;
      try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* it never got that far */ }
      const failed = [];
      for (const suite of report?.testResults ?? []) {
        const where = path.relative(root, suite.name).replaceAll('\\', '/');
        const list = suite.assertionResults.length || suite.status !== 'failed' ? suite.assertionResults : [{ fullName: '(the file did not load)', status: 'failed', failureMessages: [suite.message] }];
        for (const t of list) {
          const name = `${where} > ${t.fullName}`;
          const known = tests.get(name) ?? { runs: 0, slowest: 0, failures: [] };
          tests.set(name, known);
          if (t.status === 'passed' || t.status === 'failed') known.runs++;
          known.slowest = Math.max(known.slowest, t.duration ?? 0);
          if (t.status !== 'failed') continue;
          known.failures.push({ seed, why: String(t.failureMessages?.[0] ?? '').split('\n')[0].slice(0, 200) });
          failed.push(name);
        }
      }
      if (!report?.numTotalTests || (code && !failed.length)) { broken++; console.log(`seed ${seed}: the run itself failed (${code})\n${said}`); } else console.log(`seed ${seed}: ${failed.length ? `${failed.length} failed` : `all ${report.numPassedTests} passed`}`);
      resolve();
    });
  });
}

const seeds = Array.from({ length: times }, (_, i) => first + i);
const started = Date.now();
await Promise.all(Array.from({ length: Math.min(atOnce, times) }, async () => { while (seeds.length) await run(seeds.shift()); }));
fs.rmSync(out, { recursive: true, force: true });

const unsteady = [...tests].filter(([, t]) => t.failures.length).sort((a, b) => b[1].failures.length - a[1].failures.length);
console.log(`\n${tests.size} tests, ${times} times each, in ${Math.round((Date.now() - started) / 1000)} s.`);
for (const [name, t] of unsteady) {
  console.log(`\nUNSTEADY  ${t.failures.length} of ${t.runs}  ${name}`);
  for (const f of t.failures.slice(0, 5)) console.log(`    TEST_SEED=${f.seed}: ${f.why}`);
}
const slow = [...tests].filter(([, t]) => t.slowest > 10_000).sort((a, b) => b[1].slowest - a[1].slowest).slice(0, 10);
if (slow.length && !e2e) console.log(`\nSlowest (a test has 20 s unless it says otherwise):\n${slow.map(([name, t]) => `    ${(t.slowest / 1000).toFixed(1)} s  ${name}`).join('\n')}`);
if (!unsteady.length && !broken) console.log('\nAll steady.');
process.exit(unsteady.length || broken ? 1 : 0);
