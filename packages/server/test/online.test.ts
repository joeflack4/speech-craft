/** The app's way to the web version's worlds: what it asks, what it keeps to itself, and playing there together. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect, createServer as createWire, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import { B, FRIENDLY_FIRE, PROTOCOL, digSeconds, type OnlineList } from '@speech-craft/shared';
import { Bot, enterCode, type BotOptions } from '../../bot/src/bot';
import { pass } from '../src/friends';
import { Parents } from '../src/parents';
import { MAX_WAITING } from '../src/rooms';
import { SAY, onlineAddress } from '../src/online';
import { startServer, type ServerOptions } from '../src/server';
import { FULL_WORDS } from '../src/settings';

const ends: (() => unknown)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const end of ends.splice(0).reverse()) await end(); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const INVITE = 'MADE-UPCD-2345';
const KEPT = 'MADEUPCD2345';
const MARK = 'a'.repeat(32);

function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-online-'));
  ends.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
async function start(env: NodeJS.ProcessEnv = {}, more: ServerOptions = {}) {
  const dataDir = more.dataDir ?? folder();
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', ...more, dataDir, env: { AGENT: 'stub', ...env } });
  let open = true;
  const close = async () => { if (open) { open = false; await server.close(); } };
  ends.push(close);
  return { port: server.port, dataDir, close, url: `http://127.0.0.1:${server.port}` };
}
const startHosted = (env: NodeJS.ProcessEnv = {}, more: ServerOptions = {}) => start({ HOSTED: '1', INVITE_CODE: INVITE, OWNER_CODE: 'made-up-owner-code', ...env }, more);
const startLocal = (online: string, more: ServerOptions = {}) => start({ SPEECH_CRAFT_ONLINE_URL: online }, more);

interface Answer { status: number; body: any; text: string; headers: IncomingMessage['headers'] }
function call(port: number, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => {
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode ?? 0, body: parsed, text, headers: res.headers });
      });
    });
    req.on('error', (err) => reject(new Error(`${method} ${path}: ${err.message}`)));
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const enter = (port: number, code = INVITE) => call(port, 'POST', '/api/online/code', { code });

/** A made-up online game. It keeps what it was asked, and answers as `routes` says. */
async function fake(routes: Record<string, (req: IncomingMessage, res: ServerResponse) => void> = {}) {
  const asked: { what: string; cookie: string; headers: IncomingMessage['headers']; body: string }[] = [];
  const json = (res: ServerResponse, body: unknown, status = 200, headers: Record<string, string | string[]> = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body)); };
  const all: typeof routes = {
    'POST /api/code': (_req, res) => json(res, { ok: true }, 200, { 'Set-Cookie': `speech-craft-code=${KEPT}; Path=/; HttpOnly; Secure; SameSite=Strict` }),
    'GET /api/me': (_req, res) => json(res, { owner: false, hosted: true, needsCode: false, protocol: PROTOCOL }),
    'GET /api/worlds': (_req, res) => json(res, [{ id: 'main', name: 'Starter world', lastPlayed: 5, kind: 'made', players: 1 }], 200, { 'Set-Cookie': `speech-craft-me=${MARK}; Path=/` }),
    'GET /api/deleted-worlds': (_req, res) => json(res, []),
    ...routes,
  };
  const http = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      asked.push({ what: `${req.method} ${req.url}`, cookie: req.headers.cookie ?? '', headers: req.headers, body });
      (all[`${req.method} ${req.url}`] ?? ((_q, r) => json(r, { message: 'no such thing' }, 404)))(req, res);
    });
  });
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
  ends.push(() => { http.closeAllConnections(); return new Promise((done) => http.close(done)); });
  return { http, asked, json, url: `http://127.0.0.1:${(http.address() as AddressInfo).port}` };
}

describe('where it goes', () => {
  it('is one address, which only a plain https one or this computer can replace', () => {
    expect(onlineAddress({})).toMatch(/^https:\/\/speech-craft-[^/]+$/);
    expect(onlineAddress({ SPEECH_CRAFT_ONLINE_URL: 'https://game.example/' })).toBe('https://game.example');
    expect(onlineAddress({ SPEECH_CRAFT_ONLINE_URL: 'http://localhost:9000' })).toBe('http://localhost:9000');
    for (const bad of ['http://game.example', 'ftp://localhost', 'https://a:b@game.example', 'https://game.example/path', 'https://game.example/?a=1', 'http://localhost.example', 'nonsense']) {
      expect(() => onlineAddress({ SPEECH_CRAFT_ONLINE_URL: bad }), bad).toThrow(/SPEECH_CRAFT_ONLINE_URL/);
    }
  });
});

describe('the invite code', () => {
  it('nothing is contacted before it, nor without it', async () => {
    const far = await fake();
    const { port } = await startLocal(far.url);
    expect((await call(port, 'GET', '/api/online')).body).toEqual({ joined: false, allowed: true, delay: null });
    expect((await call(port, 'GET', '/api/online/worlds')).status).toBe(401);
    expect((await call(port, 'POST', '/api/online/worlds', { name: 'x' })).status).toBe(401);
    const page = await Bot.connect(port, { path: '/online' });
    expect((await page.next('error')).message).toBe(SAY.code);
    expect(far.asked).toEqual([]);
  });

  it('is kept over a restart with the mark, sent along, and forgotten when asked, but for the mark', async () => {
    const far = await fake();
    const first = await startLocal(far.url);
    expect(await enter(first.port)).toMatchObject({ status: 200, body: { ok: true } });
    expect((await call(first.port, 'GET', '/api/online/worlds')).body).toEqual({ worlds: [{ id: 'main', name: 'Starter world', lastPlayed: 5, kind: 'made', players: 1 }], deleted: [] });
    await first.close();

    const { port } = await startLocal(far.url, { dataDir: first.dataDir });
    far.asked.length = 0;
    expect((await call(port, 'GET', '/api/online')).body.joined).toBe(true);
    expect(far.asked).toEqual([]);
    await call(port, 'GET', '/api/online/worlds');
    expect(far.asked.map((a) => a.what)).toEqual(['GET /api/me', 'GET /api/worlds', 'GET /api/deleted-worlds']);
    for (const { cookie, headers } of far.asked) {
      expect(cookie).toBe(`speech-craft-code=${KEPT}; speech-craft-me=${MARK}`);
      expect(headers.origin).toBeUndefined();
    }
    expect((await call(port, 'DELETE', '/api/online/code')).status).toBe(200);
    expect((await call(port, 'GET', '/api/online')).body.joined).toBe(false);
    expect((await call(port, 'GET', '/api/online/worlds')).status).toBe(401);
    expect(JSON.parse(readFileSync(join(first.dataDir, 'online.json'), 'utf8'))).toEqual({ me: MARK });
  });

  it('is encrypted where the app can, and a file that cannot be read only means asking again', async () => {
    const far = await fake();
    const box = { seal: async (text: string) => Buffer.from(text).reverse().toString('base64'), open: async (sealed: string) => Buffer.from(sealed, 'base64').reverse().toString() };
    const first = await startLocal(far.url, { secretBox: box });
    await enter(first.port);
    await first.close();
    const file = join(first.dataDir, 'online.json');
    expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')))).toEqual(['sealed']);
    expect(readFileSync(file, 'utf8')).not.toContain(KEPT);
    const again = await startLocal(far.url, { secretBox: box, dataDir: first.dataDir });
    expect((await call(again.port, 'GET', '/api/online')).body.joined).toBe(true);
    await again.close();
    const without = await startLocal(far.url, { dataDir: first.dataDir });
    expect((await call(without.port, 'GET', '/api/online')).body.joined).toBe(false);
    await without.close();
    writeFileSync(file, '{"code":"x; evil=1","me":"no"}');
    const odd = await startLocal(far.url, { dataDir: first.dataDir });
    expect((await call(odd.port, 'GET', '/api/online')).body.joined).toBe(false);
  });

  const box = { seal: async (text: string) => Buffer.from(text).reverse().toString('base64'), open: async (sealed: string) => Buffer.from(sealed, 'base64').reverse().toString() };
  const joinedAt = async (port: number) => (await call(port, 'GET', '/api/online')).body.joined;

  it('forgotten is forgotten, also when the file cannot be written; and it is said when even that fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const far = await fake();
    let full = false;
    const failing = { ...box, seal: async (text: string) => { if (full) throw new Error('no room'); return box.seal(text); } };
    const first = await startLocal(far.url, { secretBox: failing });
    const file = join(first.dataDir, 'online.json');
    await enter(first.port);
    full = true;
    expect((await call(first.port, 'DELETE', '/api/online/code')).status).toBe(200);
    expect(existsSync(file)).toBe(false);
    await first.close();
    full = false;
    const second = await startLocal(far.url, { secretBox: failing, dataDir: first.dataDir });
    expect(await joinedAt(second.port)).toBe(false);

    await enter(second.port);
    // Something in the file's place that can be neither replaced nor removed.
    rmSync(file);
    mkdirSync(join(file, 'in the way'), { recursive: true });
    expect(await call(second.port, 'DELETE', '/api/online/code')).toMatchObject({ status: 500, body: { message: SAY.kept } });
    // Still known, so that it can be tried again.
    expect(await joinedAt(second.port)).toBe(true);
    rmSync(file, { recursive: true });
    expect((await call(second.port, 'DELETE', '/api/online/code')).status).toBe(200);
    expect(await joinedAt(second.port)).toBe(false);
  });

  it('a start without encryption leaves the encrypted file and its mark: in the app all is in memory, from source it is put aside', async () => {
    const far = await fake();
    const first = await startLocal(far.url, { secretBox: box });
    await enter(first.port);
    await call(first.port, 'GET', '/api/online/worlds');
    await first.close();
    const { dataDir } = first;
    const file = join(dataDir, 'online.json');
    const sealed = readFileSync(file, 'utf8');
    const ours = () => readdirSync(dataDir).filter((name) => name.startsWith('online.json'));

    const app = await startLocal(far.url, { secretBox: 'memory', dataDir });
    expect(await joinedAt(app.port)).toBe(false);
    await enter(app.port);
    expect((await call(app.port, 'GET', '/api/online/worlds')).status).toBe(200);
    await app.close();
    expect(ours()).toEqual(['online.json']);
    expect(readFileSync(file, 'utf8')).toBe(sealed);
    // Encryption is back, and so are the code and the mark.
    const later = await startLocal(far.url, { secretBox: box, dataDir });
    far.asked.length = 0;
    await call(later.port, 'GET', '/api/online/worlds');
    expect(far.asked[0].cookie).toBe(`speech-craft-code=${KEPT}; speech-craft-me=${MARK}`);
    await later.close();

    const source = await startLocal(far.url, { dataDir });
    await enter(source.port);
    expect(ours()).toHaveLength(2);
    expect(readFileSync(join(dataDir, ours().find((name) => name !== 'online.json')!), 'utf8')).toBe(sealed);
    expect(JSON.parse(readFileSync(file, 'utf8')).code).toBe(KEPT);
    // No copy of the code outlives "Forget the code".
    await call(source.port, 'DELETE', '/api/online/code');
    expect(ours()).toEqual(['online.json']);
    expect(readFileSync(file, 'utf8')).not.toContain(KEPT);
  });

  it('in memory only, it is not written down at all, and forgetting removes what an earlier start wrote', async () => {
    const far = await fake();
    const first = await startLocal(far.url, { secretBox: box });
    await enter(first.port);
    await first.close();
    const app = await startLocal(far.url, { secretBox: 'memory', dataDir: first.dataDir });
    await enter(app.port);
    await call(app.port, 'DELETE', '/api/online/code');
    expect(existsSync(join(first.dataDir, 'online.json'))).toBe(false);
    await enter(app.port);
    expect(existsSync(join(first.dataDir, 'online.json'))).toBe(false);
  });

  it('a wrong one is said to be wrong, too many mean waiting, and neither is kept', async () => {
    const far = await startHosted();
    const { port, dataDir } = await startLocal(far.url);
    expect(await enter(port, 'WRNG-WRNG-WRNG')).toMatchObject({ status: 401, body: { message: expect.stringMatching(/isn't right/) } });
    let last = await enter(port, 'WRNG-WRNG-WRNG');
    for (let i = 0; i < 30; i++) last = await enter(port, 'WRNG-WRNG-WRNG');
    expect(last).toMatchObject({ status: 429, body: { message: expect.stringMatching(/Too many/) } });
    expect(existsSync(join(dataDir, 'online.json'))).toBe(false);
    // The right one still gets in, typed carelessly.
    expect((await enter(port, 'made upcd 2345')).status).toBe(200);
  });

  it('one that was changed is asked for again', async () => {
    const far = await startHosted();
    const { port, dataDir } = await startLocal(far.url);
    await enter(port);
    const { port: port2 } = await startLocal((await startHosted({ INVITE_CODE: 'ANOTHERCODE1' })).url, { dataDir });
    expect(await call(port2, 'GET', '/api/online/worlds')).toMatchObject({ status: 401, body: { message: SAY.changed } });
  });
});

describe('who may use it', () => {
  it('only the page on this computer', async () => {
    const far = await fake();
    const { port } = await startLocal(far.url);
    await enter(port);
    far.asked.length = 0;
    const strangers: Record<string, string>[] = [
      { Host: 'my-pc:8080' }, { Host: `192.168.1.5:${port}` }, { Origin: 'https://example.com' },
      // A picture or a link on another site has no Origin.
      { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' },
    ];
    for (const headers of strangers) {
      for (const [method, path] of [['GET', '/api/online'], ['GET', '/api/online/worlds'], ['POST', '/api/online/code'], ['DELETE', '/api/online/code'], ['DELETE', '/api/online/worlds/main']]) {
        expect((await call(port, method, path, method === 'POST' ? { code: INVITE } : undefined, headers)).status, `${method} ${path} ${JSON.stringify(headers)}`).toBe(403);
      }
    }
    for (const headers of strangers.slice(0, 3)) await expect(Bot.connect(port, { path: '/online', headers })).rejects.toThrow(/403/);
    expect(far.asked).toEqual([]);
    expect((await call(port, 'GET', '/api/online/worlds', undefined, { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200);
  });

  it('nobody at a host', async () => {
    const far = await fake();
    const { url, port } = await startHosted({ SPEECH_CRAFT_ONLINE_URL: far.url });
    const cookie = { Cookie: await enterCode(url, INVITE) };
    expect((await call(port, 'GET', '/api/online', undefined, cookie)).status).toBe(404);
    expect((await call(port, 'POST', '/api/online/code', { code: INVITE }, cookie)).status).toBe(404);
    await expect(Bot.connect(port, { path: '/online', headers: cookie })).rejects.toThrow(/403/);
    expect(far.asked).toEqual([]);
  });

  it('not with "Playing with friends" off, and then nothing is contacted', async () => {
    const far = await fake();
    const { port } = await startLocal(far.url);
    await enter(port);
    far.asked.length = 0;
    await call(port, 'PUT', '/api/parents', { friends: false });
    expect((await call(port, 'GET', '/api/online')).body).toMatchObject({ joined: true, allowed: false });
    for (const [method, path] of [['GET', '/api/online/worlds'], ['POST', '/api/online/code'], ['DELETE', '/api/online/worlds/main']]) {
      expect(await call(port, method, path, method === 'POST' ? { code: INVITE } : undefined)).toMatchObject({ status: 403, body: { message: expect.stringMatching(/switched off/) } });
    }
    const page = await Bot.connect(port, { path: '/online' });
    expect((await page.next('error')).message).toMatch(/switched off/);
    expect(far.asked).toEqual([]);
    // The code can still be forgotten.
    expect((await call(port, 'DELETE', '/api/online/code')).status).toBe(200);
  });
});

describe('what it asks and what it believes', () => {
  it('asks only the few things there are, with only what belongs in them', async () => {
    const world = { id: 'w-12345678', name: 'Mine', lastPlayed: 1, kind: 'mine' };
    const far = await fake({
      'POST /api/worlds': (_req, res) => far.json(res, world, 201), 'POST /api/worlds/w-12345678/rename': (_req, res) => far.json(res, world),
      'DELETE /api/worlds/w-12345678': (_req, res) => far.json(res, { ok: true, secret: 'x' }), 'POST /api/deleted-worlds/w-12345678/restore': (_req, res) => far.json(res, world), 'DELETE /api/deleted-worlds/w-12345678': (_req, res) => far.json(res, { ok: true }),
    });
    const { port } = await startLocal(far.url);
    await enter(port);
    far.asked.length = 0;
    expect((await call(port, 'POST', '/api/online/worlds', { name: 'Mine', by: 'Ana', mode: 'survival', keepBag: false, extra: 'no' })).status).toBe(201);
    expect(JSON.parse(far.asked[0].body)).toEqual({ name: 'Mine', by: 'Ana', mode: 'survival', keepBag: false });
    expect((await call(port, 'POST', '/api/online/worlds/w-12345678/rename', { name: 'Mine' })).body.name).toBe('Mine');
    expect((await call(port, 'DELETE', '/api/online/worlds/w-12345678')).text).toBe('{"ok":true}');
    expect((await call(port, 'POST', '/api/online/deleted-worlds/w-12345678/restore')).status).toBe(200);
    expect((await call(port, 'DELETE', '/api/online/deleted-worlds/w-12345678')).status).toBe(200);
    expect(far.asked).toHaveLength(5);
    for (const [method, path] of [['GET', '/api/online/parents'], ['PUT', '/api/online/parents'], ['POST', '/api/online/owner'], ['GET', '/api/online/health'], ['PUT', '/api/online/worlds'], ['DELETE', '/api/online/worlds/..%2f..%2fapi%2fowner'], ['DELETE', '/api/online/worlds/w-1'], ['POST', '/api/online/worlds/main%3Fa/rename']]) {
      expect((await call(port, method, path, method === 'GET' || method === 'DELETE' ? undefined : {})).status, `${method} ${path}`).toBe(404);
    }
    expect(far.asked).toHaveLength(5);
    expect((await call(port, 'POST', '/api/online/worlds', { name: 'x'.repeat(5000) })).status).toBe(413);
  });

  it('refuses redirects, oversized and odd answers, and dead ends, in one plain sentence', async () => {
    const elsewhere = await fake();
    let answer: (res: ServerResponse) => void = () => {};
    const far = await fake({ 'GET /api/worlds': (_req, res) => answer(res) });
    const { port } = await startLocal(far.url);
    await enter(port);
    const odd: [string, (res: ServerResponse) => void][] = [
      ['redirect', (res) => { res.writeHead(302, { Location: `${elsewhere.url}/api/worlds` }).end('{"message":"over there"}'); }],
      ['oversized', (res) => { res.writeHead(200).end(JSON.stringify([{ id: 'main', name: 'x'.repeat(200_000) }])); }],
      ['not JSON', (res) => { res.writeHead(200).end('<html>'); }],
      ['not a list', (res) => far.json(res, { worlds: 1 })],
      ['a list of anything', (res) => far.json(res, [{ id: '../../x', name: 'x' }])],
      ['far too many', (res) => far.json(res, Array.from({ length: 301 }, () => ({ id: 'main', name: 'x' })))],
      ["the host's own page", (res) => { res.writeHead(503).end('Service Unavailable'); }],
      ['cut off', (res) => { res.writeHead(200, { 'Content-Length': '100' }); res.write('['); res.destroy(); }],
    ];
    for (const [what, how] of odd) {
      answer = how;
      expect(await call(port, 'GET', '/api/online/worlds'), what).toMatchObject({ status: 504, body: { message: SAY.away } });
    }
    expect(elsewhere.asked).toEqual([]);
    answer = (res) => far.json(res, [{ id: 'main', name: 7, lastPlayed: 'x', kind: '<b>', players: -3, by: {}, maker: 'mark' }]);
    expect((await call(port, 'GET', '/api/online/worlds')).body.worlds).toEqual([{ id: 'main', name: 'World', lastPlayed: 0, kind: 'other', players: 0 }]);
    far.http.closeAllConnections();
    await new Promise((done) => far.http.close(done));
    expect((await call(port, 'GET', '/api/online/worlds')).status).toBe(504);
    // The worlds here go on.
    expect((await call(port, 'GET', '/api/worlds')).status).toBe(200);
  });

  it('a bad or slow list of deleted worlds does not cost the others', async () => {
    let answer: (res: ServerResponse) => void = () => {};
    const far = await fake({ 'GET /api/deleted-worlds': (_req, res) => answer(res) });
    const { port } = await startLocal(far.url);
    await enter(port);
    for (const how of [(res: ServerResponse) => far.json(res, [{ id: 'x' }]), (res: ServerResponse) => { res.writeHead(500).end('oh'); }, () => { /* never */ }]) {
      answer = how;
      const from = Date.now();
      expect(await call(port, 'GET', '/api/online/worlds')).toMatchObject({ status: 200, body: { worlds: [{ id: 'main' }], deleted: [] } });
      expect(Date.now() - from).toBeLessThan(10_000);
    }
  });

  it('secrets are never in an answer to the page, or in the log', async () => {
    const logged: string[] = [];
    for (const kind of ['log', 'error', 'warn', 'info'] as const) vi.spyOn(console, kind).mockImplementation((...words) => { logged.push(words.map(String).join(' ')); });
    const far = await startHosted();
    const { port, dataDir } = await startLocal(far.url);
    const heard: string[] = [];
    const say = async (...args: Parameters<typeof call>) => { const { text, headers } = await call(...args); heard.push(text, JSON.stringify(headers)); };
    await enter(port).then(({ text, headers }) => heard.push(text, JSON.stringify(headers)));
    await say(port, 'GET', '/api/online');
    await say(port, 'GET', '/api/online/worlds');
    await say(port, 'POST', '/api/online/worlds', { name: 'Mine' });
    const kept = JSON.parse(readFileSync(join(dataDir, 'online.json'), 'utf8')) as { code: string; me: string };
    expect(kept).toEqual({ code: KEPT, me: expect.stringMatching(/^[0-9a-f]{32}$/) });
    const page = await Bot.join(port, { path: '/online' });
    heard.push(JSON.stringify(page.welcome));
    await far.close();
    await say(port, 'GET', '/api/online/worlds');
    for (const secret of [kept.code, kept.me, INVITE, 'speech-craft-code']) {
      expect(heard.join('\n')).not.toContain(secret);
      expect(logged.join('\n')).not.toContain(secret);
    }
  });
});

describe('a far game that misbehaves', () => {
  /** The far side of a WebSocket, as the test wants it. */
  async function farGame(onHello: (ws: WebSocket) => void) {
    const far = await fake();
    const wss = new WebSocketServer({ server: far.http });
    ends.push(() => { for (const ws of wss.clients) ws.terminate(); wss.close(); });
    const heard: string[] = [];
    wss.on('connection', (ws) => ws.on('message', (data) => { heard.push(data.toString()); if (heard.length === 1) onHello(ws); }));
    const { port } = await startLocal(far.url);
    await enter(port);
    return { port, heard };
  }
  /** Those whose visit is still held to a switch, which is when their messages are looked into. */
  const odd = ['null', '7', '"x"', '[]', '{}', '{"type":5}', 'not JSON', '{"type":"safety"}', '{"type":"safety","safety":null}', '{"type":"safety","safety":{"online":"x","chat":1}}', '{"type":"welcome"}', '{"type":"welcome","safety":7}', '{"type":"chat"}', '{"type":"agent_event","stage":"result"}'];

  it.each([true, false])('odd messages do not stop this server, and only objects with a type reach the page (chat %s)', async (chat) => {
    const { port, heard } = await farGame((ws) => { for (const raw of [...odd, ...odd]) ws.send(raw); ws.send('{"type":"time","time":0.5}'); });
    await call(port, 'PUT', '/api/parents', { chat });
    const page = await Bot.connect(port, { path: '/online' }).catch(() => null);
    // The bot reads a welcome as a page does, so listen underneath.
    page!.ws.removeAllListeners('message');
    const got: any[] = [];
    page!.ws.on('message', (data) => got.push(JSON.parse(data.toString())));
    await vi.waitFor(() => expect(got.some((m) => m?.type === 'time')).toBe(true), { timeout: 5000 });
    expect(heard).toHaveLength(1);
    for (const msg of got) expect(typeof msg?.type).toBe('string');
    for (const msg of got.filter((m) => m.type === 'safety')) expect(msg.safety).toEqual({ online: [], chat: false });
    expect((await call(port, 'GET', '/api/worlds')).status).toBe(200);
  });

  it('"Playing with friends" off ends the visit at once, though the far game never says a word', async () => {
    const { port, heard } = await farGame(() => {});
    const page = await Bot.connect(port, { path: '/online' });
    await vi.waitFor(() => expect(heard).toHaveLength(1));
    const from = Date.now();
    const closed = new Promise<string>((done) => page.ws.once('close', (_code, why) => done(why.toString())));
    await call(port, 'PUT', '/api/parents', { friends: false });
    page.chat('is anybody there');
    expect((await page.next('error')).message).toMatch(/switched off/);
    // Final: the page must not come back by itself.
    expect(await closed).toBe('gone');
    expect(Date.now() - from).toBeLessThan(2000);
    await sleep(100);
    expect(heard).toHaveLength(1);
  });

  /** Both ends made up, to see what `pass` does between them. */
  function between() {
    const end = () => Object.assign(new EventEmitter(), {
      OPEN: 1, readyState: 1, bufferedAmount: 0, sent: [] as string[], closed: [] as unknown[],
      send(this: { sent: string[] }, text: string) { this.sent.push(text); },
      close(this: { closed: unknown[]; readyState: number }, ...how: unknown[]) { this.closed.push(how); this.readyState = 2; },
      terminate: vi.fn(),
    });
    const [page, there] = [end(), end()];
    const parents = new Parents(folder());
    pass(page as unknown as WebSocket, there as unknown as WebSocket, parents, { unreachable: () => undefined });
    there.emit('open');
    return { page, there, parents };
  }

  it('the page itself is held to the switch, in a visit to a friend too, and nothing it says goes out', () => {
    const { page, there, parents } = between();
    page.emit('message', '{"type":"chat","text":"a"}');
    expect(there.sent).toHaveLength(1);
    parents.switches = { ...parents.switches, friends: false };
    page.emit('message', '{"type":"chat","text":"b"}');
    expect(there.sent).toHaveLength(1);
    expect(page.closed).toEqual([[1008, 'gone']]);
    expect(there.closed).toHaveLength(1);
    page.emit('close', 1008);
    expect(parents.visits.size).toBe(0);
  });

  it('a message that cannot be handled ends the visit, and no more', () => {
    const { page, there } = between();
    there.emit('message', { toString() { throw new Error('too long'); } });
    expect(page.sent.map((text) => JSON.parse(text).type)).toEqual(['error']);
    expect(page.closed).toEqual([[1008, 'gone']]);
    there.emit('message', '{"type":"time","time":0.5}');
    expect(page.sent).toHaveLength(1);
  });

  it('a page that does not keep up is let go before too much waits for it', () => {
    const { page, there } = between();
    page.bufferedAmount = MAX_WAITING;
    there.emit('message', '{"type":"time","time":0.5}');
    expect(page.sent).toHaveLength(1);
    page.bufferedAmount = MAX_WAITING + 1;
    there.emit('message', '{"type":"time","time":0.5}');
    expect(page.sent).toHaveLength(1);
    expect(page.terminate).toHaveBeenCalled();
  });
});

describe('versions', () => {
  const versions = async (protocol: number | undefined) => {
    const far = await fake({ 'GET /api/me': (_req, res) => far.json(res, { owner: false, hosted: true, needsCode: false, protocol }) });
    // What a server does with a page of another version.
    const wss = new WebSocketServer({ server: far.http });
    ends.push(() => { for (const ws of wss.clients) ws.terminate(); wss.close(); });
    wss.on('connection', (ws) => ws.on('message', () => { ws.send('{"type":"reload"}'); ws.close(1000, 'reload'); }));
    const { port } = await startLocal(far.url);
    await enter(port);
    const page = await Bot.connect(port, { path: '/online' });
    const told = (await page.next('error')).message;
    expect(page.messages.some((m) => m.type === 'reload')).toBe(false);
    return { list: await call(port, 'GET', '/api/online/worlds'), told };
  };
  it('an app that is too old hears of the update, before and while joining', async () => {
    const { list, told } = await versions(PROTOCOL + 1);
    expect(list).toMatchObject({ status: 426, body: { message: SAY.old, update: true } });
    expect(told).toBe(SAY.old);
  });
  it('an app that is too new is asked to wait', async () => {
    const { list, told } = await versions(PROTOCOL - 1);
    expect(list).toMatchObject({ status: 426, body: { message: SAY.updating } });
    expect(list.body.update).toBeUndefined();
    expect(told).toBe(SAY.updating);
  });
  it('a server from before it said its version is only found out while joining', async () => {
    const { list, told } = await versions(undefined);
    expect(list.status).toBe(200);
    expect(told).toBe(SAY.updating);
  });
});

/** A hosted game and an app with the code, and a way to put a player in from either side. */
async function both(env: NodeJS.ProcessEnv = {}, more: ServerOptions = {}) {
  const far = await startHosted(env, more);
  const app = await startLocal(far.url);
  expect((await enter(app.port)).status).toBe(200);
  const cookie = await enterCode(far.url, INVITE);
  return {
    far, app,
    viaApp: (name: string, options: BotOptions = {}) => Bot.join(app.port, { name, path: '/online', ...options }),
    onWeb: (name: string, options: BotOptions = {}) => Bot.join(far.port, { name, headers: { Cookie: cookie }, ...options }),
  };
}

describe('the app and the web version in one world', () => {
  it('see each other, move, build, talk and change character', async () => {
    const { viaApp, onWeb } = await both();
    const ann = await viaApp('Ann');
    const ben = await onWeb('Ben');
    expect([ann.welcome.world, ann.welcome.seed, ann.welcome.host]).toEqual([ben.welcome.world, ben.welcome.seed, false]);
    expect(ben.welcome.players.map((p) => p.name)).toEqual(['Ann']);
    expect((await ann.next('player_join')).player.name).toBe('Ben');
    for (const [one, other] of [[ann, ben], [ben, ann]] as const) {
      const [x, y, z] = one.welcome.spawn;
      one.moveTo([x + 1, y, z], 1);
      expect((await other.next('player_state', (m) => m.id === one.id)).pos).toEqual([x + 1, y, z]);
      const spot = [Math.floor(x) + (one === ann ? 3 : -2), Math.floor(y) + 4, Math.floor(z)] as const;
      one.place(...spot, B.planks);
      await other.next('edits', (m) => m.edits.some(([a, b, c, block]) => a === spot[0] && b === spot[1] && c === spot[2] && block === B.planks));
      one.chat(`hello from ${one.name}`);
      expect((await other.next('chat', (m) => m.text === `hello from ${one.name}`)).from).toBe(one.name);
      one.send({ type: 'character', name: `${one.name}a`, look: '' });
      expect(await other.next('character', (m) => m.id === one.id)).toMatchObject({ name: `${one.name}a` });
    }
  });

  it('blows count both ways, and so does the switch for them', async () => {
    const { app, viaApp, onWeb } = await both();
    const { id: world } = (await call(app.port, 'POST', '/api/online/worlds', { name: 'Arena', mode: 'survival' })).body;
    const ann = await viaApp('Ann', { world });
    const ben = await onWeb('Ben', { world });
    // A passing creature could beat one of them first.
    ann.send({ type: 'settings', patch: { peaceful: true } });
    expect((await ben.next('settings')).settings.peaceful).toBe(true);
    const [x, y, z] = ann.welcome.spawn;
    ann.moveTo([x, y, z]);
    ben.moveTo([x, y, z - 1], Math.PI);
    /** Swings until a blow lands, up to `tries` times: those who just came in are safe for a moment of the game's own time. */
    const strikes = async (one: Bot, other: Bot, tries: number) => {
      other.messages.length = 0;
      for (let i = 0; i < tries; i++) {
        one.send({ type: 'feature', name: 'friendly-fire:hit', data: { id: other.id } });
        await one.barrier();
        await other.barrier();
        const blow = other.messages.find((m) => m.type === 'player_damage' && m.id === other.id && m.cause === `${one.name}'s blow`);
        if (blow) return true;
        await sleep(700);
      }
      return false;
    };
    expect(await strikes(ann, ben, 25)).toBe(true);
    expect(await strikes(ben, ann, 25)).toBe(true);
    // Switched off from the app, and on again from the web.
    for (const [one, other, on] of [[ann, ben, false], [ben, ann, true]] as const) {
      other.messages.length = 0;
      one.send({ type: 'settings', patch: { features: { [FRIENDLY_FIRE]: { on } } } });
      expect((await other.next('settings')).settings.features[FRIENDLY_FIRE]).toMatchObject({ on });
      expect(await strikes(ann, ben, on ? 25 : 3), `app to web, switch ${on}`).toBe(on);
      expect(await strikes(ben, ann, on ? 25 : 3), `web to app, switch ${on}`).toBe(on);
    }
  }, 60_000);

  it('worlds made, renamed, deleted and brought back in the app are those of the web, with who made them', async () => {
    const { app, far, viaApp } = await both();
    const made = await call(app.port, 'POST', '/api/online/worlds', { name: 'Ann land', by: 'Ann' });
    expect(made).toMatchObject({ status: 201, body: { name: 'Ann land', kind: 'mine' } });
    const path = `/api/online/worlds/${made.body.id}`;
    const cookie = { Cookie: await enterCode(far.url, INVITE) };
    const onWeb = async () => ((await call(far.port, 'GET', '/api/worlds', undefined, cookie)).body as { id: string; name: string }[]).find((w) => w.id === made.body.id);
    expect(await onWeb()).toMatchObject({ name: 'Ann land', kind: 'other', by: 'Ann' });
    // Nothing of it is on this computer.
    expect((await call(app.port, 'GET', '/api/worlds')).body).toHaveLength(1);
    expect((await call(app.port, 'POST', `${path}/rename`, { name: 'Ann hills' })).body.name).toBe('Ann hills');
    expect(await onWeb()).toMatchObject({ name: 'Ann hills' });
    const ann = await viaApp('Ann', { world: made.body.id });
    expect((await call(app.port, 'GET', '/api/online/worlds')).body.worlds[0]).toMatchObject({ id: made.body.id, players: 1 });
    expect(await call(app.port, 'DELETE', path)).toMatchObject({ status: 409, body: { message: expect.stringMatching(/Somebody is playing/) } });
    await ann.leave();
    await vi.waitFor(async () => expect((await call(app.port, 'DELETE', path)).status).toBe(200));
    expect(await onWeb()).toBeUndefined();
    expect(((await call(app.port, 'GET', '/api/online/worlds')).body as OnlineList).deleted).toMatchObject([{ id: made.body.id, name: 'Ann hills' }]);
    expect((await call(app.port, 'POST', `/api/online/deleted-worlds/${made.body.id}/restore`)).body.kind).toBe('mine');
    expect(await onWeb()).toMatchObject({ name: 'Ann hills' });
    // The ready-made one is not the app's to change.
    expect((await call(app.port, 'DELETE', '/api/online/worlds/main')).status).toBe(403);
  });

  it("this computer's chat and helper switches hold there, and friends off ends the visit", async () => {
    const { app, viaApp, onWeb } = await both();
    const ann = await viaApp('Ann');
    const ben = await onWeb('Ben');
    await call(app.port, 'PUT', '/api/parents', { chat: false });
    ben.chat('can you read this');
    ann.chat('hello');
    expect((await ann.next('chat', (m) => m.role === 'system' && /switched off/.test(m.text)))).toBeTruthy();
    await ben.barrier();
    await ann.barrier();
    expect(JSON.stringify(ann.messages)).not.toContain('can you read this');
    expect(ben.messages.some((m) => m.type === 'chat' && m.text === 'hello')).toBe(false);
    await call(app.port, 'PUT', '/api/parents', { friends: false });
    ben.moveTo([ben.pos[0] + 1, ben.pos[1], ben.pos[2]]);
    expect((await ann.next('error')).message).toMatch(/switched off/);
    await ben.next('player_leave', (m) => m.id === ann.id);
  });

  it('a full game, being idle and being removed are told as on the web', async () => {
    const { far, viaApp, onWeb } = await both({ MAX_PLAYERS: '1', IDLE_MINUTES: '0.02' });
    const reason = (bot: Bot) => new Promise<string>((done) => bot.ws.once('close', (_c, why) => done(why.toString())));
    const ann = await viaApp('Ann');
    const ended = reason(ann);
    await expect(viaApp('Bea')).rejects.toThrow(FULL_WORDS.players);
    expect((await ann.next('closing')).why).toBe('idle');
    expect((await ann.next('error')).message).toBe(FULL_WORDS.idle);
    // The page takes that as final.
    expect(await ended).toBe('gone');
    const owner = await call(far.port, 'POST', '/api/owner', { code: 'made-up-owner-code' });
    const cat = await viaApp('Cat');
    const olga = await onWeb('Olga', { headers: { Cookie: owner.headers['set-cookie']![0].split(';')[0] } }).catch(() => null);
    expect(olga).toBeNull();
    await cat.leave();
  });

  it('a removed player hears it', async () => {
    const { far, viaApp, onWeb } = await both();
    const owner = await call(far.port, 'POST', '/api/owner', { code: 'made-up-owner-code' });
    const olga = await onWeb('Olga', { headers: { Cookie: owner.headers['set-cookie']![0].split(';')[0] } });
    expect(olga.welcome.host).toBe(true);
    const cat = await viaApp('Cat');
    olga.send({ type: 'remove', id: cat.id });
    await cat.next('removed');
  });
});

/** A wire to the hosted game that can be cut, and joined to another copy of it. */
async function startWire(to: number) {
  const open = new Set<Socket>();
  let quiet = false;
  const server = createWire((near) => {
    const far = connect(to, '127.0.0.1');
    for (const [socket, other] of [[near, far], [far, near]]) {
      open.add(socket);
      socket.on('error', () => socket.destroy());
      socket.on('close', () => { open.delete(socket); other.destroy(); });
      socket.on('data', (d) => { if (!quiet) other.write(d); });
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const cut = () => { for (const socket of open) socket.destroy(); };
  ends.push(() => { cut(); server.close(); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, cut, still: (on: boolean) => { quiet = on; } };
}
const over = (bot: Bot) => new Promise<{ code: number; why: string }>((done) => bot.ws.once('close', (code, why) => done({ code, why: why.toString() })));

describe('coming back online', () => {
  it('after a cut line, a silent one and a restarted server: the same player, place and bag', async () => {
    const far = await startHosted();
    const wire = await startWire(far.port);
    const app = await startLocal(wire.url);
    await enter(app.port);
    const { id: world } = (await call(app.port, 'POST', '/api/online/worlds', { name: 'Kept', mode: 'survival' })).body;
    const ben = await Bot.join(far.port, { name: 'Ben', world, headers: { Cookie: await enterCode(far.url, INVITE) } });
    const ann = await Bot.join(app.port, { name: 'Ann', world, path: '/online' });
    /** What is in the bag, as she was told last. */
    const bagOf = (bot: Bot) => {
      const told = bot.messages.filter((m) => m.type === 'feature' && m.name === 'survival:bag').at(-1) as { data: { slots: ({ item: string } | null)[] } } | undefined;
      return told?.data.slots.filter(Boolean);
    };
    const [x, y, z] = ann.welcome.spawn.map(Math.floor);
    ann.moveTo(ann.welcome.spawn);
    ann.send({ type: 'feature', name: 'survival:dig', data: { block: [x, y - 1, z], slot: 0 } });
    await sleep(digSeconds(ann.world.getBlock(x, y - 1, z)) * 1000 + 100);
    ann.break(x, y - 1, z);
    // A seed may come with the dirt.
    await vi.waitFor(() => expect(bagOf(ann)).toContainEqual({ item: 'dirt', count: 1 }), { timeout: 5000 });
    ann.moveTo([x + 2.5, y, z + 0.5], 1);
    await ben.next('player_state', (m) => m.id === ann.id);
    const bag = bagOf(ann);

    let ended = over(ann);
    wire.cut();
    // Not "gone": the page tries again.
    expect((await ended).why).toBe('left');
    const back = await ann.comeBack(app.port);
    expect(back.welcome).toMatchObject({ id: ann.id, resumed: true });
    await back.barrier();
    expect(bagOf(back)).toEqual(bag);
    expect(ben.messages.some((m) => m.type === 'player_leave')).toBe(false);

    // The far game stops: the page hears that it restarts, and nobody answers for a while.
    ended = over(back);
    await far.close();
    expect((await back.next('closing')).why).toBe('restart');
    expect((await ended).why).toBe('left');
    const early = await Bot.connect(app.port, { path: '/online', session: ann.session });
    expect((await over(early)).why).toBe('away');
    expect(early.messages.filter((m) => m.type === 'error')).toEqual([]);
    const again = await startServer({ port: far.port, host: '127.0.0.1', dataDir: far.dataDir, env: { AGENT: 'stub', HOSTED: '1', INVITE_CODE: INVITE } });
    ends.push(() => again.close());
    const later = await back.comeBack(app.port);
    expect(later.welcome).toMatchObject({ name: 'Ann', world });
    await later.barrier();
    expect(bagOf(later)).toEqual(bag);

    // A line that says nothing more is noticed here, as the page only sees our own.
    ended = over(later);
    wire.still(true);
    expect((await ended).why).toBe('left');
  }, 60_000);

  it('a page that is closed has left at once, and one that vanished is kept for a while', async () => {
    const { viaApp, onWeb } = await both({}, { resumeMs: 600 });
    const ben = await onWeb('Ben');
    const ann = await viaApp('Ann');
    await ann.leave();
    await ben.next('player_leave', (m) => m.id === ann.id, 400);
    const cat = await viaApp('Cat');
    await ben.next('player_join', (m) => m.player.id === cat.id);
    const from = Date.now();
    cat.ws.terminate();
    await ben.next('player_leave', (m) => m.id === cat.id);
    expect(Date.now() - from).toBeGreaterThan(400);
  });

  it('measures the way there', async () => {
    const { app, viaApp } = await both();
    const ann = await viaApp('Ann');
    await vi.waitFor(async () => expect((await call(app.port, 'GET', '/api/online')).body.delay).toBeTypeOf('number'), { timeout: 10_000 });
    await ann.leave();
  });
});
