import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { B, type DeletedWorld, type WorldInfo } from '@speech-craft/shared';
import { startServer } from '../src/server';
import { Client } from './client-kit';

const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-worlds-'));
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { server = await startServer({ port: 0, host: '127.0.0.1', dataDir, env: { AGENT: 'stub' } }); });
afterAll(async () => { await server.close(); rmSync(dataDir, { recursive: true, force: true }); });

async function api<T = any>(method: string, path: string, body?: object, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => undefined) as T };
}
const list = async () => (await api<WorldInfo[]>('GET', '/api/worlds')).body;
const bin = async () => (await api<DeletedWorld[]>('GET', '/api/deleted-worlds')).body;
const make = async (name: string) => (await api<WorldInfo>('POST', '/api/worlds', { name })).body;

/** A busy computer can take a while to notice that somebody left. */
const SLOW = { timeout: 15000 };
vi.setConfig({ testTimeout: 30000 });

describe('renaming a world', () => {
  it('cleans and shortens the name as when it is made, and keeps the folder', async () => {
    const world = await make('Farm');
    const renamed = await api('POST', `/api/worlds/${world.id}/rename`, { name: `  Big\u0007   farm ${'x'.repeat(60)}` });
    expect(renamed.body.name).toBe(`Big farm ${'x'.repeat(21)}`);
    expect(renamed.body.id).toBe(world.id);
    expect(existsSync(join(dataDir, 'worlds', world.id, 'world.json'))).toBe(true);
    await make('Town');
    expect((await api('POST', `/api/worlds/${world.id}/rename`, { name: 'Town' })).body.name).toBe('Town 2');
    // The same name again is no clash with itself.
    expect((await api('POST', `/api/worlds/${world.id}/rename`, { name: 'Town 2' })).body.name).toBe('Town 2');
  });

  it('refuses nothing, rude words, unknown ids and pages from elsewhere', async () => {
    const world = await make('Hill');
    expect((await api('POST', `/api/worlds/${world.id}/rename`, { name: '   ' })).status).toBe(400);
    expect((await api('POST', `/api/worlds/${world.id}/rename`, { name: 'shit' })).status).toBe(400);
    expect((await api('POST', '/api/worlds/w-00000000/rename', { name: 'No' })).status).toBe(404);
    expect((await api('POST', `/api/worlds/${world.id}/rename`, { name: 'No' }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await list()).find((w) => w.id === world.id)!.name).toBe('Hill');
  });
});

describe('deleting a world', () => {
  it('moves it aside, brings it back with everything in it, and removes it only when asked again', async () => {
    const world = await make('Castle');
    const file = join(dataDir, 'worlds', world.id, 'world.json');
    const before = readFileSync(file, 'utf8');
    expect((await api('DELETE', `/api/worlds/${world.id}`)).status).toBe(200);
    expect((await list()).map((w) => w.id)).not.toContain(world.id);
    expect(await bin()).toMatchObject([{ id: world.id, name: 'Castle' }]);
    expect(readFileSync(join(dataDir, 'deleted-worlds', world.id, 'world.json'), 'utf8')).toBe(before);

    await make('Castle');
    expect((await api('POST', `/api/deleted-worlds/${world.id}/restore`)).body).toMatchObject({ id: world.id, name: 'Castle 2' });
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(await bin()).toEqual([]);

    // Only one that has been deleted can be removed for good.
    expect((await api('DELETE', `/api/deleted-worlds/${world.id}`)).status).toBe(404);
    await api('DELETE', `/api/worlds/${world.id}`);
    expect((await api('DELETE', `/api/deleted-worlds/${world.id}`)).status).toBe(200);
    expect(existsSync(join(dataDir, 'deleted-worlds', world.id))).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  it('is refused while somebody is in it, and takes no paths from a page', async () => {
    const world = await make('Busy');
    const a = await Client.join(server.port, 'Ana', world.id);
    expect((await api('DELETE', `/api/worlds/${world.id}`)).status).toBe(409);
    await a.client.close();
    for (const id of ['..%2F..', '%2E%2E', 'w-zzzzzzzz']) {
      expect((await api('DELETE', `/api/worlds/${id}`)).status).toBe(404);
      expect((await api('DELETE', `/api/deleted-worlds/${id}`)).status).toBe(404);
    }
    // Once nobody is there, it goes, though the server still had it open.
    await expect.poll(async () => (await api('DELETE', `/api/worlds/${world.id}`)).status, SLOW).toBe(200);
    await api('DELETE', `/api/deleted-worlds/${world.id}`);
  });

  it('moves only the first world\'s own files, and leaves it gone until it is brought back', async () => {
    const a = await Client.join(server.port, 'Ana', 'main');
    const [x, y, z] = a.welcome.spawn.map(Math.floor);
    a.client.send({ type: 'state', pos: a.welcome.spawn, yaw: 0, pitch: 0 });
    a.client.send({ type: 'edit', x: x + 2, y: y + 2, z, block: B.brick });
    await a.client.next('edits');
    await a.client.close();
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(dataDir, 'parents.json'), '{}');
    await expect.poll(async () => (await api('DELETE', '/api/worlds/main')).status, SLOW).toBe(200);
    expect(existsSync(join(dataDir, 'world.json'))).toBe(false);
    expect(existsSync(join(dataDir, 'parents.json'))).toBe(true);
    expect((await list()).map((w) => w.id)).not.toContain('main');
    expect((await api('POST', '/api/deleted-worlds/main/restore')).status).toBe(200);
    const again = await Client.join(server.port, 'Ana', 'main');
    expect(again.welcome.edits).toContainEqual([x + 2, y + 2, z, B.brick]);
    await again.client.close();
  });

  it('never takes the only world, and only this computer may ask', async () => {
    for (const world of await list()) if (world.id !== 'main') await expect.poll(async () => (await api('DELETE', `/api/worlds/${world.id}`)).status, SLOW).toBe(200);
    expect((await api('DELETE', '/api/worlds/main')).status).toBe(409);
    // A name that points here but isn't this computer's own.
    const status = await new Promise<number>((resolve) => {
      request({ port: server.port, host: '127.0.0.1', method: 'GET', path: '/api/deleted-worlds', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode!); }).end();
    });
    expect(status).toBe(403);
  });
});
