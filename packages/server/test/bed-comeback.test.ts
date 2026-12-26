/** Dying in survival and coming back at your own bed (issue 91): a hosted server, two players, and a restart. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { B, HEIGHT, type Vec3 } from '@speech-craft/shared';
import { Bot } from '../../bot/src/bot';
import '../src/features';
import { startServer } from '../src/server';

const INVITE = 'made-up-invite-code';
const OWNER = 'made-up-owner-code-for-tests';
const dataDir = mkdtempSync(join(tmpdir(), 'speechcraft-bed-'));
const ends: (() => unknown)[] = [];
afterAll(async () => { for (const end of ends.splice(0).reverse()) await end(); rmSync(dataDir, { recursive: true, force: true }); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The highest a block can be put: what the players fall from. */
const LEDGE = HEIGHT - 2;

async function start() {
  const server = await startServer({ port: 0, host: '127.0.0.1', friendsHost: '127.0.0.1', dataDir, env: { AGENT: 'stub', HOSTED: '1', INVITE_CODE: INVITE, OWNER_CODE: OWNER } });
  let open = true;
  const close = async () => { if (open) { open = false; await server.close(); } };
  ends.push(close);
  return { port: server.port, rooms: server.rooms, close };
}
type Server = Awaited<ReturnType<typeof start>>;
/** A friend with the invite code; with `owner`, the person who runs the server, who may change the mode. */
async function enter(port: number, name: string, owner = false) {
  const post = async (path: string, code: string) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    expect(res.ok, path).toBe(true);
    return res.headers.getSetCookie().map((c) => c.split(';')[0]);
  };
  const cookies = [...(await post('/api/code', INVITE)), ...(owner ? await post('/api/owner', OWNER) : [])];
  const bot = await Bot.join(port, { name, headers: { Cookie: cookies.join('; ') } });
  ends.push(() => bot.ws.terminate());
  return bot;
}
const move = (bot: Bot, pos: Vec3) => bot.send({ type: 'state', pos, yaw: 0, pitch: 0 });
const hint = (bot: Bot, text: RegExp) => bot.next('feature', (m) => m.name === 'survival:hint' && text.test(String(m.data)));

/** Seconds of the world itself. On a busy computer its beats come late, and it runs slower than a watch. */
const worldTime = (server: Server) => server.rooms.get('main')!.game.clock;
/** Says where it is over and over, as the game does; falls are only judged when a position arrives. */
async function stay(server: Server, bot: Bot, pos: Vec3, seconds: number) {
  for (const until = worldTime(server) + seconds; worldTime(server) < until; await sleep(50)) move(bot, [...pos]);
}

/** Stands on the high ledge and lands on the floor, again and again until that is the end of them; then tries again. */
async function dieAndComeBack(server: Server, bot: Bot, x: number, floor: number, z: number): Promise<Vec3> {
  const dead = () => bot.messages.some((m) => m.type === 'player_death' && m.id === bot.id);
  bot.messages.length = 0;
  // One heart left, so that the first fall is the last.
  server.rooms.get('main')!.players.get(bot.id)!.vitals.hp = 2;
  // A fall counts only after 2 seconds of the world's own time up there: whoever was just moved owes nothing.
  for (let falls = 0; falls < 3 && !dead(); falls++) {
    await stay(server, bot, [x + 0.5, LEDGE + 1, z + 0.5], 2.4);
    await stay(server, bot, [x + 0.5, floor + 1, z + 0.5], 0.6);
  }
  await bot.next('player_death', (m) => m.id === bot.id);
  bot.send({ type: 'respawn' });
  return (await bot.next('teleport')).pos;
}
const flat = (a: Vec3, [x, , z]: Vec3) => Math.hypot(a[0] - x - 0.5, a[2] - z - 0.5);

describe('a bed on a hosted world, in survival', () => {
  it('brings each of two players back to their own, and still does after a restart', { timeout: 150_000 }, async () => {
    let server = await start();
    let ana = await enter(server.port, 'Ana', true);
    let bo = await enter(server.port, 'Bo');
    const [x, z] = [Math.floor(ana.welcome.spawn[0]), Math.floor(ana.welcome.spawn[2])];
    // Above the land near the start.
    const floor = Math.ceil(ana.welcome.spawn[1]) + 6;
    expect(LEDGE - floor).toBeGreaterThan(12);
    const beds: Vec3[] = [[x - 5, floor + 1, z], [x + 5, floor + 1, z]];

    move(ana, [x + 0.5, floor + 1, z + 0.5]);
    for (const [bx, , bz] of beds) {
      for (let dx = -2; dx <= 2; dx++) for (let dz = -3; dz <= 2; dz++) { ana.send({ type: 'edit', x: bx + dx, y: floor, z: bz + dz, block: B.stone }); await sleep(60); }
      ana.send({ type: 'edit', x: bx, y: floor + 1, z: bz, block: B.bed_red });
      await sleep(60);
    }
    ana.send({ type: 'edit', x, y: floor, z, block: B.stone });
    // The ledges to fall from, one over each bed's side.
    for (const [bx, , bz] of beds) {
      move(ana, [bx + 2.5, LEDGE - 1, bz + 0.5]);
      ana.send({ type: 'edit', x: bx + 2, y: LEDGE, z: bz, block: B.stone });
    }
    await ana.barrier();
    for (const [bx, , bz] of beds) expect([ana.world.getBlock(bx, floor + 1, bz), ana.world.getBlock(bx + 2, LEDGE, bz)], 'built').toEqual([B.bed_red, B.stone]);
    ana.send({ type: 'settings', patch: { mode: 'survival' } });
    await ana.next('settings', (m) => m.settings.mode === 'survival');

    for (const [bot, bed] of [[ana, beds[0]], [bo, beds[1]]] as const) {
      move(bot, [bed[0] + 1.5, floor + 1, bed[2] + 0.5]);
      bot.send({ type: 'interact', block: bed });
      await hint(bot, /This is your bed now/);
    }

    const check = async (round: string) => {
      const back = await Promise.all([dieAndComeBack(server, ana, beds[0][0] + 2, floor, beds[0][2]), dieAndComeBack(server, bo, beds[1][0] + 2, floor, beds[1][2])]);
      for (const [i, pos] of back.entries()) {
        expect(flat(pos, beds[i]), `${round}, player ${i + 1} at ${pos}`).toBeLessThan(2.3);
        expect(pos[1]).toBe(floor + 1);
      }
      await Promise.all([ana, bo].map((bot) => hint(bot, /back at your bed/)));
    };
    await check('before the restart');

    ana.ws.close();
    bo.ws.close();
    await sleep(200);
    await server.close();
    server = await start();
    ana = await enter(server.port, 'Ana', true);
    bo = await enter(server.port, 'Bo');
    await check('after the restart');
  });
});
