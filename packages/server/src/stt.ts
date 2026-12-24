/** Optional local speech-to-text with whisper.cpp (used when the browser has no speech recognition). */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const first = (paths: (string | undefined)[]) => paths.find((p): p is string => !!p && existsSync(p));

export function sttConfig(env: NodeJS.ProcessEnv = process.env): { bin: string; model: string; ffmpeg: string } | null {
  const home = homedir();
  const bin = env.WHISPER_CPP_BIN || first(['whisper-cli.exe', 'main.exe'].map((f) => join(home, 'tools', 'whisper.cpp', 'Release', f)));
  const model = env.WHISPER_MODEL || first(
    [join(home, '.cache', 'whisper.cpp'), join(home, 'tools', 'whisper.cpp', 'models'), join(home, 'tools', 'whisper.cpp')]
      .flatMap((dir) => ['ggml-base.en.bin', 'ggml-small.en.bin'].map((f) => join(dir, f))),
  );
  if (!bin || !model || !existsSync(bin) || !existsSync(model)) return null;
  return { bin, model, ffmpeg: env.FFMPEG_BIN || 'ffmpeg' };
}

export async function transcribe(audio: Buffer, cfg: NonNullable<ReturnType<typeof sttConfig>>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'speechcraft-stt-'));
  try {
    const input = join(dir, 'input.bin');
    const wav = join(dir, 'audio.wav');
    await writeFile(input, audio);
    // Only allow reading the local file, whatever the upload claims to be.
    await run(cfg.ffmpeg, ['-nostdin', '-y', '-protocol_whitelist', 'file', '-i', input, '-t', '30', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { timeout: 20000 });
    const { stdout } = await run(cfg.bin, ['-m', cfg.model, '-f', wav, '-l', 'en', '-nt', '-np'], { timeout: 60000 });
    return stdout.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
