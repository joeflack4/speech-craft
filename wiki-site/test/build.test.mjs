import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { anchors, forWiki } from '../../scripts/publish-wiki.mjs';
import { buildSite } from '../build.mjs';
import { anchorFor, renderMarkdown } from '../src/markdown.mjs';
import { WIKI, built, folder } from './helpers.mjs';

const nothing = { link: (href) => ({ href }), image: (src) => ({ src }) };

test('anchors are GitHub\'s, with repeats counted', () => {
  const seen = new Map();
  assert.deepEqual(['Day, night and weather', 'Pip\'s gear (+1)', 'Water', 'Water'].map((h) => anchorFor(h, seen)),
    ['day-night-and-weather', 'pips-gear-1', 'water', 'water-1']);
});

test('every heading of the repository\'s wiki gets the anchor its own check expects', () => {
  const dir = new URL('../../docs/wiki/', import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md'))) {
    const markdown = forWiki(readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n'));
    assert.deepEqual(renderMarkdown(markdown, nothing).headings.map((h) => h.anchor), anchors(markdown), file);
  }
});

test('raw HTML is shown, not run, and comments are left out', () => {
  const { html } = renderMarkdown('<script>x()</script>\n\na <img src=x onerror=y> b\n\n<!-- quiet -->\n', nothing);
  assert.doesNotMatch(html, /<script|<img|quiet/);
  assert.match(html, /&lt;script&gt;/);
});

test('pages, links, the sidebar, the footer and pages.json', () => {
  const out = built();
  const home = readFileSync(join(out, 'Home.html'), 'utf8');
  assert.match(home, /href="\/Farming#water"/);
  assert.match(home, /class="hero"><img src="\/images\/farm.png" alt="A farm" width="4" height="2"/);
  assert.match(home, /href="https:\/\/example.com" class="outside"/);
  const farming = readFileSync(join(out, 'Farming.html'), 'utf8');
  assert.match(farming, /aria-current="page">Farming/);
  assert.match(farming, /<h2 id="water-1">/);
  assert.match(farming, /href="#water-1"/);
  assert.match(farming, /href="\/">the wiki/);
  assert.match(farming, /On this page/);
  assert.doesNotMatch(farming, /<script>alert|\sstyle="|\son[a-z]+="/);
  const data = JSON.parse(readFileSync(join(out, 'pages.json'), 'utf8'));
  assert.equal(data.revision, 'rev-1');
  assert.deepEqual(data.pages.map(({ slug, url, parent, position }) => ({ slug, url, parent, position })),
    [{ slug: 'Home', url: '/', parent: null, position: 0 }, { slug: 'Farming', url: '/Farming', parent: null, position: 1 }]);
  assert.equal(data.pages[1].markdown, WIKI['Farming.md']);
  assert.ok(existsSync(join(out, 'images/farm.png')));
});

test('a sidebar list gives its pages a parent', () => {
  const out = built({ ...WIKI, '_Sidebar.md': '**[Home](Home)**\n- [Sowing](Farming)\n' });
  const data = JSON.parse(readFileSync(join(out, 'pages.json'), 'utf8'));
  assert.equal(data.pages[1].parent, 'Home');
  assert.equal(data.pages[1].title, 'Sowing');
});

for (const [name, link] of Object.entries({
  'a page that is not there': '[x](Nowhere)',
  'a heading that is not there': '[x](Farming#nothing)',
  'its own missing heading': '[x](#nothing)',
  'a missing image': '![x](images/no.png)',
  'a script address': '[x](javascript:alert(1))',
})) {
  test(`the build fails on ${name}`, () => {
    const from = folder({ ...WIKI, 'Home.md': `${link}\n` });
    assert.throws(() => buildSite(from, mkdtempSync(join(tmpdir(), 'wiki-out-')), 'r'), /Home\.md/);
  });
}

test('the build fails on a broken link in the sidebar', () => {
  const from = folder({ ...WIKI, '_Sidebar.md': '**[Gone](Gone)**\n' });
  assert.throws(() => buildSite(from, mkdtempSync(join(tmpdir(), 'wiki-out-')), 'r'), /_Sidebar\.md/);
});
