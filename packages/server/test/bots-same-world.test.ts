/** Several players change the world at once. Everyone, late comers too, must end up with the server's world. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { B, World } from '@speech-craft/shared';
import { differences, settle, type Bot } from '../../bot/src/bot';
import { random, scribble } from '../../bot/src/random';
import { beside, cleanUp, join_, start } from './bots-kit';

afterEach(cleanUp);

const BLOCKS = [B.air, B.air, B.stone, B.brick, B.planks, B.glass, B.sand, B.water];

/** Where the server's own save disagrees with a player's copy. */
function againstSave(dataDir: string, bot: Bot): string[] {
  const saved = JSON.parse(readFileSync(join(dataDir, 'world.json'), 'utf8'));
  const world = new World(saved.seed, saved.generator);
  world.apply(saved.edits);
  for (const [x, y, z, b] of saved.flow ?? []) world.setFlow(x, y, z, b);
  expect(saved.edits.length).toBeGreaterThan(100);
  const cells = new Set([...bot.changed, ...[...saved.edits, ...(saved.flow ?? [])].map(([x, y, z]: number[]) => `${x},${y},${z}`)]);
  return [...cells].filter((at) => {
    const [x, y, z] = at.split(',').map(Number);
    return world.getBlock(x, y, z) !== bot.world.getBlock(x, y, z);
  });
}

describe('the same world for everyone', () => {
  // Optimistic bots show their own edits at once, as a browser does, so a refusal has to reach them.
  for (const optimistic of [false, true]) {
    it(`after hundreds of changes at once${optimistic ? ', shown before the server answers' : ''}`, async () => {
      const { server, port, dataDir } = await start();
      const bots: Bot[] = [];
      for (let i = 0; i < 5; i++) bots.push(await join_(port, { name: `Bot ${i}`, optimistic }));
      const corner = beside(bots[0], -3, 1, -3);
      let byPip = 0;
      bots[1].onMessage = (m) => { if (m.type === 'edits' && m.source === 'agent') byPip += m.edits.length; };
      let asked = 0;
      await Promise.all(bots.map(async (bot, i) => {
        const next = random(1000 + i);
        for (let n = 0; n < 150; n++) {
          // Close together, so that they fight over the same cells.
          scribble(bot, next, corner, [6, 5, 6], BLOCKS);
          asked++;
          // Pip builds and takes it back in the middle of it all.
          if (i === 0 && (n === 40 || n === 90)) bot.send({ type: 'agent_request', text: n === 40 ? 'build me a house here' : 'undo', view: { pos: bot.pos, yaw: 0, pitch: -0.2 } });
          await new Promise((r) => setTimeout(r, 15));
        }
      }));
      await Promise.all([bots[0].next('agent_event', (m) => m.stage === 'result'), bots[0].next('agent_event', (m) => m.stage === 'result')]);
      // Water that was let loose takes a while to stop moving.
      await settle(bots, 1500);
      expect(asked).toBe(750);
      expect(byPip).toBeGreaterThan(0);
      expect(bots[0].changed.size).toBeGreaterThan(100);

      const late = await join_(port, { name: 'Late' });
      for (const bot of bots) expect(differences(bot, late), bot.name).toEqual([]);
      for (const bot of [...bots, late]) await bot.leave();
      await server.close();
      expect(againstSave(dataDir, late)).toEqual([]);
    }, 60_000);
  }
});
