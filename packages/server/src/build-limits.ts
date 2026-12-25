/** In survival Pip builds with what is in the bag. This tells which builds are out of reach whatever the size or material. */
import {
  B, CATALOGUE, MATERIALS, generateFeature, generateStructure,
  type BuildEnv, type ChoiceOption, type Edit, type FeatureId, type MaterialId, type StructureId, type TurnInput,
} from '@speech-craft/shared';
import { couldCraft } from './features/pip';
import type { Game, GamePlayer } from './game';
import { bagOf, countItems } from './inventory';
import { addLimits, type Limits } from './limits';
import { listed, priceOf, shortOf, type Counts } from './materials';

type Fixes = NonNullable<TurnInput['fixes']>;

/** One way to make the smallest one: in some material, or with other random parts. */
interface Way { material: MaterialId; price: Counts }

const GROUND = 40;
/** Flat, empty grassland. On a real slope it costs a little more, and the build itself then says how much. */
const FIELD: BuildEnv = { get: (_x, y) => (y > GROUND ? B.air : y === GROUND ? B.grass : B.dirt), ground: () => GROUND };

const optionsOf = (action: string, param: string): ChoiceOption[] => {
  const p = CATALOGUE.find((a) => a.id === action)?.params[param];
  return p?.kind === 'choice' ? p.options : [];
};

function waysToMake(make: (material: MaterialId, seed: number) => Edit[], materials: readonly MaterialId[], seeds: number[]): Way[] {
  const ways = new Map<string, Way>();
  for (const material of materials) {
    for (const seed of seeds) {
      const price = priceOf(make(material, seed).filter(([x, y, z, block]) => FIELD.get(x, y, z) !== block).map((e) => e[3]));
      const key = JSON.stringify(Object.entries(price).sort());
      if (!ways.has(key)) ways.set(key, { material, price });
    }
  }
  return [...ways.values()];
}

const args = (material: MaterialId, seed: number) => ({ x: 0, z: 0, facing: 'n' as const, size: 1, material, seed });
/** Worked out once for each kind, when it's first needed: a price never changes. */
const prices = new Map<string, Way[]>();
function waysFor(action: string, id: string): Way[] {
  const key = `${action}.${id}`;
  let ways = prices.get(key);
  if (!ways) {
    try {
      ways = action === 'build_structure'
        ? waysToMake((material, seed) => generateStructure(id as StructureId, FIELD, args(material, seed)), MATERIALS, [1])
        : waysToMake((material, seed) => generateFeature(id as FeatureId, FIELD, args(material, seed)), ['auto'], [1, 2, 3, 4]);
    } catch (err) {
      console.warn(`no price for ${key}:`, (err as Error).message);
      ways = [];
    }
    prices.set(key, ways);
  }
  return ways;
}

const total = (counts: Counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

interface Short extends Way { missing: Counts; n: number }
/** The way of building it that is the least short of blocks, or null if some way can be paid for. */
function closest(have: Counts, ways: Way[]): Short | null {
  let least: Short | undefined;
  for (const { material, price } of ways) {
    const missing = shortOf({ ...have }, price);
    const n = total(missing);
    if (!n) return null;
    if (!least || n < least.n) least = { material, price, missing, n };
  }
  return least ?? null;
}

function reasonFor(least: Short, label: string): string {
  const madeOf = least.material === 'auto' ? '' : `${least.material.replace(/^wool_|_block$/g, '').replace(/_/g, ' ')} `;
  // The most important three: a list of seven things is no help to a child.
  const missing = Object.entries(least.missing).sort(([, a], [, b]) => b - a);
  const few = missing.length > 4 ? missing.slice(0, 3) : missing;
  return `even the smallest ${madeOf}${label} needs ${listed(Object.fromEntries(few))}${few.length < missing.length ? `, plus ${missing.length - few.length} other things` : ''}`;
}

const NO_GIFTS = Object.fromEntries(optionsOf('give_block', 'block').map((o) => [o.id, "in survival you collect blocks yourself, so I can't give you one"]));

/** `short` hears about each one that can't be paid for. */
export function buildLimits(have: Counts, short: (key: string, id: string, least: Short) => void = () => {}): Limits {
  const limits: Limits = { 'give_block.block': NO_GIFTS };
  for (const [action, param] of [['build_structure', 'structure'], ['add_feature', 'feature']] as const) {
    const why: Record<string, string> = {};
    for (const { id, label } of optionsOf(action, param)) {
      const least = closest(have, waysFor(action, id));
      if (!least) continue;
      why[id] = reasonFor(least, label);
      short(`${action}.${param}`, id, least);
    }
    if (Object.keys(why).length) limits[`${action}.${param}`] = why;
  }
  return limits;
}

/** Where one kind of thing is missing that can be made from the bag, and the rest still suffices after that. */
export function fixesFor(game: Game, player: GamePlayer): Fixes {
  const fixes: Fixes = {};
  if (game.settings.mode !== 'survival') return fixes;
  const known = new Set(optionsOf('craft_item', 'item').map((o) => o.id));
  buildLimits(countItems(bagOf(game, player)), (key, id, { price, missing }) => {
    const [[item, count], ...others] = Object.entries(missing);
    if (others.length || !known.has(item) || count > 64) return;
    const made = couldCraft(game, player, item, count);
    if (made && !total(shortOf(countItems(made.bag), price))) (fixes[key] ??= {})[id] = { call: { action: 'craft_item', params: { item, count } }, offer: `make ${made.what} first` };
  });
  return fixes;
}

addLimits((game, player) => (game.settings.mode === 'survival' ? buildLimits(countItems(bagOf(game, player))) : {}));
