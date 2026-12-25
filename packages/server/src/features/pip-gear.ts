/**
 * The things Pip carries and wears. In survival they are real items, saved in the player's record: each is in one place,
 * the bag, Pip, or the ground. In creative Pip only dresses up, and no item is made or lost.
 */
import {
  PIP_HEALTH, PIP_HURT, PIP_SLOTS, forwardFromYaw, itemDef, pipCarries, usesOf, type PipSlot, type Stack,
} from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage } from '../hooks';
import { bagOf, newSlots, recordOf, sendBag, type PipRecord } from '../inventory';
import type { GearWords } from '../pip-words';
import { heldSlot } from './survival';

type Done = { ok: boolean; message: string };
const yes = (message: string): Done => ({ ok: true, message });
const no = (message: string): Done => ({ ok: false, message });

const survival = (game: Game) => game.settings.mode === 'survival';
/** Whether Pip can get hurt here. */
export const hurtRules = (game: Game): boolean => survival(game) && game.options<{ on: boolean }>(PIP_HURT).on;

export function pipOf(game: Game, player: GamePlayer): PipRecord {
  return (recordOf(game, player).pip ??= { slots: newSlots(PIP_SLOTS.length) });
}
export const asleep = (game: Game, player: GamePlayer): boolean => hurtRules(game) && (pipOf(game, player).sleep ?? 0) > 0;
/** The item in each of Pip's places, '' for nothing. */
export function gearIds(game: Game, player: GamePlayer): string[] {
  const pip = pipOf(game, player);
  return PIP_SLOTS.map((_, i) => (survival(game) ? pip.slots[i]?.item : pip.dress?.[i]) ?? '');
}

const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const nameOf = (id: string) => itemDef(id)!.name.toLowerCase();

/** Puts what is in a bag slot on Pip. What Pip had there goes where it came from. */
export function give(game: Game, player: GamePlayer, from: number, slot?: PipSlot): boolean {
  if (!survival(game) || player.vitals.dead) return false;
  const bag = bagOf(game, player);
  const stack = Number.isInteger(from) ? bag[from] : null;
  if (!stack || stack.count !== 1) return false;
  const i = PIP_SLOTS.findIndex((s) => (!slot || s === slot) && pipCarries(s, stack.item));
  if (i < 0) return false;
  const { slots } = pipOf(game, player);
  [slots[i], bag[from]] = [stack, slots[i]];
  sendBag(game, player);
  return true;
}

/** Back into the bag: the slot asked for if it is free or holds one to swap with, else the first free one, else the ground. */
export function take(game: Game, player: GamePlayer, i: number, to?: number): boolean {
  if (!survival(game) || player.vitals.dead) return false;
  const { slots } = pipOf(game, player);
  const stack = slots[i];
  if (!stack) return false;
  const bag = bagOf(game, player);
  const asked = to !== undefined && Number.isInteger(to) && to >= 0 && to < bag.length ? to : -1;
  const there = bag[asked] ?? null;
  if (asked >= 0 && (!there || (there.count === 1 && pipCarries(PIP_SLOTS[i], there.item)))) {
    [bag[asked], slots[i]] = [stack, there];
  } else {
    slots[i] = null;
    const free = bag.indexOf(null);
    if (free >= 0) bag[free] = stack;
    else {
      const [fx, fz] = forwardFromYaw(player.yaw);
      dropItem(game, [player.pos[0] + fx * 1.5, player.pos[1] + 0.5, player.pos[2] + fz * 1.5], stack, { owner: player.name });
      hint(game, player, `Your bag is full, so Pip put the ${nameOf(stack.item)} down in front of you.`);
    }
  }
  sendBag(game, player);
  return true;
}

/** Creative: any piece, only for show. '' takes it off. */
export function dressUp(game: Game, player: GamePlayer, i: number, id: string): boolean {
  if (survival(game) || !PIP_SLOTS[i] || (id && !pipCarries(PIP_SLOTS[i], id))) return false;
  const pip = pipOf(game, player);
  pip.dress ??= PIP_SLOTS.map(() => '');
  pip.dress[i] = id;
  game.markDirty();
  return true;
}

/** One snack from the bag: hearts back, or awake at once. */
export function feed(game: Game, player: GamePlayer, from?: number): Done {
  if (!hurtRules(game)) return no("I'm not hungry, thank you");
  if (player.vitals.dead) return no("I can't eat while you are out of hearts");
  const pip = pipOf(game, player);
  const sleeping = (pip.sleep ?? 0) > 0;
  if (!sleeping && (pip.hp ?? PIP_HEALTH.max) >= PIP_HEALTH.max) return no('I have all my hearts, so save it for later');
  const bag = bagOf(game, player);
  const food = (i: number) => (bag[i] ? itemDef(bag[i]!.item)?.food : undefined);
  const held = heldSlot(player);
  const i = from !== undefined ? from : food(held) ? held : bag.findIndex((_, j) => food(j));
  if (!Number.isInteger(i) || !food(i)) return no("You don't have anything for me to eat");
  const stack = bag[i]!;
  const name = nameOf(stack.item);
  pip.hp = sleeping ? PIP_HEALTH.max : Math.min(PIP_HEALTH.max, (pip.hp ?? PIP_HEALTH.max) + food(i)!);
  delete pip.sleep;
  if (!--stack.count) bag[i] = null;
  sendBag(game, player);
  return yes(sleeping ? `Yum! The ${name} woke me right up` : `Yum, thank you for the ${name}`);
}

/** Wear on one of Pip's things, which breaks when used up. */
export function wearPip(game: Game, player: GamePlayer, i: number): void {
  if (!game.options<{ wear: boolean }>('tools').wear) return;
  const { slots } = pipOf(game, player);
  const stack = slots[i];
  const uses = stack && usesOf(itemDef(stack.item));
  if (!stack || !uses) return;
  stack.used = (stack.used ?? 0) + 1;
  if (stack.used === uses - Math.ceil(uses / 10)) hint(game, player, `Pip's ${nameOf(stack.item)} will break soon!`);
  if (stack.used >= uses) {
    slots[i] = null;
    hint(game, player, `Pip's ${nameOf(stack.item)} broke!`);
  }
  game.markDirty();
}

// ---------- by words ----------

const ARMOR: readonly PipSlot[] = ['helmet', 'chest', 'legs', 'boots'];
const TOOLS = ['pickaxe', 'axe', 'shovel', 'hoe', 'shears'];
/** The places a named thing is about. */
const places = (thing: string): PipSlot[] => (thing === 'sword' ? ['weapon'] : thing === 'tool' || TOOLS.includes(thing) ? ['tool'] : thing === 'armor' ? [...ARMOR]
  : thing === 'all' || thing === 'this' ? [...PIP_SLOTS] : [thing as PipSlot]);
const matches = (id: string, thing: string, material: string) => {
  const item = itemDef(id)!;
  return (!TOOLS.includes(thing) || item.tool?.kind === thing) && (material === 'any' || (item.tool?.material ?? item.armor?.material) === material);
};
const worth = (s: Stack) => { const item = itemDef(s.item)!; return item.armor?.protection ?? item.tool!.damage * 100 + item.tool!.uses / 100; };
const said = (thing: string, material: string) => `${material === 'any' ? '' : `${material} `}${thing === 'all' || thing === 'this' ? 'things' : thing === 'chest' ? 'breastplate' : thing === 'legs' ? 'leg guards' : thing}`;
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function gearByWords(game: Game, player: GamePlayer, words: GearWords): Done {
  const { thing, material } = words;
  if (words.do === 'eat') return feed(game, player);
  if (player.vitals.dead) return no("I can't do that while you are out of hearts");
  const done: string[] = [];
  if (words.do === 'back') {
    const ids = gearIds(game, player);
    for (const slot of places(thing)) {
      const i = PIP_SLOTS.indexOf(slot);
      const id = ids[i];
      if (id && matches(id, thing, material) && (survival(game) ? take(game, player, i) : dressUp(game, player, i, ''))) done.push(nameOf(id));
    }
    if (!done.length) return no(thing === 'all' || thing === 'this' ? "I'm not carrying anything" : `I don't have ${thing === 'armor' ? 'any' : 'your'} ${said(thing, material)}`);
    return yes(survival(game) ? `Here you are: your ${listed(done)}` : `I took off the ${listed(done)}`);
  }
  if (!survival(game)) {
    // In creative everything is free, so it is made of what was asked for, or iron.
    const m = material === 'any' ? 'iron' : material;
    if (thing === 'this' || thing === 'all') return no('Tell me what to put on, like "put on the iron armor"');
    for (const slot of places(thing)) {
      const id = thing === 'shears' ? 'shears' : slot === 'weapon' ? `${m}_sword` : slot === 'tool' ? `${m}_${thing === 'tool' ? 'pickaxe' : thing}` : `${m}_${slot}`;
      if (itemDef(id) && dressUp(game, player, PIP_SLOTS.indexOf(slot), id)) done.push(nameOf(id));
    }
    return done.length ? yes(`Look at me, with the ${listed(done)}`) : no(`There is no ${said(thing, material)} for me`);
  }
  const bag = bagOf(game, player);
  const held = heldSlot(player);
  if (thing === 'this') {
    const id = bag[held]?.item;
    if (!id) return no('Hold the thing you want me to take, and ask again');
    return give(game, player, held) ? yes(`Thank you! I have the ${nameOf(id)} now`) : no('I can carry a sword, a tool and armor, but not that');
  }
  for (const slot of places(thing)) {
    const fits = bag.flatMap((s, i) => (s && pipCarries(slot, s.item) && matches(s.item, thing, material) ? [i] : []));
    // What is in the hand is what is meant; otherwise the best there is.
    const best = fits.includes(held) ? held : fits.sort((a, b) => worth(bag[b]!) - worth(bag[a]!))[0];
    if (best === undefined) continue;
    const now = pipOf(game, player).slots[PIP_SLOTS.indexOf(slot)];
    // "Take everything" never swaps a better thing for a worse one.
    if (thing === 'all' && now && worth(now) >= worth(bag[best]!)) continue;
    const id = bag[best]!.item;
    if (give(game, player, best, slot)) done.push(nameOf(id));
  }
  if (done.length) return yes(`Thank you! I have the ${listed(done)} now`);
  return no(thing === 'all' ? "There's nothing new in your bag for me" : `You don't have ${thing === 'armor' ? 'any' : 'a'} ${said(thing, material)} in your bag`);
}

// ---------- by hand ----------

const object = (data: unknown): Record<string, unknown> => (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});
const index = (v: unknown, limit: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < limit;

registerClientMessage('pip:give', (game, player, data) => {
  const { from, slot } = object(data);
  if (typeof from === 'number') give(game, player, from, index(slot, PIP_SLOTS.length) ? PIP_SLOTS[slot] : undefined);
});
registerClientMessage('pip:take', (game, player, data) => {
  const { slot, to } = object(data);
  if (index(slot, PIP_SLOTS.length)) take(game, player, slot, typeof to === 'number' ? to : undefined);
});
registerClientMessage('pip:feed', (game, player) => {
  const done = feed(game, player);
  hint(game, player, `${done.message}.`);
});
registerClientMessage('pip:dress', (game, player, data) => {
  const { slot, item } = object(data);
  if (index(slot, PIP_SLOTS.length) && typeof item === 'string') dressUp(game, player, slot, item);
});
