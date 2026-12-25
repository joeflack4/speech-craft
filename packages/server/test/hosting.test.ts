/** The hosted version's backup and alerts, with made-up storage and a made-up alert address. Nothing here leaves the computer. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ALERT_TEXT, Alerts } from '../src/alerts';
import { Backup, bucketStore, type Store } from '../src/backup';
import { startHosting } from '../src/hosting';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-hosting-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };

/** Storage that lives in a Map, and can be told to fail. */
function madeUpStore(files: Record<string, string> = {}) {
  const kept = new Map(Object.entries(files).map(([name, text]) => [name, Buffer.from(text)]));
  const calls: string[] = [];
  const state = { fail: false };
  const check = (what: string) => { calls.push(what); if (state.fail) throw new Error('storage is down'); };
  const store: Store = {
    async list() { check('list'); return [...kept.keys()].map((name) => ({ name })); },
    async get(name) { check(`get ${name}`); return kept.get(name)!; },
    async put(name, data) { check(`put ${name}`); kept.set(name, Buffer.from(data)); },
    async remove(name) { check(`remove ${name}`); kept.delete(name); },
  };
  return { store, kept, calls, state, text: (name: string) => kept.get(name)?.toString() };
}

/** An alert address that only remembers what it was sent. */
function madeUpPhone() {
  const got: { url: string; body: string }[] = [];
  const state = { status: 200 };
  const fetch = (async (url: unknown, init?: RequestInit) => { got.push({ url: String(url), body: String(init?.body) }); return new Response('', { status: state.status }); }) as typeof globalThis.fetch;
  return { got, fetch, state };
}

describe('backup', () => {
  it('fetches the saves when the server wakes, into the right folders', async () => {
    const dir = folder();
    const { store } = madeUpStore({ 'world.json': '{"a":1}', 'worlds/w2/world.json': '{"b":2}', 'parents.json': '{}' });
    const backup = new Backup({ dir, store });
    expect(await backup.restore()).toBe(3);
    expect(readFileSync(join(dir, 'worlds', 'w2', 'world.json'), 'utf8')).toBe('{"b":2}');
    expect(readFileSync(join(dir, 'world.json'), 'utf8')).toBe('{"a":1}');
  });

  it('never writes outside its folder, whatever the storage calls a file', async () => {
    const dir = folder();
    const inner = join(dir, 'data');
    mkdirSync(inner);
    const { store } = madeUpStore({ '../escaped.json': 'x', 'ok.json': 'y', '/abs.json': 'z', 'a/../../b.json': 'w' });
    expect(await new Backup({ dir: inner, store }).restore()).toBe(1);
    expect(existsSync(join(dir, 'escaped.json'))).toBe(false);
    expect(existsSync(join(dir, 'b.json'))).toBe(false);
  });

  it('copies up only what changed, skips half-written files, and removes what is gone', async () => {
    const dir = folder();
    const made = madeUpStore({ 'world.json': 'one' });
    const backup = new Backup({ dir, store: made.store });
    await backup.restore();
    made.calls.length = 0;

    expect(await backup.sync()).toBe(true);
    expect(made.calls).toEqual([]); // nothing changed since it was fetched

    writeFileSync(join(dir, 'world.json'), 'two!');
    writeFileSync(join(dir, 'world.json.tmp'), 'half');
    mkdirSync(join(dir, 'worlds', 'w2'), { recursive: true });
    writeFileSync(join(dir, 'worlds', 'w2', 'world.json'), 'new');
    expect(await backup.sync()).toBe(true);
    expect(made.calls.sort()).toEqual(['put world.json', 'put worlds/w2/world.json']);
    expect(made.text('world.json')).toBe('two!');
    expect(made.kept.has('world.json.tmp')).toBe(false);

    made.calls.length = 0;
    rmSync(join(dir, 'worlds'), { recursive: true });
    expect(await backup.sync()).toBe(true);
    expect(made.calls).toEqual(['remove worlds/w2/world.json']);
    expect([...made.kept.keys()]).toEqual(['world.json']);
  });

  it('will not back up before it has fetched, so an empty disk never replaces the kept world', async () => {
    const dir = folder();
    const made = madeUpStore({ 'world.json': 'precious' });
    made.state.fail = true;
    const backup = new Backup({ dir, store: made.store });
    await expect(backup.restore(2)).rejects.toThrow(/could not fetch/);
    expect(() => backup.start()).toThrow();
    made.state.fail = false;
    writeFileSync(join(dir, 'world.json'), 'brand new');
    expect(await backup.sync()).toBe(false);
    expect(await backup.stop()).toBe(false);
    expect(made.text('world.json')).toBe('precious');
  });

  it('leaves alone files in the storage that it never saw', async () => {
    const dir = folder();
    const made = madeUpStore();
    const backup = new Backup({ dir, store: made.store });
    await backup.restore();
    made.kept.set('put-there-by-hand.json', Buffer.from('keep'));
    writeFileSync(join(dir, 'world.json'), 'w');
    await backup.sync();
    expect([...made.kept.keys()].sort()).toEqual(['put-there-by-hand.json', 'world.json']);
  });

  it('says so when a copy fails, and gets it right the next time', async () => {
    const dir = folder();
    const made = madeUpStore();
    const errors: string[] = [];
    const backup = new Backup({ dir, store: made.store, onError: (err) => errors.push(err.message) });
    await backup.restore();
    writeFileSync(join(dir, 'world.json'), 'w1');
    made.state.fail = true;
    expect(await backup.sync()).toBe(false);
    expect(errors).toEqual(['storage is down']);
    made.state.fail = false;
    expect(await backup.sync()).toBe(true);
    expect(made.text('world.json')).toBe('w1');
  });

  it('copies in the background soon after a save, and once more when told to stop', async () => {
    const dir = folder();
    const made = madeUpStore();
    const backup = new Backup({ dir, store: made.store, everyMs: 60_000, soonMs: 20 });
    await backup.restore();
    backup.start();
    writeFileSync(join(dir, 'world.json'), 'first');
    backup.changed();
    expect(made.kept.has('world.json')).toBe(false); // not on the caller's time
    await new Promise((r) => setTimeout(r, 150));
    expect(made.text('world.json')).toBe('first');
    writeFileSync(join(dir, 'world.json'), 'the last save');
    expect(await backup.stop()).toBe(true);
    expect(made.text('world.json')).toBe('the last save');
  });

  it('speaks to a bucket with the server\'s own identity and nothing else', async () => {
    const asked: { url: string; method: string; auth: string | undefined }[] = [];
    const fetch = (async (url: unknown, init?: RequestInit) => {
      asked.push({ url: String(url), method: init?.method ?? 'GET', auth: (init?.headers as Record<string, string>)?.Authorization });
      if (String(url).includes('?prefix=') || String(url).includes('&prefix=') || String(url).includes('o?')) return Response.json({ items: [{ name: 'data/world.json', md5Hash: 'x' }, { name: 'data/' }] });
      return new Response('body');
    }) as typeof globalThis.fetch;
    const store = bucketStore('my-bucket', 'data/', { fetch, token: async () => 'made-up-token' });
    expect(await store.list()).toEqual([{ name: 'world.json', md5: 'x' }]);
    expect((await store.get('worlds/w 2/world.json')).toString()).toBe('body');
    await store.put('world.json', Buffer.from('x'));
    await store.remove('world.json');
    expect(asked.every((a) => a.url.startsWith('https://storage.googleapis.com/') && a.auth === 'Bearer made-up-token')).toBe(true);
    expect(asked[1].url).toContain('/o/data%2Fworlds%2Fw%202%2Fworld.json?alt=media');
    expect(asked.map((a) => a.method)).toEqual(['GET', 'GET', 'POST', 'DELETE']);
  });
});

describe('alerts', () => {
  const HOUR = 3_600_000;
  const make = (more: ConstructorParameters<typeof Alerts>[0] = {}) => {
    const phone = madeUpPhone();
    const clock = { now: Date.UTC(2026, 11, 24, 10) };
    const alerts = new Alerts({ topic: 'made-up-topic', server: 'http://127.0.0.1:9', anyServer: true, fetch: phone.fetch, now: () => clock.now, ...more });
    return { alerts, phone, clock };
  };

  it('fires each kind once, and not again within the hour', async () => {
    const { alerts, phone, clock } = make();
    alerts.players(7);
    expect(phone.got).toEqual([]);
    alerts.players(8);
    alerts.players(9);
    alerts.turnedAway();
    alerts.turnedAway();
    alerts.saveFailed();
    alerts.saveFailed();
    alerts.backupFailed();
    alerts.backupFailed();
    await alerts.settle();
    expect(phone.got.map((g) => g.body)).toEqual([ALERT_TEXT.busy, ALERT_TEXT.full, ALERT_TEXT.save, ALERT_TEXT.backup]);
    expect(phone.got.every((g) => g.url === 'http://127.0.0.1:9/made-up-topic')).toBe(true);

    clock.now += HOUR - 1000;
    alerts.players(10);
    alerts.turnedAway();
    await alerts.settle();
    expect(phone.got).toHaveLength(4);

    clock.now += 2000;
    alerts.players(10);
    alerts.turnedAway();
    await alerts.settle();
    expect(phone.got.map((g) => g.body).slice(4)).toEqual([ALERT_TEXT.busy, ALERT_TEXT.full]);
  });

  it('counts different visitors in a day, and tells once when there are more than 30', async () => {
    const { alerts, phone, clock } = make();
    for (let i = 0; i < 30; i++) alerts.visitor(`session-${i}`);
    for (let i = 0; i < 30; i++) alerts.visitor(`session-${i}`); // the same people again
    await alerts.settle();
    expect(alerts.visitorsToday).toBe(30);
    expect(phone.got).toEqual([]);
    alerts.visitor('session-30');
    alerts.visitor('session-31');
    await alerts.settle();
    expect(phone.got.map((g) => g.body)).toEqual([ALERT_TEXT.visitors]);
    clock.now += 24 * HOUR;
    expect(alerts.visitorsToday).toBe(0);
  });

  it('puts no names or addresses in what it sends or keeps', async () => {
    const dir = folder();
    const file = join(dir, 'alerts.json');
    const { alerts, phone } = make({ file, visitorsOver: 1 });
    alerts.visitor('Alice from 203.0.113.7');
    alerts.visitor('Bob from 203.0.113.8');
    alerts.turnedAway();
    await alerts.settle();
    const everything = JSON.stringify(phone.got) + readFileSync(file, 'utf8');
    for (const word of ['Alice', 'Bob', '203.0.113']) expect(everything).not.toContain(word);
    expect(Object.values(ALERT_TEXT)).toEqual(expect.arrayContaining(phone.got.map((g) => g.body)));
  });

  it('remembers the hour and the day over a sleep', async () => {
    const dir = folder();
    const file = join(dir, 'alerts.json');
    const first = make({ file });
    first.alerts.turnedAway();
    first.alerts.visitor('a');
    first.alerts.visitor('b');
    await first.alerts.settle();

    const second = make({ file });
    await second.alerts.load();
    second.alerts.turnedAway();
    second.alerts.visitor('a');
    await second.alerts.settle();
    expect(second.phone.got).toEqual([]);
    expect(second.alerts.visitorsToday).toBe(2);
  });

  it('sends nothing without a topic, only goes to ntfy.sh, and a dead phone breaks nothing', async () => {
    const none = make({ topic: '' });
    none.alerts.turnedAway();
    await none.alerts.settle();
    expect(none.phone.got).toEqual([]);

    expect(() => new Alerts({ topic: 't', server: 'https://example.com' })).toThrow(/ntfy\.sh/);

    const dead = new Alerts({ topic: 't', server: 'http://127.0.0.1:9', anyServer: true, fetch: (async () => { throw new Error('http://127.0.0.1:9/t refused'); }) as typeof globalThis.fetch });
    dead.turnedAway();
    await dead.settle();
  });
});

describe('hosting', () => {
  it('does nothing at all unless this is the hosted version', async () => {
    const made = madeUpStore({ 'world.json': 'x' });
    const dir = folder();
    const hosting = await startHosting({}, dir, { store: made.store });
    expect(hosting.hooks).toEqual({});
    await hosting.stop();
    expect(made.calls).toEqual([]);
    expect(existsSync(join(dir, 'world.json'))).toBe(false);
  });

  it('fetches first, backs up after a save, tells the phone, and copies once more on stop', async () => {
    const dir = folder();
    const made = madeUpStore({ 'world.json': 'kept' });
    const phone = madeUpPhone();
    const alerts = new Alerts({ topic: 't', server: 'http://127.0.0.1:9', anyServer: true, fetch: phone.fetch, file: join(dir, 'alerts.json') });
    const hosting = await startHosting({ HOSTED: '1' }, dir, { store: made.store, alerts, log: () => {} });
    expect(readFileSync(join(dir, 'world.json'), 'utf8')).toBe('kept');

    hosting.hooks.players?.(8);
    hosting.hooks.turnedAway?.();
    hosting.hooks.visitor?.('someone');
    hosting.hooks.saveFailed?.();
    writeFileSync(join(dir, 'world.json'), 'played');
    hosting.hooks.saved?.();
    await hosting.stop();
    expect(made.text('world.json')).toBe('played');
    expect(made.kept.has('alerts.json')).toBe(true);
    expect(phone.got.map((g) => g.body)).toEqual([ALERT_TEXT.busy, ALERT_TEXT.full, ALERT_TEXT.save]);
  });

  it('refuses to start, and says so, when the saves cannot be fetched', async () => {
    const made = madeUpStore({ 'world.json': 'kept' });
    made.state.fail = true;
    const phone = madeUpPhone();
    const alerts = new Alerts({ topic: 't', server: 'http://127.0.0.1:9', anyServer: true, fetch: phone.fetch });
    await expect(startHosting({ HOSTED: '1' }, folder(), { store: made.store, alerts, log: () => {} })).rejects.toThrow(/could not fetch/);
    expect(phone.got.map((g) => g.body)).toEqual([ALERT_TEXT.backup]);
    expect(made.text('world.json')).toBe('kept');
  }, 15_000);
});
