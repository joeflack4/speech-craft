/** The door: sockets that send rubbish, crowds that may not come in, guessing, and coming back after a dropped Wi-Fi. */
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { B, PROTOCOL, freshVitals, type ClientMessage, type Hosting, type ServerMessage } from '@speech-craft/shared';
import { CAPS } from '../src/caps';
import { AskLimit } from '../src/door';
import '../src/features';
import { decodeInvite } from '../src/friends';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, remembered } from '../src/inventory';
import { startServer } from '../src/server';
import { GameState } from '../src/state';

const ends: (() => unknown)[] = [];
const caps = { ...CAPS };
afterEach(async () => { Object.assign(CAPS, caps); for (const end of ends.splice(0).reverse()) await end(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-door-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function start(more: { pingMs?: number; dataDir?: string } = {}) {
  const dataDir = more.dataDir ?? folder();
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', ...more, dataDir });
  let open = true;
  const close = async () => { if (open) { open = false; await server.close(); } };
  ends.push(close);
  return { server, dataDir, close, base: `http://127.0.0.1:${server.port}` };
}

const FAR = { Host: 'my-pc:8080' };
const cookie = (code: string) => ({ ...FAR, Cookie: `speech-craft-code=${code.replace(/-/g, '')}` });

async function open(port: number, path = '/ws', options: WebSocket.ClientOptions = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, options);
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  ws.on('error', () => {});
  const closed = new Promise<void>((resolve) => ws.once('close', () => resolve()));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ends.push(() => ws.terminate());
  const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
  const wait = async <T extends ServerMessage['type']>(type: T, match: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true) => {
    for (let i = 0; i < 300; i++) {
      const at = got.findIndex((m) => m.type === type && match(m as Extract<ServerMessage, { type: T }>));
      if (at >= 0) return got.splice(at, 1)[0] as Extract<ServerMessage, { type: T }>;
      await sleep(10);
    }
    throw new Error(`no ${type}. Got: ${got.map((m) => m.type)}`);
  };
  return { ws, got, send, wait, closed };
}
async function play(port: number, name: string, { path = '/ws', session, ...options }: WebSocket.ClientOptions & { path?: string; session?: string } = {}) {
  const client = await open(port, path, options);
  client.send({ type: 'hello', name, session });
  return { ...client, welcome: await client.wait('welcome') };
}
const call = (port: number, path: string, headers: Record<string, string>, method = 'GET', body?: string) => new Promise<number>((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => { res.resume(); resolve(res.statusCode!); });
  req.on('error', reject);
  req.end(body);
});
const type = (port: number, code: string) => call(port, '/api/code', FAR, 'POST', JSON.stringify({ code }));
const invite = async (base: string) => (await (await fetch(`${base}/api/friends`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"world":"main"}' })).json()) as Hosting;

/** A raw socket that asks to be a WebSocket, and then does as it pleases. */
function raw(port: number, headers: string) {
  const socket = connect(port, '127.0.0.1');
  socket.on('error', () => {});
  const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()));
  const upgraded = new Promise<void>((resolve) => socket.once('data', () => resolve()));
  socket.write(`GET /ws HTTP/1.1\r\n${headers}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
  ends.push(() => socket.destroy());
  return { socket, closed, upgraded };
}

describe('rubbish from a socket', () => {
  it('does not stop the server, with or without the code', async () => {
    const { server, base } = await start();
    await play(server.port, 'Ana');
    // Reserved bits set, and then a frame far too big.
    const bad = [Buffer.from([0xf1, 0x80, 0, 0, 0, 0]), Buffer.from([0x81, 0xfe, 0xff, 0xff, 0, 0, 0, 0])];
    for (const frame of bad) {
      for (const headers of ['Host: my-pc', `Host: my-pc\r\nCookie: speech-craft-code=${server.code.replace(/-/g, '')}`]) {
        const client = raw(server.port, headers);
        await client.upgraded;
        client.socket.write(frame);
        await client.closed;
      }
    }
    expect((await fetch(`${base}/api/health`)).ok).toBe(true);
  });
});

describe('a crowd at the door', () => {
  it('is gone within a second, even those who never answer, and keeps nobody out', async () => {
    const { server } = await start();
    const began = Date.now();
    const crowd = Array.from({ length: 70 }, () => raw(server.port, 'Host: my-pc'));
    await Promise.all(crowd.map((c) => c.upgraded));
    await play(server.port, 'Ana');
    expect((await play(server.port, 'Far', { headers: cookie(server.code) })).welcome.name).toBe('Far');
    await Promise.all(crowd.map((c) => c.closed));
    expect(Date.now() - began).toBeLessThan(2500);
  });

  it('takes only so many from one address, and the host always', async () => {
    const { server } = await start();
    for (let i = 0; i < 16; i++) await open(server.port, '/ws', { headers: cookie(server.code) });
    const extra = await open(server.port, '/ws', { headers: cookie(server.code) });
    expect((await extra.wait('error')).message).toMatch(/Too many are connected/);
    expect((await play(server.port, 'Ana')).welcome.host).toBe(true);
  });
});

describe('guessing', () => {
  it('a code that was good before is no guess', async () => {
    const { server, base } = await start();
    const old = server.code;
    await fetch(`${base}/api/friends/code`, { method: 'POST' });
    for (let i = 0; i < 35; i++) expect(await call(server.port, '/api/worlds', cookie(old))).toBe(401);
    expect(await type(server.port, '0000-0000-0000')).toBe(401);
  });

  it('friends: a right key from another address gets in while somebody guesses', async () => {
    const { server, base } = await start();
    await play(server.port, 'Ana');
    const door = decodeInvite((await invite(base)).codes[0].code)!;
    const attempt = (key: number, localAddress: string) => new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${door.port}/friend?key=${key}&v=${PROTOCOL}`, { localAddress });
      ws.once('unexpected-response', (_req, res) => { resolve(res.statusCode ?? 0); ws.terminate(); });
      ws.on('error', () => {});
      ws.once('open', () => { resolve(101); ws.close(); });
    });
    for (let i = 0; i < 30; i++) expect(await attempt((door.key + 1 + i) % 2 ** 26, '127.0.0.1')).toBe(401);
    expect(await attempt(door.key, '127.0.0.1')).toBe(429);
    expect(await attempt(door.key, '127.0.0.2')).toBe(101);
  });

  it('the browser code is the same after a restart, until the host asks for a new one', async () => {
    const first = await start();
    const code = first.server.code;
    await first.close();
    const next = await start({ dataDir: first.dataDir });
    expect(next.server.code).toBe(code);
    expect(await call(next.server.port, '/api/friends/code', cookie(code), 'POST')).toBe(403);
    expect(await call(next.server.port, '/api/friends/code', { Origin: 'https://evil.example' }, 'POST')).toBe(403);
    expect(next.server.code).toBe(code);
    await fetch(`${next.base}/api/friends/code`, { method: 'POST' });
    expect(next.server.code).not.toBe(code);
    const file = join(first.dataDir, 'browser-code.json');
    expect(JSON.parse(readFileSync(file, 'utf8')).code).toBe(next.server.code);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
  });
});

describe('removing closes every way in', () => {
  it('their other windows, and whoever has not said hello yet', async () => {
    const { server } = await start();
    const ana = await play(server.port, 'Ana');
    const headers = cookie(server.code);
    const session = 'abcdef0123456789';
    const far = await play(server.port, 'Far', { headers, session });
    // Another window of the same game in another world.
    const made = (await (await fetch(`http://127.0.0.1:${server.port}/api/worlds`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"Two"}' })).json()) as { id: string };
    const other = await open(server.port, '/ws', { headers });
    const waiting = await open(server.port, '/ws', { headers });
    other.send({ type: 'hello', name: 'Far', session, world: made.id });
    // Same session, same kind: it takes the first one's place.
    await other.wait('welcome');
    await far.closed;
    const back = await play(server.port, 'Far', { headers, session });
    await other.closed;
    ana.send({ type: 'remove', id: back.welcome.id });
    await back.wait('removed');
    await Promise.all([back.closed, waiting.closed]);
    expect(ana.ws.readyState).toBe(WebSocket.OPEN);
  });
});

describe('a dropped connection', () => {
  it('is ended when it answers no ping', async () => {
    const { server } = await start({ pingMs: 100 });
    const ana = await play(server.port, 'Ana');
    const lost = await play(server.port, 'Bo', { autoPong: false });
    await lost.closed;
    expect((await ana.wait('player_leave')).id).toBe(lost.welcome.id);
    expect(ana.ws.readyState).toBe(WebSocket.OPEN);
  });

  it('is replaced by the same game coming back, which keeps its name and the invitation', async () => {
    const { server, base } = await start();
    const session = '0123456789abcdef';
    const before = await play(server.port, 'Ana', { session });
    await invite(base);
    const after = await play(server.port, 'Ana', { session });
    expect(after.welcome).toMatchObject({ name: 'Ana', players: [] });
    expect((await before.wait('error')).message).toMatch(/joined again/);
    await before.closed;
    expect(((await (await fetch(`${base}/api/friends`)).json()) as Hosting).world).toBe('main');
  });
});

it('messages to Pip are counted for each game, with more for an address', () => {
  const asks = new AskLimit(2, 3);
  const take = (session: string, from?: string) => asks.take(session, from);
  expect([take('a', 'x'), take('a', 'x'), take('a', 'x'), take('b', 'x'), take('b', 'x')]).toEqual([true, true, false, true, false]);
  expect([take('a', 'y'), take('c'), take('c'), take('c')]).toEqual([true, true, true, false]);
});

describe('saving', () => {
  const at = (dir: string) => GameState.load(dir, 1).get(1, 50, 0);

  it('goes on when the older copy cannot be written', () => {
    const dir = folder();
    const state = new GameState(5);
    state.set(0, 50, 0, B.brick);
    state.save(dir);
    mkdirSync(join(dir, 'world.json.bak'));
    state.set(1, 50, 0, B.brick);
    state.save(dir);
    expect(state.dirty).toBe(false);
    expect(at(dir)).toBe(B.brick);
  });

  it('that fails is told to the host once, and again when it works', async () => {
    const { server, dataDir } = await start();
    const ana = await play(server.port, 'Ana');
    const [x, y, z] = ana.welcome.spawn.map(Math.floor);
    ana.send({ type: 'state', pos: ana.welcome.spawn, yaw: 0, pitch: 0 });
    mkdirSync(join(dataDir, 'world.json.tmp'));
    ana.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    await ana.wait('edits');
    server.saveAll();
    server.saveAll();
    await ana.wait('chat', (m) => m.text.startsWith("I can't save"));
    rmdirSync(join(dataDir, 'world.json.tmp'));
    server.saveAll();
    await ana.wait('chat', (m) => m.text === 'Your world is saved again.');
    expect(ana.got.filter((m) => m.type === 'chat' && m.text.includes('save'))).toEqual([]);
  });

  it('a save that has gone missing is read from its copy, never replaced by an empty world', () => {
    const dir = folder();
    const state = new GameState(5);
    state.set(1, 50, 0, B.brick);
    state.save(dir);
    renameSync(join(dir, 'world.json'), join(dir, 'world.json.bak'));
    const back = GameState.load(dir, 1);
    expect([back.seed, back.get(1, 50, 0)]).toEqual([5, B.brick]);
  });

  it('keeps the bag of somebody who is playing', () => {
    const state = new GameState(1337);
    const player = (name: string): GamePlayer => ({ id: name, name, pos: [0.5, 50, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() });
    const [ana, bo] = [player('Ana'), player('Bo')];
    const game = new Game(state, [0.5, 50, 0.5], { players: () => [ana], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
    CAPS.names = 2;
    bagOf(game, ana);
    bagOf(game, player('Cy'));
    bagOf(game, bo);
    expect([ana, player('Cy'), bo].map((p) => remembered(game, p))).toEqual([true, false, true]);
  });
});
