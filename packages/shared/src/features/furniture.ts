/** Furniture: what it is made from, the numbers for sleeping and sitting, and Pip's way of putting it in a building. */
import type { ActionSpec, ChoiceOption } from '../agent-contract';
import { CATALOGUE } from '../catalogue';
import { registerRecipe } from '../crafting';
import { CURTAIN_CLOTHS, type Cloth, type Piece } from '../furniture-table';
import { itemDef } from '../items';

export const SLEEP = {
  /** It is bedtime from evening until morning, as parts of a day. */
  from: 0.72,
  to: 0.22,
  morning: 0.3,
  /** Seconds everyone lies there before the night goes by. */
  dawn: 3,
  /** A creature this close to a bed keeps you up. */
  spooky: 10,
};
export const bedtime = (time: number): boolean => time >= SLEEP.from || time < SLEEP.to;

/** How close you have to be to sit down or lie down, measured flat. */
export const SEAT_REACH = 3.5;
export const BED_REACH = 5;

const make = (item: string, count: number, inputs: Record<string, number>) =>
  registerRecipe({ id: `furniture:${item}`, name: itemDef(item)!.name, inputs, output: { item, count }, feature: 'survival', place: 'workbench' });

for (const c of ['white', 'red', 'yellow', 'green', 'blue', 'purple'] as const) {
  make(`bed_${c}`, 1, { [`wool_${c}`]: 3, planks: 3 });
  make(`rug_${c}`, 2, { [`wool_${c}`]: 2 });
}
for (const c of CURTAIN_CLOTHS) make(`curtains_${c}`, 2, { [`wool_${c}`]: 2, stick: 1 });
make('chair', 1, { planks: 2, stick: 2 });
make('bench', 1, { planks: 3 });
make('table', 1, { planks: 3, stick: 2 });
make('shelf', 1, { planks: 2, stick: 1 });
make('wardrobe', 1, { planks: 6, stick: 2 });
make('picture', 1, { stick: 4, wool_white: 1 });
make('clock', 1, { planks: 2, iron: 1 });
make('floor_lamp', 1, { lamp: 1, stick: 2 });

/** The kinds of piece that can be asked for by name. */
export type Wanted = 'bed' | 'table' | 'chair' | 'bench' | 'wardrobe' | 'shelf' | 'rug' | 'curtains' | 'picture' | 'clock' | 'floor_lamp';
/** What "add some furniture" brings, in the order it is put in. */
export const USUAL: readonly Wanted[] = ['bed', 'table', 'chair', 'floor_lamp', 'rug', 'shelf'];
export const pieceItem = (piece: Wanted | Piece, cloth: Cloth = 'white'): string => (piece === 'bed' || piece === 'rug' || piece === 'curtains' ? `${piece}_${cloth}` : piece);

/** The words children use for each piece. A lamp post is not furniture. */
const NAMES: [Wanted, RegExp][] = [
  ['bed', /\b(?<!flower )beds?\b/g], ['table', /\b(tables?|desks?)\b/g], ['chair', /\b(chairs?|seats?|stools?)\b/g], ['bench', /\bbench(es)?\b/g],
  ['wardrobe', /\b(wardrobes?|closets?|cupboards?)\b/g], ['shelf', /\b(shelf|shelves|book ?shelf|book ?shelves|book ?cases?)\b/g], ['rug', /\b(rugs?|carpets?|mats?)\b/g],
  ['curtains', /\b(curtains?|drapes?)\b/g], ['picture', /\b(pictures?|paintings?|posters?)\b/g], ['clock', /\bclocks?\b/g], ['floor_lamp', /\blamps?\b(?! posts?)/g],
];
const NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, '2': 2, '3': 3, '4': 4 };

/** The pieces named in a request, in the order above, with how many and what colour, where those were said. */
export function namedPieces(text: string): { piece: Wanted; count?: number; cloth?: Cloth }[] {
  const said = text.toLowerCase();
  return NAMES.flatMap(([piece, names]) => {
    const found = [...said.matchAll(names)];
    if (!found.length) return [];
    // The words just before say how many and what colour.
    const before = said.slice(0, found[0].index).trim().split(/\s+/).slice(-3);
    const count = before.map((w) => NUMBERS[w]).find(Boolean);
    const cloth = before.find((w): w is Cloth => /^(white|red|yellow|green|blue|purple)$/.test(w));
    return [{ piece, ...(count ? { count } : {}), ...(cloth ? { cloth } : {}) }];
  });
}

const quiet = (id: string, label: string, hint?: string): ChoiceOption => ({ id, label, ...(hint ? { hint } : {}), quiet: true });

export const FURNISH: ActionSpec = {
  id: 'add_furniture', readsAll: true, groups: ['change', 'build'], clues: 'empty inside, nothing inside, bare inside, no bed', title: 'Furnish a building', done: 'I put in some furniture', minProbability: 0.55,
  description: 'Put beds, chairs, tables and other furniture inside a house or building that already stands. Not for building a new one, and not for lamp posts or flower beds.',
  examples: ['put a bed in the house', 'put a lamp in the house', 'decorate the house', 'make me a bed'],
  params: {
    piece: {
      kind: 'choice', label: 'Furniture', default: 'furniture',
      options: [
        { id: 'furniture', label: 'furniture', hint: 'furnish' }, { id: 'bed', label: 'bed', clues: 'no bed, nowhere to lie down' }, { id: 'table', label: 'table', hint: 'desk' }, { id: 'chair', label: 'chair', clues: 'nowhere to sit, somewhere to sit' },
        { id: 'bench', label: 'bench' }, { id: 'wardrobe', label: 'wardrobe', hint: 'closet, cupboard' }, { id: 'shelf', label: 'shelf', hint: 'bookshelf' },
        { id: 'rug', label: 'rug', hint: 'carpet' }, { id: 'curtains', label: 'curtains' }, { id: 'picture', label: 'picture', hint: 'painting' }, { id: 'clock', label: 'clock' },
        quiet('floor_lamp', 'reading lamp'),
      ],
    },
    colour: { kind: 'choice', label: 'Colour', default: 'usual', options: [quiet('usual', 'usual', 'No colour was said'), ...['white', 'red', 'yellow', 'green', 'blue', 'purple'].map((c) => quiet(c, c))] },
    where: { kind: 'ref', label: 'Which building', refType: 'object', optional: true },
  },
};
CATALOGUE.push(FURNISH);
