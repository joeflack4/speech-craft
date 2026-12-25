/** The check that runs against a deployed address, run here against a server of our own. */
import { afterEach, describe, expect, it } from 'vitest';
import { differences } from '../../bot/src/bot';
import { smoke } from '../../bot/src/smoke';
import { cleanUp, join_, start } from './bots-kit';

afterEach(cleanUp);

describe('the smoke test', () => {
  it('builds with two players and leaves the world as it found it', async () => {
    const { server, port } = await start();
    const watcher = await join_(port, { name: 'Watcher' });
    const lines: string[] = [];
    await smoke(port, server.code, (line) => lines.push(line));
    expect(lines).toContain('the world is as it was');
    await watcher.barrier();
    const late = await join_(port, { name: 'Late' });
    expect(watcher.changed.size).toBe(2);
    for (const at of watcher.changed) expect(late.world.getBlock(...(at.split(',').map(Number) as [number, number, number]))).toBe(0);
    expect(differences(watcher, late)).toEqual([]);
  });

  it('fails when the code is wrong, without saying what it was', async () => {
    const { port } = await start();
    await expect(smoke(port, 'AAAA-BBBB-CCCC')).rejects.toThrow(/invite code was not accepted/);
  });
});
