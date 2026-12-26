/** The player wiki (docs/wiki) holds together, and the tool that copies it to GitHub does what it says. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, it } from 'vitest';

const tool: string = pathToFileURL(resolve(import.meta.dirname, '../../scripts/publish-wiki.mjs')).href;
const { anchors, build, check, forWiki } = await import(/* @vite-ignore */ tool);

let dir: string;
const write = (name: string, text: string) => { mkdirSync(join(dir, 'images'), { recursive: true }); writeFileSync(join(dir, name), text); };
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'speech-craft-wiki-test-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('the wiki has no broken link, unused image or page the sidebar misses', () => {
  expect(check()).toEqual([]);
});

it('says what is wrong', () => {
  write('Home.md', '## One place\n[a](Gone.md) [b](Home.md#nowhere) [c](Home.md#one-place) ![](images/none.jpg) `[d](Not-Read.md)`\n');
  write('Alone.md', 'x');
  write('_Sidebar.md', '[Home](Home.md)');
  write('images/left.jpg', 'x');
  expect(check(dir)).toEqual([
    'Home.md:2: no page Gone.md', 'Home.md:2: no heading #nowhere in Home.md', 'Home.md:2: no image images/none.jpg',
    "Home.md:2: images/none.jpg has no words for those who can't see it", 'images/left.jpg is not used', 'Alone.md is not in the sidebar',
  ]);
});

it('gives headings the anchors GitHub does', () => {
  expect(anchors("# Pip's gear & health\n## `/say` chat\n## Again\n## Again\n```\n# not one\n```\n")).toEqual(['pips-gear--health', 'say-chat', 'again', 'again-1']);
});

it('takes ".md" off links to pages only', () => {
  expect(forWiki('[a](Some-Page.md) [b](Some-Page.md#here) [c](https://x.test/y.md) ![d](images/e.jpg) `[f](G.md)`'))
    .toBe('[a](Some-Page) [b](Some-Page#here) [c](https://x.test/y.md) ![d](images/e.jpg) `[f](G.md)`');
});

it('writes a wiki, takes away what is gone and leaves .git alone', () => {
  mkdirSync(join(dir, '.git'));
  write('.git/config', 'kept');
  write('Old-Page.md', 'x');
  write('images/old.jpg', 'x');
  const { written, removed } = build(dir);
  expect(removed).toBe(2);
  expect(written).toBeGreaterThan(2);
  expect(existsSync(join(dir, 'Old-Page.md'))).toBe(false);
  expect(readFileSync(join(dir, '.git/config'), 'utf8')).toBe('kept');
  expect(readFileSync(join(dir, '_Sidebar.md'), 'utf8')).not.toMatch(/\]\([\w-]+\.md/);
  expect(build(dir)).toEqual({ written: 0, removed: 0 });
});

it('writes nowhere but into a checked-out wiki', () => {
  expect(() => build(dir)).toThrow(/no \.git/);
});
