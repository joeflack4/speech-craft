/** Whose world is whose: the ones that came with the game, the ones a player made, and other players'. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorldInfo } from '@speech-craft/shared';
import { startServer } from '../src/server';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

const INVITE = 'ABCD-EFGH-2345';
const OWNER = 'the grown-up words';
const FAR = { Host: 'play.example' };

async function start(env: NodeJS.ProcessEnv = {}, dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-whose-'))) {
  ends.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir, env: { AGENT: 'stub', ...env } });
  ends.push(() => server.close());
  return { server, dataDir, port: server.port };
}
const hosted = (dataDir?: string) => start({ HOSTED: '1', OWNER_CODE: OWNER, INVITE_CODE: INVITE }, dataDir);

interface Answer { status: number; body: any; cookies: string[] }
function call(port: number, method: string, path: string, { headers = {}, body }: { headers?: Record<string, string>; body?: unknown } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => {
        let parsed: unknown = text;
        try { parsed = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode ?? 0, body: parsed, cookies: (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]) });
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

/** A browser at a host: it types the invite code, and keeps its cookies as a browser does. */
async function browser(port: number, more: Record<string, string> = {}) {
  const jar: string[] = [];
  const ask = async (method: string, path: string, body?: unknown) => {
    const answer = await call(port, method, path, { headers: { ...FAR, ...more, Cookie: jar.join('; ') }, body });
    for (const cookie of answer.cookies) { const at = jar.findIndex((c) => c.split('=')[0] === cookie.split('=')[0]); if (at >= 0) jar[at] = cookie; else jar.push(cookie); }
    return answer;
  };
  expect((await ask('POST', '/api/code', { code: INVITE })).status).toBe(200);
  const worlds = async () => (await ask('GET', '/api/worlds')).body as WorldInfo[];
  return { ask, worlds, jar };
}

describe('at a host', () => {
  it('the world that came with the game is ready-made for everybody, and nobody renames it', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    expect(await joe.worlds()).toMatchObject([{ id: 'main', name: 'Starter world', kind: 'made', players: 0 }]);
    expect((await joe.ask('POST', '/api/worlds/main/rename', { name: 'Mine now' })).status).toBe(403);
    // Not even the one who runs the game.
    expect((await joe.ask('POST', '/api/owner', { code: OWNER })).status).toBe(200);
    expect((await joe.ask('POST', '/api/worlds/main/rename', { name: 'Mine now' })).status).toBe(403);
    expect((await joe.worlds())[0].name).toBe('Starter world');
  });

  it('a world is "mine" for the one who made it and "other" for a friend, who sees it and who made it', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    const friend = await browser(port);
    await joe.worlds();
    await friend.worlds();
    const made = await joe.ask('POST', '/api/worlds', { name: "Joe's castle", by: 'Joe' });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ name: "Joe's castle", kind: 'mine', by: 'Joe' });
    expect(made.body.maker).toBeUndefined();

    const mine = (await joe.worlds()).find((w) => w.id === made.body.id)!;
    const theirs = (await friend.worlds()).find((w) => w.id === made.body.id)!;
    expect(mine).toMatchObject({ kind: 'mine', name: "Joe's castle" });
    expect(theirs).toMatchObject({ kind: 'other', name: "Joe's castle", by: 'Joe' });
    expect(JSON.stringify([mine, theirs])).not.toContain('maker');
    expect((await friend.worlds()).find((w) => w.id === 'main')!.kind).toBe('made');
  });

  it('only its maker renames a world, and the new name is the one everybody sees', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    const friend = await browser(port);
    const id = (await joe.ask('POST', '/api/worlds', { name: 'First name', by: 'Joe' })).body.id as string;

    expect((await friend.ask('POST', `/api/worlds/${id}/rename`, { name: 'Taken over' })).status).toBe(403);
    const renamed = await joe.ask('POST', `/api/worlds/${id}/rename`, { name: 'Second name' });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ id, name: 'Second name', kind: 'mine' });
    expect((await friend.worlds()).find((w) => w.id === id)!.name).toBe('Second name');
    // Without the invite code, nothing.
    expect((await call(port, 'POST', `/api/worlds/${id}/rename`, { headers: FAR, body: { name: 'Stranger' } })).status).toBe(403);
    expect((await joe.ask('POST', '/api/worlds/w-00000000/rename', { name: 'Nothing' })).status).toBe(404);
  });

  it('its maker deletes a world, brings it back and removes it for good; a friend can do none of it', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    const friend = await browser(port);
    const id = (await joe.ask('POST', '/api/worlds', { name: 'Hut', by: 'Joe' })).body.id as string;
    const has = async () => (await joe.worlds()).some((w) => w.id === id);

    expect((await friend.ask('DELETE', `/api/worlds/${id}`)).status).toBe(403);
    expect((await joe.ask('DELETE', '/api/worlds/main')).status).toBe(403);
    expect((await call(port, 'DELETE', `/api/worlds/${id}`, { headers: FAR })).status).toBe(403);
    expect(await has()).toBe(true);

    expect((await joe.ask('DELETE', `/api/worlds/${id}`)).status).toBe(200);
    expect(await has()).toBe(false);
    const waiting = (await joe.ask('GET', '/api/deleted-worlds')).body;
    expect(waiting).toMatchObject([{ id, name: 'Hut' }]);
    expect(waiting[0].maker).toBeUndefined();
    expect((await friend.ask('GET', '/api/deleted-worlds')).body).toEqual([]);
    expect((await friend.ask('POST', `/api/deleted-worlds/${id}/restore`)).status).toBe(403);
    expect((await friend.ask('DELETE', `/api/deleted-worlds/${id}`)).status).toBe(403);

    expect((await joe.ask('POST', `/api/deleted-worlds/${id}/restore`)).body).toMatchObject({ id, name: 'Hut', kind: 'mine' });
    expect((await joe.ask('DELETE', `/api/worlds/${id}`)).status).toBe(200);
    expect((await joe.ask('DELETE', `/api/deleted-worlds/${id}`)).status).toBe(200);
    expect((await joe.ask('GET', '/api/deleted-worlds')).body).toEqual([]);
  });

  it('deleting makes room for another world, up to five deleted ones, and the owner looks after them all', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    const make = async () => joe.ask('POST', '/api/worlds', { name: 'One of many' });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push((await make()).body.id);
      expect((await joe.ask('DELETE', `/api/worlds/${ids[i]}`)).status).toBe(200);
    }
    for (let i = 0; i < 5; i++) ids.push((await make()).body.id);
    const sixth = await joe.ask('DELETE', `/api/worlds/${ids[5]}`);
    expect(sixth.status).toBe(409);
    expect(sixth.body.message).toMatch(/for good/);
    expect((await joe.ask('POST', `/api/deleted-worlds/${ids[0]}/restore`)).status).toBe(409);
    const owner = await browser(port);
    expect((await owner.ask('POST', '/api/owner', { code: OWNER })).status).toBe(200);
    expect((await owner.ask('GET', '/api/deleted-worlds')).body).toHaveLength(5);
    expect((await owner.ask('DELETE', `/api/worlds/${ids[5]}`)).status).toBe(200);
  });

  it('a world is still its maker\'s after the server has slept, and the browser has come back', async () => {
    const first = await hosted();
    const joe = await browser(first.port);
    const id = (await joe.ask('POST', '/api/worlds', { name: 'Keeps', by: 'Joe' })).body.id as string;
    await first.server.close();

    const second = await hosted(first.dataDir);
    const again = async (method: string, path: string, body?: unknown) => call(second.port, method, path, { headers: { ...FAR, Cookie: joe.jar.join('; ') }, body });
    expect(((await again('GET', '/api/worlds')).body as WorldInfo[]).find((w) => w.id === id)).toMatchObject({ kind: 'mine', name: 'Keeps' });
    expect((await again('POST', `/api/worlds/${id}/rename`, { name: 'Kept' })).status).toBe(200);
  });

  it('one browser can make five worlds there, and a rude maker name is left out', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    for (let i = 1; i <= 5; i++) expect((await joe.ask('POST', '/api/worlds', { name: `World ${i}` })).status).toBe(201);
    const sixth = await joe.ask('POST', '/api/worlds', { name: 'World 6' });
    expect(sixth.status).toBe(409);
    expect(sixth.body.message).toMatch(/5 worlds/);
    // A friend still can.
    const friend = await browser(port);
    expect((await friend.ask('POST', '/api/worlds', { name: 'Friend world', by: 'x'.repeat(200) })).body.by).toHaveLength(24);
  });

  it('a first world saved as "My world" before this is the Starter world there', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-whose-'));
    writeFileSync(join(dataDir, 'info.json'), JSON.stringify({ name: 'My world', created: 1, lastPlayed: 2 }));
    const { port } = await hosted(dataDir);
    expect((await (await browser(port)).worlds())[0]).toMatchObject({ id: 'main', name: 'Starter world', kind: 'made' });
  });

  it('says how many are playing in each world', async () => {
    const { port } = await hosted();
    const joe = await browser(port);
    expect((await joe.worlds()).every((w) => w.players === 0)).toBe(true);
  });
});

describe('on a home computer', () => {
  it('the worlds are the owner\'s own, who can rename them; a friend on the network sees them as another player\'s', async () => {
    const { server, port } = await start();
    const mine = (await call(port, 'GET', '/api/worlds')).body as WorldInfo[];
    expect(mine).toMatchObject([{ id: 'main', name: 'My world', kind: 'mine' }]);
    expect((await call(port, 'POST', '/api/worlds/main/rename', { body: { name: 'Home' } })).status).toBe(200);

    const typed = await call(port, 'POST', '/api/code', { headers: { Host: 'my-pc:8080' }, body: { code: server.code } });
    const friend = { Host: 'my-pc:8080', Cookie: typed.cookies.join('; ') };
    expect(((await call(port, 'GET', '/api/worlds', { headers: friend })).body as WorldInfo[])[0]).toMatchObject({ name: 'Home', kind: 'other' });
    expect((await call(port, 'POST', '/api/worlds/main/rename', { headers: friend, body: { name: 'Theirs' } })).status).toBe(403);
  });
});
