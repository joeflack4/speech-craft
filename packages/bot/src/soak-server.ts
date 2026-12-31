/**
 * The server for a load test, in a process of its own, so that its memory and its beat are measured apart from the bots'.
 * The figures are the server's own (packages/server/src/pulse.ts), which the owner can see too.
 */
import { B } from '@speech-craft/shared';
import { startServer } from '../../server/src/server';
import { Worlds } from '../../server/src/worlds';

let peak = 0;

const sample = () => { peak = Math.max(peak, process.memoryUsage().rss); };

async function main(): Promise<void> {
  const [dataDir, worldCount, prefill] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
  // Worlds that have been played in for a while: saving one costs more than saving a new one.
  const worlds = new Worlds(dataDir, 1337);
  const ids = ['main'];
  while (ids.length < worldCount) ids.push(worlds.create(`Soak ${ids.length}`).id);
  for (const id of ids) {
    const state = worlds.open(id);
    for (let i = 0; i < prefill; i++) state.set(200 + (i % 100), 40 + Math.floor(i / 10_000), 200 + (Math.floor(i / 100) % 100), i % 2 ? B.stone : B.planks);
    state.drainEdits();
    worlds.save(id, state);
  }
  const server = await startServer({ port: 0, host: '127.0.0.1', dataDir });
  setInterval(sample, 500);
  process.on('message', (msg) => {
    if (msg === 'measure') { server.pulse.clear(); peak = 0; sample(); }
    if (msg === 'report') {
      // A last save, so that a short run has a save time too.
      void server.saveAll().then(() => {
        sample();
        process.send!({ type: 'report', ...server.pulse.report(), peakMemoryMB: Math.round(peak / 2 ** 20), worlds: ids });
      });
    }
    if (msg === 'stop') void server.close().then(() => process.exit(0));
  });
  process.on('disconnect', () => process.exit(0));
  process.send!({ type: 'ready', port: server.port, worlds: ids });
}

main().catch((err) => { console.error(err); process.exit(1); });
