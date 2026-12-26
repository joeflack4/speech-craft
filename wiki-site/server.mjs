/**
 * Serves the built wiki (dist/), and passes /api/help/* on to the help service when HELP_URL and HELP_APP_KEY are
 * set. See docs/wiki-site.md.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { addressOf, readBody, send, sendJson } from './src/http.mjs';
import { createLimiter } from './src/limits.mjs';
import { createOwner } from './src/owner.mjs';
import { createProxy } from './src/proxy.mjs';
import { createSync } from './src/sync.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
};
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** A file as it is sent: packed once, at the start. */
function prepare(body, name, cache) {
  const type = TYPES[extname(name)] ?? 'application/octet-stream';
  const packs = /^(text|application\/json|image\/svg)/.test(type) && body.length > 600;
  return {
    body, type, cache,
    etag: `W/"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`,
    br: packs ? brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : null,
    gzip: packs ? gzipSync(body) : null,
  };
}

function sendFile(req, res, file, status = 200) {
  const headers = { 'Content-Type': file.type, 'Cache-Control': file.cache, ETag: file.etag };
  if (file.br) headers.Vary = 'Accept-Encoding';
  if (status === 200 && req.headers['if-none-match'] === file.etag) { res.writeHead(304, headers); return res.end(); }
  const accepts = String(req.headers['accept-encoding'] ?? '');
  const encoding = ['br', 'gzip'].find((e) => file[e] && new RegExp(`\\b${e}\\b`).test(accepts));
  if (encoding) headers['Content-Encoding'] = encoding;
  return send(res, status, encoding ? file[encoding] : file.body, headers);
}

export function createApp({ dist = join(HERE, 'dist'), env = process.env, fetch = globalThis.fetch, now = Date.now, log = console.log } = {}) {
  let helpUrl = (env.HELP_URL ?? '').trim().replace(/\/+$/, '');
  if (helpUrl && !/^https?:\/\//.test(helpUrl)) { log('HELP_URL is not an http address: the help assistant is off.'); helpUrl = ''; }
  const appKey = (env.HELP_APP_KEY ?? '').trim();
  const help = !!(helpUrl && appKey);
  const behindProxy = !!(env.K_SERVICE || env.HOSTED === '1');
  const owner = createOwner(env.WIKI_OWNER_CODE, now);
  if (env.WIKI_OWNER_CODE && !owner.enabled) log('WIKI_OWNER_CODE is shorter than 8 characters: there is no owner.');

  const { revision, pages } = JSON.parse(readFileSync(join(dist, 'pages.json'), 'utf8'));
  const read = (name) => readFileSync(join(dist, name));
  /** The page says whether there is an assistant to show. */
  const html = (name) => prepare(Buffer.from(read(name).toString('utf8').replace('data-help="off"', `data-help="${help ? 'on' : 'off'}"`)), name, 'no-cache');

  const files = new Map();
  for (const name of readdirSync(join(dist, 'assets'))) files.set(`/assets/${name}`, prepare(read(`assets/${name}`), name, 'public, max-age=31536000, immutable'));
  for (const name of readdirSync(join(dist, 'images'))) files.set(`/images/${name}`, prepare(read(`images/${name}`), name, 'public, max-age=3600'));
  for (const name of ['pages.json', 'search-index.json']) files.set(`/${name}`, prepare(read(name), name, 'no-cache'));
  files.set('/robots.txt', prepare(Buffer.from('User-agent: *\nDisallow: /\n'), 'robots.txt', 'public, max-age=3600'));

  const byPath = new Map(); // "/farming" -> { url, file }, to find a page whatever its capitals
  for (const page of pages) {
    const entry = { url: page.url, file: html(`${page.slug}.html`) };
    byPath.set(`/${page.slug}`.toLowerCase(), entry);
    if (page.slug === 'Home') byPath.set('/', entry);
  }
  const notFound = html('404.html');
  const deskPage = html('help-desk.html');
  const login = read('help-desk-login.html').toString('utf8').replace('data-help="off"', `data-help="${help ? 'on' : 'off'}"`);

  const proxy = createProxy({ helpUrl, appKey, fetch, now, log });
  const sync = createSync({ helpUrl, appKey, revision, pages, fetch, now, log });
  const tries = createLimiter(now);

  const loginPage = (res, status, message = '') => send(res, status, login.replace('<!--message-->', message && `<p class="wrong" role="alert">${message}</p>`),
    { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
  const redirect = (res, to, status = 301, headers = {}) => send(res, status, '', { Location: to, ...headers });

  async function desk(req, res, path, address) {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (path !== '/help-desk') return redirect(res, '/help-desk', 303);
      if (!owner.is(req)) return loginPage(res, 200, owner.enabled ? '' : 'No owner code is set, so nobody can sign in.');
      return sendFile(req, res, { ...deskPage, cache: 'no-store' });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Not allowed.' });
    // Only this site's own forms.
    const from = req.headers.origin;
    if (req.headers['sec-fetch-site'] === 'cross-site' || (from && from !== 'null' && URL.parse(from)?.host !== req.headers.host)) {
      return sendJson(res, 403, { error: 'Not from this site.' });
    }
    if (path === '/help-desk/logout') return redirect(res, '/help-desk', 303, { 'Set-Cookie': owner.signOut() });
    if (path !== '/help-desk/login') return sendJson(res, 404, { error: 'No such request.' });

    const later = 'Too many wrong tries. Wait a minute.';
    // An address with five wrong tries waits, whatever it types next.
    if (tries.full(`code:${address}`, 5, 60_000)) return loginPage(res, 429, later);
    const body = await readBody(req, 2048);
    if (body !== null && owner.right(new URLSearchParams(body).get('code') ?? '')) {
      return redirect(res, '/help-desk', 303, { 'Set-Cookie': owner.signIn() });
    }
    tries.record(`code:${address}`);
    // Guessing from many addresses at once: after thirty wrong in a minute, wrong ones are only told to wait.
    const flood = tries.full('code', 30, 60_000);
    tries.record('code');
    await new Promise((done) => setTimeout(done, 700));
    return loginPage(res, flood ? 429 : 401, flood ? later : 'That is not the owner code.');
  }

  async function handle(req, res) {
    for (const [name, value] of Object.entries(SECURITY)) res.setHeader(name, value);
    if (behindProxy) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const url = URL.parse(`http://wiki${req.url.startsWith('/') ? req.url : '/'}`);
    if (!url) return sendJson(res, 400, { error: 'Bad address.' });
    const path = url.pathname;
    const address = addressOf(req, behindProxy);
    sync.tick();

    if (path === '/api/health') return sendJson(res, 200, { ok: true, revision, help, docs: sync.state });
    if (path.startsWith('/api/help/')) return proxy(req, res, url, { owner: owner.is(req), address });
    if (path === '/help-desk' || path.startsWith('/help-desk/')) return desk(req, res, path, address);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '', { Allow: 'GET, HEAD' });

    const file = files.get(path);
    if (file) return sendFile(req, res, file);
    if (path === '/favicon.ico') return redirect(res, [...files.keys()].find((k) => k.endsWith('.svg') && k.startsWith('/assets/favicon.')), 302);

    // GitHub's own shape of address, with or without ".md" or a last slash.
    const old = /^\/wiki(\/.*)?$/.exec(path);
    const bare = (old ? old[1] ?? '/' : path).replace(/^\/+/, '/').replace(/(?<=.)\/+$/, '').replace(/\.md$/, '');
    const page = byPath.get(bare.toLowerCase());
    if (!page) return sendFile(req, res, notFound, 404);
    const canonical = path === page.url || path === '/Home';
    return canonical ? sendFile(req, res, page.file) : redirect(res, page.url + url.search);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      log(`a request failed: ${err.message}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
      else res.destroy();
    });
  });
  server.requestTimeout = 20_000;
  server.headersTimeout = 10_000;
  return { server, sync, revision, help };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { server, sync, revision, help } = createApp();
  const port = Number(process.env.PORT) || 8080;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Wiki ${revision} on port ${port}. Help assistant: ${help ? 'on' : 'off'}.`);
    sync.tick();
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
