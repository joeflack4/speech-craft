/**
 * Writes the wiki's site from a checked-out GitHub wiki.
 *
 *   node build.mjs <wiki folder> [<out folder>]
 *
 * Fails, and says where, on a link or image that leads nowhere.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sizeOf } from './src/images.mjs';
import { renderMarkdown } from './src/markdown.mjs';
import { readSidebar } from './src/sidebar.mjs';
import { deskPage, loginPage, notFoundPage, wikiPage } from './src/templates.mjs';
import { revisionOf, wikiFiles } from './src/wiki.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
/** A link to a page of the GitHub wiki, written in full. */
const GITHUB_WIKI = /^https?:\/\/github\.com\/joeflack4\/speech-craft\/wiki(?:\/|(?=#)|$)/i;
/** Names the server has a use for itself. */
const RESERVED = new Set(['api', 'assets', 'images', 'wiki', 'help-desk', '404', 'pages.json', 'search-index.json', 'robots.txt']);

export const urlOf = (slug) => (slug === 'Home' ? '/' : `/${encodeURIComponent(slug)}`);

export function buildSite(from, out, revision = revisionOf(from)) {
  const files = wikiFiles(from);
  const read = (file) => readFileSync(join(from, file), 'utf8').replace(/\r\n/g, '\n');
  const slugs = files.filter((f) => f.endsWith('.md') && !f.startsWith('_')).map((f) => f.slice(0, -3));
  const has = new Set(slugs);
  const images = new Map(files.filter((f) => f.startsWith('images/')).map((f) => [f, sizeOf(readFileSync(join(from, f)))]));
  const wrong = [];
  if (!has.has('Home')) wrong.push('Home.md is missing');
  if (!files.includes('_Sidebar.md')) wrong.push('_Sidebar.md is missing');
  for (const slug of slugs) if (RESERVED.has(slug)) wrong.push(`${slug}.md: this name is used by the site itself`);
  if (wrong.length) throw new Error(wrong.join('\n'));

  const anchorLinks = []; // checked once every page's headings are known
  /** What the links of one file point at. */
  const targets = (file, here) => ({
    link(target) {
      const nowhere = () => { wrong.push(`${file}: the link "${target}" leads nowhere`); return null; };
      const local = target.replace(GITHUB_WIKI, '');
      if (local === target && /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) {
        return /^(https?:|mailto:)/i.test(target) ? { href: target, outside: true } : nowhere();
      }
      let page, anchor;
      try {
        const hash = local.indexOf('#');
        page = decodeURIComponent(hash < 0 ? local : local.slice(0, hash)).replace(/\.md$/, '');
        anchor = hash < 0 ? '' : decodeURIComponent(local.slice(hash + 1));
      } catch { return nowhere(); }
      if (images.has(page)) return { href: `/${page}` };
      const slug = page || (local === target ? here : 'Home');
      if (!has.has(slug)) return nowhere();
      if (anchor) anchorLinks.push({ file, target, slug, anchor });
      const hashPart = anchor ? `#${encodeURIComponent(anchor)}` : '';
      return { href: page || local !== target ? urlOf(slug) + hashPart : hashPart || urlOf(slug) };
    },
    image(target) {
      if (!images.has(target)) { wrong.push(`${file}: the image "${target}" is not in images/`); return null; }
      return { src: `/${target}`, ...images.get(target) };
    },
  });

  const sidebar = readSidebar(files.includes('_Sidebar.md') ? read('_Sidebar.md') : '', targets('_Sidebar.md', 'Home'), has);
  const footer = files.includes('_Footer.md') ? renderMarkdown(read('_Footer.md'), targets('_Footer.md', 'Home')).html : '';

  // The order of the sidebar, then any page it doesn't name.
  const order = [...new Set([...sidebar.order, ...slugs])];
  const pages = order.map((slug, position) => {
    const markdown = read(`${slug}.md`);
    const rendered = renderMarkdown(markdown, targets(`${slug}.md`, slug));
    return {
      slug, position, markdown, ...rendered,
      title: sidebar.titles.get(slug) ?? slug.replace(/-/g, ' '),
      url: urlOf(slug),
      parent: sidebar.parents.get(slug) ?? null,
    };
  });

  const bySlug = new Map(pages.map((p) => [p.slug, p]));
  for (const { file, target, slug, anchor } of anchorLinks) {
    if (!bySlug.get(slug).headings.some((h) => h.anchor === anchor)) wrong.push(`${file}: the link "${target}" names a heading that is not there`);
  }
  if (wrong.length) throw new Error(wrong.join('\n'));

  rmSync(out, { recursive: true, force: true });
  for (const dir of ['assets', 'images']) mkdirSync(join(out, dir), { recursive: true });
  for (const image of images.keys()) copyFileSync(join(from, image), join(out, image));

  // The site's own files carry their contents in their names, so a browser may keep them for good.
  const assets = {};
  for (const name of ['style.css', 'theme.js', 'app.js', 'desk.js', 'favicon.svg']) {
    const bytes = readFileSync(join(HERE, 'public', name));
    const ext = extname(name);
    const hashed = `${name.slice(0, -ext.length)}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}${ext}`;
    writeFileSync(join(out, 'assets', hashed), bytes);
    assets[name] = `/assets/${hashed}`;
  }

  const site = { pages, sidebar, footer, assets };
  for (const page of pages) writeFileSync(join(out, `${page.slug}.html`), wikiPage(site, page));
  writeFileSync(join(out, '404.html'), notFoundPage(site));
  writeFileSync(join(out, 'help-desk.html'), deskPage(site));
  writeFileSync(join(out, 'help-desk-login.html'), loginPage(site));

  const json = (name, value) => writeFileSync(join(out, name), JSON.stringify(value));
  json('pages.json', { revision, pages: pages.map(({ slug, title, url, markdown, parent, position }) => ({ slug, title, url, markdown, parent, position })) });
  json('search-index.json', pages.flatMap((p) => [
    { page: p.title, heading: '', url: p.url },
    ...p.headings.map((h) => ({ page: p.title, heading: h.text, url: `${p.url}#${encodeURIComponent(h.anchor)}` })),
  ]));
  return { revision, pages: pages.length, images: images.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, out = join(HERE, 'dist')] = process.argv.slice(2);
  if (!from) {
    console.error('Use: node build.mjs <wiki folder> [<out folder>]');
    process.exit(2);
  }
  try {
    const done = buildSite(resolve(from), resolve(out));
    console.log(`Wrote ${done.pages} pages and ${done.images} images of wiki ${done.revision} to ${resolve(out)}.`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
