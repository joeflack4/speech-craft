/** In survival Pip builds with what is in the bag. This tells which builds are out of reach whatever the size or material. */
import {
  B, CATALOGUE, MATERIALS, generateFeature, generateStructure,
  type BuildEnv, type ChoiceOption, type Edit, type FeatureId, type MaterialId, type StructureId,
} from '@speech-craft/shared';
import { bagOf, countItems } from './inventory';
import { addLimits, type Limits } from './limits';
import { listed, priceOf, shortOf, type Counts } from './materials';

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

/** Why this can't be built with what is held, or null if some way of building it can be paid for. */
function lacking(have: Counts, ways: Way[], label: string): string | null {
  let least: { material: MaterialId; missing: Counts; n: number } | undefined;
  for (const { material, price } of ways) {
    const missing = shortOf({ ...have }, price);
    const n = total(missing);
    if (!n) return null;
    if (!least || n < least.n) least = { material, missing, n };
  }
  if (!least) return null;
  const madeOf = least.material === 'auto' ? '' : `${least.material.replace(/^wool_|_block$/g, '').replace(/_/g, ' ')} `;
  // The most important three: a list of seven things is no help to a child.
  const missing = Object.entries(least.missing).sort(([, a], [, b]) => b - a);
  const few = missing.length > 4 ? missing.slice(0, 3) : missing;
  return `even the smallest ${madeOf}${label} needs ${listed(Object.fromEntries(few))}${few.length < missing.length ? `, plus ${missing.length - few.length} other things` : ''}`;
}

const NO_GIFTS = Object.fromEntries(optionsOf('give_block', 'block').map((o) => [o.id, "in survival you collect blocks yourself, so I can't give you one"]));

export function buildLimits(have: Counts): Limits {
  const limits: Limits = { 'give_block.block': NO_GIFTS };
  for (const [action, param] of [['build_structure', 'structure'], ['add_feature', 'feature']] as const) {
    const why: Record<string, string> = {};
    for (const { id, label } of optionsOf(action, param)) {
      const reason = lacking(have, waysFor(action, id), label);
      if (reason) why[id] = reason;
    }
    if (Object.keys(why).length) limits[`${action}.${param}`] = why;
  }
  return limits;
}

addLimits((game, player) => (game.settings.mode === 'survival' ? buildLimits(countItems(bagOf(game, player))) : {}));
