// Puts what voice needs into desktop/voice, which goes into the installer: whisper.cpp's program, one speech model,
// the Visual C++ files the program needs, and the licences. Run by `npm run dist:win` and `npm run voice`, never by the game.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cache = join(root, '.voice-cache');
const out = join(root, 'desktop', 'voice');

const PROGRAM = {
  file: 'whisper-bin-x64-v1.9.2.zip',
  url: 'https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip',
  sha256: '49dcc16de826f20bd53d44f947a1ae49dfa81f86cad67a64d80820cb192d674a',
};
const MODEL = {
  file: 'ggml-base.en-q5_1.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.en-q5_1.bin',
  sha256: '4baf70dd0d7c4247ba2b81fafd9c01005ac77c2f9ef064e00dcf195d0e2fdd2f',
};
// One ggml-cpu file for each kind of processor, down to plain x64: the program picks at start.
const CPUS = ['x64', 'sse42', 'sandybridge', 'haswell', 'skylakex', 'cannonlake', 'cascadelake', 'icelake', 'alderlake'];
const UNPACK = ['whisper-cli.exe', 'whisper.dll', 'ggml.dll', 'ggml-base.dll', ...CPUS.map((c) => `ggml-cpu-${c}.dll`)];
const RUNTIME = { CRT: ['msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll'], OpenMP: ['vcomp140.dll'] };

async function sha256(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

async function fetched({ file, url, sha256: expected }) {
  const path = join(cache, file);
  const got = existsSync(path) ? path : `${path}.part`;
  if (got !== path) {
    console.log(`Fetching ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} from ${url}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(got));
  }
  const actual = await sha256(got);
  if (actual !== expected) {
    await rm(got, { force: true });
    throw new Error(`Wrong SHA-256 for ${file}: expected ${expected}, got ${actual}. The file was deleted.`);
  }
  if (got !== path) await rename(got, path);
  return path;
}

/** The files Microsoft lets programs bring along, from the newest Visual Studio or Build Tools on this computer. */
async function runtimeFiles() {
  const list = async (dir) => (await readdir(dir).catch(() => [])).map((name) => [name, join(dir, name)]);
  const found = [];
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
    for (const [, year] of await list(join(base, 'Microsoft Visual Studio'))) {
      for (const [, edition] of await list(year)) {
        for (const [version, dir] of await list(join(edition, 'VC', 'Redist', 'MSVC'))) {
          const kinds = await list(join(dir, 'x64'));
          const files = Object.entries(RUNTIME).flatMap(([kind, names]) => {
            const folder = kinds.find(([name]) => new RegExp(`^Microsoft\\.VC\\d+\\.${kind}$`).test(name))?.[1];
            return folder ? names.map((name) => join(folder, name)).filter(existsSync) : [];
          });
          if (files.length === Object.values(RUNTIME).flat().length) found.push({ version, files });
        }
      }
    }
  }
  found.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  if (!found.length) throw new Error('The Visual C++ redistributable files are missing. Install Visual Studio or its Build Tools with "Desktop development with C++".');
  return found[0];
}

if (process.platform !== 'win32') throw new Error('Voice files are fetched for Windows only.');
await mkdir(cache, { recursive: true });
const zip = await fetched(PROGRAM);
const model = await fetched(MODEL);
const runtime = await runtimeFiles();

const unpacked = await mkdtemp(join(cache, 'unpack-'));
try {
  // Windows' own tar reads zip files; the one that comes with Git doesn't.
  execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', zip, '-C', unpacked, ...UNPACK.map((f) => `Release/${f}`)]);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const f of UNPACK) await copyFile(join(unpacked, 'Release', f), join(out, f));
  for (const f of runtime.files) await copyFile(f, join(out, f.split(/[\\/]/).pop()));
  await copyFile(model, join(out, MODEL.file));
  await copyFile(join(root, 'THIRD_PARTY'), join(out, 'THIRD_PARTY.txt'));
} finally {
  await rm(unpacked, { recursive: true, force: true });
}
console.log(`Voice files are in ${out} (Visual C++ ${runtime.version}).`);
