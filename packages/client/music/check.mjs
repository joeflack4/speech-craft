// Measures the rendered tracks, for when nobody can listen: length, level, clicks, silence, and harsh note clashes.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RATE, Song } from './synth.mjs';
import { TRACKS } from './tracks.mjs';

const dir = fileURLToPath(new URL('../public/music/', import.meta.url));
const db = (x) => (20 * Math.log10(Math.max(x, 1e-7))).toFixed(1);
let bad = 0;
for (const [id, t] of Object.entries(TRACKS)) {
  const { stdout } = spawnSync(process.env.FFMPEG_BIN ?? 'ffmpeg', ['-v', 'error', '-i', `${dir}${id}.ogg`, '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-'], { maxBuffer: 5e8 });
  const x = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
  const frames = x.length / 2, edge = Math.round(RATE * 0.005);
  let peak = 0, quiet = 0, longest = 0, clicks = 0, start = 0, end = 0;
  const jumps = [];
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
    if (i < edge * 2) start = Math.max(start, a);
    if (i >= x.length - edge * 2) end = Math.max(end, a);
  }
  for (let b = 0; b + 480 <= frames; b += 480) { // 10 ms blocks
    let sum = 0, bend = 0;
    for (let i = b * 2; i < (b + 480) * 2; i++) { sum += x[i] * x[i]; if (i >= 4) bend = Math.max(bend, Math.abs(x[i] - 2 * x[i - 2] + x[i - 4])); }
    const rms = Math.sqrt(sum / 960);
    quiet = rms < 0.0015 ? quiet + 0.01 : 0; // under about -56 dB
    longest = Math.max(longest, quiet);
    jumps.push(bend);
    if (bend > 0.12) clicks++;
  }
  // A held note a semitone (or that plus octaves) above another held note for a beat or more sounds sour.
  const s = new Song(t), notes = [];
  s.note = (inst, beat, m, beats) => notes.push([inst, beat, m, beats]);
  t.write(s);
  const clashes = [];
  for (const [i1, b1, m1, d1] of notes) for (const [i2, b2, m2, d2] of notes) {
    if (m1 <= m2 || (m1 - m2) % 12 !== 1) continue;
    const both = Math.min(b1 + d1, b2 + d2) - Math.max(b1, b2);
    if (both * s.beatSeconds > 1) clashes.push(`${i1}/${i2}@${Math.max(b1, b2).toFixed(1)}:${m1}-${m2}`);
  }
  const ok = frames / RATE > 90 && peak < 0.9 && start < 0.01 && end < 0.002 && clicks === 0;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${id}: ${(frames / RATE).toFixed(1)} s, peak ${db(peak)} dB, first/last 5 ms ${db(start)}/${db(end)} dB, sharpest bend ${Math.max(...jumps).toFixed(3)}, longest silence ${longest.toFixed(1)} s, clashes ${clashes.length} ${clashes.slice(0, 14).join(' ')}`);
}
process.exitCode = bad ? 1 : 0;
