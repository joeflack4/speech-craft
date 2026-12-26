// Shows and sets where GitHub runs the tests (docs/testing.md, "Where GitHub runs them"). Uses the gh program.
import { execFileSync } from 'node:child_process';

const SWITCHES = { pr: ['TESTS_ON_PR', 'pull requests'], main: ['TESTS_ON_MAIN', 'pushes to main'] };
const USAGE = `npm run ci -- status           show both switches
npm run ci -- pr on|off        tests on pull requests
npm run ci -- main on|off      tests on pushes to main
npm run ci -- run [branch]     run the tests now, whatever the switches say`;

const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

function status() {
  const set = JSON.parse(run('gh', 'variable', 'list', '--json', 'name,value'));
  for (const [name, where] of Object.values(SWITCHES)) {
    const value = set.find((v) => v.name === name)?.value;
    const on = value?.toLowerCase() !== 'off';
    console.log(`Tests on ${where}: ${on ? 'on' : 'off'} (${name} ${value === undefined ? 'is not set' : `= ${value}`})`);
  }
  console.log('Tests before a deploy and a release: always on.');
}

const [command = 'status', value] = process.argv.slice(2);
if (command === 'status') {
  status();
} else if (Object.hasOwn(SWITCHES, command) && (value === 'on' || value === 'off')) {
  run('gh', 'variable', 'set', SWITCHES[command][0], '--body', value);
  status();
} else if (command === 'run') {
  const branch = value ?? run('git', 'branch', '--show-current').trim();
  process.stdout.write(run('gh', 'workflow', 'run', 'ci.yml', '--ref', branch));
  console.log(`Asked for a test run of ${branch} (as pushed to GitHub).`);
} else {
  console.error(USAGE);
  process.exitCode = 1;
}
