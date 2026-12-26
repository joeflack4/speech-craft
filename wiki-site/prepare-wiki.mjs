/**
 * Copies a checked-out GitHub wiki into wiki/, for the Docker build: the pages, the images, and the commit id in
 * wiki/REVISION.
 *
 *   node prepare-wiki.mjs <checked-out wiki> [<to>]
 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { revisionOf, wikiFiles } from './src/wiki.mjs';

const [from, to = join(dirname(fileURLToPath(import.meta.url)), 'wiki')] = process.argv.slice(2);
if (!from || resolve(from) === resolve(to)) {
  console.error('Use: node prepare-wiki.mjs <checked-out wiki> [<to>]');
  process.exit(2);
}
const revision = revisionOf(from);
rmSync(to, { recursive: true, force: true });
for (const file of wikiFiles(from)) {
  mkdirSync(dirname(join(to, file)), { recursive: true });
  cpSync(join(from, file), join(to, file));
}
writeFileSync(join(to, 'REVISION'), `${revision}\n`);
console.log(`Wiki ${revision} is in ${to}.`);
