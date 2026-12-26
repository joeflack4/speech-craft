import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AGAIN_AFTER, createSync } from '../src/sync.mjs';
import { createFake } from './fake-help.mjs';

const pages = [{ slug: 'Home', title: 'Home', url: '/', markdown: 'Hi', parent: null, position: 0 }];

test('pages are sent when the revision differs, and only then', async () => {
  const fake = createFake();
  const helpUrl = await fake.listen();
  const make = (revision) => createSync({ helpUrl, appKey: 'made-up-app-key', revision, pages, log: () => {} });

  const first = make('a');
  assert.equal(first.state, 'pending');
  await first.tick();
  assert.equal(first.state, 'synced');
  assert.deepEqual(fake.docs, { revision: 'a', section_url: '{url}#{anchor}', image_url: '/images/{name}', pages });
  assert.equal(first.tick(), null, 'nothing more once it has worked');

  await make('a').tick();
  assert.equal(fake.puts, 1);
  await make('b').tick();
  assert.equal(fake.puts, 2);
  fake.server.close();
});

test('after a failure it waits a few minutes before the next try', async () => {
  const fake = createFake();
  const helpUrl = await fake.listen();
  let clock = 0;
  const sync = createSync({ helpUrl, appKey: 'made-up-app-key', revision: 'a', pages, now: () => clock, log: () => {} });
  fake.down = true;
  await sync.tick();
  assert.equal(sync.state, 'failed');
  fake.down = false;
  clock += AGAIN_AFTER - 1;
  assert.equal(sync.tick(), null);
  clock += 1;
  await sync.tick();
  assert.equal(sync.state, 'synced');
  fake.server.close();
});

test('without a service there is nothing to do', () => {
  const sync = createSync({ helpUrl: '', appKey: '', revision: 'a', pages });
  assert.equal(sync.state, 'off');
  assert.equal(sync.tick(), null);
});
