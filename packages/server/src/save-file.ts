/**
 * Writing a world to its file in pieces, so that nobody is held up: some milliseconds of work, then the game has its
 * turn, and the disk is never waited for. The whole text is never in memory at once.
 */
import { closeSync, copyFileSync, fsyncSync, linkSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile, link, mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';

/** How long the game may be held up at a time; a beat is 67 ms. Tests make it nothing: then every piece waits. */
export const SLICE = { ms: 4 };
/** This many letters go to the disk at a time. */
const BLOCK = 128 * 1024;
/** This many small things (a cell, a mark) are turned into text at a time. */
const RUN = 1000;

export interface SaveTimes {
  /** The longest the game was held up. */
  heldMs: number;
  /** From the start until the file was in its place. */
  tookMs: number;
}

/** A list that is made part by part, only as it is written. */
export class Parts { constructor(readonly parts: () => Iterable<readonly unknown[]>) {} }
/** Something that was turned into text already. */
export class Text { constructor(readonly text: string) {} }

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The insides of a list as text. */
const inside = (list: readonly unknown[]) => JSON.stringify(list).slice(1, -1);

export function* runs<T>(list: Iterable<T>, size = RUN): Generator<T[]> {
  let run: T[] = [];
  for (const item of list) if (run.push(item) >= size) { yield run; run = []; }
  if (run.length) yield run;
}

/** What `JSON.stringify` says of plain data, in pieces. */
export function* jsonPieces(value: unknown): Generator<string> {
  if (value instanceof Text) yield value.text;
  else if (value instanceof Parts) {
    let first = true;
    yield '[';
    for (const part of value.parts()) {
      if (!part.length) continue;
      yield first ? inside(part) : `,${inside(part)}`;
      first = false;
    }
    yield ']';
  } else if (Array.isArray(value)) {
    if (!isPlain(value[0])) { yield* jsonPieces(new Parts(() => runs(value))); return; }
    yield '[';
    for (let i = 0; i < value.length; i++) {
      if (i) yield ',';
      yield* jsonPieces(value[i] ?? null);
    }
    yield ']';
  } else if (isPlain(value)) {
    let before = '{';
    for (const [key, part] of Object.entries(value)) {
      if (part === undefined) continue;
      yield `${before}${JSON.stringify(key)}:`;
      yield* jsonPieces(part);
      before = ',';
    }
    yield before === '{' ? '{}' : '}';
  } else yield JSON.stringify(value) ?? 'null';
}

/** Blocks of text for the disk. An empty one says only that the game should have its turn. */
function* blocks(pieces: Iterable<string>, tired: () => boolean): Generator<string> {
  let text = '';
  for (const piece of pieces) {
    text += piece;
    if (text.length >= BLOCK) { yield text; text = ''; } else if (tired()) yield '';
  }
  yield text;
}

const paths = (dir: string) => {
  const file = join(dir, 'world.json');
  return { file, half: `${file}.tmp`, older: `${file}.bak`, olderHalf: `${file}.bak.tmp` };
};
const gone = (err: unknown) => (err as NodeJS.ErrnoException).code === 'ENOENT';
// The new save matters more than the older copy.
const noCopy = (file: string, err: unknown) => { if (!gone(err)) console.error(`could not keep a copy of ${file}:`, (err as Error).message); };

// The save before this one is kept as `.bak`, to go back to if a disk or a crash spoils the new one. It is the same file
// under a second name, where the disk can do that, and is put in place whole: a backup may be reading it.

/** Writes the world without letting anything else happen. */
export function writeAtOnce(dir: string, pieces: Iterable<string>): void {
  const { file, half, older, olderHalf } = paths(dir);
  mkdirSync(dir, { recursive: true });
  const to = openSync(half, 'w');
  try {
    for (const text of blocks(pieces, () => false)) writeFileSync(to, text);
    fsyncSync(to);
  } finally { closeSync(to); }
  try {
    rmSync(olderHalf, { force: true });
    try { linkSync(file, olderHalf); } catch (err) { if (gone(err)) throw err; copyFileSync(file, olderHalf); }
    renameSync(olderHalf, older);
  } catch (err) { noCopy(file, err); }
  renameSync(half, file);
}

/** Writes the world while the game goes on. `pieces` must not change meanwhile. Returns the longest the game was held up. */
export async function writeAside(dir: string, pieces: Iterable<string>): Promise<number> {
  const { file, half, older, olderHalf } = paths(dir);
  await mkdir(dir, { recursive: true });
  const to = await open(half, 'w');
  let held = 0;
  try {
    let since = performance.now();
    for (const text of blocks(pieces, () => performance.now() - since >= SLICE.ms)) {
      const written = text ? to.writeFile(text) : new Promise<void>((resolve) => { setImmediate(resolve); });
      held = Math.max(held, performance.now() - since);
      await written;
      since = performance.now();
    }
    await to.sync();
  } finally { await to.close(); }
  try {
    await rm(olderHalf, { force: true });
    try { await link(file, olderHalf); } catch (err) { if (gone(err)) throw err; await copyFile(file, olderHalf); }
    await rename(olderHalf, older);
  } catch (err) { noCopy(file, err); }
  await rename(half, file);
  return held;
}
