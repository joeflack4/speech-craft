import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createFake } from './fake-help.mjs';
import { site } from './helpers.mjs';

const CODE = 'made-up-owner-code';
let fake, wiki, clock = Date.parse('2026-01-01T00:00:00Z'), address = 0, owner;

before(async () => {
  fake = createFake();
  wiki = await site({ HELP_URL: await fake.listen(), HELP_APP_KEY: 'made-up-app-key', WIKI_OWNER_CODE: CODE, HOSTED: '1' }, { now: () => clock });
  await wiki.sync.tick();
  const signedIn = await wiki.get('/help-desk/login', { method: 'POST', body: `code=${CODE}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  owner = signedIn.headers['set-cookie'][0].split(';')[0];
});
after(() => { wiki.close(); fake.server.close(); });
beforeEach(() => { clock += 3_600_000; address++; fake.seen.length = 0; });

const get = (path, headers = {}) => wiki.get(`/api/help/${path}`, { headers: { 'x-forwarded-for': `9.0.0.${address}`, ...headers } });
const post = (path, body, headers = {}) => wiki.get(`/api/help/${path}`, {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'x-forwarded-for': `9.0.0.${address}`, ...headers },
});

test('the app key and the company go with a request; the browser\'s own claims don\'t', async () => {
  const answer = await post('questions?wait=99&x=1', { question: 'How do I farm?', user_id: 'somebody-else', by: 'me', extra: 1, kind: 'answer' },
    { 'x-user-id': 'somebody-else', authorization: 'Bearer mine', 'x-org-id': 'other' });
  assert.equal(answer.status, 200);
  const [seen] = fake.seen;
  assert.equal(seen.path, '/v1/help/questions');
  assert.equal(seen.query, '?wait=25');
  assert.equal(seen.headers.authorization, 'Bearer made-up-app-key');
  assert.equal(seen.headers['x-org-id'], 'speech-craft');
  assert.match(seen.body.user_id, /^[0-9a-f]{32}$/);
  assert.equal(seen.headers['x-user-id'], seen.body.user_id);
  assert.deepEqual(Object.keys(seen.body).sort(), ['history', 'kind', 'question', 'request_id', 'user_id']);
  assert.match(answer.headers['set-cookie'][0], /^wiki_visitor=.*HttpOnly; Secure; SameSite=Strict/);

  // The same visitor is the same user.
  await get('questions/abc', { cookie: answer.headers['set-cookie'][0].split(';')[0], 'x-user-id': 'somebody-else' });
  assert.equal(fake.seen[1].headers['x-user-id'], seen.body.user_id);
});

test('only what is listed goes through', async () => {
  for (const path of ['docs', 'static/secret.js', 'articles/a/b', 'questions', 'anything', 'articles/%2e%2e']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal((await wiki.get('/api/help/docs', { method: 'PUT', body: '{}' })).status, 404);
  assert.equal((await wiki.get('/api/help/%2e%2e/admin')).status, 404);
  assert.equal(fake.seen.length, 0);
  for (const path of ['config', 'articles', 'articles/Farming', 'search?q=water&mode=both', 'static/widget.js']) assert.equal((await get(path)).status, 200, path);
});

test('what is for the keepers needs their cookie', async () => {
  const staff = [
    () => get('report?days=30'),
    () => post('questions', { question: 'A customer writes', kind: 'reply' }),
    () => post('questions/abc/decision', { decision: 'used', by: 'impostor' }),
    () => post('unanswered/close', { ids: ['1'], by: 'impostor' }),
  ];
  for (const ask of staff) assert.equal((await ask()).status, 403);
  assert.equal(fake.seen.length, 0);
  // A cookie that was made up, and one that has run out, are no better than none.
  assert.equal((await get('report', { cookie: `${owner}x` })).status, 403);
  assert.equal((await get('report', { cookie: owner })).status, 200);
  const held = clock;
  clock += 31 * 86_400_000;
  assert.equal((await get('report', { cookie: owner })).status, 403);
  clock = held;
});

test('bodies: JSON only, not too long, and sensible', async () => {
  assert.equal((await post('questions', { question: 'x' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('questions', { question: 'x'.repeat(40_000) })).status, 413);
  assert.equal((await post('questions', '{not json')).status, 400);
  assert.equal((await post('questions', { question: '  ' })).status, 400);
  assert.equal((await post('questions', { question: 'x', kind: 'other' })).status, 400);
  assert.equal((await post('questions/abc/rating', { helpful: 'yes' })).status, 400);
  assert.equal(fake.seen.length, 0);
});

test('ten questions a minute and sixty an hour from one address', async () => {
  const ask = () => post('questions', { question: 'How?' });
  for (let i = 0; i < 10; i++) assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
  for (let minute = 1; minute < 6; minute++) {
    clock += 61_000;
    for (let i = 0; i < 10; i++) assert.equal((await ask()).status, 200);
  }
  clock += 61_000;
  assert.equal((await ask()).status, 429, 'the sixty-first within the hour');
});

test('120 searches a minute from one address', async () => {
  for (let i = 0; i < 120; i++) assert.equal((await get('search?q=a')).status, 200);
  assert.equal((await get('search?q=a')).status, 429);
});

test('300 questions a day from everybody', async () => {
  clock = Date.parse('2026-02-01T00:00:00Z');
  let answered = 0;
  for (let i = 0; i < 300; i++) {
    if (i % 10 === 0) address++;
    if ((await post('questions', { question: 'How?' })).status === 200) answered++;
  }
  assert.equal(answered, 300);
  address++;
  assert.equal((await post('questions', { question: 'How?' })).status, 429);
});

test('the service\'s own trouble is not passed on', async () => {
  fake.down = true;
  const answer = await get('config');
  fake.down = false;
  assert.equal(answer.status, 502);
  assert.doesNotMatch(answer.text, /secret internal/);
});
