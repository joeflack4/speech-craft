/**
 * How large a world's save may grow. Each limit is far past what play reaches. Nothing somebody built is ever thrown
 * away to get under one: what would add more is refused, kindly. Older worlds that are over a limit still open.
 */
import type { ActionCall } from '@speech-craft/shared';
import type { GameState, Transaction, WorldObject } from './state';

export const CAPS = {
  /** Blocks that differ from the land as it was made. */
  edits: 1_000_000,
  /** Things Pip built, and the blocks they are made of. */
  objects: 2000,
  objectCells: 1_500_000,
  /** Chests and furnaces with a record of their own. */
  boxes: 2000,
  /** Undo and redo: steps each, and the blocks they remember between them. */
  steps: 30,
  stepCells: 600_000,
  /** Players whose bag or bed is remembered by name. */
  names: 200,
  /** Things from players' bags lying on the ground. */
  fallen: 500,
};

export const FULL = {
  // No full stop on the first two: they are Pip's answers, which get one.
  world: 'This world is full of building! You can still change the blocks that have been changed before, or start a new world',
  things: "I've built so many things here that I can't keep track of any more. Ask me to remove one first, or try a new world",
  boxes: 'This world has all the chests and furnaces it can hold. Use one you have already.',
  names: "This world already remembers lots of players, so your bag won't be saved when you leave.",
  fallen: 'There are lots of things on the ground already, so you kept your bag.',
};

/** Whether the block at (x, y, z) can't be changed because the world is full. */
export const blockFull = (state: GameState, x: number, y: number, z: number): boolean => state.world.editCount >= CAPS.edits && !state.world.edited(x, y, z);

const BUILDS = new Set(['build_structure', 'build_plan', 'add_feature', 'plant_field', 'copy_object', 'fill_area']);
const CHANGES = new Set(['move_object', 'turn_object', 'recolor_object', 'resize_object', 'add_door', 'clear_area']);

const cellsOf = (o: WorldObject) => o.cells.length + o.replaced.length;

/** Why Pip can't do these, or null. */
export function tooFull(state: GameState, calls: readonly ActionCall[]): string | null {
  const builds = calls.some((c) => BUILDS.has(c.action));
  if (!builds && !calls.some((c) => CHANGES.has(c.action))) return null;
  if (state.world.editCount >= CAPS.edits) return FULL.world;
  if (!builds) return null;
  let cells = 0;
  for (const o of state.objects.values()) cells += o.cells.length;
  return state.objects.size >= CAPS.objects || cells >= CAPS.objectCells ? FULL.things : null;
}

const weight = (tx: Transaction) => [...tx.added, ...tx.removed].reduce((n, o) => n + cellsOf(o), tx.changes.length);

/** Forgets the oldest steps of undo and redo past the limits. The newest of each always stays. */
export function trimHistory(undo: Transaction[], redo: Transaction[]): void {
  for (const list of [undo, redo]) while (list.length > CAPS.steps) list.shift();
  let total = [...undo, ...redo].reduce((n, tx) => n + weight(tx), 0);
  for (const list of [redo, undo]) while (total > CAPS.stepCells && list.length > 1) total -= weight(list.shift()!);
}
