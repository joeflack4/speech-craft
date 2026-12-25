import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '@speech-craft/shared';
import { startServer } from '../src/server';
import { Client, type Of } from './client-kit';

const dirs: string[] = [];
const folder = () => { const d = mkdtempSync(join(tmpdir(), 'speechcraft-memory-')); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

/** With no keys: the helper's own rules, or the keyword stub. */
const start = (dataDir: string, env: NodeJS.ProcessEnv = {}) => startServer({ port: 0, host: '127.0.0.1', dataDir, env });

async function join_(port: number, name: string, session: string) {
  const { client, welcome } = await Client.join(port, name, 'main', session);
  const pos = welcome.spawn;
  client.send({ type: 'state', pos, yaw: 0, pitch: 0 });
  const ask = async (text: string, hit: Vec3 | null = null): Promise<Extract<Of<'agent_event'>, { stage: 'result' }>> => {
    client.send({ type: 'agent_request', text, view: { pos, yaw: 0, pitch: hit ? -0.5 : 1.5, hit: hit && { block: hit, adjacent: [hit[0], hit[1] + 1, hit[2]] } } });
    return await client.next('agent_event', (m) => m.stage === 'result' && m.requesterId === welcome.id) as never;
  };
  const near: Vec3 = [Math.floor(pos[0]), Math.floor(pos[1]) - 1, Math.floor(pos[2]) - 9];
  return { client, welcome, ask, near };
}
const world = (dir: string) => JSON.parse(readFileSync(join(dir, 'world.json'), 'utf8'));
const houses = (dir: string) => world(dir).objects.filter((o: { natural: boolean }) => !o.natural);

describe('what "it" means', () => {
  it('outlives a restart, saving ids and kinds and nothing that was said', async () => {
    const dir = folder();
    let server = await start(dir);
    let a = await join_(server.port, 'Ana', 'tab-one-aaaa');
    expect((await a.ask('build a small stone house please', a.near)).results[0]).toMatchObject({ ok: true });
    await a.client.close();
    await server.close();

    const memory = world(dir).game.data['pip-memory'];
    const id = houses(dir)[0].id;
    expect(memory).toEqual({ players: [{ name: 'Ana', off: { it: id, last: expect.objectContaining({ action: expect.any(String) }) } }] });
    expect(JSON.stringify(memory)).not.toMatch(/please|I built/i);

    server = await start(dir);
    a = await join_(server.port, 'Ana', 'tab-two-bbbb');
    const bigger = await a.ask('make it bigger');
    expect(bigger.results).toMatchObject([{ ok: true }]);
    expect(bigger.reply).not.toContain('I took "it"');
    await a.client.close();
    await server.close();
    expect(houses(dir)).toHaveLength(1);
    expect(houses(dir)[0].name).toContain('house');
  });

  for (const [kind, env] of [['the helper\'s rules', {}], ['the keyword stub', { AGENT: 'stub' }]] as const) {
    it(`for somebody who has made nothing is the newest build close by, which Pip names and won't remove: ${kind}`, async () => {
      const dir = folder();
      const server = await start(dir, env);
      const a = await join_(server.port, 'Ana', 'tab-ana-cccc');
      await a.ask('build a small stone house', a.near);
      const b = await join_(server.port, 'Ben', 'tab-ben-dddd');
      const kept = await b.ask('remove it');
      expect(kept.reply).toContain('Someone else built it');
      expect(kept.results).toEqual([]);
      const moved = await b.ask('move it to my left');
      expect(moved.results).toMatchObject([{ ok: true }]);
      expect(moved.reply).toMatch(/I took "it" to be the .*house/);
      // It has made a change now, so "it" is its own.
      expect((await b.ask('remove it')).results).toMatchObject([{ ok: true }]);
      await a.client.close();
      await b.client.close();
      await server.close();
      expect(houses(dir)).toHaveLength(0);
    });
  }
});

describe("other players' Pips", () => {
  it('are told of by look alone, and point where they build, with chat off as well', async () => {
    const server = await start(folder(), { AGENT: 'stub' });
    await fetch(`http://127.0.0.1:${server.port}/api/parents`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat: false }) });
    const a = await join_(server.port, 'Ana', 'tab-ana-eeee');
    const b = await join_(server.port, 'Ben', 'tab-ben-ffff');
    a.client.send({ type: 'feature', name: 'pip:options', data: { fights: true, shown: true, look: 'friend' } });
    expect(await b.client.told('pip:look')).toEqual({ id: a.welcome.id, look: 'friend' });
    a.client.send({ type: 'feature', name: 'pip:options', data: { shown: true, look: '<b>nonsense</b>' } });
    a.client.send({ type: 'feature', name: 'pip:options', data: { shown: false } });
    expect(await b.client.told('pip:look')).toEqual({ id: a.welcome.id, look: null });
    a.client.send({ type: 'feature', name: 'pip:options', data: { shown: true } });
    await b.client.told('pip:look');
    // Somebody who comes later hears of it too.
    const c = await join_(server.port, 'Cat', 'tab-cat-gggg');
    expect(await c.client.told('pip:look')).toEqual({ id: a.welcome.id, look: 'friend' });
    await a.ask('build a small stone house', a.near);
    expect(await b.client.told('pip:point')).toEqual({ id: a.welcome.id, at: [expect.any(Number), expect.any(Number), expect.any(Number)] });
    // Nothing that was said, and nothing to the one who asked.
    expect(b.client.messages.filter((m) => m.type === 'agent_event' && m.stage === 'result')).toEqual([]);
    expect(a.client.messages.some((m) => m.type === 'feature' && m.name === 'pip:point')).toBe(false);
    await Promise.all([a, b, c].map((p) => p.client.close()));
    await server.close();
  });
});
