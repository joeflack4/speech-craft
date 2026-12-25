/**
 * Blocks that hold items: chests and furnaces. What is in them is saved with the world by position. The block and its
 * contents only ever move together, so nothing is lost or copied. The rules for players are in features/containers.ts.
 */
import { B, fuelSeconds, isCrop, isPlant, isTilled, isReplaceable, itemDef, smeltRecipe, unturned, type Vec3, isLeaves } from '@speech-craft/shared';
import { newSlots, type Slots } from './inventory';
import type { Change, GameState, Transaction, WorldObject } from './state';

export type BoxKind = 'chest' | 'furnace';
/** One chest or furnace. A furnace's slots are what it bakes, its fuel and what comes out. */
export interface Box {
  slots: Slots;
  /** Seconds of fire left, and how long that piece of fuel burns. */
  burn?: number;
  burnMax?: number;
  /** Seconds the thing being baked, named by `cooking`, has had. */
  progress?: number;
  cooking?: string;
}
export const CHEST_SLOTS = 27;
export const INPUT = 0;
export const FUEL = 1;
export const OUTPUT = 2;

export const boxKind = (block: number): BoxKind | undefined =>
  unturned(block) === B.chest ? 'chest' : unturned(block) === B.furnace || unturned(block) === B.furnace_lit ? 'furnace' : undefined;

export const boxKey = (kind: BoxKind, [x, y, z]: Vec3): string => `${kind}:${x},${y},${z}`;

/** The chest or furnace at a position, made empty if it has never been used. */
export function boxAt(state: GameState, kind: BoxKind, at: Vec3): Box {
  return (state.containers[boxKey(kind, at)] ??= { slots: newSlots(kind === 'chest' ? CHEST_SLOTS : 3) });
}

/** What is in the block there, or nothing if it isn't a container. */
export function contentsAt(state: GameState, at: Vec3, block = state.get(...at)): Slots {
  const kind = boxKind(block);
  return (kind && state.containers[boxKey(kind, at)]?.slots) || [];
}
const holds = (state: GameState, at: Vec3, block?: number) => contentsAt(state, at, block).some((s) => s);

const SIDES: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];
export const chestsBeside = (state: GameState, [x, y, z]: Vec3): Vec3[] =>
  SIDES.map(([dx, dz]): Vec3 => [x + dx, y, z + dz]).filter((p) => boxKind(state.get(...p)) === 'chest');

/** The chests that make up the one at `at`: one, or two side by side, always in the same order. */
export function chestCells(state: GameState, at: Vec3): Vec3[] {
  const beside = chestsBeside(state, at);
  if (beside.length !== 1 || chestsBeside(state, beside[0]).length !== 1) return [at];
  return [at, beside[0]].sort((a, b) => a[0] - b[0] || a[2] - b[2]);
}

// ---------- the furnace ----------

/** Runs one furnace for a moment. Returns whether anything about it changed. */
export function cook(box: Box, dt: number): boolean {
  const { slots } = box;
  const input = slots[INPUT];
  const recipe = input ? smeltRecipe(input.item) : undefined;
  const out = slots[OUTPUT];
  const ready = !!recipe && (!out || (out.item === recipe.output.item && out.count + recipe.output.count <= (itemDef(out.item)?.stack ?? 1)));
  const before = `${box.burn ?? 0},${box.progress ?? 0}`;
  if (box.cooking !== input?.item) { box.cooking = input?.item; box.progress = 0; }
  // Fuel is only used when there is something to bake.
  const fuel = slots[FUEL];
  if (!(box.burn! > 0) && ready && fuel && fuelSeconds(fuel.item)) {
    box.burn = box.burnMax = fuelSeconds(fuel.item);
    if (!--fuel.count) slots[FUEL] = null;
  }
  const burning = box.burn! > 0;
  if (burning) box.burn = Math.max(0, box.burn! - dt);
  if (!burning || !ready) box.progress = 0;
  else {
    box.progress = (box.progress ?? 0) + dt;
    // A hair of slack, as fifteenths of a second don't add up exactly.
    if (box.progress >= recipe.seconds! - 1e-6) {
      box.progress = 0;
      if (out) out.count += recipe.output.count;
      else slots[OUTPUT] = { ...recipe.output };
      if (!--input!.count) slots[INPUT] = null;
    }
  }
  return `${box.burn ?? 0},${box.progress ?? 0}` !== before;
}

// ---------- what Pip may do ----------

/** The chests and furnaces that stand in or on something Pip can move, such as a chest inside a house. */
export function containersIn(state: GameState, obj: WorldObject): Vec3[] {
  const found = new Map<string, Vec3>();
  const look = (at: Vec3) => { if (boxKind(state.get(...at))) found.set(String(at), at); };
  for (const [x, y, z, b] of obj.cells) {
    look([x, y, z]);
    if (b !== B.air) look([x, y + 1, z]);
  }
  return [...found.values()];
}

const named = (block: number) => boxKind(block) ?? 'chest';

/** Why Pip can't take something down or change it, or null. */
export function fullInside(state: GameState, obj: WorldObject, except: ReadonlySet<string> = new Set()): string | null {
  const at = containersIn(state, obj).find((p) => !except.has(String(p)) && holds(state, p));
  return at ? `The ${named(state.get(...at))} in the ${obj.name} still has things in it. Empty it first, and then ask me again` : null;
}

/** Why changes Pip has just made can't stay: they built over or cleared away a chest or furnace with things in it. */
export function overwritten(state: GameState, changes: readonly Change[]): string | null {
  for (const [x, y, z, prev, next] of changes) {
    const sown = isCrop(prev) || (isTilled(prev) && !isTilled(next) && isCrop(state.get(x, y + 1, z)));
    if (isPlant(prev) || sown) return 'Something you planted is in the way, so I left everything as it was';
    if (boxKind(prev) && boxKind(prev) !== boxKind(next) && holds(state, [x, y, z], prev)) return `A ${named(prev)} with things in it is in the way, so I left everything as it was`;
  }
  return null;
}

/** Whether a block being carried somewhere can be put down there. */
export const roomFor = (state: GameState, at: Vec3): boolean => at[1] > 0 && (isReplaceable(state.get(...at)) || isLeaves(state.get(...at)));

export interface Lifted { at: Vec3; block: number; box?: Box }

/** Picks containers up, contents and all. Not recorded as a change: `putDown` must follow. */
export function lift(state: GameState, cells: readonly Vec3[]): Lifted[] {
  return cells.filter((at) => boxKind(state.get(...at))).map((at) => {
    const block = state.get(...at);
    const key = boxKey(boxKind(block)!, at);
    const box = state.containers[key];
    delete state.containers[key];
    state.set(...at, B.air);
    return { at, block, box };
  });
}

export function putDown(state: GameState, lifted: readonly Lifted[], to: (at: Vec3) => Vec3 = (at) => at): void {
  for (const { at, block, box } of lifted) {
    const there = to(at);
    state.set(...there, block);
    if (box) state.containers[boxKey(boxKind(block)!, there)] = box;
  }
}

/** Why an undo (`backwards`) or redo can't happen without harm to what is in a chest or furnace, or null. */
export function replayProblem(state: GameState, tx: Transaction, backwards: boolean): string | null {
  const carried = (tx.carried ?? []).map(([from, to]) => (backwards ? [to, from] : [from, to]));
  // Those that stayed put through a change of material stay put again.
  const moving = new Set<string>((tx.kept ?? []).map(String));
  const grown = tx.changes.some(([x, y, z, prev, next]) => {
    const left = backwards ? next : prev;
    return isCrop(left) && isCrop(state.get(x, y, z)) && state.get(x, y, z) !== left;
  });
  if (grown) return 'Your plants have grown since, so I left them growing';
  for (const [from, to] of carried) {
    if (!boxKind(state.get(...from))) continue;
    moving.add(String(from));
    // Free now, or about to be once the blocks are put back.
    const freed = tx.changes.some(([x, y, z, prev, next]) => x === to[0] && y === to[1] && z === to[2] && state.get(...to) === (backwards ? next : prev));
    if (!freed && !roomFor(state, to)) return `Something is where the ${named(state.get(...from))} was, so I can't do that`;
  }
  for (const obj of backwards ? tx.added : tx.removed) {
    // Something only added to, such as a house given a door, is not being taken down.
    if (!tx.restored && (backwards ? tx.removed : tx.added).some((o) => o.id === obj.id)) continue;
    const problem = fullInside(state, obj, moving);
    if (problem) return problem;
  }
  return null;
}
