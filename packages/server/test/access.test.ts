/** Who may come in and who runs the game, on a home computer and at a host; and how many fit. */
import { mkdtempSync, rmSync } from 'node:fs';
import { request, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { PROTOCOL, type ClientMessage, type Me, type ServerMessage } from '@speech-craft/shared';
import { forwardedFor } from '../src/access';
import { startServer } from '../src/server';
import { FULL_WORDS, HOME, HOSTED, readSettings } from '../src/settings';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const INVITE = 'ABCD-EFGH-2345';
const OWNER = 'the grown-up words';

async function start(env: NodeJS.ProcessEnv = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-access-'));
  ends.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir, env: { AGENT: 'stub', ...env } });
  ends.push(() => server.close());
  return server;
}
const hosted = (more: NodeJS.ProcessEnv = {}) => start({ HOSTED: '1', OWNER_CODE: OWNER, INVITE_CODE: INVITE, ...more });

interface Answer { status: number; body: any; cookie: string; setCookie: string }
function call(port: number, method: string, path: string, { headers = {}, body }: { headers?: Record<string, string>; body?: unknown } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => {
        const setCookie = (res.headers['set-cookie'] ?? []).join('\n');
        let parsed: unknown = text;
        try { parsed = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode ?? 0, body: parsed, setCookie, cookie: setCookie.split(';')[0] ?? '' });
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const me = async (port: number, headers: Record<string, string> = {}) => {
  const { protocol, ...rest } = (await call(port, 'GET', '/api/me', { headers })).body as Me;
  // For an app that comes to play online.
  expect(protocol).toBe(PROTOCOL);
  return rest;
};

async function open(port: number, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  ws.on('error', () => {});
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ends.push(() => ws.terminate());
  const send = (msg: ClientMessage) => ws.send(JSON.stringify(msg));
  const wait = async <T extends ServerMessage['type']>(type: T) => {
    for (let i = 0; i < 300; i++) {
      const at = got.findIndex((m) => m.type === type);
      if (at >= 0) return got.splice(at, 1)[0] as Extract<ServerMessage, { type: T }>;
      await sleep(10);
    }
    throw new Error(`no ${type}. Got: ${got.map((m) => m.type)}`);
  };
  return { ws, got, send, wait };
}
async function play(port: number, name: string, headers: Record<string, string> = {}, more: Partial<Extract<ClientMessage, { type: 'hello' }>> = {}) {
  const client = await open(port, headers);
  client.send({ type: 'hello', name, ...more });
  return { ...client, welcome: await client.wait('welcome') };
}
/** Asks to come in and is told there is no room. */
async function turnedAway(port: number, name: string, headers: Record<string, string> = {}, more: Partial<Extract<ClientMessage, { type: 'hello' }>> = {}) {
  const client = await open(port, headers);
  client.send({ type: 'hello', name, ...more });
  const closing = await client.wait('closing');
  return { closing, error: await client.wait('error'), got: client.got };
}

describe('settings from the environment', () => {
  it('a home computer has no limit in all, and sixteen in a world', () => {
    expect(readSettings({})).toEqual({ hosted: false, ownerCode: undefined, inviteCode: undefined, ...HOME });
  });
  it('is hosted when it says so, or when Cloud Run does', () => {
    expect(readSettings({ HOSTED: '1' })).toMatchObject({ hosted: true, ...HOSTED });
    expect(readSettings({ K_SERVICE: 'speech-craft' }).hosted).toBe(true);
    expect(readSettings({ HOSTED: '0' }).hosted).toBe(false);
    expect(HOSTED).toEqual({ maxPlayers: 10, maxPerWorld: 6, maxWorldsOpen: 3, idleMinutes: 15 });
    expect(readSettings({ HOSTED: '1', IDLE_MINUTES: '0' }).idleMinutes).toBe(0);
  });
  it('takes the limits it is given', () => {
    expect(readSettings({ HOSTED: '1', MAX_PLAYERS: '4', MAX_PLAYERS_PER_WORLD: '2', MAX_WORLDS_OPEN: '1' })).toMatchObject({ maxPlayers: 4, maxPerWorld: 2, maxWorldsOpen: 1 });
  });
  it('refuses what cannot be right, without repeating a code', () => {
    expect(() => readSettings({ MAX_PLAYERS: 'lots' })).toThrow(/MAX_PLAYERS/);
    expect(() => readSettings({ MAX_WORLDS_OPEN: '0' })).toThrow(/MAX_WORLDS_OPEN/);
    expect(() => readSettings({ IDLE_MINUTES: '-1' })).toThrow(/IDLE_MINUTES/);
    expect(() => readSettings({ OWNER_CODE: 'short' })).toThrow(/^OWNER_CODE must be at least 8 characters\.$/);
    expect(() => readSettings({ INVITE_CODE: 'no!' })).toThrow(/^INVITE_CODE must be 8 to 40 letters and digits\.$/);
  });
});

describe('the address behind a proxy', () => {
  const req = (header: string | string[] | undefined, remoteAddress = '10.0.0.1') => ({ headers: { 'x-forwarded-for': header }, socket: { remoteAddress } }) as unknown as IncomingMessage;
  it('is the last hop: the one the proxy wrote', () => {
    expect(forwardedFor(req('203.0.113.7'))).toBe('203.0.113.7');
    expect(forwardedFor(req('1.2.3.4, 203.0.113.7'))).toBe('203.0.113.7');
    expect(forwardedFor(req(['1.2.3.4', '5.6.7.8, 2001:db8::1']))).toBe('2001:db8::1');
  });
  it('is the connection itself when there is none, or it is nonsense', () => {
    expect(forwardedFor(req(undefined))).toBe('10.0.0.1');
    expect(forwardedFor(req('1.2.3.4, <script>'))).toBe('10.0.0.1');
  });
});

describe('on this computer', () => {
  it('the page here is the owner and needs no code', async () => {
    const { port } = await start();
    expect(await me(port, { Host: `localhost:${port}` })).toEqual({ owner: true, hosted: false, needsCode: false });
  });
  it('a page from another computer needs the code, and is not the owner with it', async () => {
    const server = await start();
    const far = { Host: 'my-pc:8080' };
    expect(await me(server.port, far)).toEqual({ owner: false, hosted: false, needsCode: true });
    const typed = await call(server.port, 'POST', '/api/code', { headers: far, body: { code: server.code } });
    expect(typed.status).toBe(200);
    expect(typed.setCookie).toMatch(/HttpOnly; SameSite=Strict$/);
    expect(typed.setCookie).not.toMatch(/Secure/);
    expect(await me(server.port, { ...far, Cookie: typed.cookie })).toEqual({ owner: false, hosted: false, needsCode: false });
  });
  it('has no owner code', async () => {
    const { port } = await start({ OWNER_CODE: OWNER });
    expect((await call(port, 'POST', '/api/owner', { body: { code: OWNER } })).status).toBe(404);
    // Whoever sits at it is the owner, whatever is typed.
    expect((await me(port)).owner).toBe(true);
  });
  it('can have its invite code fixed', async () => {
    const server = await start({ INVITE_CODE: 'abcd efgh 2345' });
    expect(server.code).toBe('abcd efgh 2345');
    const typed = await call(server.port, 'POST', '/api/code', { headers: { Host: 'my-pc:8080' }, body: { code: INVITE } });
    expect(typed.status).toBe(200);
  });
});

describe('at a host', () => {
  it('nobody is local: even this computer needs the code', async () => {
    const { port } = await hosted();
    expect(await me(port)).toEqual({ owner: false, hosted: true, needsCode: true });
    expect((await call(port, 'GET', '/api/worlds')).status).toBe(401);
    const client = await open(port);
    expect((await client.wait('error')).message).toMatch(/invite code/);
  });

  it('the invite code lets a friend in, with a cookie for HTTPS only', async () => {
    const { port } = await hosted();
    expect((await call(port, 'POST', '/api/code', { body: { code: 'WRNG-WRNG-WRNG' } })).status).toBe(401);
    const typed = await call(port, 'POST', '/api/code', { body: { code: 'abcd-efgh-2345' } });
    expect(typed.status).toBe(200);
    expect(typed.setCookie).toMatch(/HttpOnly; Secure; SameSite=Strict$/);
    expect(await me(port, { Cookie: typed.cookie })).toEqual({ owner: false, hosted: true, needsCode: false });
    const friend = await play(port, 'Ada', { Cookie: typed.cookie });
    expect(friend.welcome.host).toBe(false);
    // A friend can't use the grown-up switches.
    expect((await call(port, 'PUT', '/api/parents', { headers: { Cookie: typed.cookie }, body: { chat: false } })).status).toBe(403);
    expect((await call(port, 'GET', '/api/friends', { headers: { Cookie: typed.cookie } })).status).toBe(403);
  });

  it('the owner is whoever typed the owner code', async () => {
    const { port } = await hosted();
    expect((await call(port, 'POST', '/api/owner', { body: { code: 'not the words' } })).status).toBe(401);
    const typed = await call(port, 'POST', '/api/owner', { body: { code: OWNER } });
    expect(typed.status).toBe(200);
    expect(typed.setCookie).toMatch(/HttpOnly; Secure; SameSite=Strict$/);
    expect(typed.setCookie).not.toContain(OWNER);
    const owner = { Cookie: typed.cookie };
    // The owner needs no invite code.
    expect(await me(port, owner)).toEqual({ owner: true, hosted: true, needsCode: false });
    const changed = await call(port, 'PUT', '/api/parents', { headers: owner, body: { chat: false } });
    expect(changed.status).toBe(200);
    expect(changed.body.switches.chat).toBe(false);
    expect((await play(port, 'Grace', owner)).welcome.host).toBe(true);
    // Where friends go, and what they type.
    const friends = await call(port, 'GET', '/api/friends', { headers: { ...owner, Host: 'play.example' } });
    expect(friends.body).toEqual({ world: null, codes: [], browser: { addresses: ['https://play.example'], code: INVITE } });
    // No other port can be opened there, and the code is set from outside.
    expect((await call(port, 'POST', '/api/friends', { headers: owner, body: { world: 'main' } })).status).toBe(404);
    expect((await call(port, 'POST', '/api/friends/code', { headers: owner })).status).toBe(409);
    // Another site can't borrow the owner's cookie.
    expect((await me(port, { ...owner, Origin: 'https://evil.example' })).owner).toBe(false);
    // Signing out.
    expect((await call(port, 'DELETE', '/api/owner', { headers: owner })).setCookie).toMatch(/Max-Age=0/);
  });

  it('says little about itself to anybody but the owner', async () => {
    const { port } = await hosted();
    expect((await call(port, 'GET', '/api/health')).body).toEqual({ ok: true });
    const { cookie } = await call(port, 'POST', '/api/owner', { body: { code: OWNER } });
    expect((await call(port, 'GET', '/api/health', { headers: { Cookie: cookie } })).body).toMatchObject({ ok: true, players: 0 });
  });

  it('a made-up owner cookie is nobody', async () => {
    const { port } = await hosted();
    expect((await me(port, { Cookie: `speech-craft-owner=${'0'.repeat(64)}` })).owner).toBe(false);
    expect((await me(port, { Cookie: `speech-craft-owner=${OWNER}` })).owner).toBe(false);
  });

  it('without an owner code there is no owner', async () => {
    const { port } = await start({ HOSTED: '1', INVITE_CODE: INVITE });
    expect((await call(port, 'POST', '/api/owner', { body: { code: '' } })).status).toBe(404);
    expect((await call(port, 'POST', '/api/owner', { body: { code: 'anything at all' } })).status).toBe(404);
    expect((await me(port)).owner).toBe(false);
  });

  it('too many wrong owner codes have to wait, and the right one still works', async () => {
    const { port } = await hosted();
    for (let i = 0; i < 30; i++) expect((await call(port, 'POST', '/api/owner', { body: { code: `guess number ${i}` } })).status).toBe(401);
    expect((await call(port, 'POST', '/api/owner', { body: { code: 'one more guess' } })).status).toBe(429);
    expect((await call(port, 'POST', '/api/owner', { body: { code: OWNER } })).status).toBe(200);
  });

  it('counts connections by the address the proxy passes on', async () => {
    const { port } = await hosted();
    const { cookie } = await call(port, 'POST', '/api/code', { body: { code: INVITE } });
    // Sixteen from one address, whatever they claim before the proxy's own hop.
    for (let i = 0; i < 16; i++) await open(port, { Cookie: cookie, 'X-Forwarded-For': `10.9.9.${i}, 203.0.113.7` });
    const extra = await open(port, { Cookie: cookie, 'X-Forwarded-For': '203.0.113.7' });
    expect((await extra.wait('error')).message).toMatch(/Too many are connected/);
    const other = await play(port, 'Ada', { Cookie: cookie, 'X-Forwarded-For': '203.0.113.7, 198.51.100.2' });
    expect(other.welcome.name).toBe('Ada');
  });
});

describe('how many fit', () => {
  it('so many players in all', async () => {
    const { port } = await start({ MAX_PLAYERS: '2' });
    await play(port, 'Ada');
    await play(port, 'Grace');
    const { closing, error } = await turnedAway(port, 'Linus');
    expect(closing.why).toBe('full');
    expect(error.message).toBe(FULL_WORDS.players);
  });

  it('so many in one world, with room in another', async () => {
    const { port } = await start({ MAX_PLAYERS_PER_WORLD: '1' });
    const second = (await call(port, 'POST', '/api/worlds', { body: { name: 'Second' } })).body.id as string;
    await play(port, 'Ada');
    expect((await turnedAway(port, 'Grace')).error.message).toBe(FULL_WORDS.world);
    expect((await play(port, 'Grace', {}, { world: second })).welcome.world).toBe(second);
  });

  it('so many worlds open at once', async () => {
    const { port } = await start({ MAX_WORLDS_OPEN: '1' });
    const second = (await call(port, 'POST', '/api/worlds', { body: { name: 'Second' } })).body.id as string;
    const ada = await play(port, 'Ada');
    expect((await turnedAway(port, 'Grace', {}, { world: second })).error.message).toBe(FULL_WORDS.worlds);
    // The world that is open still has room.
    const grace = await play(port, 'Grace');
    // And when everybody has left it, another can open.
    ada.ws.close();
    grace.ws.close();
    await sleep(100);
    expect((await play(port, 'Linus', {}, { world: second })).welcome.world).toBe(second);
  });

  it('a hosted server has its own limits without being told', async () => {
    const { port } = await hosted();
    const { cookie } = await call(port, 'POST', '/api/code', { body: { code: INVITE } });
    for (let i = 0; i < 6; i++) await play(port, `Player ${i}`, { Cookie: cookie, 'X-Forwarded-For': `198.51.100.${i}` });
    expect((await turnedAway(port, 'Seventh', { Cookie: cookie })).error.message).toBe(FULL_WORDS.world);
  });
});

describe('a page from another version', () => {
  it('is told to reload, and the same version comes in', async () => {
    const { port } = await start();
    const old = await open(port);
    old.send({ type: 'hello', name: 'Ada', v: PROTOCOL - 1 });
    await old.wait('reload');
    expect(old.got.some((m) => m.type === 'welcome')).toBe(false);
    expect((await play(port, 'Ada', {}, { v: PROTOCOL })).welcome.name).toBe('Ada');
    // One that doesn't say is let in.
    expect((await play(port, 'Grace')).welcome.name).toBe('Grace');
  });
});
