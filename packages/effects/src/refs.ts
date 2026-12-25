import type { Candidate, ParamSpec } from './types.js';
import { alike, clean, content, core, parts, words } from './words.js';

export type RefAnswer =
  | { how: 'named' | 'pointed' | 'previous'; id: string }
  /** More than one fits, or words are left that could name one: ask. */
  | { how: 'ask'; among: Candidate[]; guess?: string }
  /** Something is named that isn't there. */
  | { how: 'unknown'; words: string }
  | { how: 'unstated' };

/** Is this parameter a "where", such as `at`, or a "what", such as `target`? */
export const isWhere = (name: string, param: ParamSpec) =>
  /^(at|to|near|where|place|position|location|spot|destination)$/i.test(name) || (param.kind === 'ref' && /^(place|position|location|spot)$/i.test(param.refType));

const score = (label: string, said: string[]) => {
  const names = content(label);
  return names.length ? names.reduce((sum, n) => sum + Math.max(0, ...said.map((w) => alike(w, n))), 0) / Math.sqrt(names.length) : 0;
};

/** Works out "this tree", "it", "here" and "by the pond" without a model. */
export function resolveRef(
  name: string, param: ParamSpec & { kind: 'ref' }, text: string, candidates: readonly Candidate[], previous: string | undefined, helper?: string,
): RefAnswer {
  const fitting = candidates.filter((c) => c.refType === param.refType);
  const focused = fitting.find((c) => c.focused)?.id;
  const place = isWhere(name, param);
  const split = parts(core(text, helper).text);
  // In "put a door on it" the door is what to add, and "it" is what is meant.
  const { what, where } = param.onto && split.where ? { what: `put ${split.where}`, where: '' } : split;
  const asked = words(what);
  const own = place ? where : asked.length > 1 ? asked.slice(1).join(' ') : what; // The verb names nothing.
  const said = content(own);

  const all = clean(text);
  // "The tree by the river to here": the river only says which tree. But "there by the river" is the river.
  if (place && focused && /\bhere\b|\bto there\b/.test(all)) return { how: 'pointed', id: focused };

  const ranked = fitting.map((c) => ({ c, points: score(c.label, said) })).filter((r) => r.points > 0).sort((a, b) => b.points - a.points);
  if (ranked.length) {
    const top = ranked.filter((r) => r.points > ranked[0]!.points - 0.01).map((r) => r.c);
    const pick = top.length === 1 ? top[0] : top.find((c) => c.focused) ?? top.find((c) => c.id === previous);
    if (pick) return { how: 'named', id: pick.id };
    const nearest = [...top].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))[0]!;
    return { how: 'ask', among: top, guess: nearest.id };
  }

  if (place) {
    if (/\b(here|there|where i('m| am) (looking|pointing|standing)|this (place|spot)|that (place|spot))\b/.test(all)) {
      const id = focused ?? previous;
      if (id) return { how: focused ? 'pointed' : 'previous', id };
    }
    return { how: 'unstated' };
  }
  if (/\b(this|that|these|those)\b/.test(what)) {
    const id = focused ?? previous;
    if (id) return { how: focused ? 'pointed' : 'previous', id };
  } else if (/\b(it|them)\b/.test(what)) {
    // "It" is what was talked about last. Only then what is in view.
    const id = previous ?? focused;
    if (id) return { how: previous ? 'previous' : 'pointed', id };
  }
  return asked.length > 1 && said.length ? { how: 'unknown', words: own } : { how: 'unstated' };
}

/** "Next to the tree": the thing it should be beside, when that isn't a place the parameter can hold. */
export function findNear(text: string, candidates: readonly Candidate[], previous: string | undefined, earlierCall: number | undefined): { call: number } | { candidate: string } | undefined {
  const { where, to } = parts(core(text).text);
  if (!where) return undefined;
  if (/^(it|that|this|them|this one|that one)$/.test(where)) {
    if (to) return undefined;
    if (earlierCall !== undefined) return { call: earlierCall };
    const id = previous ?? candidates.find((c) => c.focused && c.refType === 'object')?.id;
    return id ? { candidate: id } : undefined;
  }
  const said = content(where);
  const best = candidates.map((c) => ({ c, points: score(c.label, said) })).filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || Number(b.c.focused ?? false) - Number(a.c.focused ?? false) || (a.c.distance ?? Infinity) - (b.c.distance ?? Infinity))[0];
  return best && { candidate: best.c.id };
}
