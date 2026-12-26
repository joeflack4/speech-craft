/** The hosted version's backup and alerts, with made-up storage and a made-up alert address. Nothing here leaves the computer. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALERT_TEXT, Alerts } from '../src/alerts';
import { Backup, StoreConflict, bucketStore, type Store } from '../src/backup';
import { startHosting } from '../src/hosting';
import { Lease, LeaseLost } from '../src/lease';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-hosting-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };

/** Storage that lives in a Map, and can be told to fail. */
function madeUpStore(files: Record<string, string> = {}) {
  let version = 0;
  const all = new Map(Object.entries(files).map(([name, text]) => [name, { data: Buffer.from(text), gen: String(++version) }]));
  const calls: string[] = [];
  const state = { fail: false };
  const check = (what: string) => { calls.push(what); if (state.fail) throw new Error('storage is down'); };
  const match = (name: string, ifGen?: string) => { if (ifGen !== undefined && (all.get(name)?.gen ?? '0') !== ifGen) throw new StoreConflict(name); };
  const store: Store = {
    async list() { check('list'); return [...all.keys()].map((name) => ({ name })); },
    async read(name) { check(`get ${name}`); const got = all.get(name); return got && { data: got.data, gen: got.gen }; },
    async put(name, data, ifGen) { check(`put ${name}`); match(name, ifGen); const gen = String(++version); all.set(name, { data: Buffer.from(data), gen }); return gen; },
    async remove(name, ifGen) { check(`remove ${name}`); match(name, ifGen); all.delete(name); },
  };
  /** As the tests used it before there were versions: name to contents. `set` is somebody else writing. */
  const kept = {
    has: (name: string) => all.has(name),
    get: (name: string) => all.get(name)?.data,
    set: (name: string, data: Uint8Array) => { all.set(name, { data: Buffer.from(data), gen: String(++version) }); },
    keys: () => all.keys(),
  };
  return { store, kept, calls, state, text: (name: string) => all.get(name)?.data.toString() };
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
    await vi.waitFor(() => expect(made.text('world.json')).toBe('first'), { timeout: 10_000 });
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
    expect((await store.read('worlds/w 2/world.json'))?.data.toString()).toBe('body');
    await store.put('world.json', Buffer.from('x'), '7');
    await store.remove('world.json', '8');
    expect(asked.every((a) => a.url.startsWith('https://storage.googleapis.com/') && a.auth === 'Bearer made-up-token')).toBe(true);
    expect(asked[1].url).toContain('/o/data%2Fworlds%2Fw%202%2Fworld.json?alt=media');
    expect(asked.map((a) => a.method)).toEqual(['GET', 'GET', 'POST', 'DELETE']);
    expect(asked[2].url).toContain('ifGenerationMatch=7');
    expect(asked[3].url).toContain('ifGenerationMatch=8');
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
    alerts.visitor('Barnaby from 203.0.113.8');
    alerts.turnedAway();
    await alerts.settle();
    const everything = JSON.stringify(phone.got) + readFileSync(file, 'utf8');
    for (const word of ['Alice from', 'Barnaby', '203.0.113']) expect(everything).not.toContain(word);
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

describe('two copies of the server and one bucket', () => {
  const quick = { renewMs: 20, staleMs: 400, waitMs: 300, pollMs: 5 };
  const until = async (what: () => boolean, ms = 3000) => { const end = Date.now() + ms; while (!what()) { if (Date.now() > end) throw new Error('waited too long'); await new Promise((r) => setTimeout(r, 5)); } };

  it('never lets a copy write over a save that another copy wrote', async () => {
    const dir = folder();
    const made = madeUpStore({ 'world.json': 'kept' });
    let conflicts = 0;
    const backup = new Backup({ dir, store: made.store, onConflict: () => { conflicts++; } });
    await backup.restore();
    made.kept.set('world.json', Buffer.from('the other copy built this'));
    writeFileSync(join(dir, 'world.json'), 'an older world, changed here');
    expect(await backup.sync()).toBe(false);
    expect(conflicts).toBe(1);
    expect(made.text('world.json')).toBe('the other copy built this');
    // And it stays quiet from then on.
    writeFileSync(join(dir, 'parents.json'), '{}');
    expect(await backup.stop()).toBe(false);
    expect(made.kept.has('parents.json')).toBe(false);
  });

  it('gives the saves to the first copy, and to the next one when the first says it is done', async () => {
    const { store } = madeUpStore();
    const first = new Lease({ store, id: 'first', ...quick });
    expect(await first.acquire()).toBe('free');
    expect(await first.mayWrite()).toBe(true);
    await first.release();
    const second = new Lease({ store, id: 'second', ...quick });
    expect(await second.acquire()).toBe('free');
    await second.release();
  });

  it('a new copy waits until the owner has made its last copy and handed over', async () => {
    const dirA = folder();
    const dirB = folder();
    const saves = madeUpStore({ 'world.json': 'at the start' });
    const leases = madeUpStore();
    const logA: string[] = [];
    let aLost = 0;
    let a: Awaited<ReturnType<typeof startHosting>>;
    a = await startHosting({ HOSTED: '1' }, dirA, {
      store: saves.store, leaseStore: leases.store, lease: { id: 'a', ...quick }, alerts: new Alerts(), log: (l) => logA.push(l),
      // What index.ts does: close the server (it saves), then stop hosting.
      onLost: () => { aLost++; writeFileSync(join(dirA, 'world.json'), 'what the friends built'); void a.stop(); },
    });
    writeFileSync(join(dirA, 'world.json'), 'not copied up yet');

    const logB: string[] = [];
    const b = await startHosting({ HOSTED: '1' }, dirB, { store: saves.store, leaseStore: leases.store, lease: { id: 'b', ...quick }, alerts: new Alerts(), log: (l) => logB.push(l) });
    expect(aLost).toBe(1);
    expect(logB[0]).toContain('handed');
    // The new copy read the old one's very last save, not the one before.
    expect(readFileSync(join(dirB, 'world.json'), 'utf8')).toBe('what the friends built');

    // The old copy writes nothing more, whatever happens on its disk.
    writeFileSync(join(dirA, 'world.json'), 'too late');
    await a.stop();
    writeFileSync(join(dirB, 'world.json'), 'the game goes on');
    await b.stop();
    expect(saves.text('world.json')).toBe('the game goes on');
  });

  it('a copy being put to sleep finishes its copy before a waking one fetches', async () => {
    const dirA = folder();
    const dirB = folder();
    const saves = madeUpStore();
    const leases = madeUpStore();
    const a = await startHosting({ HOSTED: '1' }, dirA, { store: saves.store, leaseStore: leases.store, lease: { id: 'a', ...quick }, alerts: new Alerts(), log: () => {} });
    writeFileSync(join(dirA, 'world.json'), 'the last save before sleeping');
    // Both at once: the sleeper's stop and the waker's start.
    const [, b] = await Promise.all([
      a.stop(),
      startHosting({ HOSTED: '1' }, dirB, { store: saves.store, leaseStore: leases.store, lease: { id: 'b', ...quick }, alerts: new Alerts(), log: () => {} }),
    ]);
    expect(readFileSync(join(dirB, 'world.json'), 'utf8')).toBe('the last save before sleeping');
    await b.stop();
  });

  it('takes over from an owner that is gone, and that owner can write no more', async () => {
    const dirA = folder();
    const saves = madeUpStore({ 'world.json': 'kept' });
    const leases = madeUpStore();
    const logA: string[] = [];
    let aLost = 0;
    // An owner that never looks again: asleep, or gone without a word.
    const a = await startHosting({ HOSTED: '1' }, dirA, { store: saves.store, leaseStore: leases.store, lease: { id: 'a', ...quick, renewMs: 60_000 }, alerts: new Alerts(), log: (l) => logA.push(l), onLost: () => { aLost++; } });
    const second = new Lease({ store: leases.store, id: 'b', ...quick });
    const started = Date.now();
    expect(await second.acquire()).toBe('took');
    expect(Date.now() - started).toBeLessThan(2000);

    // It wakes after all, with something unsaved, and is told to stop.
    writeFileSync(join(dirA, 'world.json'), 'an old copy waking up');
    await a.stop();
    expect(saves.text('world.json')).toBe('kept');
    expect(logA.join(' ')).toContain('left out');
    expect(aLost).toBe(1);
    await second.release();
  });

  it('an owner that only slept for a while still owns the saves when it wakes', async () => {
    const { store } = madeUpStore();
    let now = 1_000_000;
    const lease = new Lease({ store, id: 'a', now: () => now, renewMs: 5000, staleMs: 30_000 });
    await lease.acquire();
    now += 10 * 60_000; // the host stopped its clock; nobody else came
    expect(await lease.mayWrite()).toBe(true);
    expect(lease.held).toBe(true);
  });

  it('of two new copies, the second waits for the first instead of pushing it aside', async () => {
    const { store } = madeUpStore();
    const owner = new Lease({ store, id: 'owner', ...quick });
    await owner.acquire();
    owner.start();
    const b1 = new Lease({ store, id: 'b1', ...quick });
    const b2 = new Lease({ store, id: 'b2', ...quick });
    let ownerLost = false;
    const watch = setInterval(() => { if (owner.lost && !ownerLost) { ownerLost = true; void owner.release(); } }, 5);
    ends.push(() => clearInterval(watch));
    const p1 = b1.acquire();
    await until(() => ownerLost);
    expect(await p1).toBe('handed');
    b1.start();
    const lost: string[] = [];
    const watch1 = setInterval(() => { if (b1.lost && !lost.length) { lost.push(b1.lost); void b1.release(); } }, 5);
    ends.push(() => clearInterval(watch1));
    expect(await b2.acquire()).toBe('handed');
    expect(lost).toEqual(['handover']);
    expect(b2.held).toBe(true);
    await b2.release();
  });

  it('a copy pushed aside while it was still waiting gives up instead of reading the saves', async () => {
    const { store } = madeUpStore();
    const owner = new Lease({ store, id: 'owner', ...quick, renewMs: 60_000, staleMs: 60_000, waitMs: 60_000 });
    await owner.acquire();
    const waiting = new Lease({ store, id: 'waiting', ...quick, staleMs: 60_000, waitMs: 60_000 });
    const tried = waiting.acquire().then(() => 'got it', (err) => err);
    let claimed = false;
    while (!claimed) { claimed = (await store.read('lease.json'))?.data.toString().includes('claiming') ?? false; await new Promise((r) => setTimeout(r, 5)); }
    await store.put('lease.json', Buffer.from(JSON.stringify({ owner: 'somebody else', state: 'held', at: Date.now() })));
    expect(await tried).toBeInstanceOf(LeaseLost);
  });
});
