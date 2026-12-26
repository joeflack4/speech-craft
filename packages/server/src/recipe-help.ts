/**
 * "How do I make a pickaxe?", answered from the recipe list without a model. Every word of the answer comes from the
 * game's own names; none of the player's words are repeated.
 */
import { BLOCK_LIST, animalHelp, blockItem, bookRecipes, canCraft, farmSource, fishSource, itemDef, meatSource, shownItems, type CraftRecipe, type WorldSettings } from '@speech-craft/shared';

const QUESTION = /^(?:(?:hey|hi|ok|okay|so|and)[, ]+)?(?:pip[,:]? +)?(?:how +(?:(?:do|can|would|should) +(?:i|you|we)|to) +(?:make|craft|get|build)|(?:what(?: +do +i +need|'?s +the +recipe| +is +the +recipe) +|recipe +)(?:to +make|for)) +(?:(?:a|an|some|the|more|my) +)?([a-z ]{2,30}?)(?: +please)?(?: +pip)?[ ?.!]*$/;
/** Other words children use. */
const ALSO: Record<string, string> = { wood: 'log', 'crafting table': 'workbench', 'work bench': 'workbench', light: 'lamp', dew: 'garden_dew' };

const one = (word: string) => word.replace(/s$/, '');
const plain = (text: string) => one(text.toLowerCase().replace(/_/g, ' '));

/**
 * The item meant: by its whole name first, then by its last word. Of several, such as pickaxes, the first that can be
 * made from what is held, or else the first of all, which is the simplest.
 */
function find(said: string, settings: WorldSettings, makeable: (item: string) => boolean): string | undefined {
  const wanted = plain([said, one(said)].map((w) => (Object.hasOwn(ALSO, w) ? ALSO[w] : '')).find(Boolean) ?? said);
  if (wanted === 'block') return;
  const items = shownItems(settings);
  const whole = items.find((i) => plain(i.name) === wanted || plain(i.id) === wanted);
  if (whole) return whole.id;
  const kind = items.filter((i) => plain(i.name.split(' ').at(-1)!) === wanted);
  return (kind.find((i) => makeable(i.id)) ?? kind[0])?.id;
}

/** Names that take an "s" when there are several. */
const COUNTED = new Set(['stick', 'log', 'flower', 'diamond', 'apple', 'arrow', 'moonroot', 'puffgourd', 'sapling', 'ladder', 'door', 'gate', 'trapdoor']);
export const name = (item: string, n = 1) => `${itemDef(item)!.name.toLowerCase()}${n > 1 && COUNTED.has(item) ? 's' : ''}`;
export const listed = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
const needs = (r: CraftRecipe) => listed(Object.entries(r.inputs).map(([item, n]) => `${n} ${name(item, n)}`));

/** Where an item comes from, in one sentence. Storage blocks are not counted as a way to get what is in them. */
export function source(item: string, recipes: CraftRecipe[]): string | undefined {
  const made = recipes.find((r) => r.output.item === item && !r.id.endsWith('_from_block'));
  const title = itemDef(item)!.name;
  const grown = farmSource(item) ?? fishSource(item) ?? meatSource(item);
  if (grown) return grown;
  if (made?.place === 'furnace') return `${title}: put ${name(Object.keys(made.inputs)[0])} in a furnace, with coal or wood to burn.`;
  if (made) return `${title}: you need ${needs(made)}${made.place ? `, at a ${made.place}` : ''}.`;
  if (item === 'berries' || item === 'apple') return `${title}: dig leaves, and sometimes you find some.`;
  const block = BLOCK_LIST.find((b) => blockItem(b.id) !== item && b.dig?.drops?.some((d) => d.item === item)) ?? BLOCK_LIST.find((b) => b.key === item);
  return block && `${title}: dig ${block.name.toLowerCase()}${block.dig?.tier ? ' with a pickaxe' : ''}.`;
}

/** The answer, or null if this isn't a question about making something the game knows. */
export function recipeAnswer(text: string, settings: WorldSettings, have: Readonly<Record<string, number>> = {}): string | null {
  const animals = animalHelp(text, settings);
  if (animals) return animals;
  const said = QUESTION.exec(text.trim().toLowerCase())?.[1];
  if (!said) return null;
  const recipes = bookRecipes(settings);
  const item = find(said, settings, (id) => recipes.some((r) => r.output.item === id && canCraft(r, have)));
  if (!item) return null;
  const first = source(item, recipes);
  if (!first) return null;
  const made = recipes.find((r) => r.output.item === item && !r.id.endsWith('_from_block'));
  const inputs = Object.keys(made?.inputs ?? {});
  // And where to grow what goes into those, such as the goldtuft for dough.
  const crops = inputs.flatMap((input) => Object.keys(recipes.find((r) => r.output.item === input)?.inputs ?? {})).filter(farmSource);
  const more = [...new Set([...inputs, ...crops])].map((input) => source(input, recipes)).filter(Boolean);
  const open = made && !made.place ? ' Press Tab to make it.' : '';
  return `${settings.mode === 'creative' ? 'In survival: ' : ''}${first}${open}${more.length ? ` ${more.join(' ')}` : ''}`;
}
