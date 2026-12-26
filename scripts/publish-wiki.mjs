/**
 * The player wiki lives in docs/wiki, and is copied from there to the wiki on GitHub.
 *
 *   node scripts/publish-wiki.mjs --check          fails on a broken link, an unused image or a page the sidebar misses
 *   node scripts/publish-wiki.mjs --out <folder>   writes the pages into a checked-out wiki repository (checks first)
 *
 * It never commits or pushes: .github/workflows/wiki.yml does that.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const WIKI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'wiki');
const SIDEBAR = '_Sidebar.md';
/** [text](target) and ![alt](target "title"), one level of brackets allowed in the text. */
const LINK = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^()\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const outside = (target) => /^[a-z][a-z0-9+.-]*:/i.test(target);

const blank = (code) => code.replace(/[^\n]/g, ' ');
const withoutBlocks = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, blank);
/** The same text with code blanked out, so that places in it stay the same. */
const withoutCode = (text) => withoutBlocks(text).replace(/`[^`\n]*`/g, blank);

/** Files of a folder as "a.md" or "images/b.jpg", without anything of git's. */
function files(dir, under = '') {
  return readdirSync(join(dir, under), { withFileTypes: true }).filter((f) => f.name !== '.git').flatMap((f) => {
    const name = under ? `${under}/${f.name}` : f.name;
    return f.isDirectory() ? files(dir, name) : [name];
  }).sort();
}

/** The anchors GitHub gives the headings of a page. */
export function anchors(text) {
  const seen = new Map();
  return [...withoutBlocks(text).matchAll(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)].map(([, heading]) => {
    const shown = heading.replace(LINK, '$2').replace(/[`*]/g, '');
    const slug = shown.toLowerCase().replace(/[^\p{L}\p{N}\p{M} _-]/gu, '').replace(/ /g, '-');
    const again = seen.get(slug) ?? 0;
    seen.set(slug, again + 1);
    return again ? `${slug}-${again}` : slug;
  });
}

/** With one kind of line ending, whichever the checkout gave it. */
const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const linksOf = (text) => [...withoutCode(text).matchAll(LINK)].map((m) => ({ image: m[1] === '!', alt: m[2], target: m[3], at: m.index }));

/** What is wrong with the wiki in this folder, a line for each. Nothing wrong is an empty list. */
export function check(dir = WIKI) {
  const wrong = [];
  const all = files(dir);
  const pages = new Map(all.filter((f) => /^[^/]+\.md$/.test(f)).map((f) => [f, read(join(dir, f))]));
  const images = new Set(all.filter((f) => f.startsWith('images/')));
  for (const f of all) if (!pages.has(f) && !images.has(f)) wrong.push(`${f}: only pages beside each other and files in images/ belong here`);
  for (const f of ['Home.md', SIDEBAR]) if (!pages.has(f)) wrong.push(`${f} is missing`);
  const heads = new Map([...pages].map(([f, text]) => [f, new Set(anchors(text))]));
  const used = new Set();
  const inSidebar = new Set();
  for (const [page, text] of pages) {
    for (const { image, alt, target, at } of linksOf(text)) {
      const where = `${page}:${text.slice(0, at).split('\n').length}`;
      if (image) {
        if (outside(target)) wrong.push(`${where}: the image ${target} is not in images/`);
        else if (!images.has(target)) wrong.push(`${where}: no image ${target}`);
        else used.add(target);
        if (!alt.trim()) wrong.push(`${where}: ${target} has no words for those who can't see it`);
        continue;
      }
      if (outside(target)) continue;
      const [file, heading] = target.split('#');
      if (images.has(file)) { used.add(file); continue; }
      const to = file || page;
      if (file && !file.endsWith('.md')) wrong.push(`${where}: ${target} should end in .md`);
      else if (!pages.has(to) || (to !== page && to.startsWith('_'))) wrong.push(`${where}: no page ${file}`);
      else {
        if (heading !== undefined && !heads.get(to).has(heading)) wrong.push(`${where}: no heading #${heading} in ${to}`);
        if (page === SIDEBAR) inSidebar.add(to);
      }
    }
  }
  for (const image of images) if (!used.has(image)) wrong.push(`${image} is not used`);
  for (const page of pages.keys()) if (!page.startsWith('_') && !inSidebar.has(page)) wrong.push(`${page} is not in the sidebar`);
  return wrong;
}

/** A page as GitHub's wiki wants it: its links have no ".md". */
export function forWiki(text) {
  const plain = withoutCode(text);
  let out = '';
  let from = 0;
  for (const m of plain.matchAll(LINK)) {
    if (m[1] || outside(m[3]) || !/\.md(#|$)/.test(m[3])) continue;
    const end = m.index + m[0].length;
    const start = m.index + m[0].lastIndexOf(m[3]);
    out += text.slice(from, start) + m[3].replace(/\.md(?=#|$)/, '');
    from = start + m[3].length;
    if (from > end) throw new Error(`could not read the link ${m[0]}`);
  }
  return out + text.slice(from);
}

/** Writes the wiki into a checked-out wiki repository, and takes away the pages and images it no longer has. */
export function build(out, dir = WIKI) {
  if (!existsSync(join(out, '.git'))) throw new Error(`${out} is not a checked-out wiki: it has no .git`);
  const all = files(dir);
  const keep = new Set(all);
  const gone = files(out).filter((f) => (/^[^/]+\.md$/.test(f) || f.startsWith('images/')) && !keep.has(f));
  for (const f of gone) rmSync(join(out, f));
  let written = 0;
  for (const f of all) {
    const to = join(out, f);
    const now = f.endsWith('.md') ? Buffer.from(forWiki(read(join(dir, f)))) : readFileSync(join(dir, f));
    if (existsSync(to) && statSync(to).isFile() && readFileSync(to).equals(now)) continue;
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, now);
    written++;
  }
  return { written, removed: gone.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, out] = process.argv.slice(2);
  if (mode !== '--check' && !(mode === '--out' && out)) {
    console.error('Use --check, or --out <a checked-out wiki repository>.');
    process.exit(2);
  }
  const wrong = check();
  for (const line of wrong) console.error(line);
  if (wrong.length) { console.error(`${wrong.length} thing(s) to put right in docs/wiki.`); process.exit(1); }
  console.log('The wiki is in order.');
  if (mode === '--out') {
    try {
      const { written, removed } = build(resolve(out));
      console.log(`${written} file(s) written, ${removed} removed.`);
    } catch (err) { console.error(err.message); process.exit(1); }
  }
}
