// What it costs to draw three fixed places, as CI counts it (e2e/draw-cost.test.ts). Builds the game first.
//   npm run draw-cost                 count and compare with the approved numbers
//   npm run draw-cost -- --approve    write today's numbers as the approved ones
//   npm run draw-cost -- --runs 10    ten times over, to see that they are steady
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const runs = args.includes('--runs') ? args[args.indexOf('--runs') + 1] : '1';
const env = { ...process.env, DRAW_COST_RUNS: runs, ...(args.includes('--approve') ? { UPDATE_DRAW_LIMITS: '1' } : {}) };
const { status } = spawnSync('npm run e2e -- draw-cost', { stdio: 'inherit', shell: true, env });
process.exit(status ?? 1);
