/** The game's own server for filming, with its clock in the film's hands (clock.cjs) and a way in for the director. */
import { startServer } from '../../packages/server/src/server';
import { registerSystem } from '../../packages/server/src/hooks';
import { dice, spawnCreature } from '../../packages/server/src/features/creatures';
import { startRaid, stopRaid, repair } from '../../packages/server/src/features/raid';
import { bagOf, sendBag, addItem } from '../../packages/server/src/inventory';
import type { Game } from '../../packages/server/src/game';
import * as shared from '@speech-craft/shared';

const film = (globalThis as any).film;
let game: Game;
registerSystem({ id: 'film', start(g) { game = g; } });
let sync = 0;
const api = { dice, spawnCreature, startRaid, stopRaid, repair, bagOf, sendBag, addItem, shared, keep: {} as Record<string, any> };
const run = (code: string) => new Function('game', 'api', `with(api){${code}}`)(game, api);

startServer({ port: Number(process.env.PORT), host: '127.0.0.1', dataDir: process.env.DATA_DIR, clientDir: process.env.CLIENT_DIR, seed: Number(process.env.WORLD_SEED || 1337), friendsHost: '127.0.0.1' })
  .then(() => process.send!({ ready: true }));

process.on('message', async ({ id, op, arg }: { id: number; op: string; arg: any }) => {
  let result: unknown;
  let error: string | undefined;
  try {
    if (op === 'hold') film.hold();
    // Every message sent so far is on its way before this one, so the page knows when it has them all.
    else if (op === 'advance') { await film.advance(arg.ms); game.tell('film:sync', ++sync); result = sync; }
    else if (op === 'run') { result = await run(arg); game?.tell('film:sync', ++sync); result = { sync, result }; }
  } catch (err) { error = String((err as Error).stack); }
  process.send!({ id, result: result === undefined ? null : JSON.parse(JSON.stringify(result ?? null)), error });
});
process.on('disconnect', () => process.exit(0));
