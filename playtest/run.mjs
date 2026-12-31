// Runs play tests: the game is played, checked and filmed.
//   node playtest/run.mjs                    every scenario, quietly: a browser nobody sees and a server of its own
//   node playtest/run.mjs survival pip       just these
//   --real                                   the desktop app in view, with the real mouse and keyboard (Windows)
//   --repeat 10                              that many times over, to see that they are steady
//   --part 2/3                               the second of three shares, for jobs side by side
//   --software                               draw without a graphics card, as CI does
//   --only bottom,right                      real runs: these window places (inside, bottom, right, left, full)
//   --old                                    real runs: the old mouse capture, to see the camera bug
//   --my-world                               play a copy of the world saved by the installed game
//   --world <folder>                         play a copy of this saved world
import fs from 'node:fs';
import path from 'node:path';
import { open, run } from './lib/game.mjs';

const SCENARIOS = ['session', 'survival', 'jump', 'bag', 'creatures', 'hunting', 'raid', 'garden', 'pip', 'map', 'villagers', 'menu', 'water', 'together', 'friendly', 'upgrades', 'edges'];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const names = args.filter((a, i) => !a.startsWith('--') && !['--only', '--world', '--repeat', '--part'].includes(args[i - 1]));
const fail = (why) => { console.error(why); process.exit(2); };

run.real = flag('--real');
run.software = flag('--software');
run.oldCapture = flag('--old');
run.world = flag('--my-world') ? path.join(process.env.APPDATA ?? '', 'Speech Craft', 'world') : value('--world');
if (run.world && !fs.existsSync(run.world)) fail(`No saved world at ${run.world}`);
if (!run.real && (run.oldCapture || flag('--only'))) fail('--old and --only are about the real window and mouse: add --real.');
const repeat = Number(value('--repeat') ?? 1);
if (!Number.isInteger(repeat) || repeat < 1) fail('--repeat takes a number of times.');

const chosen = names.length && !names.includes('all') ? names : [...SCENARIOS];
/** Seconds each takes on the build server, to share them out evenly. One that isn't here counts as 40. */
const SECONDS = { map: 215, villagers: 95, friendly: 80, together: 69, session: 56, upgrades: 55, creatures: 44, raid: 44, survival: 43, hunting: 42, pip: 36, garden: 28, bag: 19, water: 17, jump: 15, menu: 12, edges: 0 };
const part = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value('--part') ?? '1/1')?.slice(1).map(Number);
if (!part || part[0] > part[1]) fail('--part takes a share, such as 2/3.');
if (part[1] > 1) {
  const shares = Array.from({ length: part[1] }, () => ({ sum: 0, names: [] }));
  const long = (n) => SECONDS[n] ?? 40;
  // The long ones first, each to the share with the least so far.
  for (const name of chosen.toSorted((a, b) => long(b) - long(a))) {
    const share = shares.reduce((a, b) => (b.sum < a.sum ? b : a));
    share.sum += long(name);
    share.names.push(name);
  }
  chosen.splice(0, chosen.length, ...shares[part[0] - 1].names);
}
const unknown = chosen.filter((n) => !SCENARIOS.includes(n));
if (unknown.length) fail(`No scenario called ${unknown.join(', ')}. There are: ${SCENARIOS.join(', ')}.`);
const scenarios = [];
for (const name of chosen) {
  const scenario = await import(`./scenarios/${name}.mjs`);
  // A scenario runs both ways unless it says otherwise.
  if (scenario.only && scenario.only !== (run.real ? 'real' : 'quiet')) console.log(`Leaving out ${name}: it only runs ${scenario.only === 'real' ? 'with --real' : 'quietly'}.`);
  else scenarios.push({ name, ...scenario });
}

if (run.real) {
  console.log('\nTHE MOUSE AND KEYBOARD OF THIS COMPUTER ARE ABOUT TO BE TAKEN OVER, and the game comes into view.\nLeave them alone until it ends. Press Ctrl+C now to stop.');
  for (let s = 8; s > 0; s--) {
    process.stdout.write(` ${s}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.log();
} else console.log('Quiet play test: nothing appears on screen, and your mouse and keyboard stay yours.');

const all = [];
for (let round = 1; round <= repeat; round++) {
  for (const scenario of scenarios) {
    console.log(`\n== ${scenario.name}${repeat > 1 ? ` (${round} of ${repeat})` : ''}: ${scenario.about}`);
    let results;
    try {
      results = await scenario.run({ world: run.world, oldCapture: run.oldCapture, only: value('--only')?.split(',') });
    } catch (err) {
      console.error(`  ${err.message}`);
      const line = /scenarios[\\/][\w-]+\.mjs:\d+/.exec(err.stack ?? '')?.[0];
      if (line) console.error(`  At ${line}`);
      for (const game of open) console.error(`  Seen${game.name ? ` by ${game.name}` : ''}: ${JSON.stringify(await game.seen())}`);
      // What was still open is kept, with its pictures and video.
      results = [];
      for (const game of [...open].reverse()) {
        if (!err.message.startsWith('Gave up')) {
          await game.picture('gave up');
          game.checks.push({ when: 'The scenario ran to its end', ok: false, lines: [`BAD ${err.message.split('\n')[0]}`] });
        }
        results.unshift({ name: game.name ? `${scenario.name}, ${game.name}` : scenario.name, ...(await game.finish()) });
      }
      if (!results.length) results = [{ name: scenario.name, passed: false, seconds: 0, checks: [{ when: 'It started', ok: false, lines: [`BAD ${err.message}`] }], out: '' }];
    }
    for (const r of results) all.push({ ...r, round });
    // Kept beside the next round's, which writes over the folder. A second player's is inside the first one's.
    const out = results.map((r) => r.out).filter(Boolean).sort()[0];
    if (repeat > 1 && out && results.some((r) => !r.passed)) fs.cpSync(out, `${out}-failed-${round}`, { recursive: true });
  }
}

console.log('\nResults');
for (const r of all) {
  console.log(`${r.passed ? 'PASS' : 'FAIL'}  ${r.name}${repeat > 1 ? ` #${r.round}` : ''} (${r.seconds} s)`);
  for (const c of r.checks.filter((c) => !c.ok)) for (const line of c.lines.filter((l) => l.startsWith('BAD'))) console.log(`        ${c.when}: ${line.slice(4)}`);
  if (r.out) console.log(`        ${path.relative(process.cwd(), r.out)}`);
}
const failed = all.filter((r) => !r.passed).length;
console.log(failed ? `\n${failed} of ${all.length} failed.` : `\nAll ${all.length} passed.`);
process.exit(failed ? 1 : 0);
