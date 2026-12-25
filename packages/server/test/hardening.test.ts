/** Who may come in from another computer, removing a player, how large a save grows, and what a bad client can send. */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { B, MAX_CHUNKS, PROTOCOL, World, cleanText, freshVitals, parseClientMessage, type Agent, type ClientMessage, type Hosting, type ServerMessage } from '@speech-craft/shared';
import { CAPS, FULL, tooFull, trimHistory } from '../src/caps';
import { messageLimit } from '../src/door';
import { dropBag, drops } from '../src/dropped-items';
import '../src/features';
import { decodeInvite, encodeInvite } from '../src/friends';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, remembered } from '../src/inventory';
import { startServer } from '../src/server';
import { GameState, newTransaction } from '../src/state';

const ends: (() => unknown)[] = [];
const caps = { ...CAPS };
afterEach(async () => { Object.assign(CAPS, caps); for (const end of ends.splice(0).reverse()) await end(); });
const folder = () => { const dir = mkdtempSync(join(tmpdir(), 'speechcraft-hard-')); ends.push(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const builder: Agent = { handle: async () => ({ calls: [{ action: 'add_feature', params: { feature: 'pond', at: 'place:crosshair' } }], reply: 'Done', emote: 'happy', trace: [] }) };

async function start(agent?: Agent) {
  const dataDir = folder();
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir, ...(agent ? { agent } : {}) });
  ends.push(() => server.close());
  return { server, dataDir, base: `http://127.0.0.1:${server.port}` };
}

async function open(port: number, path = '/ws', headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers });
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ends.push(() => ws.terminate());
  const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
  const wait = async <T extends ServerMessage['type']>(type: T, match: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true) => {
    for (let i = 0; i < 300; i++) {
      const at = got.findIndex((m) => m.type === type && match(m as Extract<ServerMessage, { type: T }>));
      if (at >= 0) return got.splice(at, 1)[0] as Extract<ServerMessage, { type: T }>;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`no ${type}. Got: ${got.map((m) => m.type)}`);
  };
  return { ws, got, send, wait };
}
async function play(port: number, name: string, path?: string, headers?: Record<string, string>) {
  const client = await open(port, path, headers);
  client.send({ type: 'hello', name });
  return { ...client, welcome: await client.wait('welcome') };
}

/** A browser on another computer: it uses another name for this one. */
const FAR = { Host: 'my-pc:8080' };
const cookie = (code: string) => ({ ...FAR, Cookie: `speech-craft-code=${code.replace(/-/g, '')}` });
const call = (port: number, path: string, headers: Record<string, string> = FAR, body?: string) => new Promise<{ status: number; cookie: string; body: string }>((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
    let text = '';
    res.on('data', (d) => { text += d; });
    res.on('end', () => resolve({ status: res.statusCode!, cookie: String(res.headers['set-cookie'] ?? ''), body: text }));
  });
  req.on('error', reject);
  req.end(body);
});
const invite = async (base: string) => (await (await fetch(`${base}/api/friends`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"world":"main"}' })).json()) as Hosting;
const local = (code: string) => `/join?code=${encodeInvite({ ...decodeInvite(code)!, address: '127.0.0.1' })}`;

describe('the browser version', () => {
  it('is only for this computer unless asked', async () => {
    const server = await startServer({ port: 0, dataDir: folder() });
    ends.push(() => server.close());
    expect(server.address).toBe('127.0.0.1');
    expect(server.addresses).toEqual([]);
  });

  it('wants the invite code from another computer', async () => {
    const { server } = await start();
    const refused = await open(server.port, '/ws', FAR);
    expect((await refused.wait('error')).message).toMatch(/invite code/);
    expect((await call(server.port, '/api/worlds')).status).toBe(401);
    expect((await call(server.port, '/api/worlds', FAR, '{"name":"x"}')).status).toBe(401);
    expect((await call(server.port, '/api/code', FAR, '{"code":"0000-0000-0000"}')).status).toBe(401);
    const typed = await call(server.port, '/api/code', FAR, JSON.stringify({ code: ` ${server.code.toLowerCase()} ` }));
    expect(typed.status).toBe(200);
    expect(typed.cookie).toMatch(/HttpOnly; SameSite=Strict/);
    const far = { ...FAR, Cookie: typed.cookie.split(';')[0] };
    expect((await call(server.port, '/api/worlds', far)).status).toBe(200);
    expect((await play(server.port, 'Far', '/ws', far)).welcome).toMatchObject({ host: false });
  });

  it('stops answering wrong codes after many, and still lets the right one in', async () => {
    const { server } = await start();
    const type = (code: string) => call(server.port, '/api/code', FAR, JSON.stringify({ code }));
    for (let i = 0; i < 30; i++) expect((await type('0000-0000-0000')).status).toBe(401);
    expect((await type('0000-0000-0000')).status).toBe(429);
    expect((await type(server.code)).status).toBe(200);
    expect((await call(server.port, '/api/worlds', cookie(server.code))).status).toBe(200);
  });
});

describe('removing a player', () => {
  it('is for the host only, and the old code no longer lets them in', async () => {
    const [{ server, base }, friend, third] = await Promise.all([start(), start(), start()]);
    const ana = await play(server.port, 'Ana');
    const first = (await invite(base)).codes[0].code;
    const bo = await play(friend.server.port, 'Bo', local(first));
    const cy = await play(third.server.port, 'Cy', local(first));
    expect(cy.welcome.players.map((p) => [p.name, p.host])).toEqual([['Ana', true], ['Bo', undefined]]);
    const browser = server.code;

    cy.send({ type: 'remove', id: bo.welcome.id });
    cy.send({ type: 'remove', id: ana.welcome.id });
    ana.send({ type: 'remove', id: ana.welcome.id });
    ana.send({ type: 'chat', text: 'all here' });
    await bo.wait('chat', (m) => m.role === 'user');
    expect(bo.got.some((m) => m.type === 'removed' || m.type === 'player_leave')).toBe(false);

    const closed = new Promise((resolve) => bo.ws.once('close', resolve));
    ana.send({ type: 'remove', id: bo.welcome.id });
    await bo.wait('removed');
    await closed;
    expect((await cy.wait('player_leave')).id).toBe(bo.welcome.id);
    expect(cy.ws.readyState).toBe(WebSocket.OPEN);

    const again = await open(friend.server.port, local(first));
    expect((await again.wait('error')).message).toMatch(/not right any more/);
    const hosting = (await (await fetch(`${base}/api/friends`)).json()) as Hosting;
    expect(hosting.codes[0].code).not.toBe(first);
    expect(server.code).not.toBe(browser);
    expect((await play(friend.server.port, 'Bo', local(hosting.codes[0].code))).welcome.world).toBe('main');
  });

  it('works for a browser on another computer too', async () => {
    const { server } = await start();
    const ana = await play(server.port, 'Ana');
    const old = server.code;
    const far = await play(server.port, 'Far', '/ws', cookie(old));
    ana.send({ type: 'remove', id: far.welcome.id });
    await far.wait('removed');
    expect((await call(server.port, '/api/worlds', cookie(old))).status).toBe(401);
  });
});

describe('what a bad client sends', () => {
  it('an address that cannot be read does not stop the server', async () => {
    const { server, base } = await start();
    await play(server.port, 'Ana');
    const door = decodeInvite((await invite(base)).codes[0].code)!;
    for (const port of [server.port, door.port]) {
      const answer = await new Promise<string>((resolve) => {
        const socket = connect(port, '127.0.0.1', () => socket.write('GET //[ HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'));
        socket.once('data', (d) => { resolve(d.toString()); socket.destroy(); });
      });
      expect(answer).toMatch(/403/);
    }
    expect((await fetch(`${base}/api/health`)).ok).toBe(true);
  });

  it('broken requests are not answered with the insides of the program', async () => {
    const { server } = await start();
    const res = await call(server.port, '/api/worlds', {}, '{"name":');
    expect(res.status).toBe(400);
    expect(res.body).not.toMatch(/SyntaxError|node_modules/);
  });

  it('names and numbers are cleaned or refused', async () => {
    const { server } = await start();
    expect((await play(server.port, '__proto__')).welcome.name).toBe('Builder');
    expect(cleanText('a\ufeffb\u2066c\u009fd')).toBe('a b c d');
    expect(parseClientMessage('{"type":"remove","id":"constructor"}')).toBeNull();
    expect(parseClientMessage('{"type":"state","pos":[1e999,0,0],"yaw":0,"pitch":0}')).toBeNull();
  });

  it('only so many messages at a time, and only so many chunks kept', () => {
    const allowed = messageLimit(5, 0);
    expect(Array.from({ length: 8 }, allowed).filter(Boolean)).toHaveLength(5);
    const world = new World(1);
    world.setBlock(0, 50, 0, B.brick);
    for (let i = 0; i <= MAX_CHUNKS; i++) world.getBlock(i * 16, 1, 0);
    expect(world.getBlock(0, 50, 0)).toBe(B.brick);
    expect((world as unknown as { chunks: Map<string, unknown> }).chunks.size).toBe(MAX_CHUNKS);
    expect(world.editCount).toBe(1);
  });

  it('large messages go compressed', async () => {
    const { server } = await start();
    expect((await play(server.port, 'Ana')).ws.extensions).toContain('permessage-deflate');
    expect(PROTOCOL).toBe(32);
  });
});

function world(mode: 'creative' | 'survival' = 'survival') {
  const state = new GameState(1337);
  if (mode === 'survival') state.extra = { settings: { mode } };
  const told: unknown[] = [];
  const player = (name: string): GamePlayer => ({ id: name, name, pos: [0.5, 50, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() });
  const game = new Game(state, [0.5, 50, 0.5], { players: () => [], send: (_p, m) => told.push(m), broadcast: () => {}, flushEdits: () => {} });
  return { state, game, player, told };
}

describe('how large a save grows', () => {
  it('a full world keeps what is there and says so kindly', async () => {
    const { server, dataDir } = await start(builder);
    const a = await play(server.port, 'Ana');
    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    const put = async (dx: number, block: number) => { a.send({ type: 'edit', x: x + dx, y: y + 2, z, block }); return (await a.wait('edits')).edits[0][3]; };
    a.send({ type: 'state', pos: a.welcome.spawn, yaw: 0, pitch: 0 });
    CAPS.edits = 1;
    expect(await put(2, B.brick)).toBe(B.brick);
    expect(await put(3, B.brick)).toBe(B.air);
    expect((await a.wait('chat', (m) => m.role === 'system')).text).toBe(`${FULL.world}.`);
    expect(await put(2, B.stone)).toBe(B.stone);
    a.send({ type: 'agent_request', text: 'a pond', view: { pos: a.welcome.spawn, yaw: 0, pitch: -0.5 } });
    expect(await a.wait('agent_event', (m) => m.stage === 'result')).toMatchObject({ reply: `${FULL.world}.`, results: [{ ok: false }] });
    a.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(GameState.load(dataDir, 1).get(x + 2, y + 2, z)).toBe(B.stone);
  });

  it('Pip stops at the limit of things, but can still remove them', () => {
    const { state } = world();
    CAPS.objects = 0;
    expect(tooFull(state, [{ action: 'build_structure', params: {} }])).toBe(FULL.things);
    expect(tooFull(state, [{ action: 'remove_object', params: {} }, { action: 'move_object', params: {} }])).toBeNull();
  });

  it('forgets the oldest undo steps, never the newest', () => {
    CAPS.stepCells = 3;
    const step = (by: string) => ({ ...newTransaction(by), changes: [[0, 1, 0, 0, 1], [0, 2, 0, 0, 1]] as never });
    const undo = [step('a'), step('b'), step('c')];
    trimHistory(undo, []);
    expect(undo.map((t) => t.by)).toEqual(['c']);
  });

  it('remembers only so many names, and nothing anybody holds is lost', () => {
    const { game, player, told } = world();
    CAPS.names = 2;
    bagOf(game, player('Ana'))[0] = { item: 'planks', count: 3 };
    bagOf(game, player('Bo'));
    bagOf(game, player('Cy'))[0] = { item: 'planks', count: 1 };
    expect(['Ana', 'Bo', 'Cy'].map((n) => remembered(game, player(n)))).toEqual([true, false, true]);
    bagOf(game, player('Dee'))[0] = { item: 'planks', count: 2 };
    expect(remembered(game, player('Dee'))).toBe(false);
    expect(bagOf(game, player('Dee'))[0]?.count).toBe(2);
    expect(bagOf(game, player('Ana'))[0]?.count).toBe(3);
    CAPS.fallen = 0;
    dropBag(game, player('Ana'));
    expect(drops(game)).toEqual([]);
    expect(bagOf(game, player('Ana'))[0]?.count).toBe(3);
    expect(JSON.stringify(told)).toContain(FULL.fallen);
  });

  it('keeps the save before the last one', () => {
    const dir = folder();
    const state = new GameState(5);
    state.set(0, 50, 0, B.brick);
    state.save(dir);
    expect(existsSync(join(dir, 'world.json.bak'))).toBe(false);
    state.set(1, 50, 0, B.brick);
    state.save(dir);
    expect(JSON.parse(readFileSync(join(dir, 'world.json.bak'), 'utf8')).edits).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, 'world.json'), 'utf8')).edits).toHaveLength(2);
  });
});
