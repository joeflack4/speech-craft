/**
 * The server for a load test, in a process of its own, so that its memory and its beat are measured apart from the bots'.
 * It watches from outside: the game's timer and the saving are wrapped, and nothing in the server is changed.
 */
import { performance } from 'node:perf_hooks';
import { B } from '@speech-craft/shared';
import { TICK } from '../../server/src/game';
import { startServer } from '../../server/src/server';
import { Worlds } from '../../server/src/worlds';

const every = TICK * 1000;
const late: number[] = [];
const work: number[] = [];
const saves: number[] = [];
let measuring = false;
let peak = 0;

const realInterval = globalThis.setInterval;
globalThis.setInterval = ((run: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => {
  if (ms !== every) return realInterval(run, ms, ...args);
  let last = performance.now();
  return realInterval(() => {
    const at = performance.now();
    if (measuring) late.push(Math.max(0, at - last - every));
    last = at;
    run(...args);
    if (measuring) work.push(performance.now() - at);
  }, ms);
}) as typeof setInterval;

const realSave = Worlds.prototype.save;
Worlds.prototype.save = function (this: Worlds, ...args: Parameters<Worlds['save']>) {
  const at = performance.now();
  realSave.apply(this, args);
  if (measuring) saves.push(performance.now() - at);
};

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
  realInterval(sample, 500);
  const spread = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (p: number) => Math.round((sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0) * 10) / 10;
    return { count: sorted.length, usual: at(0.5), p99: at(0.99), worst: at(1) };
  };
  process.on('message', (msg) => {
    if (msg === 'measure') { measuring = true; peak = 0; sample(); }
    if (msg === 'report') {
      // A last save, so that a short run has a save time too.
      server.saveAll();
      sample();
      process.send!({ type: 'report', beatLateMs: spread(late), beatWorkMs: spread(work), saveMs: spread(saves), peakMemoryMB: Math.round(peak / 2 ** 20), worlds: ids });
    }
    if (msg === 'stop') void server.close().then(() => process.exit(0));
  });
  process.on('disconnect', () => process.exit(0));
  process.send!({ type: 'ready', port: server.port, worlds: ids });
}

main().catch((err) => { console.error(err); process.exit(1); });
