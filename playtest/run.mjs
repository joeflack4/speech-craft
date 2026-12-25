// Runs play tests: the real game, real mouse movement, a video of each run.
//   node playtest/run.mjs edges            every window place, with the game as it is
//   node playtest/run.mjs edges --old      the same with the old mouse capture, to see the bug
//   node playtest/run.mjs session          a longer stretch of play
//   --only bottom,right                    just these places (inside, bottom, right, left, full)
//   --my-world                             play a copy of the world saved by the installed game
//   --world <folder>                       play a copy of this saved world
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const names = args.filter((a, i) => !a.startsWith('--') && !['--only', '--world'].includes(args[i - 1]));
const scenarios = names.length && !names.includes('all') ? names : ['edges', 'session'];
const world = flag('--my-world') ? path.join(process.env.APPDATA ?? '', 'Speech Craft', 'world') : value('--world');
if (world && !fs.existsSync(world)) { console.error(`No saved world at ${world}`); process.exit(2); }
const options = { oldCapture: flag('--old'), world, only: value('--only')?.split(',') };

console.log('Play test: the mouse and keyboard are in use while this runs. Leave them alone until it ends.');
const all = [];
for (const name of scenarios) {
  const scenario = await import(`./scenarios/${name}.mjs`);
  console.log(`\n== ${name}: ${scenario.about}`);
  all.push(...(await scenario.run(options)));
}

console.log('\nResults');
for (const r of all) {
  console.log(`${r.passed ? 'PASS' : 'FAIL'}  ${r.name}`);
  for (const c of r.checks.filter((c) => !c.ok)) for (const line of c.lines.filter((l) => l.startsWith('BAD'))) console.log(`        ${c.when}: ${line.slice(4)}`);
  console.log(`        ${path.relative(process.cwd(), r.out)}`);
}
const failed = all.filter((r) => !r.passed).length;
console.log(failed ? `\n${failed} of ${all.length} failed.` : `\nAll ${all.length} passed.`);
process.exit(failed ? 1 : 0);
