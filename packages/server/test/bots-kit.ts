/** A server with a data folder of its own, and a place to build beside the spawn. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Vec3 } from '@speech-craft/shared';
import { Bot, type BotOptions } from '../../bot/src/bot';
import { startServer, type ServerOptions } from '../src/server';

export const ends: (() => unknown)[] = [];
export async function cleanUp(): Promise<void> { for (const end of ends.splice(0).reverse()) await end(); }

export async function start(options: ServerOptions = {}) {
  const dataDir = options.dataDir ?? mkdtempSync(join(tmpdir(), 'speechcraft-bots-'));
  const server = await startServer({ port: 0, host: '127.0.0.1', dataDir, ...options });
  ends.push(() => rmSync(dataDir, { recursive: true, force: true }), () => server.close());
  return { server, dataDir, port: server.port };
}

export async function join_(where: number | string, options: BotOptions = {}): Promise<Bot> {
  const bot = await Bot.join(where, options);
  ends.push(() => bot.ws.terminate());
  return bot;
}

/** Whole numbers, so many blocks from where everyone starts. */
export const beside = (bot: Bot, dx: number, dy: number, dz: number): Vec3 => {
  const [x, y, z] = bot.welcome.spawn.map(Math.floor);
  return [x + dx, y + dy, z + dz];
};
