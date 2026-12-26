import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STARTER, lookFor, writeLook } from '@speech-craft/shared';
import { Bot } from '../../bot/src/bot';
// @ts-expect-error Plain JavaScript, shared with the play tests.
import { writeWorld } from '../../../playtest/lib/world.mjs';
import { startServer } from '../src/server';

const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-characters-'));
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  writeWorld(dataDir, { settings: { mode: 'survival', peaceful: true }, players: { Ada: { bag: [['planks', 7]], hp: 9 }, Ben: { bag: [['apple', 3]], hp: 14 } } });
  server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
});
afterAll(async () => { await server.close(); rmSync(dataDir, { recursive: true, force: true }); });

const RED = writeLook({ ...STARTER, hairColour: 4 });
const PINK = writeLook({ ...STARTER, hairColour: 9 });
const items = (data: any) => data.slots.filter(Boolean).map((s: any) => `${s.item} ${s.count}`);
const own = (bot: Bot, type: 'character') => bot.next(type, (m) => m.id === bot.id);

describe('characters on the server', () => {
  it('passes looks on, and makes one up for a player without', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    const b = await Bot.join(server.port, { name: 'Ben' });
    expect(b.welcome.players).toMatchObject([{ name: 'Ada', look: RED }]);
    expect((await a.next('player_join')).player).toMatchObject({ name: 'Ben', look: writeLook(lookFor(b.id)) });
    const c = await Bot.join(server.port, { name: 'Cy', look: '~~~' });
    expect((await a.next('player_join')).player.look).toBe(writeLook(STARTER));
    for (const bot of [a, b, c]) await bot.leave();
  });

  it('lets two players see each other\'s body', async () => {
    const [broad, round] = [1, 2].map((body) => writeLook({ ...STARTER, body }));
    const a = await Bot.join(server.port, { name: 'Ada', look: broad });
    const b = await Bot.join(server.port, { name: 'Ben', look: round });
    expect(b.welcome.players).toMatchObject([{ name: 'Ada', look: broad }]);
    expect((await a.next('player_join')).player).toMatchObject({ name: 'Ben', look: round });
    a.send({ type: 'character', name: 'Ada', look: round });
    expect(await b.next('character')).toMatchObject({ id: a.id, look: round });
    for (const bot of [a, b]) await bot.leave();
  });

  it('tells everybody of a new look at once, and leaves the bag alone', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    const b = await Bot.join(server.port, { name: 'Ben' });
    expect(items(await a.told('survival:bag'))).toEqual(['planks 7']);
    a.send({ type: 'character', name: 'Ada', look: PINK });
    const news = { id: a.id, name: 'Ada', look: PINK };
    expect(await own(a, 'character')).toMatchObject(news);
    expect(await b.next('character')).toMatchObject(news);
    await a.barrier();
    expect(a.messages.some((m) => m.type === 'feature' && m.name === 'survival:bag')).toBe(false);
    for (const bot of [a, b]) await bot.leave();
  });

  it('gives each character their own bag and hearts, and the first ones back unharmed', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    const watcher = await Bot.join(server.port, { name: 'Cy' });
    expect(items(await a.told('survival:bag'))).toEqual(['planks 7']);
    const at = a.pos.map((n, i) => (i === 0 ? n + 2 : n)) as typeof a.pos;
    a.moveTo(at);
    a.send({ type: 'character', name: 'Ben', look: PINK });
    expect((await own(a, 'character')).name).toBe('Ben');
    expect(items(await a.told('survival:bag'))).toEqual(['apple 3']);
    expect((await a.next('vitals', (m) => m.vitals.hp !== 9)).vitals.hp).toBeGreaterThanOrEqual(14);
    expect((await watcher.next('chat', (m) => m.text === 'Ada is now Ben.')).role).toBe('system');
    // Nobody left or joined, and they stand where they stood.
    expect(watcher.messages.some((m) => m.type === 'player_leave')).toBe(false);
    const late = await Bot.join(server.port, { name: 'Dee' });
    expect(late.welcome.players.find((p) => p.id === a.id)).toMatchObject({ name: 'Ben', look: PINK, pos: at });

    a.send({ type: 'character', name: 'Ada', look: RED });
    expect((await own(a, 'character')).name).toBe('Ada');
    expect(items(await a.told('survival:bag'))).toEqual(['planks 7']);
    for (const bot of [a, watcher, late]) await bot.leave();
  });

  it('never gives somebody the name, and so the bag, of a player who is here', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    const b = await Bot.join(server.port, { name: 'Ben' });
    await a.told('survival:bag');
    a.send({ type: 'character', name: 'BEN', look: RED });
    expect((await own(a, 'character')).name).toBe('BEN 2');
    expect(items(await a.told('survival:bag'))).toEqual([]);
    for (const bot of [a, b]) await bot.leave();
  });

  it('holds back somebody who changes all the time, and ends with what they asked for last', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    for (let i = 0; i < 12; i++) a.send({ type: 'character', name: 'Ada', look: i % 2 ? RED : PINK });
    a.send({ type: 'character', name: 'Ben', look: PINK });
    expect(await own(a, 'character')).toMatchObject({ name: 'Ada', look: PINK });
    expect(await own(a, 'character')).toMatchObject({ name: 'Ben', look: PINK });
    await a.barrier();
    expect(a.messages.filter((m) => m.type === 'character')).toHaveLength(0);
    await a.leave();
  });

  it('takes up a character that was picked while the connection was lost', async () => {
    const a = await Bot.join(server.port, { name: 'Ada', look: RED });
    const b = await Bot.join(server.port, { name: 'Cy' });
    a.ws.terminate();
    const back = await a.comeBack(server.port, { name: 'Ben', look: PINK });
    expect(back.welcome).toMatchObject({ resumed: true, id: a.id, name: 'Ada' });
    expect(await b.next('character')).toMatchObject({ id: a.id, name: 'Ben', look: PINK });
    expect(items(await back.told('survival:bag'))).toEqual(['planks 7']);
    expect(items(await back.told('survival:bag'))).toEqual(['apple 3']);
    // The same character again changes nothing.
    back.ws.terminate();
    const again = await back.comeBack(server.port, { name: 'Ben', look: PINK });
    expect(again.welcome).toMatchObject({ resumed: true, name: 'Ben' });
    for (const bot of [again, b]) await bot.leave();
  });
});
