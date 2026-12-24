// Renders the soundtrack to public/music/*.ogg. Needs ffmpeg with libopus.
//   node packages/client/music/render.mjs            all tracks, in parallel
//   node packages/client/music/render.mjs kite-weather
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { RATE, Song, midi } from './synth.mjs';
import { TRACKS } from './tracks.mjs';

const FFMPEG = process.env.FFMPEG_BIN ?? 'ffmpeg';
const LOUDNESS = -21; // LUFS: every track sits at about the same quiet level
const PEAK = -2.5; // dBTP
const outDir = fileURLToPath(new URL('../public/music/', import.meta.url));

function render(id) {
  const t = TRACKS[id];
  if (!t) throw new Error(`no such track: ${id}`);
  const plan = new Song(t);
  t.write(plan); // once to find the length, once for real
  const seconds = Math.round(plan.lastSound + 6);
  const song = new Song({ ...t, seconds });
  t.write(song);
  const allowed = new Set(t.scale.split(' ').map((n) => midi(`${n}4`) % 12));
  const wrong = [...song.pitches].filter((p) => !allowed.has(p));
  if (wrong.length) throw new Error(`${id}: notes outside the scale: ${wrong}`);
  const [l, r] = song.finish();
  const pcm = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { pcm[i * 2] = l[i]; pcm[i * 2 + 1] = r[i]; }
  const input = Buffer.from(pcm.buffer);
  const from = ['-hide_banner', '-nostats', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', 'pipe:0'];
  const run = (args) => {
    const p = spawnSync(FFMPEG, [...from, ...args], { input, maxBuffer: 1e8 });
    if (p.status !== 0) throw new Error(`ffmpeg: ${p.error ?? p.stderr}`);
    return String(p.stderr);
  };
  const report = run(['-af', 'ebur128=peak=true', '-f', 'null', '-']).split('Summary:').pop();
  const loud = Number(/I:\s+(-?[\d.]+)/.exec(report)[1]), peak = Number(/Peak:\s+(-?[\d.]+)/.exec(report)[1]);
  const gain = Math.min(LOUDNESS - loud, PEAK - peak);
  mkdirSync(outDir, { recursive: true });
  const file = `${outDir}${id}.ogg`;
  run(['-af', `volume=${gain.toFixed(2)}dB`, '-c:a', 'libopus', '-b:a', '40k', '-vbr', 'on', '-map_metadata', '-1', '-metadata', 'artist=Speech Craft contributors', '-metadata', 'license=GPL-3.0-or-later', '-fflags', '+bitexact', '-y', file]);
  console.log(`${id}: ${(l.length / RATE).toFixed(1)} s, ${(loud + gain).toFixed(1)} LUFS, peak ${(peak + gain).toFixed(1)} dBTP, ${Math.round(statSync(file).size / 1024)} KB`);
}

const ids = process.argv.slice(2);
if (ids.length === 1) render(ids[0]);
else {
  const queue = ids.length ? ids : Object.keys(TRACKS);
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const code = await new Promise((done) => spawn(process.execPath, [fileURLToPath(import.meta.url), id], { stdio: 'inherit' }).on('exit', done));
      if (code) process.exitCode = 1;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(5, availableParallelism() - 2)) }, worker));
}
