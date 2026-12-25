import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { B, PROTOCOL, type ClientMessage, type Hosting, type ServerMessage, type WorldInfo } from '@speech-craft/shared';
import { FRIEND_PORTS, decodeInvite, encodeInvite } from '../src/friends';
import { startServer } from '../src/server';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

class Client {
  private messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => { this.messages.push(JSON.parse(d.toString())); this.waiters.splice(0).forEach((w) => w()); });
  }
  static async join(port: number, name: string, world?: string, path = '/ws') {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    const client = new Client(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    client.send({ type: 'hello', name, world });
    return { client, welcome: await client.next('welcome') };
  }
  send(msg: ClientMessage) { this.ws.send(JSON.stringify(msg)); }
  async next<T extends ServerMessage['type']>(type: T, match: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
    for (;;) {
      const i = this.messages.findIndex((m) => m.type === type && match(m as Of<T>));
      if (i >= 0) return this.messages.splice(i, 1)[0] as Of<T>;
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
}

const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-ws-'));
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer({ port: 0, host: '127.0.0.1', dataDir }); });
afterAll(async () => { await server.close(); rmSync(dataDir, { recursive: true, force: true }); });

describe('an agent that decides first and replies afterwards', () => {
  it('is told what happened before it answers', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-two-step-'));
    const seen: unknown[] = [];
    const own = await startServer({
      port: 0, host: '127.0.0.1', dataDir: dir,
      agent: {
        handle: async () => { throw new Error('not used'); },
        decide: async () => ({ kind: 'act', calls: [{ action: 'set_time', params: { time: 'night' } }], trace: [] }),
        reply: async (_input, _decision, results) => { seen.push(...(results ?? [])); return { reply: 'Done!', emote: 'happy', trace: [] }; },
      },
    });
    const a = await Client.join(own.port, 'Dee');
    a.client.send({ type: 'agent_request', text: 'night please', view: { pos: a.welcome.spawn, yaw: 0, pitch: 0 } });
    const result = await a.client.next('agent_event', (m) => m.stage === 'result');
    expect(result).toMatchObject({ reply: 'Done!', emote: 'happy' });
    expect(seen).toEqual([expect.objectContaining({ ok: true })]);
    a.client.ws.close();
    await own.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('two players in one world', () => {
  it('share edits, chat and helper builds', async () => {
    const a = await Client.join(server.port, 'Ana');
    const b = await Client.join(server.port, 'Ana');
    expect(b.welcome.name).toBe('Ana 2');
    expect(b.welcome.players.map((p) => p.name)).toEqual(['Ana']);
    expect((await a.client.next('player_join')).player.name).toBe('Ana 2');

    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    a.client.send({ type: 'state', pos: a.welcome.spawn, yaw: 0, pitch: 0 });
    expect((await b.client.next('player_state')).id).toBe(a.welcome.id);
    a.client.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    expect((await b.client.next('edits')).edits).toEqual([[x + 2, y + 2, z, B.brick]]);

    // Too far away: refused, and only the sender is corrected.
    a.client.send({ type: 'edit', x: x + 500, y: 50, z, block: B.brick });
    expect((await a.client.next('edits', (m) => m.edits[0][0] === x + 500)).edits[0][3]).toBe(B.air);

    a.client.send({ type: 'agent_request', text: 'build me a house here', view: { pos: a.welcome.spawn, yaw: 0, pitch: -0.2 } });
    const built = await b.client.next('edits', (m) => m.source === 'agent');
    expect(built.edits.length).toBeGreaterThan(100);
    const result = await b.client.next('agent_event', (m) => m.stage === 'result');
    expect(result).toMatchObject({ requesterId: a.welcome.id, stage: 'result' });
    expect((await b.client.next('chat', (m) => m.role === 'user')).text).toBe('build me a house here');

    // A newcomer sees everything already built.
    const c = await Client.join(server.port, 'Cy');
    expect(c.welcome.edits.length).toBeGreaterThan(100);
    for (const p of [a, b, c]) p.client.ws.close();
  });

  it('serves health, hardened headers and a clear answer when voice is off', async () => {
    const res = await fetch(`http://127.0.0.1:${server.port}/api/health`);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });

  it('refuses cross-site sockets', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: 'https://evil.example' });
    await expect(new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); })).rejects.toThrow();
  });
});

describe('several worlds', () => {
  const make = (port: number, name: string) => fetch(`http://127.0.0.1:${port}/api/worlds`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  });
  const list = async (port: number) => (await (await fetch(`http://127.0.0.1:${port}/api/worlds`)).json()) as (WorldInfo & { players: number })[];
  const setup = async () => {
    const dir = mkdtempSync(join(tmpdir(), 'speechcraft-worlds-'));
    return { dir, start: () => startServer({ port: 0, host: '127.0.0.1', dataDir: dir }) };
  };

  it('are made, kept apart and still there after a restart', async () => {
    const { dir, start } = await setup();
    let own = await start();
    expect((await list(own.port)).map((w) => w.id)).toEqual(['main']);
    const made = (await (await make(own.port, '  Castle   land ')).json()) as WorldInfo;
    expect(made.name).toBe('Castle land');
    expect(((await (await make(own.port, 'Castle land')).json()) as WorldInfo).name).toBe('Castle land 2');

    const a = await Client.join(own.port, 'Ana', made.id);
    const b = await Client.join(own.port, 'Ana');
    expect(a.welcome).toMatchObject({ world: made.id, name: 'Ana', players: [] });
    expect(b.welcome).toMatchObject({ world: 'main', name: 'Ana', players: [] });
    expect(a.welcome.seed).not.toBe(b.welcome.seed);
    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    a.client.send({ type: 'state', pos: a.welcome.spawn, yaw: 0, pitch: 0 });
    a.client.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    await a.client.next('edits');
    b.client.send({ type: 'chat', text: 'hello' });
    await b.client.next('chat', (m) => m.role === 'user');
    a.client.send({ type: 'chat', text: 'only here' });
    expect((await a.client.next('chat', (m) => m.role === 'user')).text).toBe('only here');
    a.client.ws.close(); b.client.ws.close();
    await own.close();

    own = await start();
    expect((await list(own.port)).map((w) => w.name).sort()).toEqual(['Castle land', 'Castle land 2', 'My world']);
    const again = await Client.join(own.port, 'Ana', made.id);
    expect(again.welcome.seed).toBe(a.welcome.seed);
    expect(again.welcome.edits).toEqual([[x + 2, y + 2, z, B.brick]]);
    const other = await Client.join(own.port, 'Bo');
    expect(other.welcome.edits).toEqual([]);
    await own.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('save when the last player leaves', async () => {
    const { dir, start } = await setup();
    const own = await start();
    const a = await Client.join(own.port, 'Ana');
    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    a.client.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    await a.client.next('edits');
    a.client.ws.close();
    await vi.waitFor(() => expect(existsSync(join(dir, 'world.json'))).toBe(true));
    await own.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuse unknown ids, paths, rude names and damaged saves', async () => {
    const { dir, start } = await setup();
    const own = await start();
    const refusal = async (world: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${own.port}/ws`);
      const message = new Promise<ServerMessage>((resolve) => ws.once('message', (d) => resolve(JSON.parse(d.toString()))));
      await new Promise((resolve) => ws.once('open', resolve));
      ws.send(JSON.stringify({ type: 'hello', name: 'Ana', world }));
      return (await message).type;
    };
    expect(await refusal('w-00000000')).toBe('error');
    expect(await refusal('worlds')).toBe('error');
    expect((await make(own.port, 'fuck')).status).toBe(400);
    const made = (await (await make(own.port, 'Broken')).json()) as WorldInfo;
    writeFileSync(join(dir, 'worlds', made.id, 'world.json'), '{"seed":');
    expect(await refusal(made.id)).toBe('error');
    expect((await fetch(`http://127.0.0.1:${own.port}/api/worlds`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{"name":"x"}',
    })).status).toBe(403);
    await own.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('invite codes', () => {
  it('hold an address, a port and a key, and forgive how they are typed', () => {
    for (const address of ['192.168.1.20', '10.0.0.1', '255.255.255.255', '0.0.0.0', '100.101.102.103']) {
      for (const port of FRIEND_PORTS) for (const key of [0, 1, 2 ** 26 - 1, 12_345_678]) {
        const code = encodeInvite({ address, port, key });
        expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){2}[0-9A-HJKMNP-TV-Z]{4}$/);
        expect(decodeInvite(code)).toEqual({ address, port, key });
        expect(decodeInvite(` ${code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l')} `)).toEqual({ address, port, key });
      }
    }
    for (const bad of ['', 'hello', '1234-5678', '!!!!-!!!!-!!!!', '1234-5678-9ABC-D']) expect(decodeInvite(bad)).toBeNull();
  });
});

describe('inviting friends from another computer', () => {
  const ask = async (port: number, method: string, world?: string, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/friends`, { method, headers: { 'Content-Type': 'application/json', ...headers }, ...(world ? { body: JSON.stringify({ world }) } : {}) });
    return { status: res.status, body: (await res.json()) as Hosting };
  };
  /** Codes name this computer's network address; the test server listens on 127.0.0.1 only. */
  const local = (code: string, change = {}) => encodeInvite({ ...decodeInvite(code)!, address: '127.0.0.1', ...change });
  const joinPath = (code: string) => `/join?code=${encodeURIComponent(code)}`;
  const refusal = async (port: number, code: string) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${joinPath(code)}`);
    return new Promise<string>((resolve) => ws.once('message', (d) => resolve(JSON.parse(d.toString()).message)));
  };

  it('lets a friend into that world only, and ends when the host leaves', async () => {
    const dirs = [0, 1].map(() => mkdtempSync(join(tmpdir(), 'speechcraft-friends-')));
    const [host, guest] = await Promise.all(dirs.map((dataDir) => startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir })));
    expect((await ask(host.port, 'GET')).body).toEqual({ world: null, codes: [] });
    expect((await ask(host.port, 'POST', 'main')).status).toBe(404); // nobody is in it

    const a = await Client.join(host.port, 'Ana');
    const { body } = await ask(host.port, 'POST', 'main');
    expect(body.world).toBe('main');
    // One code for each network, so this test needs the computer to be on one.
    expect(body.codes.length).toBeGreaterThan(0);
    const code = local(body.codes[0].code);

    // The guest asks for another world and still gets the one they were invited to.
    const b = await Client.join(guest.port, 'Bo', 'w-00000000', joinPath(code));
    expect(b.welcome).toMatchObject({ world: 'main', seed: a.welcome.seed, name: 'Bo' });
    expect(b.welcome.players.map((p) => p.name)).toEqual(['Ana']);
    expect((await a.client.next('player_join')).player.name).toBe('Bo');
    // Only the host has Developer, and the server holds a guest to it. What changes the world for all stays open.
    expect([a.welcome.host, b.welcome.host]).toEqual([true, false]);
    b.client.send({ type: 'settings', patch: { peaceful: false, features: { raid: { waves: 5 }, thinking: { style: 'graph' }, animals: { on: false } } } });
    expect((await a.client.next('settings')).settings).toMatchObject({ peaceful: false, features: { animals: { on: false } } });
    a.client.send({ type: 'settings', patch: { features: { raid: { waves: 4 } } } });
    expect((await a.client.next('settings')).settings.features).toEqual({ animals: { on: false }, raid: { waves: 4 }, water: { on: true } });
    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    b.client.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    expect((await a.client.next('edits')).edits).toEqual([[x + 2, y + 2, z, B.brick]]);

    // The network door shows nothing but the game, and only to those with the key.
    const door = decodeInvite(code)!;
    expect((await fetch(`http://127.0.0.1:${door.port}/api/worlds`)).status).toBe(404);
    expect(await refusal(guest.port, local(code, { key: (door.key + 1) % 2 ** 26 }))).toMatch(/not right any more/);
    expect(await refusal(guest.port, 'nonsense')).toMatch(/isn't right/);
    await expect(new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${door.port}/friend?key=${door.key}&v=${PROTOCOL}`, { origin: 'https://evil.example' });
      ws.once('open', resolve); ws.once('error', reject);
    })).rejects.toThrow();

    const closed = new Promise((resolve) => b.client.ws.once('close', resolve));
    a.client.ws.close();
    await closed;
    await vi.waitFor(async () => expect((await ask(host.port, 'GET')).body.world).toBeNull());
    expect(await refusal(guest.port, code)).toMatch(/Couldn't reach/);
    await Promise.all([host.close(), guest.close()]);
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  it('can only be switched on from this computer', async () => {
    expect((await ask(server.port, 'POST', 'main', { Origin: 'https://evil.example' })).status).toBe(403);
    // A web site whose name points at 127.0.0.1 sends its own name as the host.
    const status = await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port: server.port, path: '/api/friends', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
    });
    expect(status).toBe(403);
  });

  it('stops answering after many wrong codes', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-keys-'));
    const own = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir });
    const a = await Client.join(own.port, 'Ana');
    const door = decodeInvite((await ask(own.port, 'POST', 'main')).body.codes[0].code)!;
    const attempt = (key: number) => new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${door.port}/friend?key=${key}&v=${PROTOCOL}`);
      ws.once('unexpected-response', (_req, res) => { resolve(res.statusCode ?? 0); ws.terminate(); });
      ws.on('error', () => {});
      ws.once('open', () => { resolve(101); ws.close(); });
    });
    for (let i = 0; i < 30; i++) expect(await attempt((door.key + 1 + i) % 2 ** 26)).toBe(401);
    expect(await attempt(door.key)).toBe(429);
    a.client.ws.close();
    await own.close();
    rmSync(dataDir, { recursive: true, force: true });
  });
});

describe('creatures with two players', () => {
  it('are seen by both, can be fought, and forget nothing for late comers', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-creature-'));
    const own = await startServer({ port: 0, host: '127.0.0.1', dataDir });
    const a = await Client.join(own.port, 'Ana');
    const b = await Client.join(own.port, 'Bo');
    expect(a.welcome).toMatchObject({ settings: { mode: 'creative', peaceful: true }, entities: [], vitals: { hp: 20, dead: false }, events: [] });
    a.client.send({ type: 'settings', patch: { features: { 'test-creature': { damage: 20 } } } });
    expect((await b.client.next('settings')).settings.features).toEqual({ 'test-creature': { damage: 20 }, water: { on: true } });
    b.client.send({ type: 'state', pos: [a.welcome.spawn[0] + 40, a.welcome.spawn[1], a.welcome.spawn[2]], yaw: 0, pitch: 0 });
    a.client.send({ type: 'feature', name: 'test-creature:spawn' });
    const seen = await Promise.all([a, b].map(async (p) => (await p.client.next('entity_spawn')).entities[0].id));
    expect(seen[0]).toBe(seen[1]);
    const c = await Client.join(own.port, 'Cy');
    expect(c.welcome.entities.map((e) => e.id)).toEqual([seen[0]]);
    c.client.ws.close();

    // It walks over and bites; Bo sees Ana fall and come back.
    expect(await b.client.next('player_death')).toMatchObject({ id: a.welcome.id, name: 'Ana' });
    a.client.send({ type: 'respawn' });
    expect((await b.client.next('player_respawn')).id).toBe(a.welcome.id);
    a.client.send({ type: 'attack', id: seen[0] });
    expect(await b.client.next('entity_damage')).toMatchObject({ id: seen[0], amount: 2, hp: 6 });
    await own.close();
    rmSync(dataDir, { recursive: true, force: true });
  });
});
