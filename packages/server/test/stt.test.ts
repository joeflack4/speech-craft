import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { encodeWav } from '../../client/src/wav';
import { sttConfig, sweepRecordings, transcribe } from '../src/stt';
import { peak, soundOf, wavOf } from '../src/wav';

const made: string[] = [];
const folder = async () => { const d = await mkdtemp(join(tmpdir(), 'sc test é-')); made.push(d); return d; };
afterAll(async () => { for (const d of made) await rm(d, { recursive: true, force: true }); });

describe('local speech to text, without the program', () => {
  it("reads the page's WAV and writes its own header", () => {
    const file = Buffer.from(encodeWav([new Float32Array([0, 0.5, -0.5, 2]), new Float32Array([0, 0.5, -0.5, 2])]));
    const sound = soundOf(file)!;
    expect([...new Int16Array(new Uint8Array(sound).buffer)]).toEqual([0, 16384, -16383, 32767]);
    expect(wavOf(sound)).toEqual(file);
    expect(peak(sound)).toBe(32767);
  });
  it('takes nothing else for a WAV', () => {
    const file = wavOf(Buffer.alloc(8));
    const stereo = Buffer.from(file);
    stereo.writeUInt16LE(2, 22);
    for (const bad of [Buffer.from('webm'), stereo, file.subarray(0, 30), Buffer.from('RIFF0000WAVEdata\x04\0\0\0abcd', 'latin1')]) expect(soundOf(bad)).toBeNull();
    expect(soundOf(wavOf(Buffer.alloc(40 * 32000)))!.length).toBe(30 * 32000);
  });
  it('gives no words for silence, without starting anything', async () => {
    expect(await transcribe(wavOf(Buffer.alloc(32000)), { bin: 'none', model: 'none', ffmpeg: 'none' })).toBe('');
  });
  it('goes on to the next recording after one that failed', async () => {
    const loud = wavOf(Buffer.alloc(3200, 0x40));
    const cfg = { bin: join(tmpdir(), 'no-such-program'), model: 'none', ffmpeg: 'none' };
    const both = await Promise.allSettled([transcribe(loud, cfg, 'kid'), transcribe(loud, cfg, 'kid')]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });
  it('uses what the installed app brought', async () => {
    const dir = await folder();
    for (const f of ['whisper-cli.exe', 'ggml-base.en-q5_1.bin']) await writeFile(join(dir, f), '');
    const cfg = sttConfig({ SPEECH_CRAFT_VOICE_DIR: dir });
    expect(cfg).toMatchObject({ bin: join(dir, 'whisper-cli.exe'), model: join(dir, 'ggml-base.en-q5_1.bin') });
    expect(sttConfig({ SPEECH_CRAFT_VOICE_DIR: dir, WHISPER_MODEL: join(dir, 'none') })).toBeNull();
  });
  it('clears away old recordings only', async () => {
    const dir = await folder();
    for (const name of ['speechcraft-stt-old', 'speechcraft-stt-new', 'other-old']) await mkdir(join(dir, name));
    const before = new Date(Date.now() - 3_600_000);
    for (const name of ['speechcraft-stt-old', 'other-old']) await utimes(join(dir, name), before, before);
    await sweepRecordings(dir);
    expect(['speechcraft-stt-old', 'speechcraft-stt-new', 'other-old'].map((n) => existsSync(join(dir, n)))).toEqual([false, true, true]);
  });
});
