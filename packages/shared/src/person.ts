/**
 * What a player can look like: a pick from each of these lists. On the wire and in the browser's storage a look is a
 * short text, one letter or digit for each part in the order of LOOK_PARTS. So only ever add to the end of a list, and new
 * parts at the end of LOOK_PARTS: what is saved then keeps its meaning. No list says who anything is for.
 */

/** Names are for screen readers and tooltips. Colours are 0xrrggbb. */
export interface Choice { readonly name: string; readonly colour?: number }
const named = (...names: string[]): Choice[] => names.map((name) => ({ name }));
const colours = (list: Record<string, number>): Choice[] => Object.entries(list).map(([name, colour]) => ({ name, colour }));

const CLOTH = colours({
  Cream: 0xf6ead2, Mustard: 0xe3a93c, Terracotta: 0xcf6a48, Berry: 0xb23a55, Rose: 0xe79aa6, Lilac: 0xa996d3,
  Navy: 0x34436b, Denim: 0x5b83b0, 'Sky blue': 0x9ccbe0, Teal: 0x3c8c88, Sage: 0x93b086, Forest: 0x3f6b4c,
  Cocoa: 0x7a5441, Charcoal: 0x43434e, Stone: 0xb0aaa3, White: 0xfbf9f4,
});

export const LOOK_PARTS = {
  skin: colours({
    Porcelain: 0xfde3d3, Ivory: 0xf9d5b8, Peach: 0xf2c19c, Sand: 0xe5ad82, Honey: 0xd59a69, Caramel: 0xbd7f50,
    Amber: 0xa4683e, Chestnut: 0x85512f, Cocoa: 0x683d26, Espresso: 0x4a2b1d,
  }),
  hair: named('Tidy crop', 'Tousled', 'Bob with a fringe', 'Long and straight', 'Long and wavy', 'Ponytail', 'Bunches', 'Top bun', 'Two buns', 'Curls', 'Afro', 'Two braids', 'Locs', 'Buzz cut', 'No hair'),
  hairColour: colours({
    Black: 0x2a2430, 'Dark brown': 0x4b3128, Brown: 0x79492e, Chestnut: 0x9c5532, Ginger: 0xcf6f33, 'Dark blond': 0xb98d52,
    Blond: 0xebc67a, Silver: 0xc9ccd6, White: 0xf4f0ea, 'Rose pink': 0xe58fa6, Lavender: 0xa88fd6, 'Ocean blue': 0x4f86c2,
    Mint: 0x7cc4ad, Burgundy: 0x8a3048,
  }),
  eyes: named('Round', 'Tall', 'Bright', 'Almond', 'Sleepy', 'Dots', 'Smiling'),
  eyeColour: colours({ Brown: 0x7b4a2b, 'Dark brown': 0x46291d, Hazel: 0x9a7434, Green: 0x4f8f5b, Blue: 0x3f83c4, Grey: 0x76889b, Violet: 0x7f62bd, Amber: 0xcf8a2c }),
  mouth: named('Smile', 'Big smile', 'Small', 'Cat smile', 'Calm', 'Surprised'),
  cheeks: named('Blush', 'Freckles', 'Blush and freckles', 'Plain'),
  outfit: named('T-shirt and shorts', 'Hoodie', 'Dungarees', 'Dress', 'Skirt and blouse', 'Raincoat', 'Striped jumper', 'Tunic', 'Cardigan', 'Tracksuit'),
  colour: CLOTH,
  second: CLOTH,
  shoes: CLOTH,
  hat: named('Nothing', 'Beanie', 'Cap', 'Sun hat', 'Beret', 'Flower', 'Bow', 'Hair band', 'Headscarf', 'Headphones'),
  glasses: named('Nothing', 'Round glasses', 'Square glasses', 'Sunglasses'),
  neck: named('Nothing', 'Scarf', 'Bandana', 'Necklace'),
  ears: named('Nothing', 'Hearing aids', 'Earrings', 'Cochlear implant'),
  extra: CLOTH,
  /** Small differences of width only (person-shape.ts). The first is what everybody had before there was a choice. */
  body: named('Even', 'Broad shoulders', 'Broad hips'),
} as const satisfies Record<string, readonly Choice[]>;

export type LookPart = keyof typeof LOOK_PARTS;
/** Which one of each list. */
export type Look = Record<LookPart, number>;
export const PART_NAMES = Object.keys(LOOK_PARTS) as LookPart[];

/** What is used where a look says nothing that is known. */
export const STARTER: Look = {
  skin: 3, hair: 1, hairColour: 2, eyes: 0, eyeColour: 0, mouth: 0, cheeks: 0, outfit: 2, colour: 7, second: 1, shoes: 12, hat: 0,
  glasses: 0, neck: 0, ears: 0, extra: 2, body: 0,
};

export const writeLook = (look: Look): string => PART_NAMES.map((part) => look[part].toString(36)).join('');

/** Reads a look from anywhere, however damaged: what isn't known becomes what `otherwise` has. */
export function readLook(text: unknown, otherwise: Look = STARTER): Look {
  const from = typeof text === 'string' ? text : '';
  return Object.fromEntries(PART_NAMES.map((part, i) => {
    const pick = /^[0-9a-z]$/.test(from[i] ?? '') ? parseInt(from[i], 36) : NaN;
    return [part, pick < LOOK_PARTS[part].length ? pick : otherwise[part]];
  })) as Look;
}

/** Colours that go well together: main, second, shoes, extra. */
const SETS = [[7, 0, 12, 2], [2, 0, 12, 11], [10, 15, 12, 1], [6, 1, 13, 1], [1, 6, 12, 3], [11, 0, 12, 2], [3, 0, 13, 0], [5, 15, 6, 4], [9, 0, 12, 1], [4, 15, 12, 9], [13, 14, 2, 2], [0, 12, 12, 10], [8, 15, 6, 6], [14, 6, 13, 3]];
/** Natural hair is more likely than a colour from a pot, and black and brown more likely than the rest. */
const HAIRS = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13];

/** A look that goes together, from a source of numbers from 0 to 1. */
export function randomLook(random: () => number): Look {
  const of = <T>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const any = (part: LookPart) => Math.min(LOOK_PARTS[part].length - 1, Math.floor(random() * LOOK_PARTS[part].length));
  const [colour, second, shoes, extra] = of(SETS);
  const now = (chance: number, part: LookPart) => (random() < chance ? any(part) : 0);
  // A headscarf is for whoever chooses one.
  const hat = now(0.4, 'hat');
  return {
    skin: any('skin'), hair: random() < 0.04 ? 14 : Math.min(13, any('hair')), hairColour: of(HAIRS), eyes: any('eyes'), eyeColour: any('eyeColour'), mouth: any('mouth'), cheeks: any('cheeks'),
    outfit: any('outfit'), colour, second, shoes, hat: hat === 8 ? 0 : hat, glasses: now(0.25, 'glasses'), neck: now(0.25, 'neck'), ears: now(0.15, 'ears'), extra, body: any('body'),
  };
}

/** The look of somebody who has none, always the same for the same id. */
export function lookFor(id: string): Look {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  const look = randomLook(() => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
  // A body is only ever chosen, or rolled by somebody who asks.
  return { ...look, body: 0 };
}
