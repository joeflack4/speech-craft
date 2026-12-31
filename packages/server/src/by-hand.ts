/**
 * The blocks people put down by hand. Nothing Pip does removes one unless that very thing was asked for, and undo and
 * redo leave those placed since. They are noted as they are placed: the world alone can't tell them from restored land.
 */
import {
  B, BLOCKS, CHUNK_SIZE, FACINGS, FACING_DIR, blockName, chunkIndex, closedForm, generateChunk, holdsUp, isSolid, looseTorches, shapeId, type Edit, type GetBlock, type Vec3,
} from '@speech-craft/shared';
import { HeldMap } from './held-map';
import type { Change, WorldObject } from './state';

/** The block, and when it was put there. */
export type Mark = [block: number, when: number];

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

export class Hands {
  private readonly marks: HeldMap<Mark>;
  /** Counts placements, to tell what came after a change. */
  seq: number;

  constructor(saved: readonly [string, number, number][] = [], seq = 0) {
    this.marks = new HeldMap(new Map(saved.map(([at, block, when]) => [at, [block, when]])));
    this.seq = seq;
  }

  /** A change by a player. Opening a door isn't placing it. */
  note(x: number, y: number, z: number, previous: number, block: number): void {
    const at = key(x, y, z);
    if (block === B.air) this.marks.delete(at);
    else if (closedForm(previous) !== closedForm(block)) this.marks.set(at, [block, ++this.seq]);
    else if (this.marks.has(at)) this.marks.set(at, [block, this.marks.get(at)![1]]);
  }

  /** Whether `block`, found there, is one somebody placed. */
  is(x: number, y: number, z: number, block: number): boolean {
    const mark = this.marks.get(key(x, y, z));
    return !!mark && closedForm(mark[0]) === closedForm(block);
  }

  since(x: number, y: number, z: number, block: number, when: number): boolean {
    return this.is(x, y, z, block) && this.marks.get(key(x, y, z))![1] > when;
  }

  /** Forgets a mark, and returns it to be kept for undo. */
  take(x: number, y: number, z: number): [string, Mark] | undefined {
    const at = key(x, y, z);
    const mark = this.marks.get(at);
    if (mark) this.marks.delete(at);
    return mark && [at, mark];
  }

  give(at: string, mark: Mark): void { this.marks.set(at, mark); }
  drop(at: string): void { this.marks.delete(at); }
  /** Marks a block that was carried somewhere. */
  carried([x, y, z, block]: Edit): void { this.marks.set(key(x, y, z), [block, this.seq]); }

  copy(): Hands { return new Hands(this.save(), this.seq); }
  /** The marks as they are now, for a save. They stay so until `release`. */
  hold(): ReadonlyMap<string, Mark> { return this.marks.hold(); }
  release(): void { this.marks.release(); }
  save(): [string, number, number][] { return [...this.marks].map(([at, [block, when]]) => [at, block, when]); }
}

/** For a save from before they were noted: what differs from the land and isn't part of something Pip made. */
export function guessHands(seed: number, gen: number, edits: readonly Edit[], wanted: (x: number, y: number, z: number, b: number) => boolean): Hands {
  const chunks = new Map<string, Uint8Array>();
  const out: [string, number, number][] = [];
  for (const [x, y, z, b] of edits) {
    if (b === B.air || wanted(x, y, z, b)) continue;
    const [cx, cz] = [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
    let data = chunks.get(`${cx},${cz}`);
    if (!data) chunks.set(`${cx},${cz}`, (data = generateChunk(seed, cx, cz, gen)));
    if (data[chunkIndex(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE)] !== b) out.push([key(x, y, z), b, 0]);
  }
  return new Hands(out);
}

export const inTheWayByHand = (block: number): string =>
  `Something built by hand is in the way (${blockName(block).toLowerCase()}), so I left everything as it was`;

/** What the block at (x, y, z) held up and no longer does: torches, a door on it and ladders beside it. */
function hung(get: GetBlock, [x, y, z]: Vec3): Vec3[] {
  const now = get(x, y, z);
  const out: Vec3[] = looseTorches(get, [x, y, z]);
  const door = BLOCKS[get(x, y + 1, z)]?.shape;
  if (door?.family === 'door' && !door.half && !holdsUp(now)) out.push([x, y + 1, z]);
  if (!isSolid(now)) {
    FACINGS.forEach((facing, i) => {
      const [dx, dz] = FACING_DIR[facing];
      if (get(x - dx, y, z - dz) === shapeId('ladder', i)) out.push([x - dx, y, z - dz]);
    });
  }
  return out;
}

interface World { get: GetBlock; byHand(x: number, y: number, z: number): boolean; hands: Hands }

/** The first hand-placed block these cells would replace, apart from those that belong to `own`. */
export function handUnder(state: World, cells: readonly Edit[], own?: WorldObject): number | undefined {
  const mine = new Map(own?.cells.map((c) => [key(c[0], c[1], c[2]), c[3]]));
  for (const [x, y, z, b] of cells) {
    const there = state.get(x, y, z);
    if (there === b || !state.byHand(x, y, z)) continue;
    const part = mine.get(key(x, y, z));
    if (part === undefined || closedForm(part) !== closedForm(there)) return there;
  }
  return undefined;
}

/** The cells without those that would replace a hand-placed block and that `spare` picks out, so that it stays. */
export const keepHands = (state: World, cells: Edit[], spare: (cell: Edit) => boolean): Edit[] =>
  cells.filter((c) => !(spare(c) && state.byHand(c[0], c[1], c[2]) && state.get(c[0], c[1], c[2]) !== c[3]));

/**
 * The last check on anything Pip has done: why it can't stay, or null. `own` is the thing that was asked to be changed,
 * whose blocks are its to move, and `carried` were lifted to be put down again.
 */
export function handLost(state: World, changes: readonly Change[], own?: WorldObject, carried: ReadonlySet<string> = new Set()): string | null {
  const first = new Map<string, Change>();
  for (const change of changes) {
    const at = key(change[0], change[1], change[2]);
    if (!first.has(at)) first.set(at, change);
  }
  const mine = new Map(own?.cells.map((c) => [key(c[0], c[1], c[2]), c[3]]));
  const theirs = (x: number, y: number, z: number, b: number) => {
    const at = key(x, y, z);
    const part = mine.get(at);
    return state.hands.is(x, y, z, b) && !carried.has(at) && (part === undefined || closedForm(part) !== closedForm(b));
  };
  for (const [x, y, z, previous] of first.values()) {
    const now = state.get(x, y, z);
    if (closedForm(now) !== closedForm(previous) && theirs(x, y, z, previous)) return inTheWayByHand(previous);
    // Something of theirs that would fall down.
    if (now === previous) continue;
    const loose = hung(state.get, [x, y, z]).find((p) => theirs(...p, state.get(...p)));
    if (loose) return inTheWayByHand(state.get(...loose));
  }
  return null;
}
