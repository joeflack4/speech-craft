/** The recipe book: pictures first, so that it works before reading does. Part of the bag and workbench window. */
import { itemDef, type CraftRecipe } from '@speech-craft/shared';
import { itemIcon } from './item-icons';
import { itemLabel, setLabel } from './label';

export interface Book {
  recipes: CraftRecipe[];
  have(item: string): number;
  /** Where the player is crafting, such as 'workbench'. */
  place?: string;
  /** Ids of recipes to mark as new. */
  fresh: ReadonlySet<string>;
  craft(id: string, all: boolean): void;
}

const name = (item: string) => itemDef(item)?.name ?? item;

export function picture(item: string, count?: string | number, cls = ''): HTMLElement {
  const span = document.createElement('span');
  span.className = `pic ${cls}`;
  span.append(itemIcon(item));
  if (count !== undefined) {
    const em = document.createElement('em');
    em.textContent = String(count);
    span.append(em);
  }
  return span;
}

/** Whether it can be made right here with what is held. */
const ready = (book: Book, r: CraftRecipe) =>
  (r.place === undefined || (r.place === book.place && r.place !== 'furnace')) && Object.entries(r.inputs).every(([item, n]) => book.have(item) >= n);

export function recipeBook(book: Book): HTMLElement {
  const list = document.createElement('div');
  list.className = 'recipes';
  if (!book.recipes.length) {
    const start = document.createElement('p');
    start.className = 'start';
    start.append(picture('log'), ' Dig some wood to start your book.');
    list.append(start);
    return list;
  }
  // New ones first, then what can be made now.
  const order = (r: CraftRecipe) => (book.fresh.has(r.id) ? -1 : ready(book, r) ? 0 : r.place === 'furnace' ? 2 : 1);
  for (const recipe of [...book.recipes].sort((a, b) => order(a) - order(b))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.recipe = recipe.id;
    button.disabled = !ready(book, recipe);
    if (book.fresh.has(recipe.id)) button.className = 'new';
    const needs = Object.entries(recipe.inputs);
    const at = recipe.place && recipe.place !== book.place ? `. Use a ${recipe.place}` : '';
    const needed = needs.map(([item, n]) => `${n} ${name(item).toLowerCase()}`).join(' and ');
    button.setAttribute('aria-label', `${recipe.name}: ${needed}${at}`);
    setLabel(button, () => {
      const made = itemLabel({ ...recipe.output });
      return { ...made, name: recipe.name, lines: [`Needs ${needed}`, ...made.lines.filter((l) => !l.startsWith('Uses left')), ...(at ? [at.slice(2)] : [])] };
    });
    const row = document.createElement('span');
    row.className = 'how';
    for (const [item, n] of needs) row.append(picture(item, `${Math.min(book.have(item), n)}/${n}`, book.have(item) >= n ? 'got' : 'short'));
    const arrow = document.createElement('i');
    arrow.textContent = '➜';
    row.append(arrow, picture(recipe.output.item, recipe.output.count > 1 ? `×${recipe.output.count}` : undefined, 'made'));
    const words = document.createElement('small');
    words.textContent = recipe.name;
    button.append(row, words);
    // Where it has to be made, when that isn't here.
    if (at) button.append(picture(recipe.place!, undefined, 'where'));
    button.onclick = (e) => book.craft(recipe.id, e.shiftKey);
    list.append(button);
  }
  return list;
}
