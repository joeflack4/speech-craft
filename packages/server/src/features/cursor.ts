/**
 * The bag, chest, furnace and gear windows, worked as in Minecraft. A stack in hand ("on the cursor") is kept here, in the
 * player's record, so that it is saved with the world. The client only says what was clicked; every move is made on
 * copies and kept whole, so that nothing is copied or lost.
 */
import { ARMOR_SLOTS, HOTBAR_SLOTS, PIP_SLOTS, forwardFromYaw, fuelSeconds, itemDef, pipCarries, smeltRecipe, type Stack } from '@speech-craft/shared';
import { FUEL, INPUT, OUTPUT } from '../containers';
import { dropItem, stow } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { alike, copySlots, quickMove, recordOf, remembered, sendBag, type Slots } from '../inventory';
import { wornOf } from './armor';
import { openBox, syncBoxes } from './containers';
import { pipOf } from './pip-gear';

/** How long something thrown down lies before anyone picks it up, so that it doesn't come straight back. */
const THROWN_WAIT = 2;

type Area = 'bag' | 'box' | 'armor' | 'pip';
interface Ref { area: Area; index: number }
/** Copies of everything a player can reach just now. */
interface Desk {
  bag: Slots;
  box?: Slots;
  furnace: boolean;
  armor?: Slots;
  pip?: Slots;
  hand: Stack | null;
  thrown: Stack[];
}

const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const full = (item: string) => itemDef(item)?.stack ?? 1;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);

function ref(desk: Desk, data: unknown): Ref | undefined {
  const { area, index } = object(data);
  if (area !== 'bag' && area !== 'box' && area !== 'armor' && area !== 'pip') return;
  const slots = desk[area];
  return slots && Number.isInteger(index) && (index as number) >= 0 && (index as number) < slots.length ? { area, index: index as number } : undefined;
}

const get = (desk: Desk, { area, index }: Ref): Stack | null => desk[area]![index];
const set = (desk: Desk, { area, index }: Ref, stack: Stack | null): void => { desk[area]![index] = stack && stack.count > 0 ? stack : null; };
/** A slot things only come out of. */
const out = (desk: Desk, at: Ref) => desk.furnace && at.area === 'box' && at.index === OUTPUT;
function takes(desk: Desk, { area, index }: Ref, item: string): boolean {
  if (area === 'armor') return itemDef(item)?.armor?.slot === ARMOR_SLOTS[index];
  if (area === 'pip') return pipCarries(PIP_SLOTS[index], item);
  if (area !== 'box' || !desk.furnace) return true;
  return index === INPUT ? !!smeltRecipe(item) : index === FUEL && fuelSeconds(item) > 0;
}
const most = ({ area }: Ref, item: string) => (area === 'armor' || area === 'pip' ? 1 : full(item));

/** Moves up to `n` from the hand onto a slot that is empty or holds the same. */
function put(desk: Desk, at: Ref, n: number): void {
  const hand = desk.hand!;
  const there = get(desk, at);
  const count = Math.min(n, hand.count, most(at, hand.item) - (there?.count ?? 0));
  if (count <= 0) return;
  set(desk, at, { ...hand, count: (there?.count ?? 0) + count });
  hand.count -= count;
  if (!hand.count) desk.hand = null;
}

function click(desk: Desk, at: Ref, right: boolean): boolean {
  const there = get(desk, at);
  const hand = desk.hand;
  if (!hand) {
    if (!there) return true;
    const n = right ? Math.ceil(there.count / 2) : there.count;
    desk.hand = { ...there, count: n };
    set(desk, at, { ...there, count: there.count - n });
  } else if (out(desk, at)) {
    // Out of the furnace and onto what is in hand, all of it or none.
    if (there && alike(there, hand) && hand.count + there.count <= full(hand.item)) {
      hand.count += there.count;
      set(desk, at, null);
    }
  } else if (!takes(desk, at, hand.item)) return false;
  else if (!there || alike(there, hand)) put(desk, at, right ? 1 : hand.count);
  else if (hand.count <= most(at, hand.item)) {
    set(desk, at, hand);
    desk.hand = there;
  }
  return true;
}

/** A drag: the left button shares the stack evenly over the slots, the right one puts one in each. */
function drag(desk: Desk, list: unknown, right: boolean): void {
  if (!desk.hand || !Array.isArray(list)) return;
  const seen = new Set<string>();
  const targets: Ref[] = [];
  for (const data of list.slice(0, 100)) {
    const at = ref(desk, data);
    if (!at || seen.has(`${at.area}:${at.index}`) || out(desk, at) || !takes(desk, at, desk.hand.item)) continue;
    seen.add(`${at.area}:${at.index}`);
    const there = get(desk, at);
    if (!there || (alike(there, desk.hand) && there.count < most(at, there.item))) targets.push(at);
  }
  const reached = targets.slice(0, desk.hand.count);
  const each = right ? 1 : Math.floor(desk.hand.count / reached.length);
  for (const at of reached) if (desk.hand) put(desk, at, each);
}

/** A double click: the same things from everywhere onto the stack in hand, part stacks first. */
function gather(desk: Desk): void {
  const hand = desk.hand!;
  for (const whole of [false, true]) {
    for (const area of ['box', 'bag'] as const) {
      desk[area]?.forEach((stack, index) => {
        const at = { area, index };
        if (!stack || out(desk, at) || !alike(stack, hand) || (stack.count >= full(stack.item)) !== whole) return;
        const n = Math.min(stack.count, full(hand.item) - hand.count);
        hand.count += n;
        set(desk, at, { ...stack, count: stack.count - n });
      });
    }
  }
}

/** A Shift click: across to the other side. */
function shift(desk: Desk, at: Ref): void {
  const stack = get(desk, at);
  if (!stack) return;
  const from = desk[at.area]!;
  const { bag, box } = desk;
  if (at.area !== 'bag') quickMove(from, at.index, bag);
  else if (box && !desk.furnace) quickMove(from, at.index, box);
  else {
    const slot = box ? (fuelSeconds(stack.item) ? FUEL : smeltRecipe(stack.item) ? INPUT : undefined) : undefined;
    const wear = !box && desk.armor ? ARMOR_SLOTS.findIndex((s) => s === itemDef(stack.item)?.armor?.slot) : -1;
    if (slot !== undefined) quickMove(from, at.index, box!, slot, slot + 1);
    else if (wear >= 0 && !desk.armor![wear] && stack.count === 1) {
      desk.armor![wear] = stack;
      from[at.index] = null;
    } else if (at.index < HOTBAR_SLOTS) quickMove(from, at.index, bag, HOTBAR_SLOTS, bag.length);
    else quickMove(from, at.index, bag, 0, HOTBAR_SLOTS);
  }
}

/** A number key over a slot: swaps it with that square of the hotbar. */
function swap(desk: Desk, at: Ref, key: unknown): void {
  if (!Number.isInteger(key) || (key as number) < 0 || (key as number) >= HOTBAR_SLOTS) return;
  const hot: Ref = { area: 'bag', index: key as number };
  if (at.area === 'bag' && at.index === hot.index) return;
  const there = get(desk, at);
  const mine = get(desk, hot);
  if (mine && (out(desk, at) || !takes(desk, at, mine.item) || mine.count > most(at, mine.item))) return;
  set(desk, at, mine);
  set(desk, hot, there);
}

function throwDown(desk: Desk, stack: Stack, n: number): Stack {
  desk.thrown.push({ ...stack, count: n });
  return { ...stack, count: stack.count - n };
}

function act(game: Game, player: GamePlayer, desk: Desk, data: Record<string, unknown>): boolean {
  const right = data.button === 2;
  const all = data.all === true;
  if (data.do === 'outside') {
    if (desk.hand) {
      const left = throwDown(desk, desk.hand, right ? 1 : desk.hand.count);
      desk.hand = left.count ? left : null;
    }
    return true;
  }
  if (data.do === 'drag') { drag(desk, data.slots, right); return true; }
  const at = ref(desk, data);
  if (!at) return false;
  if (data.do === 'click' || (data.do === 'gather' && !desk.hand)) {
    if (!click(desk, at, right)) hint(game, player, "That doesn't go there.");
  } else if (data.do === 'gather') gather(desk);
  else if (data.do === 'shift') shift(desk, at);
  else if (data.do === 'swap') swap(desk, at, data.hotbar);
  else if (data.do === 'drop') {
    const stack = get(desk, at);
    if (stack) set(desk, at, throwDown(desk, stack, all ? stack.count : 1));
  } else return false;
  return true;
}

/** Puts a stack on the ground a little way in front of a player, as something thrown does. */
function toss(game: Game, player: GamePlayer, stack: Stack): void {
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [x, y, z] = player.pos;
  dropItem(game, [x + fx * 0.6, y + 1.1, z + fz * 0.6], stack, { velocity: [fx * 6, 2 + Math.sin(player.pitch) * 4, fz * 6], wait: THROWN_WAIT });
}

/** Players who have had a window open since coming in: only theirs may hold something. */
const used = new WeakSet<GamePlayer>();
const mayHold = (game: Game, player: GamePlayer) => used.has(player) || remembered(game, player);
const tell = (game: Game, player: GamePlayer) => game.tell('cursor:held', recordOf(game, player).cursor ?? null, player);

registerClientMessage('cursor:act', (game, player, data) => {
  const message = object(data);
  // Putting away what is in hand is always allowed.
  if (message.do === 'close') { if (mayHold(game, player)) stow(game, player); return; }
  if (player.vitals.dead) return;
  const survival = game.settings.mode === 'survival';
  if (message.do === 'toss') {
    // Q in the world, from a square of the hotbar.
    const slot = message.slot as number;
    if (!survival || !Number.isInteger(slot) || slot < 0 || slot >= HOTBAR_SLOTS) return;
    const bag = recordOf(game, player).bag;
    const stack = bag[slot];
    if (!stack) return;
    const n = message.all === true ? stack.count : 1;
    bag[slot] = stack.count > n ? { ...stack, count: stack.count - n } : null;
    toss(game, player, { ...stack, count: n });
    sendBag(game, player);
    return;
  }
  const box = openBox(game, player);
  if (!survival && !box) return;
  used.add(player);
  const record = recordOf(game, player);
  const worn = survival ? wornOf(game, player) : undefined;
  const pip = survival ? pipOf(game, player).slots : undefined;
  const desk: Desk = {
    bag: copySlots(record.bag), box: box && copySlots(box.slots), furnace: box?.kind === 'furnace',
    armor: worn && copySlots(worn), pip: pip && copySlots(pip), hand: record.cursor ? { ...record.cursor } : null, thrown: [],
  };
  if (!act(game, player, desk, message)) return;
  record.bag.splice(0, record.bag.length, ...desk.bag);
  box?.keep(desk.box!);
  worn?.splice(0, worn.length, ...desk.armor!);
  pip?.splice(0, pip.length, ...desk.pip!);
  if (desk.hand) record.cursor = desk.hand;
  else delete record.cursor;
  for (const stack of desk.thrown) toss(game, player, stack);
  sendBag(game, player);
  tell(game, player);
  syncBoxes(game);
});

registerSystem({
  id: 'cursor',
  // Saved with something in hand, as after the server stopped suddenly, or back after a cut connection.
  playerJoined(game, player) { if (mayHold(game, player)) stow(game, player); },
  playerLeft(game, player) { if (mayHold(game, player)) stow(game, player); },
  playerDied(game, player) { if (mayHold(game, player)) stow(game, player); },
  settingsChanged(game, before) {
    if (before.mode === game.settings.mode) return;
    for (const player of game.players) if (mayHold(game, player)) stow(game, player);
  },
});
