/**
 * Load: ten players in three worlds, for a while. `npm run soak`.
 * SOAK_SECONDS, SOAK_BOTS, SOAK_WORLDS and SOAK_PREFILL (blocks already built in each world) change it.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { B, type Vec3 } from '@speech-craft/shared';
import { Bot } from './bot';
import { random } from './random';
import type { PulseReport } from '../../server/src/pulse';

export interface SoakOptions { bots?: number; worlds?: number; seconds?: number; prefill?: number }
export interface SoakReport extends PulseReport {
  bots: number; worlds: number; seconds: number; prefill: number;
  peakMemoryMB: number;
  /** What the server sent to all players together. */
  messagesPerSecond: number;
  /** Connections that ended though nobody left. */
  dropped: number;
}

/**
 * Set from runs on a Windows PC with other work going on (issue 78 has the numbers): p99 lateness 14 to 18 ms, most of it
 * Windows' timer, and up to 49 ms beside other tests; saves held the game up for at most 7 ms, however large the
 * world; 116 to 150 MB (250 MB with 100 000 blocks built in each world). The beat is 67 ms.
 */
export const LIMITS = { beatLateP99Ms: 40, saveHeldWorstMs: 40, peakMemoryMB: 300, dropped: 0 };

export function failures(r: SoakReport, limits = LIMITS): string[] {
  const over = (name: string, got: number, most: number) => (got > most ? [`${name} is ${got}, over ${most}`] : []);
  return [
    ...over('beat lateness (99th percentile, ms)', r.beatLateMs.p99, limits.beatLateP99Ms),
    ...over('the longest a save held up the game (ms)', r.saveHeldMs.worst, limits.saveHeldWorstMs),
    ...over('peak memory (MB)', r.peakMemoryMB, limits.peakMemoryMB),
    ...over('dropped connections', r.dropped, limits.dropped),
    ...(r.beatLateMs.count ? [] : ['the beat was not measured']),
    ...(r.saveMs.count ? [] : ['no save was measured']),
  ];
}

export async function soak({ bots: count = 10, worlds: worldCount = 3, seconds = 120, prefill = 20_000 }: SoakOptions = {}): Promise<SoakReport> {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-soak-'));
  // Built as the real server is, so that the memory is what the real one would use.
  const program = join(dir, 'soak-server.cjs');
  await build({ entryPoints: [fileURLToPath(new URL('./soak-server.ts', import.meta.url))], bundle: true, platform: 'node', target: 'node22', format: 'cjs', outfile: program, logLevel: 'warning' });
  const child = spawn(process.execPath, [program, join(dir, 'data'), String(worldCount), String(prefill)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], env: { ...process.env, AGENT: 'stub' } });
  const heard = <T>(type: string) => new Promise<T>((resolve, reject) => {
    const ended = (code: number | null) => reject(new Error(`the server stopped (${code})`));
    const hear = (msg: any) => { if (msg.type === type) { child.off('message', hear); child.off('exit', ended); resolve(msg); } };
    child.on('message', hear);
    child.on('exit', ended);
  });
  const bots: Bot[] = [];
  try {
    const { port, worlds } = await heard<{ port: number; worlds: string[] }>('ready');
    for (let i = 0; i < count; i++) bots.push(await Bot.join(port, { name: `Soak ${i}`, world: worlds[i % worlds.length], keep: false, timeout: 60_000 }));
    const before = bots.map((b) => b.received);
    child.send('measure');
    const started = Date.now();
    const until = started + seconds * 1000;
    await Promise.all(bots.map(async (bot, i) => {
      const next = random(500 + i);
      const home = bot.welcome.spawn;
      let at: Vec3 = [...home];
      let heading = next() * Math.PI * 2;
      for (let step = 1; Date.now() < until && !bot.closed; step++) {
        // Walks as the game does, about fifteen reports a second, and stays within 30 blocks.
        if (Math.hypot(at[0] - home[0], at[2] - home[2]) > 30) heading = Math.atan2(home[2] - at[2], home[0] - at[0]);
        else heading += (next() - 0.5) * 0.3;
        at = [at[0] + Math.cos(heading) * 0.3, at[1], at[2] + Math.sin(heading) * 0.3];
        bot.moveTo(at, heading);
        // Three changes a second each.
        if (step % 5 === 0) bot.edit(Math.floor(at[0]) + 2, Math.floor(at[1] + next() * 4), Math.floor(at[2]) + 2, next() < 0.3 ? B.air : B.brick);
        if (step % 200 === 0) bot.chat('still here');
        // Now and then somebody asks Pip for a house.
        if (step % 450 === 100 + i * 20) bot.send({ type: 'agent_request', text: 'build me a house here', view: { pos: bot.pos, yaw: 0, pitch: -0.2 } });
        await new Promise((r) => setTimeout(r, 66));
      }
    }));
    const took = (Date.now() - started) / 1000;
    const received = bots.reduce((n, b, i) => n + b.received - before[i], 0);
    const dropped = bots.filter((b) => b.closed).length;
    child.send('report');
    const { beatLateMs, beatWorkMs, saveHeldMs, saveMs, peakMemoryMB } = await heard<SoakReport>('report');
    return { bots: count, worlds: worldCount, seconds, prefill, beatLateMs, beatWorkMs, saveHeldMs, saveMs, peakMemoryMB, messagesPerSecond: Math.round(received / took), dropped };
  } finally {
    for (const bot of bots) bot.ws.terminate();
    if (child.exitCode === null) {
      const gone = new Promise((resolve) => child.once('exit', resolve));
      child.kill();
      await gone;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = (name: string) => (process.env[name] ? Number(process.env[name]) : undefined);
  soak({ bots: from('SOAK_BOTS'), worlds: from('SOAK_WORLDS'), seconds: from('SOAK_SECONDS'), prefill: from('SOAK_PREFILL') }).then((report) => {
    console.log(JSON.stringify(report, null, 2));
    const failed = failures(report);
    for (const line of failed) console.error(`soak: FAILED: ${line}`);
    if (!failed.length) console.log('soak: passed');
    process.exit(failed.length ? 1 : 0);
  }, (err) => { console.error(err); process.exit(1); });
}
