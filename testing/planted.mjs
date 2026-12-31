// Do the checks still bite? Puts one known bug at a time into a scratch copy of the code (never into yours) and expects
// the random player to catch it.
//   npm run planted                 every bug below
//   npm run planted -- swim nan     just these
//   --seeds 30                      how many worlds each may take (a minute of play each)
// Ends with 1 if a bug got past, or if its place in the code has moved.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
// Inside the repo, so that node_modules is found; ignored by git.
const copy = path.join(root, 'playtest', 'out', 'planted');

const BUGS = [
  { id: 'swim', what: 'Nobody can climb out of water (issue 91, as it was before 25 December)', file: 'client/src/player.ts',
    from: 'else this.out ??= this.bank();', to: 'else this.out = undefined;' },
  { id: 'chest', what: 'Breaking a chest hands out its things and also keeps them', file: 'server/src/features/containers.ts',
    from: 'delete game.state.containers[boxKey(kind, [x, y, z])];', to: '' },
  { id: 'shift', what: 'A Shift click copies a stack instead of moving it', file: 'server/src/inventory.ts',
    from: '  from[i] = left;\n  return true;', to: '  return true;' },
  { id: 'cursor', what: 'What is held in hand is lost when a window closes', file: 'server/src/dropped-items.ts',
    from: 'const left = addItem(record.bag, stack);', to: 'const left = null;' },
  { id: 'refused', what: 'A refused block stays on the page of whoever placed it', file: 'server/src/connection.ts',
    from: "rooms.send(player, { type: 'edits', edits: [[msg.x, msg.y, msg.z, room.state.wet(msg.x, msg.y, msg.z)]], source: 'player' });", to: '' },
  { id: 'save', what: 'A save forgets what is in the chests', file: 'server/src/state.ts',
    from: 'state.containers = data.containers ?? {};', to: '' },
  { id: 'moment', what: 'What changes while a save is being written gets into it', file: 'shared/src/world.ts',
    from: 'if (!cells || this.held?.has(cells))', to: 'if (!cells)' },
  { id: 'nan', what: 'Hunger divides by nothing once a few hearts are gone', file: 'server/src/features/survival.ts',
    from: 'const heal = run.heal >= HEAL_SECONDS;', to: 'const heal = run.heal >= HEAL_SECONDS; if (player.vitals.hp < 12) now = now / 0 * 0;' },
  { id: 'throws', what: 'Taking off armor that is not there throws, and the server only writes it down', file: 'server/src/features/armor.ts',
    from: '  if (!piece) return;', to: "  if (!piece!.item) return;" },
];

const args = process.argv.slice(2);
const seeds = args.includes('--seeds') ? Number(args[args.indexOf('--seeds') + 1]) : 40;
const names = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--seeds');
const chosen = names.length ? BUGS.filter((b) => names.includes(b.id)) : BUGS;
if (!chosen.length) { console.error(`There are: ${BUGS.map((b) => b.id).join(', ')}`); process.exit(2); }

fs.rmSync(copy, { recursive: true, force: true });
fs.cpSync(path.join(root, 'packages'), path.join(copy, 'packages'), { recursive: true, filter: (from) => !/[\\/](node_modules|public|music|docs)$/.test(from) });
for (const file of ['package.json', 'tsconfig.json', 'tsconfig.base.json']) fs.copyFileSync(path.join(root, file), path.join(copy, file));
const tsx = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');

let missed = 0;
for (const bug of chosen) {
  const file = path.join(copy, 'packages', bug.file);
  const right = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  if (right.split(bug.from).length !== 2) { console.log(`MOVED   ${bug.id}: its line is not in ${bug.file} any more`); missed++; continue; }
  fs.writeFileSync(file, right.replace(bug.from, () => bug.to));
  const started = Date.now();
  const run = spawnSync(process.execPath, [tsx, 'packages/bot/src/random-player.ts', '--seeds', String(seeds), '--stop'], { cwd: copy, encoding: 'utf8' });
  fs.writeFileSync(file, right);
  const caught = /^BROKEN +(.*)$/m.exec(run.stdout)?.[1];
  if (!caught) missed++;
  console.log(`${caught ? 'CAUGHT' : 'MISSED'}  ${bug.id}: ${bug.what} (${((Date.now() - started) / 1000).toFixed(0)} s)\n        ${caught?.slice(0, 260) ?? `${seeds} worlds held. ${run.stderr.slice(-300)}`}`);
}
fs.rmSync(copy, { recursive: true, force: true });
process.exit(missed ? 1 : 0);
