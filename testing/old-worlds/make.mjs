/**
 * Makes packages/server/test/old-worlds/<release>/ with that release's own code. See the README there.
 *
 *   npm run old-world                 the newest tag
 *   npm run old-world -- v0.14.0      that tag; before the tag exists, from HEAD (commit first)
 *   npm run old-world -- --all        every tag again
 *
 * OLD_WORLDS_TMP: where releases are unpacked, one at a time (by default the system's temporary folder).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, rmdirSync, statSync, symlinkSync, readFileSync } from 'node:fs';
import { constants, setPriority, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const worlds = join(root, 'packages/server/test/old-worlds');
const scratch = process.env.OLD_WORLDS_TMP ?? join(tmpdir(), 'speechcraft-old-worlds');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
// Somebody may be playing on this computer. Children get the same priority.
try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* as it is */ }

const tags = git('tag', '--list', 'v*', '--sort=v:refname').split('\n').filter(Boolean);
const args = process.argv.slice(2);
const names = args.includes('--all') ? tags : args.length ? args : tags.slice(-1);

/** The packages at the top of node_modules that a lockfile asks for, without our own. */
const wanted = (lock) => Object.entries(JSON.parse(lock).packages)
  .filter(([path, p]) => /^node_modules\/(@[^/]+\/)?[^/]+$/.test(path) && !p.link)
  .map(([path, p]) => `${path}@${p.version}`);

/** Links the folders of `from` into `to`, so that nothing is copied. Junctions need no rights on Windows. */
function link(to, from, skip = () => false) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) if (!skip(entry)) {
    const target = join(from, entry);
    if (statSync(target).isDirectory()) symlinkSync(target, join(to, entry), 'junction');
  }
}

/** Takes the links away first, so that removing the copy can never reach through one. */
function unlink(folder) {
  if (!existsSync(folder)) return;
  for (const entry of readdirSync(folder, { withFileTypes: true })) if (entry.isSymbolicLink()) rmdirSync(join(folder, entry.name));
}

function make(name) {
  const tagged = tags.includes(name);
  if (!tagged) console.log(`${name} is not tagged yet: made from HEAD`);
  const ref = tagged ? name : 'HEAD';
  const copy = join(scratch, name);
  const modules = join(copy, 'node_modules');
  const ours = join(modules, '@speech-craft');
  const clean = () => { unlink(ours); unlink(modules); rmSync(copy, { recursive: true, force: true }); };
  clean();
  const out = join(copy, 'made');
  mkdirSync(out, { recursive: true });
  try {
    git('archive', '--format=tar', '-o', join(copy, 'release.tar'), ref);
    execFileSync('tar', ['-xf', 'release.tar'], { cwd: copy });
    rmSync(join(copy, 'release.tar'));
    const here = new Set(wanted(readFileSync(join(root, 'package-lock.json'), 'utf8')));
    const missing = wanted(readFileSync(join(copy, 'package-lock.json'), 'utf8')).filter((p) => !here.has(p));
    if (missing.length) {
      console.log(`${name} needs other packages (${missing.slice(0, 5).join(', ')}): npm ci in the copy`);
      execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: copy, stdio: 'inherit', shell: true });
    } else {
      link(modules, join(root, 'node_modules'), (entry) => entry === '@speech-craft' || entry.startsWith('.'));
      // Its own packages, not this checkout's.
      mkdirSync(ours, { recursive: true });
      for (const part of ['shared', 'effects']) if (existsSync(join(copy, 'packages', part))) symlinkSync(join(copy, 'packages', part), join(ours, part), 'junction');
    }
    execFileSync(process.execPath, ['--import', pathToFileURL(join(root, 'node_modules/tsx/dist/loader.mjs')).href, join(root, 'testing/old-worlds/drive.mts'), copy, out, name], {
      cwd: copy, stdio: ['ignore', 'inherit', 'inherit'], timeout: 600_000,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: scratch, TMP: scratch, AGENT: 'stub' },
    });
    const to = join(worlds, name);
    mkdirSync(to, { recursive: true });
    copyFileSync(join(out, 'data/world.json'), join(to, 'world.json'));
    copyFileSync(join(out, 'expected.json'), join(to, 'expected.json'));
    console.log(`${name}: ${Math.ceil((statSync(join(to, 'world.json')).size + statSync(join(to, 'expected.json')).size) / 1024)} KB`);
  } finally {
    clean();
  }
}

let failed = 0;
for (const name of names) {
  try { make(name); } catch (err) { failed++; console.error(`${name}: ${err.message}`); }
}
process.exit(failed ? 1 : 0);
