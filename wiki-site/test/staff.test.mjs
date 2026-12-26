import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createFake } from './fake-help.mjs';
import { site } from './helpers.mjs';

const CODE = 'made-up-owner-code';
let fake, wiki, cookie;

before(async () => {
  fake = createFake();
  wiki = await site({ HELP_URL: `${await fake.listen()}/`, HELP_APP_KEY: 'made-up-app-key', WIKI_OWNER_CODE: CODE });
  const signedIn = await wiki.get('/help-desk/login', { method: 'POST', body: `code=${CODE}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  cookie = signedIn.headers['set-cookie'][0].split(';')[0];
});
after(() => { wiki.close(); fake.server.close(); });

const post = (path, body) => wiki.get(`/api/help/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', cookie } });

test('a keeper may draft, decide, close and read the report, under the site\'s own name for them', async () => {
  fake.seen.length = 0;
  assert.equal((await wiki.get('/api/help/report?days=9999', { headers: { cookie } })).status, 200);
  assert.equal((await post('questions', { question: 'A customer writes', kind: 'reply' })).status, 200);
  assert.equal((await post('questions/abc/decision', { decision: 'edited', text: 'Hello', by: 'impostor' })).status, 200);
  assert.equal((await post('unanswered/close', { ids: ['1'], by: 'impostor' })).status, 200);
  const seen = fake.seen.filter((s) => s.path !== '/v1/help/docs');
  assert.equal(seen[0].query, '?days=365');
  assert.equal(seen[1].body.kind, 'reply');
  assert.deepEqual(seen[2].body, { decision: 'edited', text: 'Hello', by: 'Wiki keeper' });
  assert.deepEqual(seen[3].body, { ids: ['1'], by: 'Wiki keeper' });
});

test('signing out takes the cookie away', async () => {
  const out = await wiki.get('/help-desk/logout', { method: 'POST', headers: { cookie } });
  assert.match(out.headers['set-cookie'][0], /^wiki_owner=; .*Max-Age=0/);
});

test('with the service set up, pages say there is an assistant', async () => {
  assert.match((await wiki.get('/Farming')).text, /data-help="on"/);
});
