import type { Answer, AskContext, AskResult, Decider, Option, Question } from '../decider.js';
import { CHANGE_LAST, CHAT, OTHER, RESERVED, UNCLEAR } from '../intents.js';
import { AGAIN, alike, BIGGER, clean, content, core, leadVerb, parts, PLAIN_VERBS, REFUSES, same, SIZES, SMALLER, statedNumber, verbOf, words } from '../words.js';

const TALK = /^(hi|hiya|hello|hey|yo|good (morning|evening|night|afternoon)|bye|goodbye|see you|thanks|thank you|thx|cool|wow|nice|awesome|great|yay|lol|haha+|yes|no|nope|yeah|ok|okay|sorry|i love you|you('re| are) )\b/;
const QUESTION = /^(what|who|why|how|when|where|which|is|are|do|does|did|was|were|have you|tell me|knock)\b/;

/** Works offline: words, small typos, and the app's own labels, hints and examples. Always the last in the chain. */
export class RulesDecider implements Decider {
  readonly name = 'rules';
  readonly isModel = false;

  async ask(questions: Question[], text: string, context: AskContext): Promise<AskResult> {
    const answers: Record<string, Answer> = {};
    for (const q of questions) {
      const answer = q.kind === 'choice' && q.role === 'intent' ? intent(q.options, text, context)
        : q.kind === 'choice' ? (q.role === 'ref' ? only(q.options, choice(q.options, text)) : choice(q.options, text))
        : q.kind === 'score' ? score(q, text)
        : null;
      if (answer) answers[q.id] = answer;
      else if (q.mayBeUnstated) answers[q.id] = { value: null, probability: 0.8 };
    }
    return { answers };
  }
}

/** What the rules make of one question, for code that wants a first look without asking anybody. */
export const guess = (q: Question & { kind: 'choice' }, text: string, context: AskContext): Answer | null => (q.role === 'intent' ? intent(q.options, text, context) : choice(q.options, text));

/** The verbs that an action's title and examples start with. A group has those of its actions instead. */
function leads(o: Option): Set<string> {
  // "What" is no verb, or "what can you do?" would ask for whatever has "what can I explore" as an example.
  return new Set([...(o.phrases ?? [o.label]), ...(o.examples ?? [])].map(leadVerb).filter((v) => v && v !== 'what'));
}

/** "Put a door on the house" and "add a door to the house" come to the same. "Give me a door" is something else. */
const gist = (text: string) => {
  const rest = core(text).text;
  const handed = /\bgive (me|us)\b/.test(rest);
  return [...new Set(content(rest).map((w) => (handed && w === 'give' ? w : verbOf(w))))].sort().join(' ');
};

function intent(options: Option[], text: string, context: AskContext): Answer {
  const { text: request, asked } = core(text, context.helperName);
  const said = clean(text);
  const all = words(request);
  const actions = options.filter((o) => !RESERVED.includes(o.id));
  const verbs = new Map(actions.map((a) => [a.id, leads(a)]));
  const first = verbOf(all[0] ?? '');
  const known = PLAIN_VERBS.has(first) || [...verbs.values()].some((v) => v.has(first));
  const verb = known ? first : '';
  // A verb such as "remove" settles it. After "make" or "add", the noun does.
  const telling = verb !== '' && !PLAIN_VERBS.has(verb);
  // "A big castle" is a request too. "I like your castle" isn't.
  const statement = /^(the|that|this|those|these)\b.* (is|are|was|were|looks?|seems?)\b/.test(request);
  const short = all.length <= 5 && !statement && !QUESTION.test(request) && !TALK.test(said) && !/^(i|you|he|she|we|they|my|your|see|look)\b/.test(request);
  const requests = known || asked || short;

  const { what, where, to } = parts(request);
  const nouns = content(what).filter((w) => verbOf(w) !== verb);
  const places = content(where);
  // "In the house" is about something in one that stands, not about a new house.
  const within = /\b(in|inside|into) (the|my|our|your|this|that)\b/.test(request);
  const vocabulary = new Map(actions.map((a) => [a.id, (a.vocabulary ?? []).flatMap(content)]));
  const best = (word: string, among: string[]) => Math.max(0, ...among.map((v) => alike(word, v)));
  const uses = (word: string) => actions.filter((a) => best(word, vocabulary.get(a.id)!) > 0).length;

  // In "a castle wall" or "a castle with a tower", one noun only describes the other, and counts for less.
  const spoken = words(what).map(same);
  const isThing = (w: string | undefined) => w !== undefined && uses(w) > 0;
  const withAt = spoken.indexOf('with');
  const described = (w: string) => {
    const at = spoken.indexOf(w);
    if (withAt > 0 && at > withAt && spoken.slice(0, withAt).some(isThing)) return 0.25;
    return isThing(w) && isThing(spoken[at + 1]) ? 0.4 : 1;
  };

  // "Castle" is the whole name of one thing and only part of "castle wall", so it counts for less there.
  const named = (a: Option, w: string) => (a.vocabulary ?? []).some((v) => { const [first, second] = content(v); return first === w && second === w; });
  const partOnly = (a: Option, w: string) => !named(a, w) && actions.some((b) => named(b, w));
  const fairShare = (a: Option, w: string) => (partOnly(a, w) ? 0.5 : 1) / Math.max(1, uses(w) - actions.filter((b) => partOnly(b, w) && best(w, vocabulary.get(b.id)!) > 0).length);

  // "Flower bed" and "lamp post" are names of their own: neither a bed nor a lamp.
  const heard = words(what);
  const pairs = heard.slice(1).map((w, i) => `${heard[i]} ${w}`).filter((p) => content(p).length === 2);
  const wholeName = (a: Option) => pairs.some((p) => (a.vocabulary ?? []).some((v) => clean(v).includes(p)));

  // A question can be meant for an action whose examples are questions: it begins like one of them and names the same.
  const topic = (t: string) => content(t).filter((w) => !QUESTION.test(w) && w !== 'have');
  const start = (t: string) => words(t).slice(0, 2).join(' ');
  const answers = new Set(QUESTION.test(request) ? actions.filter((a) => a.examples?.some((e) => QUESTION.test(clean(e)) && start(e) === start(request) && topic(e).some((w) => topic(request).includes(w)))).map((a) => a.id) : []);

  const meant = gist(text);
  const scores: Record<string, number> = {};
  for (const a of actions) {
    const matches = verbs.get(a.id)!.has(verb);
    let points = verb && matches ? (telling ? 6 : 2) : 0;
    const factor = telling && !matches ? 0.15 : 1;
    for (const [list, weight] of [[nouns, 3], [places, to ? 3 : within ? 0.2 : 0.8]] as const) {
      for (const w of list) {
        const inOptions = best(w, vocabulary.get(a.id)!);
        points += factor * weight * (list === nouns ? described(w) : 1) * (inOptions ? inOptions * fairShare(a, w) : best(w, content([a.label, ...(a.examples ?? []), ...(a.phrases ?? [])].join(' '))) * 0.2);
      }
    }
    if (wholeName(a)) points += factor * 3;
    if ([...(a.examples ?? []), ...(a.phrases ?? [])].some((e) => clean(e) === said || core(e).text === request || gist(e) === meant)) points += 6;
    scores[a.id] = answers.has(a.id) ? points + 6 : requests ? points : points * 0.25;
  }

  // "Make it snow" is something of its own, whatever was made before.
  const own = actions.some((a) => a.examples?.some((e) => core(e).text === request && !/bigger|smaller/.test(e)));
  if (!own && options.some((o) => o.id === CHANGE_LAST)) {
    const pointing = /\b(it|that|this|them|one|bigger|smaller|taller|again|another)\b/.test(request);
    const compares = BIGGER.test(request) || SMALLER.test(request);
    const change = options.find((o) => o.id === CHANGE_LAST)!;
    // "Make it stone", but not "build a wall around it".
    const fits = verb !== 'build' && verb !== 'add' && nouns.some((w) => best(w, (change.vocabulary ?? []).flatMap(content)) > 0);
    // "Another tree" names something new, so it's an ordinary request.
    if (pointing && !telling && (compares ? /\b(it|that|this|them|one)\b/.test(request) || all.length <= 2 : fits ? /\b(it|that|this|them)\b/.test(request) : AGAIN.test(request) && nouns.length === 0)) scores[CHANGE_LAST] = 8;
  }

  const talks = TALK.test(said) || TALK.test(request);
  // "Stop fighting" reads like a refusal, but an app may have it as something to do.
  const halt = actions.find((a) => a.examples?.some((e) => /^stop /.test(e) && `${request} `.startsWith(`${clean(e)} `)));
  if (halt) scores[halt.id] = 12;
  scores[CHAT] = halt ? 0 : answers.size ? 1.5 : REFUSES.test(request) || REFUSES.test(said) ? 12 : talks && !(known || asked) ? 5 : QUESTION.test(request) && !known ? 5 : !requests ? 1.5 : 0;
  scores[UNCLEAR] = 0.9;

  const offered = new Set(options.map((o) => o.id));
  const ranked = Object.entries(scores).filter(([id]) => offered.has(id)).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return { value: UNCLEAR, probability: 0 };
  const [top, second] = [ranked[0]!, ranked[1]];
  const share = (points: number, rival: number) => points / (points + rival + 0.4);
  return {
    value: top[0], probability: share(top[1], second?.[1] ?? 0),
    ranked: ranked.map(([value, points], i) => ({ value, probability: share(points, i ? top[1] : second?.[1] ?? 0) })),
  };
}

/** Two trees are the same to the rules, so they don't pick one. */
function only(options: Option[], answer: Answer | null): Answer | null {
  const plain = (label: string) => content(label.replace(/\d+/g, '')).join(' ');
  const picked = options.find((o) => o.id === answer?.value);
  return picked && options.some((o) => o !== picked && plain(o.label) === plain(picked.label)) ? null : answer;
}

function choice(options: Option[], text: string): Answer | null {
  const { what, where, to } = parts(core(text).text);
  // "Next to the stone house" says nothing about what to build. "Set it to night" does.
  return pick(options, words(what).map(same)) ?? (to ? pick(options, words(where).map(same)) : null);
}

function pick(options: Option[], said: string[]): Answer | null {
  let found: { id: string; points: number; at: number; hits: number } | null = null;
  for (const o of options) {
    if (o.id === OTHER) continue;
    const names = [...content(o.label), ...content(o.id.replace(/[_-]/g, ' '))];
    // "Too big" is no "tall beacon": a size in a hint says nothing about which one is meant.
    const hints = content(o.hint ?? '').filter((h) => !SIZES.has(h));
    const scored = said.map((w) => Math.max(0, ...names.map((n) => alike(w, n)), ...hints.map((h) => alike(w, h) * 0.8)));
    // Between equals, the one that more of the words fit: "diamond ore" is not just any ore.
    const hits = scored.filter((n) => n > 0).length;
    scored.forEach((points, at) => {
      if (points > 0 && (!found || points > found.points + 0.05 || (points > found.points - 0.05 && hits > found.hits))) found = { id: o.id, points, at, hits };
    });
  }
  // "Huge", where the largest there is is "Large".
  if (!found && said.includes('huge')) {
    const large = options.find((o) => content(`${o.label} ${o.id}`).includes('large'));
    if (large) return { value: large.id, probability: 0.7 };
  }
  const result = found as { id: string; points: number } | null;
  return result && { value: result.id, probability: Math.min(0.95, 0.5 + result.points * 0.45) };
}

function score(q: { min: number; max: number }, text: string): Answer | null {
  const said = words(text).map(same);
  const stated = statedNumber(text);
  if (stated !== null) return { value: Math.round(Math.min(q.max, Math.max(q.min, stated))), probability: 0.8 };
  const at = said.includes('huge') ? 1 : said.includes('large') ? 0.75 : said.includes('small') ? 0.15 : null;
  return at === null ? null : { value: Math.round(q.min + at * (q.max - q.min)), probability: 0.6 };
}
