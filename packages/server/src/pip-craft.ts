/**
 * Working out what Pip can make from a bag, with the simple steps on the way, and what is missing if it can't.
 * Everything is tried on a copy of the bag, so it is all or nothing.
 */
import { TOOL_KINDS, TOOL_MATERIALS, fuelSeconds, itemDef, type CraftRecipe } from '@speech-craft/shared';
import { addItem, copySlots, countItems, takeItems, type Slots } from './inventory';
import { listed, name } from './recipe-help';

interface Env {
  recipes: readonly CraftRecipe[];
  /** Places close by, such as 'workbench'. */
  places: ReadonlySet<string>;
  /** Collects the places a step would have needed, to find out what is in the way. Set: they are all taken as there. */
  wanted?: Set<string>;
}
export interface Missing { items: Map<string, number>; places: Set<string>; fuel: boolean }
export type Plan =
  /** The bag afterwards, what was made, and what had to be made on the way. */
  | { ok: true; bag: Slots; item: string; count: number; steps: string[] }
  | { ok: false; item: string; missing: Missing };

/** Burned for the furnace, in this order. Never a whole block of coal. */
const FUEL = ['coal', 'log', 'jungle_log', 'amber_log', 'planks', 'stick'];
const unpacks = (r: CraftRecipe) => r.id.endsWith('_from_block');
const recipesFor = (env: Env, item: string) => env.recipes.filter((r) => r.output.item === item).sort((a, b) => Number(unpacks(a)) - Number(unpacks(b)));

function burn(bag: Slots, seconds: number): boolean {
  let left = seconds;
  for (const fuel of FUEL) {
    const n = Math.min(countItems(bag)[fuel] ?? 0, Math.ceil(left / fuelSeconds(fuel)));
    if (n <= 0) continue;
    takeItems(bag, fuel, n);
    left -= n * fuelSeconds(fuel);
  }
  return left <= 0;
}

/** The bag after making a recipe `batches` times, or null. */
function apply(env: Env, bag: Slots, r: CraftRecipe, batches: number, making: Set<string>, steps: Set<string>): Slots | null {
  if (r.place && !env.places.has(r.place)) {
    if (!env.wanted) return null;
    env.wanted.add(r.place);
  }
  let next = copySlots(bag);
  for (const [item, n] of Object.entries(r.inputs)) {
    const got = ensure(env, next, item, n * batches, making, steps);
    if (!got) return null;
    next = got;
    takeItems(next, item, n * batches);
  }
  if (r.seconds && !burn(next, r.seconds * batches)) return null;
  return addItem(next, { item: r.output.item, count: r.output.count * batches }) ? null : next;
}

/** A bag with at least `need` of an item, making some if it has to. */
function ensure(env: Env, bag: Slots, item: string, need: number, making: Set<string>, steps: Set<string>): Slots | null {
  const short = need - (countItems(bag)[item] ?? 0);
  if (short <= 0) return bag;
  if (making.has(item)) return null;
  making.add(item);
  try {
    for (const r of recipesFor(env, item)) {
      const found = new Set(steps);
      const next = apply(env, bag, r, Math.ceil(short / r.output.count), making, found);
      if (!next) continue;
      for (const step of [...found, item]) steps.add(step);
      return next;
    }
    return null;
  } finally {
    making.delete(item);
  }
}

/** What stands in the way of a recipe, said as what it takes itself: sticks, not the log they are cut from. */
function lacking(env: Env, bag: Slots, r: CraftRecipe, batches: number): Missing {
  const missing: Missing = { items: new Map(), places: new Set(), fuel: false };
  if (r.place && !env.places.has(r.place)) missing.places.add(r.place);
  let next = copySlots(bag);
  for (const [item, n] of Object.entries(r.inputs)) {
    const need = n * batches;
    const making = new Set([r.output.item]);
    const wanted = new Set<string>();
    const got = ensure(env, next, item, need, making, new Set()) ?? ensure({ ...env, wanted }, next, item, need, making, new Set());
    for (const place of wanted) missing.places.add(place);
    if (got) next = got;
    else missing.items.set(item, need - (countItems(next)[item] ?? 0));
    takeItems(next, item, Math.min(need, countItems(next)[item] ?? 0));
  }
  if (r.seconds && !burn(next, r.seconds * batches)) missing.fuel = true;
  return missing;
}

const weight = (m: Missing) => [...m.items.values()].reduce((a, b) => a + b, 0) + m.places.size + Number(m.fuel);

/** Tools are tried best first, but the precious ones only when nothing else will do. */
const BEST = ['iron', 'stone', 'wooden', 'diamond', 'lanternstone', 'breezestone'];
/** The items a choice stands for: one, or every tool of a kind. */
function meant(item: string): string[] {
  if (!TOOL_KINDS.includes(item)) return [item];
  return BEST.filter((m) => TOOL_MATERIALS.find((x) => x.id === m)!.kinds.some((k) => k === item)).map((m) => `${m}_${item}`);
}

/** At least `count` of an item from this bag, in whole batches. */
export function planCraft(env: Env, bag: Slots, choice: string, count: number): Plan {
  const wanted = meant(choice);
  for (const item of wanted) {
    for (const r of recipesFor(env, item)) {
      const batches = Math.ceil(count / r.output.count);
      const steps = new Set<string>();
      const next = apply(env, bag, r, batches, new Set([item]), steps);
      if (next) return { ok: true, bag: next, item, count: batches * r.output.count, steps: [...steps] };
    }
  }
  // Say what it takes for the easiest way. Of the tools, the wooden one is the place to start.
  const ways = [...wanted].sort((a, b) => Number(!a.startsWith('wooden_')) - Number(!b.startsWith('wooden_')))
    .flatMap((item) => {
      const all = recipesFor(env, item);
      const made = all.filter((r) => !unpacks(r));
      return (made.length ? made : all).map((r) => ({ item, missing: lacking(env, bag, r, Math.ceil(count / r.output.count)) }));
    });
  const best = ways.sort((a, b) => weight(a.missing) - weight(b.missing))[0];
  return { ok: false, item: best?.item ?? choice, missing: best?.missing ?? { items: new Map(), places: new Set(), fuel: false } };
}

/** "2 more sticks and a workbench close by", or '' when only the bag is too full. */
export function missingWords({ items, places, fuel }: Missing): string {
  return listed([
    ...[...items].map(([item, n]) => `${n} more ${name(item, n)}`),
    ...(fuel ? ['some coal or wood to burn'] : []),
    ...[...places].map((place) => `a ${place} close by`),
  ]);
}

/** "a stone sword", "an iron axe", "4 arrows". */
export function amount(item: string, count: number): string {
  if (count > 1) return `${count} ${name(item, count)}`;
  const one = itemDef(item)!.name.toLowerCase();
  // Names that are already several, or a stuff.
  return /s$|wool|glass|iron$|coal$/.test(one) ? `some ${one}` : `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`;
}
