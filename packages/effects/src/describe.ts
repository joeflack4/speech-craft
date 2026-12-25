import { isBlocked, reasonsFor } from './limits.js';
import { mainChoice, namedOptions } from './names.js';
import type { ActionCall, ActionSpec, Candidate, Limits } from './types.js';
import { words, same } from './words.js';

/** Things to suggest, made by code: examples of what the app can do, and can do now. */
export function ideas(actions: readonly ActionSpec[], limits?: Limits): string[] {
  return actions.flatMap((a) => {
    if (isBlocked(limits, a)) return [];
    const main = mainChoice(a);
    const why = main ? reasonsFor(limits, a.id, main[0]) : {};
    // "Make it bigger" and the like need something to have been made first.
    const now = a.examples.find((e) => !/\b(it|that|this)\b/.test(e) && !(main && namedOptions(words(e).map(same), main[1]).some((n) => Object.hasOwn(why, n.option))));
    return now && !a.changes ? [now] : [];
  });
}

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`);

/** One line for each thing the helper can do, with an example. */
export function describeCatalogue(actions: readonly ActionSpec[]): string {
  return actions
    .map((a) => {
      const main = Object.values(a.params).find((p) => p.kind === 'choice');
      const kinds = main?.kind === 'choice' ? ` (${list(main.options.slice(0, 8).map((o) => o.label.toLowerCase()))}${main.options.length > 8 ? ', and more' : ''})` : '';
      return `- ${a.title}${kinds}${a.examples[0] ? `. Try: "${a.examples[0]}"` : ''}`;
    })
    .join('\n');
}

/** A short spoken version. */
export function describeBriefly(actions: readonly ActionSpec[], limits?: Limits): string {
  const examples = ideas(actions, limits).slice(0, 4).map((e) => `"${e}"`);
  return examples.length ? `You can say things like ${list(examples)}.` : '';
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** What a call did, in words. */
export function describeCall(call: ActionCall, spec: ActionSpec, candidates: readonly Candidate[]): string {
  const word = (name: string): string => {
    const param = spec.params[name];
    const value = call.params[name];
    if (!param || value === null || value === undefined) return '';
    if (param.kind === 'choice') return param.options.find((o) => o.id === value)?.label.toLowerCase() ?? '';
    if (param.kind === 'ref') return candidates.find((c) => c.id === value)?.label ?? '';
    return String(value);
  };
  if (spec.done) return spec.done.replace(/\{(\w+)\}/g, (_, name: string) => word(name)).replace(/\s+/g, ' ').trim();
  const details = Object.keys(spec.params).filter((n) => spec.params[n]!.kind !== 'ref').map(word).filter(Boolean);
  return `${lowerFirst(spec.title)}${details.length ? ` (${details.join(', ')})` : ''}`;
}
