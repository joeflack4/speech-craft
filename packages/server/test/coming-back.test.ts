/** A connection that is cut and comes back; one that does nothing; and a server that stops. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { RESUME_MS, freshVitals, type ServerMessage } from '@speech-craft/shared';
import '../src/features';
import { Game, type GamePlayer } from '../src/game';
import { GameState } from '../src/state';
import type { HostingHooks } from '../src/hosting';
import { startServer, type ServerOptions } from '../src/server';
import { FULL_WORDS } from '../src/settings';
import { Client } from './client-kit';

const ends: (() => unknown)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SESSION = 'abcdef0123456789';

async function start(more: ServerOptions = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-back-'));
  ends.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir, ...more, env: { AGENT: 'stub', ...more.env } });
  let open = true;
  const close = async () => { if (open) { open = false; await server.close(); } };
  ends.push(close);
  return { ...server, close };
}
async function join_(port: number, name: string, session?: string) {
  const joined = await Client.join(port, name, undefined, session);
  ends.push(() => joined.client.ws.terminate());
  return joined;
}
const types = (client: Client) => client.messages.map((m: ServerMessage) => m.type);
const closed = (client: Client) => new Promise<number>((resolve) => { client.ws.once('close', (code) => resolve(code)); });

describe('coming back after a cut', () => {
  it('thirty seconds is how long a place is kept', () => { expect(RESUME_MS).toBe(30_000); });

  it('is the same player, where they were, and the others see nothing', async () => {
    const { port } = await start();
    const bo = await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    await bo.client.next('player_join');
    await bo.client.next('chat', (m) => m.text === 'Ana joined.');
    const [x, y, z] = ana.welcome.spawn;
    ana.client.send({ type: 'state', pos: [x + 3, y, z + 2], yaw: 1, pitch: 0 });
    await bo.client.next('player_state');
    ana.client.ws.terminate();
    await sleep(150);
    const back = await join_(port, 'Ana', SESSION);
    expect(back.welcome).toMatchObject({ id: ana.welcome.id, name: 'Ana', resumed: true, vitals: ana.welcome.vitals });
    expect(back.welcome.players.map((p) => p.name)).toEqual(['Bo']);
    // Somebody new sees her where she stood, as one player.
    const cy = await join_(port, 'Cy');
    expect(cy.welcome.players.find((p) => p.id === ana.welcome.id)).toMatchObject({ name: 'Ana', pos: [x + 3, y, z + 2] });
    expect(cy.welcome.players).toHaveLength(2);
    await bo.client.next('player_join', (m) => m.player.name === 'Cy');
    expect(types(bo.client)).not.toContain('player_leave');
    expect(bo.client.messages.filter((m) => m.type === 'chat' && /Ana (left|joined)/.test(m.text))).toEqual([]);
    // And she plays on.
    back.client.send({ type: 'chat', text: 'back again' });
    expect((await bo.client.next('chat', (m) => m.text === 'back again')).from).toBe('Ana');
  });

  it('takes the place of a connection that has not noticed it is dead', async () => {
    const { port } = await start();
    const bo = await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    await bo.client.next('player_join');
    const back = await join_(port, 'Ana', SESSION);
    expect(back.welcome).toMatchObject({ id: ana.welcome.id, resumed: true });
    expect((await ana.client.next('error')).message).toMatch(/joined again/);
    await closed(ana.client);
    await sleep(100);
    expect(types(bo.client)).not.toContain('player_leave');
  });

  it('too late is a new player, and the others saw the old one leave', async () => {
    const { port } = await start({ resumeMs: 150 });
    const bo = await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    ana.client.ws.terminate();
    expect((await bo.client.next('player_leave')).id).toBe(ana.welcome.id);
    const back = await join_(port, 'Ana', SESSION);
    expect(back.welcome.id).not.toBe(ana.welcome.id);
    expect(back.welcome.resumed).toBeUndefined();
  });

  it('a page that says goodbye, or never said who it was, leaves at once', async () => {
    const { port } = await start();
    const bo = await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    await ana.client.close();
    expect((await bo.client.next('player_leave')).id).toBe(ana.welcome.id);
    // No session: there is nobody to come back as.
    const cy = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    ends.push(() => cy.terminate());
    await new Promise((resolve) => cy.once('open', resolve));
    cy.send(JSON.stringify({ type: 'hello', name: 'Cy' }));
    const { id } = (await bo.client.next('player_join', (m) => m.player.name === 'Cy')).player;
    cy.terminate();
    expect((await bo.client.next('player_leave')).id).toBe(id);
    // After a goodbye the same game is somebody new.
    expect((await join_(port, 'Ana', SESSION)).welcome.resumed).toBeUndefined();
  });

  it('in another world is not coming back', async () => {
    const { port } = await start();
    const made = (await (await fetch(`http://127.0.0.1:${port}/api/worlds`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"Two"}' })).json()) as { id: string };
    const bo = await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    ana.client.ws.terminate();
    await sleep(100);
    const elsewhere = await Client.join(port, 'Ana', made.id, SESSION);
    ends.push(() => elsewhere.client.ws.terminate());
    expect(elsewhere.welcome.resumed).toBeUndefined();
    // Her kept place in the first world is given up.
    expect((await bo.client.next('player_leave')).id).toBe(ana.welcome.id);
  });

  it('keeps a place within the limit on players', async () => {
    const { port } = await start({ env: { MAX_PLAYERS: '2' } });
    await join_(port, 'Bo');
    const ana = await join_(port, 'Ana', SESSION);
    ana.client.ws.terminate();
    await sleep(100);
    const cy = await Client.join(port, 'Cy').catch(() => null);
    expect(cy).toBeNull();
  }, 3000);
});

describe('what features do for somebody who comes back', () => {
  it('keeps the health they have, not what was saved when they last left', () => {
    const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 80, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    const sent: ServerMessage[] = [];
    const game = new Game(new GameState(1337), [0.5, 80, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: () => {}, flushEdits: () => {} });
    game.changeSettings({ mode: 'survival' });
    game.joined(player);
    const whole = player.vitals.hp;
    // Saved as whole when she left; hurt after she joined again.
    game.left(player);
    game.joined(player);
    player.vitals.hp = whole - 3;
    player.gone = true;
    sent.length = 0;
    game.joined(player);
    expect(player.vitals.hp).toBe(whole - 3);
    // She is still told her health and what she carries.
    expect(sent.some((m) => m.type === 'vitals')).toBe(true);
    // Joining anew starts from what was saved.
    player.gone = false;
    game.joined(player);
    expect(player.vitals.hp).toBe(whole);
  });
});

describe('a server that stops', () => {
  it('tells everybody first, and keeps no places', async () => {
    const server = await start();
    const ana = await join_(server.port, 'Ana', SESSION);
    const gone = closed(ana.client);
    await server.close();
    expect((await ana.client.next('closing')).why).toBe('restart');
    expect(await gone).toBe(1001);
  });
});

describe('doing nothing', () => {
  it('for too long lets a player go, kindly', async () => {
    const { port } = await start({ env: { IDLE_MINUTES: '0.02' } });
    const bo = await join_(port, 'Bo', SESSION);
    const ana = await join_(port, 'Ana');
    const busy = setInterval(() => ana.client.send({ type: 'chat', text: 'still here' }), 50);
    ends.push(() => clearInterval(busy));
    // Standing still is doing nothing, however often the page says where it is.
    const still = setInterval(() => bo.client.send({ type: 'state', pos: bo.welcome.spawn, yaw: 0, pitch: 0 }), 50);
    ends.push(() => clearInterval(still));
    expect((await bo.client.next('closing')).why).toBe('idle');
    expect((await bo.client.next('error')).message).toBe(FULL_WORDS.idle);
    expect((await ana.client.next('player_leave')).id).toBe(bo.welcome.id);
    expect(ana.client.ws.readyState).toBe(ana.client.ws.OPEN);
  });

  it('is never too long at home', async () => {
    const { port } = await start();
    const ana = await join_(port, 'Ana');
    await sleep(400);
    expect(ana.client.ws.readyState).toBe(ana.client.ws.OPEN);
  });
});

describe('what a hosted version is told', () => {
  it('players, visitors, saves and those turned away', async () => {
    const heard: string[] = [];
    const hosting: HostingHooks = {
      players: (n) => heard.push(`players ${n}`), visitor: (id) => heard.push(`visitor ${id}`),
      turnedAway: () => heard.push('turned away'), saved: () => heard.push('saved'), saveFailed: () => heard.push('save failed'),
    };
    const server = await start({ hosting, env: { MAX_PLAYERS: '1' } });
    const ana = await join_(server.port, 'Ana', SESSION);
    expect(heard).toEqual(['players 1', `visitor ${SESSION}`]);
    const extra = await Client.join(server.port, 'Bo').catch(() => null);
    expect(extra).toBeNull();
    ana.client.send({ type: 'edit', x: Math.floor(ana.welcome.spawn[0]) + 1, y: Math.floor(ana.welcome.spawn[1]) + 2, z: Math.floor(ana.welcome.spawn[2]), block: 1 });
    await ana.client.next('edits');
    await ana.client.close();
    await sleep(100);
    expect(heard).toEqual(['players 1', `visitor ${SESSION}`, 'turned away', 'saved', 'players 0']);
  }, 5000);
});
