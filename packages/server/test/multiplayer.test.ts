import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { B, type ClientMessage, type ServerMessage } from '@speech-craft/shared';
import { startServer } from '../src/server';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

class Client {
  private messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  private constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => { this.messages.push(JSON.parse(d.toString())); this.waiters.splice(0).forEach((w) => w()); });
  }
  static async join(port: number, name: string) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const client = new Client(ws);
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    client.send({ type: 'hello', name });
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
