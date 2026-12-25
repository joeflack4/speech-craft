/** Slow and broken networks. */
import { afterEach, describe, expect, it } from 'vitest';
import { B } from '@speech-craft/shared';
import { differences, settle } from '../../bot/src/bot';
import { startProxy } from '../../bot/src/proxy';
import { random, scribble } from '../../bot/src/random';
import { beside, cleanUp, ends, join_, start } from './bots-kit';

afterEach(cleanUp);

async function through(port: number, options?: Parameters<typeof startProxy>[1]) {
  const proxy = await startProxy(port, options);
  ends.push(() => proxy.close());
  return proxy;
}

describe('a bad network', () => {
  it('with delay and jitter still ends with one world', async () => {
    const { port } = await start();
    const slow = await through(port, { delayMs: 80, jitterMs: 60 });
    const ana = await join_(slow.port, { name: 'Ana', optimistic: true });
    const bo = await join_(port, { name: 'Bo', optimistic: true });
    const corner = beside(ana, -2, 1, -2);
    await Promise.all([ana, bo].map(async (bot, i) => {
      const next = random(i + 1);
      for (let n = 0; n < 60; n++) {
        scribble(bot, next, corner, [4, 3, 4], [B.air, B.stone, B.brick]);
        await new Promise((r) => setTimeout(r, 15));
      }
    }));
    await settle([ana, bo], 500);
    expect(differences(ana, bo)).toEqual([]);
  });

  it('cut in the middle of building leaves everyone with what arrived', async () => {
    const { port } = await start();
    const proxy = await through(port, { delayMs: 40 });
    const ana = await join_(proxy.port, { name: 'Ana' });
    const bo = await join_(port, { name: 'Bo' });
    for (let n = 0; n < 30; n++) {
      ana.place(...beside(ana, 2 + (n % 5), 2 + Math.floor(n / 5), 0), B.brick);
      if (n === 20) proxy.links[0].cut();
      await new Promise((r) => setTimeout(r, 10));
    }
    // The server keeps Ana's place for a while (issue 73), so nobody is told that she left.
    await settle([bo]);
    const back = await ana.comeBack(port);
    ends.push(() => back.ws.terminate());
    expect(back.changed.size).toBeGreaterThan(0);
    expect(back.changed.size).toBeLessThan(30);
    expect(differences(back, bo)).toEqual([]);
  });

  it('for one slow reader does not hold up the others', async () => {
    const { port } = await start();
    const proxy = await through(port);
    const slow = await join_(proxy.port, { name: 'Slow' });
    const bo = await join_(port, { name: 'Bo' });
    const cy = await join_(port, { name: 'Cy' });
    proxy.links[0].stall();
    const next = random(7);
    for (let n = 0; n < 30; n++) scribble(bo, next, beside(bo, 2, 1, 2), [3, 3, 3], [B.air, B.stone]);
    bo.chat('still quick');
    await cy.next('chat', (m) => m.text === 'still quick', 2000);
    await settle([bo, cy]);
    expect(slow.changed.size).toBe(0);
    proxy.links[0].resume();
    await settle([slow, bo, cy]);
    expect(differences(slow, bo)).toEqual([]);
  });

  it('with two windows on one session keeps one player, the newer one', async () => {
    const { port } = await start();
    const first = await join_(port, { name: 'Ana' });
    const second = await join_(port, { name: 'Ana', session: first.session });
    await first.next('error', (m) => /somewhere else/.test(m.message));
    const late = await join_(port, { name: 'Late' });
    expect([...late.players.values()].map((p) => p.name)).toEqual(['Ana']);
    expect(second.closed).toBe(false);
  });
});

describe('coming back after a cut', () => {
  it('within 30 s is the same player, and the others see nothing', async () => {
    const { port } = await start();
    const ana = await join_(port, { name: 'Ana' });
    const bo = await join_(port, { name: 'Bo' });
    ana.ws.terminate();
    const back = await ana.comeBack(port);
    ends.push(() => back.ws.terminate());
    expect(back.id).toBe(ana.id);
    expect(back.welcome.resumed).toBe(true);
    await settle([back, bo]);
    expect(bo.messages.filter((m) => m.type === 'player_leave')).toEqual([]);
  });

  // The wait is 30 s (`RESUME_MS`); this server is told a short one.
  it('after the wait is over is a new player, and the others saw the old one leave', async () => {
    const { port } = await start({ resumeMs: 300 });
    const ana = await join_(port, { name: 'Ana' });
    const bo = await join_(port, { name: 'Bo' });
    ana.ws.terminate();
    await bo.next('player_leave', (m) => m.id === ana.id);
    const back = await ana.comeBack(port);
    ends.push(() => back.ws.terminate());
    expect(back.id).not.toBe(ana.id);
    expect(back.welcome.resumed).toBeFalsy();
  });
});
