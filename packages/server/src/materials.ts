/**
 * Survival's rule for Pip: blocks come out of the bag, and go back only when something paid for is taken down, so none
 * are ever made from nothing. Water, leaves, flowers and tilling are free.
 */
import { BLOCKS, blockItem, closedForm, freeLeaf, itemDef, type Edit } from '@speech-craft/shared';
import { addItem, copySlots, countItems, takeItems, type Slots } from './inventory';
import type { Change, GameState, Transaction } from './state';

export type Counts = Record<string, number>;

const FREE = new Set(['air', 'water_bucket', 'leaves', 'flower', 'soil', 'willow_leaves', 'jungle_leaves', 'amber_leaves', 'gold_leaves', 'pine_needles', 'fern', 'toadstool', 'reeds', 'bluebell', 'tulip', 'seashell']);
/** Things that can't be collected as they are may be paid for with what you do get. */
const ALSO: Record<string, string> = { stone: 'cobble', grass: 'dirt', moss_grass: 'dirt', litter: 'dirt' };

/** The top of a door comes with the bottom. */
const isTop = (block: number) => { const s = BLOCKS[block]?.shape; return s?.family === 'door' && s.half === 1; };
export const costs = (block: number): boolean => { const key = blockItem(block); return !!key && !FREE.has(key) && !isTop(block) && !!itemDef(key); };
const payers = (block: string): string[] => (ALSO[block] ? [block, ALSO[block]] : [block]);
const add = (to: Counts, item: string, n: number) => { if (n) to[item] = (to[item] ?? 0) + n; };
const keyOf = (block: number) => blockItem(block)!;
/** What these blocks cost, where all of them are new. */
export function priceOf(blocks: Iterable<number>): Counts {
  const price: Counts = {};
  for (const block of blocks) if (costs(block)) add(price, keyOf(block), 1);
  return price;
}

export function listed(missing: Counts): string {
  const parts = Object.entries(missing).map(([key, n]) => {
    const names = payers(key).map((k) => itemDef(k)!.name.toLowerCase());
    return `${n} more ${names.join(' or ')}`;
  });
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/** Changes the bag by these amounts (positive is given), or not at all if it can't. */
function apply(bag: Slots, delta: Counts): string | null {
  const next = copySlots(bag);
  const missing: Counts = {};
  for (const [item, n] of Object.entries(delta)) if (n < 0 && !takeItems(next, item, -n)) add(missing, item, -n - (countItems(next)[item] ?? 0));
  if (Object.keys(missing).length) return `I need ${listed(missing)} for that`;
  for (const [item, n] of Object.entries(delta)) if (n > 0 && addItem(next, { item, count: n })) return 'your bag is too full for the blocks';
  bag.splice(0, bag.length, ...next);
  return null;
}

/** What is still missing to pay for this. Takes from `have`, and tells `used` about each item. */
export function shortOf(have: Counts, need: Counts, used: (item: string, n: number) => void = () => {}): Counts {
  const missing: Counts = {};
  // Blocks with only one way to pay go first.
  for (const [block, wanted] of Object.entries(need).sort(([a], [b]) => payers(a).length - payers(b).length)) {
    let n = wanted;
    for (const item of payers(block)) {
      const taken = Math.min(n, have[item] ?? 0);
      if (!taken) continue;
      have[item] -= taken;
      used(item, taken);
      n -= taken;
    }
    if (n) add(missing, block, n);
  }
  return missing;
}

/** Takes what these blocks cost from a copy of what is held. Fills `paid` and returns the change to the bag. */
function pay(bag: Slots, need: Counts, paid: Counts, delta: Counts): string | null {
  const have = countItems(bag);
  for (const [item, n] of Object.entries(delta)) have[item] = (have[item] ?? 0) + n;
  const missing = shortOf(have, need, (item, n) => { add(paid, item, n); add(delta, item, -n); });
  return Object.keys(missing).length ? `I need ${listed(missing)} for that` : null;
}

/** Whether the bag has the blocks to put these down, for offering only what can be paid for. */
export function affords(bag: Slots, edits: readonly Edit[], get: (x: number, y: number, z: number) => number): boolean {
  const need: Counts = {};
  for (const [x, y, z, b] of edits) if (costs(b) && get(x, y, z) !== b) add(need, keyOf(b), 1);
  return !pay(bag, need, {}, {});
}

export interface Settled { problem: string | null; returned: boolean }

/**
 * Charges the bag for one of Pip's actions, already made to the world as `step`. Blocks that vanished by taking a thing
 * down count toward what appeared, so moving costs nothing extra, and what was paid for is handed back. Records what was
 * taken on `tx` for undo. On a problem, the bag is untouched and the caller has to revert the step.
 */
export function settle(bag: Slots, step: Transaction, tx: Transaction, clearing: boolean): Settled {
  const restored = new Set<Change>(step.restored);
  const appeared: Counts = {};
  const vanished: Counts = {};
  /** Removed by clearing: helps to fill the dips, but is not handed out. */
  const cleared: Counts = {};
  for (const change of step.changes) {
    const [, , , prev, next] = change;
    if (restored.has(change)) { if (costs(prev)) add(vanished, keyOf(prev), 1); continue; }
    if (costs(next)) add(appeared, keyOf(next), 1);
    if (clearing && costs(prev)) add(cleared, keyOf(prev), 1);
  }
  const old: Counts = {};
  for (const o of step.removed) for (const [item, n] of Object.entries(o.paid ?? {})) add(old, item, n);
  const paid: Counts = {};
  const delta: Counts = {};
  const need: Counts = {};
  const from = (block: string, wanted: number, to: Counts) => {
    for (const item of payers(block)) {
      const n = Math.min(wanted, old[item] ?? 0);
      if (!n) continue;
      old[item] -= n;
      add(to, item, n);
      wanted -= n;
    }
  };
  for (const block of new Set([...Object.keys(appeared), ...Object.keys(vanished)])) {
    const inn = appeared[block] ?? 0;
    const out = vanished[block] ?? 0;
    const moved = Math.min(inn, out);
    from(block, moved, paid);
    from(block, out - moved, delta);
    const more = inn - moved - (cleared[block] ?? 0);
    if (more > 0) need[block] = more;
  }
  const returned = Object.keys(delta).length > 0;
  const problem = pay(bag, need, paid, delta) ?? apply(bag, delta);
  if (problem) return { problem, returned: false };
  const made = step.added.at(-1);
  if (made) {
    // Something only added to, such as a house given a door, is still paid for as before.
    if (!step.restored) for (const [item, n] of Object.entries(old)) add(paid, item, n);
    made.paid = paid;
  }
  tx.spent ??= {};
  for (const [item, n] of Object.entries(delta)) add(tx.spent, item, -n);
  return { problem: null, returned };
}

/**
 * Charges or repays the bag for undoing (`backwards`) or redoing a change, before it happens. A change made in survival
 * is only reversed whole, giving back exactly what it took. One made in creative is paid for where it puts blocks back.
 */
export function settleReplay(bag: Slots, tx: Transaction, backwards: boolean, get: (x: number, y: number, z: number) => number): string | null {
  const now = new Map<string, number>();
  const appeared: Counts = {};
  const vanished: Counts = {};
  for (const [x, y, z, prev, next] of backwards ? [...tx.changes].reverse() : tx.changes) {
    const [from, to] = backwards ? [next, prev] : [prev, next];
    const key = `${x},${y},${z}`;
    if (closedForm(now.get(key) ?? get(x, y, z)) !== closedForm(from)) {
      if (tx.spent && (costs(from) || costs(to))) return 'some of it has changed since, so I can\'t do that';
      continue;
    }
    now.set(key, to);
    if (costs(to)) add(appeared, keyOf(to), 1);
    if (costs(from)) add(vanished, keyOf(from), 1);
  }
  const delta: Counts = {};
  if (tx.spent) for (const [item, n] of Object.entries(tx.spent)) add(delta, item, backwards ? n : -n);
  else {
    const need: Counts = {};
    for (const [block, n] of Object.entries(appeared)) if (n > (vanished[block] ?? 0)) need[block] = n - (vanished[block] ?? 0);
    const problem = pay(bag, need, {}, delta);
    if (problem) return problem;
  }
  const problem = apply(bag, delta);
  if (problem) return problem;
  if (!tx.spent) tx.spent = Object.fromEntries(Object.entries(delta).map(([item, n]) => [item, backwards ? n : -n]));
  return null;
}

/**
 * Leaves cost nothing, so those Pip puts down in survival give none back. Real ones that are only carried to another
 * place stay real. Changes the world, the record of the step and what it built.
 */
export function freeLeaves(state: GameState, step: Transaction): void {
  const cells = new Map<string, { was: number; last: Change }>();
  for (const change of step.changes) {
    const at = String(change.slice(0, 3));
    cells.set(at, { was: cells.get(at)?.was ?? change[3], last: change });
  }
  const real = (b: number) => freeLeaf(b) !== b;
  const spare = new Map<number, number>();
  for (const { was, last: [x, y, z] } of cells.values()) if (real(was) && state.get(x, y, z) !== was) spare.set(was, (spare.get(was) ?? 0) + 1);
  const restored = new Set(step.restored);
  const made = new Set<string>();
  for (const [at, { was, last }] of cells) {
    const [x, y, z, , next] = last;
    if (was === next || !real(next) || restored.has(last)) continue;
    const moved = spare.get(next) ?? 0;
    if (moved) { spare.set(next, moved - 1); continue; }
    state.set(x, y, z, freeLeaf(next));
    last[4] = freeLeaf(next);
    made.add(at);
  }
  for (const obj of step.added) {
    obj.cells = obj.cells.map(([x, y, z, b]): Edit => [x, y, z, made.has(String([x, y, z])) ? freeLeaf(b) : b]);
  }
}
