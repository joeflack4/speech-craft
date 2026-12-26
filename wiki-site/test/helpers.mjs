/** A small made-up wiki, built and served. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { buildSite } from '../build.mjs';
import { createApp } from '../server.mjs';

export const WIKI = {
  'Home.md': 'Read [Farming](Farming), its [water](Farming#water) and [the site](https://example.com).\n\n![A farm](images/farm.png)\n',
  'Farming.md': '## Water\n\nWet soil. See [Home](Home) and [here](#water-1).\n\n## Water\n\nText <script>alert(1)</script> and [the wiki](https://github.com/joeflack4/speech-craft/wiki/Home).\n',
  '_Sidebar.md': '**[Home](Home)**\n\n**[Farming](Farming)**\n',
  '_Footer.md': '[Home](Home)\n',
  'images/farm.png': Buffer.from('89504e470d0a1a0a0000000d4948445200000004000000020806000000', 'hex'),
};

export function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'wiki-test-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

export function built(files = WIKI, revision = 'rev-1') {
  const from = folder(files);
  const out = mkdtempSync(join(tmpdir(), 'wiki-site-'));
  buildSite(from, out, revision);
  rmSync(from, { recursive: true });
  return out;
}

/** The site, listening; get() asks it without following redirects or unpacking. */
export async function site(env = {}, options = {}) {
  const dist = built();
  const app = createApp({ dist, env, log: () => {}, ...options });
  await new Promise((done) => app.server.listen(0, '127.0.0.1', done));
  const port = app.server.address().port;
  const get = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((done, fail) => {
    const sent = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const parts = [];
      res.on('data', (part) => parts.push(part));
      res.on('end', () => {
        const text = Buffer.concat(parts).toString('utf8');
        done({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) });
      });
    });
    sent.on('error', fail);
    sent.end(body);
  });
  const close = () => { app.server.closeAllConnections(); app.server.close(); rmSync(dist, { recursive: true }); };
  return { ...app, get, close, port };
}
