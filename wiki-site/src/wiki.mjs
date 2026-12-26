/** Reading a checked-out GitHub wiki: its files and its commit id. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** The pages and images, as "Home.md" or "images/hero.jpg". */
export function wikiFiles(dir) {
  const pages = readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.md')).map((f) => f.name);
  const images = existsSync(join(dir, 'images'))
    ? readdirSync(join(dir, 'images'), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => `images/${f.name}`)
    : [];
  return [...pages, ...images].sort();
}

/** The wiki's commit id: from REVISION, else from git, else a mark made from the files. */
export function revisionOf(dir) {
  if (existsSync(join(dir, 'REVISION'))) return readFileSync(join(dir, 'REVISION'), 'utf8').trim();
  if (existsSync(join(dir, '.git'))) return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const hash = createHash('sha256');
  for (const file of wikiFiles(dir)) hash.update(file).update(readFileSync(join(dir, file)));
  return hash.digest('hex').slice(0, 40);
}
