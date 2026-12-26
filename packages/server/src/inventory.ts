/** Bags and other rows of slots, such as chests. The functions that only take slots change them in place. */
import { BAG_SLOTS, itemDef, type Stack } from '@speech-craft/shared';
import { CAPS } from './caps';
import type { Game, GamePlayer } from './game';

export type Slots = (Stack | null)[];

export const newSlots = (length: number): Slots => Array.from({ length }, () => null);
export const copySlots = (slots: Slots): Slots => slots.map((s) => s && { ...s });
const room = (item: string) => itemDef(item)?.stack ?? 1;
/** The same thing, so that two can be one stack: everything about them but the number is equal. */
export function alike(a: Stack, b: Stack): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Stack>;
  keys.delete('count');
  return [...keys].every((key) => a[key] === b[key]);
}

/** Puts a stack in, topping up what is there first. Returns what didn't fit, or null. `from` and `to` limit where. */
export function addItem(slots: Slots, stack: Stack, from = 0, to = slots.length): Stack | null {
  let left = stack.count;
  const most = room(stack.item);
  for (let i = from; i < to && left > 0; i++) {
    const s = slots[i];
    if (!s || !alike(s, stack) || s.count >= most) continue;
    const n = Math.min(left, most - s.count);
    s.count += n;
    left -= n;
  }
  for (let i = from; i < to && left > 0; i++) {
    if (slots[i]) continue;
    const n = Math.min(left, most);
    slots[i] = { ...stack, count: n };
    left -= n;
  }
  return left > 0 ? { ...stack, count: left } : null;
}

export function countItems(slots: Slots): Record<string, number> {
  const have: Record<string, number> = Object.create(null);
  for (const s of slots) if (s) have[s.item] = (have[s.item] ?? 0) + s.count;
  return have;
}

/** Takes that many of an item, or nothing at all if there are fewer. */
export function takeItems(slots: Slots, item: string, count: number): boolean {
  if ((countItems(slots)[item] ?? 0) < count) return false;
  // From the back, so the hotbar is used last.
  for (let i = slots.length - 1; i >= 0 && count > 0; i--) {
    const s = slots[i];
    if (s?.item !== item) continue;
    const n = Math.min(count, s.count);
    s.count -= n;
    count -= n;
    if (!s.count) slots[i] = null;
  }
  return true;
}

const slot = (slots: Slots, i: number) => Number.isInteger(i) && i >= 0 && i < slots.length;

/**
 * Moves slot i of `from` onto slot j of `to`: fills it up if it holds the same thing, otherwise swaps. With `half`, moves
 * the bigger half, and only onto the same thing or an empty slot. Indexes are checked. Returns whether anything changed.
 */
export function moveSlot(from: Slots, i: number, to: Slots, j: number, half = false): boolean {
  if (!slot(from, i) || !slot(to, j) || (from === to && i === j)) return false;
  const a = from[i];
  const b = to[j];
  if (!a) return false;
  const want = half ? Math.ceil(a.count / 2) : a.count;
  // Worn or hurt ones are only stacked with others just like them.
  if (b && (!alike(a, b) || room(a.item) === 1)) {
    if (half && want < a.count) return false;
    from[i] = b;
    to[j] = a;
    return true;
  }
  const n = Math.min(want, room(a.item) - (b?.count ?? 0));
  if (n <= 0) return false;
  if (b) b.count += n;
  else to[j] = { ...a, count: n };
  a.count -= n;
  if (!a.count) from[i] = null;
  return true;
}

/** A Shift click: sends slot i to wherever it fits in `to`, between `start` and `end`. What doesn't fit stays. */
export function quickMove(from: Slots, i: number, to: Slots, start = 0, end = to.length): boolean {
  const stack = slot(from, i) ? from[i] : null;
  if (!stack) return false;
  const left = addItem(to, stack, start, end);
  if (left?.count === stack.count) return false;
  from[i] = left;
  return true;
}

// ---------- players' bags ----------

/** Pip's own things and hearts. `dress` is what it wears in creative, which is only for show. */
export interface PipRecord { slots: Slots; dress?: string[]; hp?: number; sleep?: number }

/** `seen` is every item they have ever held, which decides what is in their recipe book. */
export interface SurvivalRecord { bag: Slots; cursor?: Stack; worn?: Slots; pip?: PipRecord; hp?: number; hunger?: number; seen?: string[] }

/**
 * What is saved for a player, by name whatever its capitals. So anyone who takes the same name later gets the same bag.
 */
export function recordOf(game: Game, player: GamePlayer): SurvivalRecord {
  const { players } = game.data<{ players: Record<string, SurvivalRecord> }>('survival', () => ({ players: {} }));
  // The "@" keeps a name such as "__proto__" an ordinary key.
  const key = `@${player.name.toLowerCase()}`;
  if (Object.hasOwn(players, key)) return players[key];
  const all = Object.keys(players);
  if (all.length >= CAPS.names) {
    // Only a name with nothing to its name makes way.
    const here = new Set(game.players.map((p) => `@${p.name.toLowerCase()}`));
    const bare = all.find((k) => !here.has(k) && [...players[k].bag, ...(players[k].worn ?? []), ...(players[k].pip?.slots ?? []), players[k].cursor].every((s) => !s));
    if (!bare) return game.scratch(`bag:${key}`, () => ({ bag: newSlots(BAG_SLOTS) }));
    delete players[bare];
  }
  return (players[key] = { bag: newSlots(BAG_SLOTS) });
}

/** Whether this player's bag is saved with the world. */
export const remembered = (game: Game, player: GamePlayer): boolean =>
  Object.hasOwn(game.data<{ players: object }>('survival', () => ({ players: {} })).players, `@${player.name.toLowerCase()}`);

/** The player's bag itself: change it in place, then call sendBag. */
export const bagOf = (game: Game, player: GamePlayer): Slots => recordOf(game, player).bag;

/** Tells the player what is in their bag now, and marks the world for saving. */
export function sendBag(game: Game, player: GamePlayer): void {
  game.markDirty();
  const record = recordOf(game, player);
  const seen = new Set(record.seen);
  for (const stack of record.bag) if (stack) seen.add(stack.item);
  record.seen = [...seen];
  game.tell('survival:bag', { slots: record.bag, seen: record.seen }, player);
}
