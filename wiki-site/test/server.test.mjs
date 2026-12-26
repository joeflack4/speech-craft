import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { site } from './helpers.mjs';

const CODE = 'made-up-owner-code';
let wiki;
before(async () => { wiki = await site({ WIKI_OWNER_CODE: CODE, HOSTED: '1' }); });
after(() => wiki.close());

test('pages, old addresses, health, robots and 404', async () => {
  const home = await wiki.get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /data-help="off"/);
  assert.match(home.headers['content-security-policy'], /default-src 'self'/);
  assert.doesNotMatch(home.headers['content-security-policy'], /unsafe/);
  assert.equal((await wiki.get('/Farming')).status, 200);
  assert.equal((await wiki.get('/Home')).status, 200);
  for (const [from, to] of [['/wiki/Farming', '/Farming'], ['/wiki', '/'], ['/wiki/Home', '/'], ['/farming', '/Farming'], ['/Farming.md', '/Farming'], ['/Farming/', '/Farming']]) {
    const moved = await wiki.get(from);
    assert.deepEqual([moved.status, moved.headers.location], [301, to], from);
  }
  // Nothing leads off the site.
  for (const path of ['/wiki//example.com', '//example.com/Farming', '/wiki/%2e%2e/%2e%2e/etc/passwd', '/Nowhere', '/help-desk.html']) {
    const answer = await wiki.get(path);
    assert.equal(answer.status, 404, path);
  }
  assert.deepEqual((await wiki.get('/api/health')).json(), { ok: true, revision: 'rev-1', help: false, docs: 'off' });
  assert.equal((await wiki.get('/robots.txt')).text, 'User-agent: *\nDisallow: /\n');
  assert.equal((await wiki.get('/pages.json')).json().revision, 'rev-1');
  assert.equal((await wiki.get('/', { method: 'POST' })).status, 405);
});

test('without the help service the site works and says so to the proxy', async () => {
  assert.equal((await wiki.get('/api/help/config')).status, 503);
});

test('compression and unchanged files', async () => {
  const packed = await wiki.get('/', { headers: { 'accept-encoding': 'br' } });
  assert.equal(packed.headers['content-encoding'], 'br');
  assert.equal((await wiki.get('/', { headers: { 'if-none-match': packed.headers.etag } })).status, 304);
});

const post = (code, address, headers = {}) => wiki.get('/help-desk/login', {
  method: 'POST', body: `code=${encodeURIComponent(code)}`,
  headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': `1.1.1.1, ${address}`, ...headers },
});

test('the help desk is behind the owner code', async () => {
  const locked = await wiki.get('/help-desk');
  assert.match(locked.text, /Owner code/);
  assert.match(locked.text, /noindex/);
  assert.doesNotMatch(locked.text, /id="ui-desk"/);

  assert.equal((await post('not-the-code', '2.2.2.2')).status, 401);
  const signedIn = await post(CODE, '2.2.2.2');
  assert.equal(signedIn.status, 303);
  const [set] = signedIn.headers['set-cookie'];
  assert.match(set, /HttpOnly; Secure; SameSite=Strict/);
  assert.ok(!set.includes(CODE), 'the cookie does not hold the code');
  const cookie = set.split(';')[0];
  assert.match((await wiki.get('/help-desk', { headers: { cookie } })).text, /id="ui-desk"/);
  assert.doesNotMatch((await wiki.get('/help-desk', { headers: { cookie: `${cookie}x` } })).text, /id="ui-desk"/);
  assert.equal((await post(CODE, '2.2.2.2', { origin: 'https://elsewhere.example' })).status, 403);
});

test('five wrong tries and that address waits, even with the right code', async () => {
  const tried = await Promise.all(Array.from({ length: 5 }, () => post('wrong-code-here', '3.3.3.3')));
  assert.deepEqual(tried.map((t) => t.status), [401, 401, 401, 401, 401]);
  assert.equal((await post(CODE, '3.3.3.3')).status, 429);
  assert.equal((await post(CODE, '4.4.4.4')).status, 303);
});
