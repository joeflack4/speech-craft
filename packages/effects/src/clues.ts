/** Matching the catalogue's `clues`: phrases whose words are all in a sentence, close together. */
import { words } from './words.js';

/** Unlike `same`, "bigger" stays apart from "big": "a small house" asks for nothing to get smaller. */
export const stem = (word: string) => {
  const w = word.length > 4 && word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word;
  const cut = w.length > 4 ? w.replace(/(?:ing|ed)$/, '').replace(/([b-df-hj-np-tv-z])\1$/, '$1') : w;
  return cut.length > 3 ? cut.replace(/e$/, '') : cut;
};
export const stems = (text: string) => words(text).filter((w) => !/^(a|an|the|to|of|my|your|our)$/.test(w)).map(stem);

const read = new Map<string, string[][]>();
function phrasesOf(clues: string): string[][] {
  let found = read.get(clues);
  if (!found) read.set(clues, (found = clues.split(',').map(stems).filter((w) => w.length > 0)));
  return found;
}

/** The words of the phrases that are in what was said, given as stems. */
export function heard(said: string[], clues: string | undefined): string[] {
  const found = new Set<string>();
  for (const wanted of phrasesOf(clues ?? '')) {
    const near = wanted.every((w) => said.includes(w)) && said.some((_, from) => wanted.every((w) => said.slice(from, from + wanted.length + 3).includes(w)));
    if (near) wanted.forEach((w) => found.add(w));
  }
  return [...found];
}
