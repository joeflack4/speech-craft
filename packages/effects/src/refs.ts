import type { Candidate, ParamSpec } from './types.js';
import { alike, clean, content, core, parts, words } from './words.js';

export type RefAnswer =
  | { how: 'named' | 'pointed' | 'previous'; id: string }
  /** More than one fits, or words are left that could name one: ask. */
  | { how: 'ask'; among: Candidate[]; guess?: string }
  /** Something is named that isn't there. */
  | { how: 'unknown'; words: string }
  /** "It" could be one of several, is gone, or isn't made yet: ask, and don't guess. */
  | { how: 'unclear'; question: string }
  | { how: 'unstated' };

/** What an earlier sentence of the same message was about. */
export type Mentioned = { ids: string[]; name?: string } | { made: true } | { lost: string };

const NAMED = /\b(?:the|that|this|those|these|my|your|a|an) ([a-z]+)\b/g;
/** "That looks silly" and "the last one" name nothing. */
const NOTHING = /^(look|seem|get|got|go|went|need|suck|was|were|ha|should|doe|doesn't|isn't|wa|last|first|same|other|whole|way|bit|lot)$/;

/** Which things of this kind a sentence names, or that it names something that isn't there. */
export function mentions(text: string, refType: string, candidates: readonly Candidate[]): Mentioned | undefined {
  const said = content(text);
  const named = candidates.filter((c) => c.refType === refType).map((c) => ({ id: c.id, head: content(nameOf(c.label)).at(-1), points: score(c.label, said) }))
    .filter((c) => c.head && said.some((w) => alike(w, c.head!) > 0));
  const most = Math.max(...named.map((c) => c.points));
  const best = named.filter((c) => c.points > most - 0.01);
  if (best.length) return { ids: best.map((c) => c.id), name: best[0]!.head! };
  for (const [, name] of clean(text).matchAll(NAMED)) {
    const [noun] = content(name!);
    if (noun && !NOTHING.test(noun)) return { lost: noun };
  }
  return undefined;
}

/** What "it" means after an earlier sentence. Null: that says nothing about it. */
function fromEarlier(named: Mentioned | undefined, fitting: readonly Candidate[], previous: string | undefined): RefAnswer | null {
  if (!named) return null;
  if ('made' in named) return { how: 'unclear', question: "Let me finish that first. Then tell me again, and I'll do the rest!" };
  if ('lost' in named) return { how: 'unclear', question: `I can't see "${named.lost}". Can you point at what you mean?` };
  if (named.ids.length === 1) return { how: 'named', id: named.ids[0]! };
  const pick = fitting.find((c) => c.focused && named.ids.includes(c.id))?.id ?? (previous && named.ids.includes(previous) ? previous : undefined);
  return pick ? { how: 'named', id: pick } : { how: 'unclear', question: `Which ${named.name ?? 'one'} do you mean? Point at it and tell me again.` };
}

/** Is this parameter a "where", such as `at`, or a "what", such as `target`? */
const PLACE = /^(place|position|location|spot)$/i;
export const isWhere = (name: string, param: ParamSpec) =>
  /^(at|to|near|where|place|position|location|spot|destination)$/i.test(name) || (param.kind === 'ref' && PLACE.test(param.refType));
/** A place itself, and not a thing to do something in, such as a building. */
export const isPlace = (param: ParamSpec) => param.kind === 'ref' && PLACE.test(param.refType);

/** "The house" of "the house you built, 21 blocks away". The rest isn't its name: "make it go away" isn't about a tree. */
const nameOf = (label: string) => label.split(/,| (?:you|i|we|the \w+) (?:built|made|added)\b/i)[0]!;

const score = (label: string, said: string[]) => {
  const names = content(nameOf(label));
  return names.length ? names.reduce((sum, n) => sum + Math.max(0, ...said.map((w) => alike(w, n))), 0) / Math.sqrt(names.length) : 0;
};

/** Works out "this tree", "it", "here" and "by the pond" without a model. */
export function resolveRef(
  name: string, param: ParamSpec & { kind: 'ref' }, text: string, candidates: readonly Candidate[], previous: string | undefined, helper?: string, earlier?: Mentioned,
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
    // "On the left": too plain a word to look for elsewhere.
    const side = /^(?:the |my )?(left|right)\b/.exec(where)?.[1];
    const there = side && fitting.find((c) => words(c.label).at(-1) === side);
    if (there) return { how: 'named', id: there.id };
    if (!isPlace(param) && /\b(it|this|that)\b/.test(all)) return fromEarlier(earlier, fitting, previous) ?? { how: 'unstated' };
    return { how: 'unstated' };
  }
  // What the message named before comes before what is pointed at: "I don't like that tower. Make it go away."
  const before = /\b(this|that|these|those|it|them)\b/.test(what) || !said.length ? fromEarlier(earlier, fitting, previous) : null;
  if (before) return before;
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
