/**
 * What more there is to understanding a sentence where no model can be asked: talk is told from requests, a thing is
 * known by what it is for, a complaint about something that stands asks for a change, and two close readings are asked
 * about. The words it goes by are the catalogue's `clues`. It only picks from the catalogue, and `fill` does the rest.
 */
import { ASKING_ABOUT, doubt, nameOf as naming, sought } from './careful.js';
import { heard, stem, stems } from './clues.js';
import type { DeciderChain } from './decider.js';
import { ideas } from './describe.js';
import { CHANGE_LAST, UNCLEAR } from './intents.js';
import { isBlocked } from './limits.js';
import { about, mainChoice, namedOptions, places } from './names.js';
import { isPlace } from './refs.js';
import { accept, fill, type StepInput, type StepResult } from './steps.js';
import type { Style } from './styles/index.js';
import type { ActionCall, ActionSpec, ParamSpec, TraceEntry } from './types.js';
import { alike, BIGGER, clean, content, core, same, SMALLER, words } from './words.js';

/** An answer that a "yes", "the first one" or its name takes up. */
export interface Offered { name: string; call: ActionCall }
export interface Understood { results: StepResult[]; offered?: Offered[] }

type Choice = ParamSpec & { kind: 'choice' };
/** One thing the message may ask for. `told`: the words that say so. */
interface Reading { spec: ActionSpec; param?: string; option?: string; points: number; told: string[] }

/** The start of a question that asks for nothing. "Can you" and "can there be" ask for something. */
const QUESTION = /^(what(?! about)|why|how(?! about)|who|when|where|which|is|are(?! you able)|was|were|do(?! (a|an|some|another|that|it|this|the)\b)|does|did|has|have you|would you rather|can(?! (you|u|we|i|there|the|that|my|it)\b)|will(?! you\b))\b/;
/** Somebody telling about themselves or what they think. */
const TELLING = new RegExp(`^(${[
  "i (wish i (had|was|were)|want to be (a|an)|would love to be|am going to be|am a|like|love|think|know|saw|had|went|was|used to|have been|nearly|almost|dreamt?|remember|can't believe|don't like (maths|school)|am (\\d|six|seven|eight|nine))",
  "i'm (so |very )?(happy|sad|\\d|six|seven|scared of)", '(my|our) (\\w+ )?\\w+ (says|said|is|are|has|was|likes|have)', 'we (built|went|saw|had|have a)', "(you|that's|that is|that was|it was|there was)",
  'once upon', 'knock knock', 'when i (grow|was|am)', "i'm (going to be )?(a|an)", '(daddy|mummy|mum|dad|nan|grandma|grandpa|teacher) (is|has|says|said|went)', 'we are (doing|learning)', 'i (got|have|had|lost) (a|an|my)', 'i know (a|how)', '.* (at (my )?(school|home|work)|next door|in class|on holiday|on tv|yesterday)\\b', '(tell|sing|read) (me|us)', '\\w+ are (not )?real', '(good ?night|good ?bye|bye bye now|see you)',
].join('|')})\\b`);
const REFUSAL = /^(please )?(don't|do not|never|no don't)\b|^i (don't|do not) want (a|an|any|to)\b/;
const STARTS = /\b(can|could) (you|we|i)\b|\bi (want|need)\b|\b(make|build)\b/g;
const BEFORE_STARTS = /\b(do i|to|i|you|we|can|could|and|or)$/;
/** Words that show something is wanted. */
const ASKS = /\b(can|could) (you|we|i|there)\b|\bi (want|wanna|need|wish|would like)\b|\bi'd (like|love)\b|\bwe (want|need)\b|\bcould we\b|\b(make|build|give) (me|us|a|an|some|one|two)\b|\bwould be (so |really |very )?(cool|nice|fun|lovely|good|great)\b|\b(somebody|someone) (should|needs)\b|\bhow about\b|^(a|an|some) \w|\bneeds (a|an|some|somewhere)\b|\bwe should (have|make|build)\b|\blet's have\b|\bwould be (good|better)\b|\bcould (the|it)\b|\bi (really )?wanna\b|\bi'd really\b|^do \w+ (stuff|things?)\b|^(hang|put|stick|pop|hand|pass|give|dig|plant|grow|fetch|bring|light|magic) /;

/** A sentence that starts by naming a thing, or by saying what to do with one. */
const BARE = /^(a|an|some|something|somewhere|lots|more|another|one more) /;
/** A wish, a lack or a complaint. A single telling word only counts beside one of these. */
const WANTING = /\b(need|needs|want|wants|wish|too|so|nowhere|no|nothing|can't|cannot|should|would|could|keeps?|please|i'm|it's|make|let's)\b/;

/** "I like your hat, can you make a bridge": only what comes after the remark is asked. */
function asked(text: string): string {
  for (const found of text.matchAll(STARTS)) {
    const [head, tail] = [text.slice(0, found.index).trim(), text.slice(found.index)];
    if (head && !BEFORE_STARTS.test(head) && (TELLING.test(head) || /^(look|oh|ok(ay)?|so|guess what|that was|i'm bored|wow|cool)\b/.test(head))) return tail;
  }
  return text;
}

const refs = (spec: ActionSpec) => Object.values(spec.params).filter((p) => p.kind === 'ref');
/** It changes a thing that stands. */
const onThings = (spec: ActionSpec) => !places(spec) && refs(spec).some((p) => p.kind === 'ref' && p.refType === 'object' && !p.optional);
const mainOf = (spec: ActionSpec) => mainChoice(spec) ?? undefined;

/** The things that stand which are spoken of, by the last word of their names. "A house" is a new one, "the house" isn't. */
function standing(said: string, input: StepInput): string[] {
  const heads = new Set(input.candidates.filter((c) => c.refType === 'object').map((c) => content(c.label.split(/,| (?:you|i) /)[0]!).at(-1)!));
  const all = words(said.replace(/'s\b/g, ''));
  return [...heads].filter((head) => all.some((w, at) => (alike(same(w), head) > 0 || (head === 'house' && w === 'home'))
    && !/^(a|an|some|another)$/.test(all[at - 1] ?? '') && !/^(a|an|some|another)$/.test(all[at - 2] ?? '')));
}

/** The changes to a thing that stands which the message may ask for. */
function changes(said: string, text: string, input: StepInput): Reading[] {
  const stemmed = stems(text);
  // "Put this tree next to the tower": what stands is put somewhere else, and no new one is made.
  const moved = /^(put|place|stick) (this|that|the) (\w+ )?(house|tower|tree)\b.*\b(next to|near|by|beside|behind|over there|here)\b/.test(text);
  return input.actions.filter(onThings).flatMap((spec): Reading[] => {
    const own = heard(stemmed, spec.clues);
    if (moved && spec.changes?.param === 'at') return [{ spec, points: 3, told: [] }];
    const main = mainOf(spec);
    if (!main) return own.length ? [{ spec, points: own.length, told: own }] : [];
    const [param, p] = main;
    const options = p.options.map((o) => ({ option: o.id, told: heard(stemmed, o.clues) })).filter((o) => o.told.length).sort((a, b) => b.told.length - a.told.length);
    // "The house would look nicer in red": a material, and a wish about how it is.
    const material = spec.changes && spec.changes.param === spec.changes.by && /\b(be|look|looks|want|wants|need|needs|should|would|make|paint|lick|nicer|prefer|turn)\b/.test(text)
      ? namedOptions(about(said), p) : [];
    if (material.length === 1 && standing(said, input).length) return [{ spec, param, option: material[0]!.option, points: 3, told: [] }];
    const [best] = options;
    if (best) return [{ spec, param, option: best.option, points: own.length + best.told.length, told: [...own, ...best.told] }];
    return own.length ? [{ spec, points: own.length, told: own }] : [];
  }).sort((a, b) => b.points - a.points);
}

/** The new things, and whatever else is no change to a thing that stands, which the message may ask for. */
function wishes(said: string, text: string, input: StepInput, spoken: readonly string[]): { clued: Reading[]; named: Reading[] } {
  const stemmed = stems(text);
  const names = about(said).map((w) => (spoken.includes(w) || (w === 'home' && spoken.includes('house')) ? '-' : w));
  const handed = /\b(give|hand|can i (have|get))\b/.test(text);
  const crafted = /\bcraft\b/.test(text);
  const clued: Reading[] = [];
  const named: Reading[] = [];
  for (const spec of input.actions.filter((a) => !onThings(a) && !a.changes)) {
    const own = heard(stemmed, spec.clues);
    const main = mainOf(spec);
    if (own.length) clued.push({ spec, points: own.length, told: own });
    if (!main) continue;
    const [param, p] = main;
    for (const o of p.options) {
      const told = heard(stemmed, o.clues);
      if (told.length) clued.push({ spec, param, option: o.id, points: told.length, told });
    }
    if (spec.id === 'give_block' && !handed) continue;
    for (const n of namedOptions(names, p)) {
      if (n.quiet && !(spec.id === 'give_block' && handed) && !(spec.id === 'craft_item' && crafted)) continue;
      named.push({ spec, param, option: n.option, points: (n.exact ? 3 : 2.5) + (n.to - n.from - 1), told: names.slice(n.from, n.to) });
    }
  }
  const best = (list: Reading[]) => list.sort((a, b) => b.points - a.points);
  return { clued: best(clued), named: best(named) };
}

const label = (r: Reading) => (mainOf(r.spec)?.[1] as Choice | undefined)?.options.find((o) => o.id === r.option)?.label.toLowerCase();
function nameOf(r: Reading): string {
  const thing = label(r);
  if (thing && (places(r.spec) || r.spec.id === 'craft_item' || r.spec.id === 'give_block')) return /s$/.test(thing) ? thing : `${/^[aeiou]/.test(thing) ? 'an' : 'a'} ${thing}`;
  return thing && !onThings(r.spec) ? thing : r.spec.title.toLowerCase().replace('something', 'it');
}

/** The call for a reading, with everything filled in from the message. */
async function callFor(chain: DeciderChain, input: StepInput, r: Reading, trace: TraceEntry[]): Promise<StepResult> {
  const known = r.param && r.option !== undefined ? { [r.param]: { value: r.option, probability: 1 } } : {};
  return fill(chain, input, r.spec, trace, { known }, true);
}

/** "Do you want a slide, or a playground?", with what each answer would do. */
async function either(chain: DeciderChain, input: StepInput, readings: Reading[], before: string, trace: TraceEntry[]): Promise<Understood | null> {
  const offered: Offered[] = [];
  for (const r of readings) {
    if (offered.length === 2 || (r.option !== undefined && isBlocked(input.limits, r.spec))) continue;
    const found = await callFor(chain, input, r, []);
    if (found.kind === 'call' && !offered.some((o) => o.name === nameOf(r))) offered.push({ name: nameOf(r), call: found.call });
  }
  if (!offered.length) return null;
  const [one, two] = offered;
  const about = two ? `${one!.name}, or ${two.name}` : one!.name;
  const question = before ? `${before} I can do ${about}. ${two ? 'Which one?' : 'Shall I?'}` : readings[0] && onThings(readings[0].spec) ? `Should I ${about}?` : `Do you want ${about}?`;
  trace.push({ stage: 'intent', step: input.step, decider: 'code', answer: UNCLEAR, note: `asks: ${offered.map((o) => o.name).join(' or ')}` });
  return { results: [{ kind: 'clarify', question }], offered };
}

/** Something was asked for and nothing fits: says what was taken from it, and two things that can be done. */
async function instead(chain: DeciderChain, input: StepInput, said: string, trace: TraceEntry[]): Promise<Understood | null> {
  const wanted = /\b(?:a|an|some) ((?:\w+ ){0,2}\w+)$/.exec(said.replace(/\b(please|for me|for us|here|there|now)\b.*$/, '').trim())?.[1];
  const stemmed = new Set(stems(said).filter((w) => w.length > 3));
  const near: Reading[] = [];
  const spare: Reading[] = [];
  for (const spec of input.actions.filter(places)) {
    const [param, p] = mainOf(spec)!;
    for (const o of p.options) {
      const shared = stems(`${o.label} ${o.hint ?? ''} ${o.clues ?? ''}`).filter((w) => stemmed.has(w)).length;
      (shared ? near : spare).push({ spec, param, option: o.id, points: shared, told: [] });
    }
  }
  // Two from the code's own list, where nothing is near.
  const usual = ideas(input.actions.filter(places), input.limits).flatMap((e) => spare.filter((r) => e.includes(label(r)!)));
  return either(chain, input, [...near.sort((a, b) => b.points - a.points), ...usual, ...spare], wanted ? `I think you'd like ${/^[aeiou]/.test(wanted) ? 'an' : 'a'} ${wanted}, but I don't know how to make that.` : "I'm not sure how to do that one.", trace);
}

/** The offer that the message takes up: "yes", "the second one" or its name. */
export function takenUp(text: string, offered: readonly Offered[], yes: RegExp): Offered | undefined {
  const said = clean(text);
  if (words(said).length > 6) return undefined;
  if (yes.test(said) || /^((yes|yeah|ok) )?((the )?(first|1st)( one)?|that one)( please)?$/.test(said)) return offered[0];
  if (/^((yes|yeah|ok) )?(the )?(second|2nd|other|last)( one)?( please)?$/.test(said)) return offered[1];
  const found = offered.filter((o) => o.name && content(o.name).filter((w) => !['large', 'small', 'build', 'it'].includes(w)).some((w) => content(said).some((s) => alike(s, w) > 0)));
  return found.length === 1 && content(said).length <= content(found[0]!.name).length + 1 ? found[0] : undefined;
}

/** A clause that says what something is wanted for. It doesn't say what is wanted. */
const PURPOSE = /\s+(so (that )?(i|we|they|he|she|it|you|(the|my) \w+)('m| \w+)? (can|could|will|would|may|might|don't|won't|am|are|be)\b|so i'm\b|because\b|cos\b).*$/;

/** One sentence, understood without a model, with nothing done that isn't clearly meant. */
export async function understand(chain: DeciderChain, style: Style, given: StepInput, trace: TraceEntry[]): Promise<Understood> {
  const full = clean(given.text);
  const head = full.replace(PURPOSE, '');
  let found = await reading(chain, style, head === full ? given : { ...given, text: head }, trace);
  let faint = false;
  // Nothing but the purpose says what is meant: then it can only be asked about.
  if (head !== full && !found.offered && found.results.every((r) => r.kind !== 'call')) [found, faint] = [await reading(chain, style, given, trace), true];
  const offered = [...(found.offered ?? [])];
  const results = found.results.map((result): StepResult => {
    if (result.kind !== 'call') return result;
    // What was just made, changed or made again, was judged when it was first asked for.
    const { last } = given;
    const main = (call: ActionCall) => Object.values(call.params)[0];
    if (result.replaces !== undefined || result.call.amends || (last && !faint && result.call.action === last.call.action && main(result.call) === main(last.call))) return result;
    const spec = given.actions.find((a) => a.id === result.call.action)!;
    const why = doubt(result.call, given, faint ? full : clean(head)) ?? (faint ? { ask: `Do you want ${naming(spec, result.call)}?`, call: result.call, name: naming(spec, result.call) } : null);
    if (!why) return result;
    trace.push({ stage: 'validate', step: given.step, decider: 'code', answer: why === 'talk' ? 'chat' : 'asks', note: 'not sure enough to do it' });
    if (why === 'talk') return { kind: 'chat' };
    if (why.call) offered.push({ name: why.name!, call: why.call });
    return { kind: 'clarify', question: why.ask };
  });
  return { results, ...(offered.length ? { offered } : {}) };
}

/** What a sentence reads as. What the chosen style makes of it counts where nothing here says better. What the chosen style makes of it counts where nothing here says better. */
async function reading(chain: DeciderChain, style: Style, given: StepInput, trace: TraceEntry[]): Promise<Understood> {
  const full = clean(given.text);
  const text = asked(full);
  const input = text === full ? given : { ...given, text };
  const said = core(text, input.helper).text;
  const talk = (): Understood => {
    trace.push({ stage: 'intent', step: input.step, decider: 'code', answer: 'chat', note: 'talk' });
    return { results: [{ kind: 'chat' }] };
  };
  const usual = async () => ({ results: await style.decide(chain, input, trace) });
  if (!said) return usual();

  const spoken = standing(said, input);
  const stemmed = stems(text);
  if (REFUSAL.test(text) && !changes(said, text, input).some((r) => r.told.includes('anymor'))) return usual();
  if (QUESTION.test(text) || ASKING_ABOUT.test(text) || (!core(text, input.helper).asked && QUESTION.test(said))) {
    // Only an action that is asked about in a question is done for one.
    const answers = input.actions.filter((a) => a.examples.some((e) => QUESTION.test(clean(e))) && heard(stemmed, a.clues).length);
    if (answers.length === 1) return { results: [await fill(chain, input, answers[0]!, trace)] };
    const found = await usual();
    const does = found.results.every((r) => r.kind === 'call' && input.actions.find((a) => a.id === r.call.action)!.examples.some((e) => QUESTION.test(clean(e))));
    // "Where is my nuzzlet", with none about, still gets its answer.
    const missed = found.results.every((r) => r.kind === 'clarify') && input.actions.some((a) => a.examples.some((e) => QUESTION.test(clean(e))) && sought(a, input, content(text)));
    return does || missed ? found : talk();
  }

  // "Make it huge", "too tiny", "i wanted it red": about what was just made.
  const own = changes(said, text, input);
  const [change, rival] = own;
  if (input.last && !spoken.length && (/\b(it|that|that's|thats)\b/.test(said) || words(said).length <= 3)) {
    const meant = change?.option === 'bigger' || change?.option === 'smaller' ? `make it ${change.option}` : undefined;
    const material = /\b(wanted|meant|paint)\b/.test(said) || /\bit (to be )?(pink or )?\w+$/.test(said);
    // "Make it snow" is something of its own, whatever was made before.
    const itsOwn = input.actions.some((a) => a.examples.some((e) => core(e).text === said && !/bigger|smaller/.test(e)));
    if (!itsOwn && (meant || material || /\b(huge|tiny)\b/.test(said))) {
      const about = { ...input, text: meant && !BIGGER.test(said) && !SMALLER.test(said) ? meant : text };
      const found = await accept(chain, about, { value: CHANGE_LAST, probability: 1 }, trace);
      if (found.kind === 'call') return { results: [found] };
    }
  }
  if (change && (spoken.length || (!input.last && input.step === 0 && words(said).length <= 6 && /\b(it|its)\b/.test(said)))) {
    if (rival && rival.points === change.points && rival.spec !== change.spec) return (await either(chain, input, [change, rival], '', trace)) ?? usual();
    return { results: [await callFor(chain, input, change, trace)] };
  }
  // "That tree is in the way" may be gone or moved: both are asked, and neither is done.
  if (spoken.length && /\bin (the|my|our) way\b/.test(said)) {
    const both = ['remove_object', 'move_object'].flatMap((id) => input.actions.filter((a) => a.id === id).map((spec) => ({ spec, points: 1, told: [] })));
    const found = await either(chain, input, both, '', trace);
    if (found) return found;
  }
  if (TELLING.test(text)) return talk();

  const found = await usual();
  // What can't be had is said, and a question about something particular stands. Neither is turned into something else.
  if (found.results.some((r) => r.kind === 'clarify' && (r.limited || (!/\b(a|an|some|another) /.test(said) && !/^(I'm not sure|Did you want me to|Can you say|I didn't|Which \w+ would)/.test(r.question))))) return found;
  // Something to do to a thing is no wish for a new one: "remove the dragon" must not build a dragon. Nor where it was already asked which.
  const doing = /^(remove|delete|destroy|move|rotate|copy|undo|take|get rid|swing|knock|chop)\b/.test(said);
  const all = wishes(said, text, input, spoken);
  const makes = (r: Reading) => places(r.spec);
  const [clued, named] = doing ? [all.clued.filter((r) => !makes(r)), all.named.filter((r) => !makes(r))] : [all.clued, all.named];
  const call = found.results.find((r) => r.kind === 'call')?.call;
  const spec = call && input.actions.find((a) => a.id === call.action);
  const picked = call && spec ? call.params[mainOf(spec)?.[0] ?? ''] : undefined;
  // "Get that tree out of here" is about the one that stands: no new one is made of it, and what should happen is asked.
  const head = call && spec && places(spec) ? content(label(picked === undefined ? { spec, points: 0, told: [] } : { spec, option: String(picked), points: 0, told: [] }) ?? '').at(-1) : undefined;
  if (head && spoken.includes(head) && new RegExp(`\\b(the|that|this|my|our) (\\w+ )?${head}`).test(said) && !new RegExp(`\\b(a|an|some|another|new|more) (\\w+ )?${head}`).test(said)) {
    const both = ['remove_object', 'move_object'].flatMap((id) => input.actions.filter((a) => a.id === id).map((spec) => ({ spec, points: 1, told: [] })));
    return (await either(chain, input, both, '', trace)) ?? talk();
  }
  // "Take that dragon away", where there is none, must not take away what happens to be pointed at.
  const absent = spec?.id === 'remove_object' && !spoken.length && all.named.find((r) => places(r.spec));
  if (absent) return { results: [{ kind: 'clarify', question: `I can't see "${label(absent)}". Can you point at what you mean?` }] };
  const [best, next] = clued;
  if (best && (best.points > 1 || ASKS.test(text) || WANTING.test(text) || BARE.test(said) || words(said).length <= 4)) {
    const agrees = call && best.spec.id === call.action && (best.option === undefined || best.option === picked);
    if (agrees) return found;
    // A name that was said outright stays, unless it's part of what says otherwise: "all this rain is boring".
    const byName = named.some((n) => n.spec.id === call?.action && n.option === picked && !n.told.every((w) => best.told.includes(stem(w))));
    if (byName) return found;
    const close = next && next.points === best.points && (next.spec !== best.spec || next.option !== best.option);
    const asSaid = named.find((n) => clued.some((c) => c.points === best.points && c.spec === n.spec && c.option === n.option));
    if (asSaid) return { results: [await callFor(chain, input, asSaid, trace)] };
    if (!call || best.points > 1) {
      // Time and weather are one change to the whole world, and the first fits as well as any.
      if (close && !call && !(best.spec === next.spec && !places(best.spec))) return (await either(chain, input, clued, '', trace)) ?? found;
      if (close && call) return found;
      return { results: [await callFor(chain, input, best, trace)] };
    }
    return found;
  }
  const [first, second] = named;
  // What was chosen takes nothing that's in the message: "bring on the flowers" names no animal.
  const meant = input.candidates.filter((c) => Object.values(call?.params ?? {}).includes(c.id)).flatMap((c) => content(c.label));
  const nothingNamed = !call || !spec || (!mainOf(spec) && !/\b(it|him|her|them)\b/.test(said) && !content(said).some((w) => meant.some((m) => alike(w, m) > 0)));
  if (first && nothingNamed && (ASKS.test(text) || BARE.test(said) || words(said).length <= 3)) {
    if (second && second.points === first.points && second.spec !== first.spec) return (await either(chain, input, named, '', trace)) ?? found;
    return { results: [await callFor(chain, input, first, trace)] };
  }
  // Never only chat where something was asked for.
  if (!call && !spoken.length && ASKS.test(text) && found.results.every((r) => r.kind === 'chat' || (r.kind === 'clarify' && !r.limited && r.question.startsWith("I'm not sure")))) {
    return (await instead(chain, input, said, trace)) ?? found;
  }
  return found;
}
