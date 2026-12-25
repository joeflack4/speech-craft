/** Local speech-to-text with whisper.cpp: the copy that comes with the installed app, or one set up on this computer. */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { availableParallelism, constants, homedir, setPriority, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { peak, soundOf, wavOf } from './wav';

const run = promisify(execFile);

const first = (paths: (string | undefined)[]) => paths.find((p): p is string => !!p && existsSync(p));

/** What `scripts/fetch-voice.mjs` puts into a folder. */
const FETCHED = 'ggml-base.en-q5_1.bin';
const PROGRAMS = ['whisper-cli.exe', 'main.exe'];
const MODELS = ['ggml-base.en.bin', 'ggml-small.en.bin'];

/**
 * In this order: what the variables name, what the installed app brought (SPEECH_CRAFT_VOICE_DIR),
 * what is installed here, and what `npm run voice` fetched.
 */
export function sttConfig(env: NodeJS.ProcessEnv = process.env): { bin: string; model: string; ffmpeg: string } | null {
  const home = homedir();
  const brought = env.SPEECH_CRAFT_VOICE_DIR;
  const fetched = env.SPEECH_CRAFT_VOICE_SPARE || resolve('desktop', 'voice');
  const bin = env.WHISPER_CPP_BIN || first([
    brought && join(brought, PROGRAMS[0]!),
    ...PROGRAMS.map((f) => join(home, 'tools', 'whisper.cpp', 'Release', f)),
    join(fetched, PROGRAMS[0]!),
  ]);
  const model = env.WHISPER_MODEL || first([
    brought && join(brought, FETCHED),
    ...[join(home, '.cache', 'whisper.cpp'), join(home, 'tools', 'whisper.cpp', 'models'), join(home, 'tools', 'whisper.cpp')]
      .flatMap((dir) => MODELS.map((f) => join(dir, f))),
    join(fetched, FETCHED),
  ]);
  if (!bin || !model || !existsSync(bin) || !existsSync(model)) return null;
  return { bin, model, ffmpeg: env.FFMPEG_BIN || 'ffmpeg' };
}

const PREFIX = 'speechcraft-stt-';

/** Recordings that ffmpeg was working on when a game was stopped. Newer ones may be another copy's. */
export async function sweepRecordings(dir = tmpdir(), olderThan = 10 * 60_000): Promise<void> {
  for (const name of await readdir(dir).catch(() => [])) {
    if (!name.startsWith(PREFIX)) continue;
    const path = join(dir, name);
    const age = await stat(path).then((s) => Date.now() - s.mtimeMs, () => 0);
    if (age > olderThan) await rm(path, { recursive: true, force: true }).catch(() => {});
  }
}

const THREADS = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
/** The game's own words, so that whisper expects them. */
const PROMPT = 'Pip, build me a house, a tower, an igloo, a pyramid, a waterfall, a rainbow, a bridge, a fountain, a lighthouse, a treehouse, a fluffkin.';
/** Whisper listens to 30 seconds at a time. Half of that is twice as quick, and as good for anything this short. */
const SHORT = 14 * 32000;
const turns = new Map<string, Promise<unknown>>();

/** One recording at a time for each player. */
export function transcribe(audio: Buffer, cfg: NonNullable<ReturnType<typeof sttConfig>>, player = ''): Promise<string> {
  const turn = (turns.get(player) ?? Promise.resolve()).then(() => listen(audio, cfg), () => listen(audio, cfg));
  turns.set(player, turn);
  const done = () => { if (turns.get(player) === turn) turns.delete(player); };
  void turn.then(done, done);
  return turn;
}

async function listen(audio: Buffer, cfg: NonNullable<ReturnType<typeof sttConfig>>): Promise<string> {
  // A page that couldn't make a WAV itself sends what it recorded.
  const sound = soundOf(audio) ?? await converted(audio, cfg.ffmpeg);
  // Silence makes whisper invent words.
  if (peak(sound) < 200) return '';
  // No paths in the command line: the program can't read a folder named in letters outside Windows' old code page,
  // as a user name may be. It starts where the model is, and gets the recording through its input. With that it only
  // prints the words if it has a name for output files, of which it writes none.
  // No second tries (-nf): on a noisy recording they take many times as long, and did no better here.
  const args = ['-m', basename(cfg.model), '-f', '-', '-of', 'unused', '-l', 'en', '-nt', '-np', '-nf', '-t', String(THREADS), '--prompt', PROMPT, ...(sound.length <= SHORT ? ['-ac', '768'] : [])];
  const running = run(resolve(cfg.bin), args, { cwd: dirname(cfg.model), timeout: 60000, windowsHide: true });
  // Somebody is waiting for it, and its threads wait for each other: on a busy computer, at normal priority,
  // a second's work took half a minute here.
  try { setPriority(running.child.pid!, constants.priority.PRIORITY_ABOVE_NORMAL); } catch { /* Not allowed, or it has ended. */ }
  // If it stops early, the error from the run says why.
  running.child.stdin?.on('error', () => {}).end(wavOf(sound));
  const words = (await running).stdout.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  // Noise can come out as a full stop on its own.
  return /[a-z0-9]/i.test(words) ? words : '';
}

/** With ffmpeg, where there is one. It needs files. */
async function converted(audio: Buffer, ffmpeg: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), PREFIX));
  try {
    const input = join(dir, 'input.bin');
    const wav = join(dir, 'audio.wav');
    await writeFile(input, audio);
    // Only allow reading the local file, whatever the upload claims to be.
    await run(ffmpeg, ['-nostdin', '-y', '-protocol_whitelist', 'file', '-i', input, '-t', '30', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { timeout: 20000, windowsHide: true });
    const sound = soundOf(await readFile(wav));
    if (!sound) throw new Error('ffmpeg made no sound file');
    return sound;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
