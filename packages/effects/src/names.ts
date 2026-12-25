/** Which of the app's own things a message names, by label, id or other word in the hint, small spelling mistakes and all. */
import { isPlace } from './refs.js';
import type { ActionSpec, ParamSpec } from './types.js';
import { alike, content, core, parts, same, SIZES, words } from './words.js';

type Choice = ParamSpec & { kind: 'choice' };
export interface Named { option: string; from: number; to: number; exact: boolean; quiet: boolean }

const namesOf = (o: Choice['options'][number]): string[][] =>
  [o.label, o.id.replace(/[_-]/g, ' '), ...(o.hint ?? '').split(',')].map((n) => words(n).map(same)).filter((n) => n.length > 0 && n.length <= 3);

/** What the message is about, without where it should be: "a tower next to the pond" names no pond. "Into glass" counts. */
export function about(text: string): string[] {
  const { what, where, to } = parts(core(text).text);
  return words(to ? `${what} ${where}` : what).map(same);
}

/** The options named, without those that are only a part of a longer name: "castle wall" is no castle. */
export function namedOptions(said: string[], p: Choice): Named[] {
  const found: Named[] = [];
  for (const o of p.options) {
    for (const name of namesOf(o)) {
      for (let from = 0; from + name.length <= said.length; from++) {
        const fits = name.map((n, i) => alike(said[from + i]!, n));
        if (fits.every((f) => f > 0)) found.push({ option: o.id, from, to: from + name.length, exact: fits.every((f) => f === 1), quiet: !!o.quiet });
      }
    }
  }
  const size = (n: Named) => n.to - n.from;
  const kept = found.filter((a) => !found.some((b) => b.option !== a.option && b.from <= a.from && b.to >= a.to && (size(b) > size(a) || (b.exact && !a.exact))));
  return kept.filter((a, i) => kept.findIndex((b) => b.option === a.option) === i);
}

/** The first choice of an action: what is asked for. */
export function mainChoice(spec: ActionSpec): [string, Choice] | undefined {
  return Object.entries(spec.params).find((e): e is [string, Choice] => e[1].kind === 'choice');
}

/** It makes something new, somewhere: not a change to a thing that stands. */
export const places = (spec: ActionSpec) => !!mainChoice(spec) && Object.values(spec.params).some(isPlace) && Object.values(spec.params).every((p) => p.kind !== 'ref' || isPlace(p));

/** The one thing to make that another action than this one has by a name in the message. `all`: it says nothing else. */
export function namedElsewhere(text: string, actions: readonly ActionSpec[], not: string): { spec: ActionSpec; param: string; option: string; all: boolean } | undefined {
  const said = about(text);
  const found = actions.filter((a) => a.id !== not && places(a)).flatMap((spec) => {
    const [param, p] = mainChoice(spec)!;
    return namedOptions(said, p).filter((n) => !n.quiet).map((n) => ({ spec, param, ...n }));
  });
  const best = found.filter((a) => !found.some((b) => b.from <= a.from && b.to >= a.to && b.to - b.from > a.to - a.from));
  if (best.length !== 1) return undefined;
  const [one] = best;
  // Words that only describe it, such as "stone", don't make it about something else.
  const describing = Object.values(one!.spec.params).flatMap((p) => (p.kind === 'choice' && p !== mainChoice(one!.spec)![1] ? namedOptions(said, p) : []));
  const left = said.filter((_, i) => (i < one!.from || i >= one!.to) && !describing.some((n) => i >= n.from && i < n.to));
  const rest = content(left.join(' ')).filter((w) => !SIZES.has(w) && !['build', 'make', 'made', 'add', 'plant', 'grow', 'sow', 'want', 'need', 'pip', 'teeny'].includes(w));
  return { spec: one!.spec, param: one!.param, option: one!.option, all: !rest.length };
}

const aliases = new WeakMap<readonly ActionSpec[], Map<string, string[]>>();
/** Other words for the things that can be made, so that "home" is the house that stands there. */
export function aliasesOf(actions: readonly ActionSpec[]): Map<string, string[]> {
  let found = aliases.get(actions);
  if (found) return found;
  found = new Map();
  for (const spec of actions.filter(places)) {
    for (const o of mainChoice(spec)![1].options) {
      const [head] = content(o.label).slice(-1);
      if (head) found.set(head, [...(found.get(head) ?? []), ...(o.hint ?? '').split(',').map((h) => content(h)).filter((h) => h.length === 1).map((h) => h[0]!)]);
    }
  }
  aliases.set(actions, found);
  return found;
}
