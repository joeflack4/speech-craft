/** What every style shares: the lists to choose from, and filling in the values of the action that was chosen. */
import type { Answer, AskContext, DeciderChain, Option, Question } from './decider.js';
import { guess } from './deciders/rules.js';
import { describeBriefly } from './describe.js';
import { CHANGE_LAST, CHAT, OTHER, UNCLEAR } from './intents.js';
import { blockedParam, hiddenOptions, isBlocked, reasonsFor, sayLimit } from './limits.js';
import { findNear, isWhere, resolveRef, type Mentioned } from './refs.js';
import type { ActionCall, ActionGroup, ActionSpec, Candidate, Fix, Limited, Limits, ParamSpec, ParamValue, TraceEntry } from './types.js';
import { AGAIN, BIGGER, content, core, SMALLER, statedNumber } from './words.js';

export interface StepInput {
  text: string;
  step: number;
  actions: readonly ActionSpec[];
  candidates: readonly Candidate[];
  context: AskContext;
  /** What "it" means for a kind of thing. */
  previous: (refType: string) => string | undefined;
  /** What the earlier sentences of this message were about, for a kind of thing. */
  earlier?: (refType: string) => Mentioned | undefined;
  /** The call that "make it bigger" would change. `index`: it's from this same turn. */
  last?: { call: ActionCall; index?: number };
  /** The index of the call before this one in the same turn, if there is one. */
  earlierCall?: number;
  sure: number;
  helper: string;
  groups: readonly ActionGroup[];
  limits?: Limits;
  fixes?: Record<string, Record<string, Fix>>;
  /** Keep what `limits` rules out off the lists. */
  filter: boolean;
  hopLimit: number;
}

/** `path`: how it got there, such as build, build_structure. */
export type StepResult = { path?: string[] } & (
  | { kind: 'call'; call: ActionCall; replaces?: number }
  | { kind: 'chat' }
  | { kind: 'clarify'; question: string; limited?: Limited }
);

const listed = (options: string[]) => (options.length < 2 ? options.join('') : `${options.slice(0, -1).join(', ')} or ${options.at(-1)}`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const vocabulary = (a: ActionSpec) => Object.values(a.params).flatMap((p) => (p.kind === 'choice' ? p.options.filter((o) => !o.quiet).map((o) => `${o.label} ${o.id.replace(/[_-]/g, ' ')} ${o.hint ?? ''}`) : p.kind === 'ref' && p.onto ? [p.onto] : []));
export const actionOption = (a: ActionSpec): Option => ({ id: a.id, label: a.title, hint: a.description, examples: a.examples.slice(0, 4), vocabulary: vocabulary(a) });
export const groupOption = (g: ActionGroup, actions: readonly ActionSpec[]): Option => ({
  id: g.id, label: g.label, hint: g.hint, examples: g.examples.slice(0, 4), vocabulary: actions.flatMap(vocabulary), phrases: actions.flatMap((a) => [a.title, ...a.examples]),
});

const lastSpecOf = ({ last, actions }: StepInput) => last && actions.find((a) => a.id === last.call.action);
/** The answers that aren't an action of the app. */
export function otherAnswers(input: StepInput): Option[] {
  const lastSpec = lastSpecOf(input);
  return [
    ...(lastSpec ? [{ id: CHANGE_LAST, label: 'Change or repeat what was made last', hint: 'The message asks for a change to the last thing that was made, such as its size or what it is made of, or for another one like it. Not moving or removing it, and not making something else', examples: ['make it bigger', 'another one'], vocabulary: vocabulary(lastSpec) }] : []),
    { id: CHAT, label: 'Just talking', hint: 'A greeting, a question, thanks, an opinion, or asking not to do something. Nothing should change' },
    { id: UNCLEAR, label: 'Not clear', hint: 'It asks for something, but not clearly one of the other options' },
  ];
}

export interface Menu {
  /** The question's id. */
  id: string;
  ask: string;
  options: Option[];
  /** Options that can't be done now. */
  blocked?: ReadonlySet<string>;
}
const NOTHING: Answer = { value: UNCLEAR, probability: 0 };
const intentQuestion = ({ id, ask }: Menu, options: Option[]) => ({ id, kind: 'choice' as const, role: 'intent' as const, ask, options });
const notListed: Option = { id: OTHER, label: "Something that isn't in this list", hint: 'The message asks for another thing than the ones listed here' };

/** The list to show: all of it, or without what can't be done now. `short`: something was left out. */
export function shown(options: Option[], hidden: ReadonlySet<string> | undefined, input: StepInput, role: 'intent' | 'param'): { options: Option[]; short: boolean } {
  const left = input.filter && hidden?.size ? options.filter((o) => !hidden.has(o.id)) : options;
  if (left.length === options.length || !left.length) return { options, short: false };
  // Named outright: then show everything at once, which saves asking twice.
  const named = guess({ id: '', ask: '', kind: 'choice', role, options }, input.text, input.context);
  if (named && hidden!.has(String(named.value)) && named.probability >= input.sure) return { options, short: false };
  return { options: [...left, notListed], short: true };
}
export const menuQuestion = (menu: Menu, input: StepInput) => {
  const { options, short } = shown(menu.options, menu.blocked, input, 'intent');
  return { question: intentQuestion(menu, options), short };
};

/** Asks one "which of these?". What can't be done is left out at first, and looked at when nothing else fits. */
export async function choose(chain: DeciderChain, input: StepInput, menu: Menu, trace: TraceEntry[], at: { node?: string; hop?: number } = {}): Promise<Answer> {
  const ask = async (question: Question) => (await chain.ask([question], input.text, input.context, trace, { stage: 'intent', step: input.step, ...at }))[menu.id] ?? NOTHING;
  const { question, short } = menuQuestion(menu, input);
  const answer = await ask(question);
  return short && (answer.value === OTHER || answer.value === UNCLEAR || answer.probability < FITS) ? ask(intentQuestion(menu, menu.options)) : answer;
}

/** Every action in one list. */
export const allActions = (input: StepInput): Menu => ({
  id: 'intent', ask: 'What does the `message` ask the helper to do?',
  options: [...input.actions.map(actionOption), ...otherAnswers(input)],
  blocked: new Set(input.actions.filter((a) => isBlocked(input.limits, a)).map((a) => a.id)),
});

const limitedTo = (action: string, param: string, option: string, reason: string): StepResult => ({ kind: 'clarify', question: sayLimit(reason), limited: { action, param, option, reason } });

export interface Extra {
  /** Answers that were asked for ahead of time, by parameter. */
  known?: Record<string, Answer>;
  /** Questions to send along with those about the values, and where their answers go. */
  also?: { questions: Question[]; answers: Record<string, Answer> };
  node?: string;
  hop?: number;
}

/** Takes the answer to "what is wanted?" and does what comes next: talk, ask, change the last thing, or fill in the values. */
export async function accept(chain: DeciderChain, input: StepInput, intent: Answer, trace: TraceEntry[], extra: Extra = {}): Promise<StepResult> {
  const { step, actions, last, limits } = input;
  const lastSpec = lastSpecOf(input);
  if (intent.value === CHAT) return { kind: 'chat' };
  if (intent.value === CHANGE_LAST && last && lastSpec) {
    return intent.probability >= input.sure ? changeLast(chain, input, last, lastSpec, trace) : { kind: 'clarify', question: `Should I change what I just made? Tell me how, like "make it bigger".` };
  }
  const spec = actions.find((a) => a.id === intent.value);
  if (!spec) return { kind: 'clarify', question: `I'm not sure what you'd like. ${describeBriefly(actions)}` };
  if (intent.probability < needed(input, spec)) {
    trace.push({ stage: 'intent', step, decider: 'code', answer: UNCLEAR, note: `not sure enough about ${spec.id}` });
    return { kind: 'clarify', question: `Did you want me to ${lower(spec.title)}? Tell me a little more, like "${spec.examples[0] ?? spec.title}".` };
  }
  const param = blockedParam(limits, spec);
  if (param) {
    const reasons = Object.entries(reasonsFor(limits, spec.id, param));
    if (new Set(reasons.map(([, why]) => why)).size === 1) return limitedTo(spec.id, param, '', reasons[0]![1]);
  }
  return fill(chain, input, spec, trace, extra);
}
/** How sure it has to be of this action. */
export const needed = (input: StepInput, spec: ActionSpec) => Math.max(input.sure, spec.minProbability ?? 0);

const askFor = (name: string, p: ParamSpec): string => `Which "${p.label || name}" does the \`message\` ask for?`;

/** The question about one value, unless code reads it from the text or it's a reference. */
export function valueQuestion(input: StepInput, spec: ActionSpec, name: string, all = false): { question: Question; short: boolean } | null {
  const p = spec.params[name]!;
  if (p.kind === 'ref') return null;
  if (p.kind === 'score') return { question: { id: name, kind: 'score', ask: askFor(name, p), min: p.min, max: p.max, mayBeUnstated: true }, short: false };
  if (p.kind === 'flag') return { question: { id: name, kind: 'yesno', ask: `Does the \`message\` ask for this: ${p.label}?`, mayBeUnstated: true }, short: false };
  const { options, short } = all ? { options: p.options, short: false } : shown(p.options, hiddenOptions(input.limits, spec.id, name, p), input, 'param');
  return { question: { id: name, kind: 'choice', role: 'param', ask: askFor(name, p), options, mayBeUnstated: true }, short };
}

/** Asks for the values that aren't references, all in one call. Null: the user didn't say. */
async function askValues(chain: DeciderChain, input: StepInput, spec: ActionSpec, skip: ReadonlySet<string>, extra: Question[], trace: TraceEntry[], { known: early = {}, also, node, hop }: Extra = {}): Promise<Record<string, Answer>> {
  const known: Record<string, Answer> = {};
  const questions: Question[] = [...extra, ...(also?.questions ?? [])];
  const short = new Set<string>();
  const scores = Object.values(spec.params).filter((p) => p.kind === 'score').length;
  for (const [name, p] of Object.entries(spec.params)) {
    if (skip.has(name) || p.kind === 'ref') continue;
    if (p.kind === 'score') {
      // Reading a number is code's work. A model is asked only when no number is there.
      const stated = scores === 1 ? statedNumber(input.text) : null;
      if (stated !== null) {
        known[name] = { value: Math.min(p.max, Math.max(p.min, stated)), probability: 1 };
        trace.push({ stage: 'params', step: input.step, decider: 'code', question: name, answer: known[name].value, probability: 1 });
        continue;
      }
    }
    const made = valueQuestion(input, spec, name)!;
    if (made.short) short.add(name);
    if (early[name]) known[name] = early[name];
    else questions.push(made.question);
  }
  // Without the surroundings: "something out of glass" became a bridge because there was a river.
  const { summary: _, ...context } = input.context;
  const at = { stage: 'params' as const, step: input.step, ...(node === undefined ? {} : { node }), ...(hop === undefined ? {} : { hop }) };
  const answers = { ...known, ...(questions.length ? await chain.ask(questions, input.text, context, trace, at) : {}) };
  for (const { id } of also?.questions ?? []) if (answers[id]) also!.answers[id] = answers[id];
  // Nothing on the short list fits well: it may be one of those that can't be done now, and those must not become another thing.
  const again = [...short].filter((name) => {
    const [a, p] = [answers[name], spec.params[name]!];
    return !a || a.value === OTHER || (a.value === null ? p.kind === 'choice' && p.default === undefined : a.probability < FITS);
  });
  if (again.length) Object.assign(answers, await chain.ask(again.map((name) => valueQuestion(input, spec, name, true)!.question), input.text, context, trace, at));
  for (const name of again) if (answers[name]?.value === OTHER) delete answers[name];
  return answers;
}

/** Below this, an answer from a list with things left out is checked against the whole list. */
const FITS = 0.7;
/** Below this, a value is a guess, and the default is better. */
const LIKELY = 0.4;
const stated = (a: Answer | undefined): ParamValue | undefined => (a && a.value !== null && (typeof a.value === 'boolean' || a.probability >= LIKELY) ? a.value : undefined);

/** "The boulder", where there is a "big rock". */
const SURE_OF_THING = 0.85;
const closeCall = (among: readonly Candidate[]) => {
  const [near, next] = among.map((c) => c.distance ?? 0).sort((a, b) => a - b);
  return near !== undefined && next !== undefined && near > next * 0.6;
};

export async function fill(chain: DeciderChain, input: StepInput, spec: ActionSpec, trace: TraceEntry[], more: Extra = {}): Promise<StepResult> {
  const { text, step, candidates } = input;
  const note = (question: string, answer: unknown, how: string) => trace.push({ stage: 'params', step, decider: 'code', question, answer, note: how });

  const params: Record<string, ParamValue> = {};
  const defaulted: string[] = [];
  const extra: Question[] = [];
  const guesses: Record<string, string | undefined> = {};
  const unsure = new Set<string>();
  for (const [name, p] of Object.entries(spec.params)) {
    if (p.kind !== 'ref') continue;
    const fitting = candidates.filter((c) => c.refType === p.refType);
    const found = resolveRef(name, p, text, candidates, input.previous(p.refType), input.helper, input.earlier?.(p.refType));
    if ('id' in found) {
      params[name] = found.id;
      note(name, found.id, found.how);
    } else if (found.how === 'unclear') {
      if (!p.optional) return { kind: 'clarify', question: found.question };
    } else if ((found.how === 'ask' || found.how === 'unknown') && fitting.length) {
      const among = found.how === 'ask' ? found.among : fitting;
      // The nearest one is a fair guess, unless it's hard to take back and another is about as near.
      guesses[name] = found.how === 'ask' && !(spec.minProbability && closeCall(found.among)) ? found.guess : undefined;
      if (found.how === 'ask' && !guesses[name]) unsure.add(name);
      // Close ones first: a model gets at most 40.
      const sorted = [...among].sort((a, b) => Number(b.focused ?? false) - Number(a.focused ?? false) || (a.distance ?? Infinity) - (b.distance ?? Infinity)).slice(0, 40);
      extra.push({
        id: name, kind: 'choice', role: 'ref', ask: `Which "${p.label || name}" does the \`message\` mean?`, mayBeUnstated: true,
        options: sorted.map((c) => ({ id: c.id, label: c.label, hint: [c.focused ? 'The user points at this one' : '', c.distance !== undefined ? `${Math.round(c.distance)} away` : ''].filter(Boolean).join(', ') })),
      });
      if (found.how === 'unknown') guesses[`${name}?`] = found.words;
    }
  }

  const values = await askValues(chain, input, spec, new Set(), extra, trace, more);
  /** Impossible now, so say why instead of doing something else. */
  const limit = (name: string) => {
    const why = reasonsFor(input.limits, spec.id, name)[String(params[name])];
    return why === undefined ? undefined : limitedTo(spec.id, name, String(params[name]), why);
  };
  for (const [name, p] of Object.entries(spec.params)) {
    if (name in params) continue;
    const given = values[name];
    // What isn't there by that name, or could be several, takes a surer answer before it's changed.
    const doubtful = p.kind === 'ref' && spec.minProbability && given && given.probability < (guesses[`${name}?`] ? SURE_OF_THING : unsure.has(name) ? spec.minProbability : 0);
    const value = doubtful ? undefined : stated(given);
    if (value !== undefined) {
      params[name] = value;
      const limited = limit(name);
      if (limited) return limited;
      continue;
    }
    if (p.kind === 'ref') {
      const unknown = guesses[`${name}?`];
      if (guesses[name]) params[name] = guesses[name]!;
      else if (unknown) return { kind: 'clarify', question: `I can't see "${unknown}". Can you point at what you mean?` };
      else if (unsure.has(name)) return { kind: 'clarify', question: 'Which one do you mean? Point at it and tell me again.' };
      else if (p.optional) params[name] = null;
      else {
        const usual = candidates.find((c) => c.refType === p.refType && c.focused)?.id ?? input.previous(p.refType);
        if (!usual) return { kind: 'clarify', question: isWhere(name, p) ? 'Where should I do that? Point at a spot and tell me again.' : 'Which one do you mean? Point at it and tell me again.' };
        params[name] = usual;
      }
    } else if (p.kind === 'choice') {
      if (p.default === undefined && p.options.length > 1) {
        return { kind: 'clarify', question: `Which ${lower(p.label || name)} would you like: ${listed(possible(p.options, reasonsFor(input.limits, spec.id, name)).slice(0, 6).map((o) => lower(o.label)))}?` };
      }
      params[name] = p.default ?? p.options[0]!.id;
      const limited = limit(name);
      if (limited) return limited;
    } else params[name] = p.default;
    defaulted.push(name);
    note(name, params[name], 'default: the user didn\'t say');
  }

  const call: ActionCall = { action: spec.id, params, ...(defaulted.length ? { defaulted } : {}) };
  const place = Object.entries(spec.params).find(([name, p]) => isWhere(name, p));
  if (place && (defaulted.includes(place[0]) || params[place[0]] === null)) {
    const near = findNear(text, candidates, input.previous('object'), input.earlierCall);
    if (near) {
      call.near = near;
      note('near', near, 'beside what the user named');
    }
  }
  return { kind: 'call', call };
}

const possible = <T extends { id: string }>(options: T[], why: Record<string, string>) => { const left = options.filter((o) => !Object.hasOwn(why, o.id)); return left.length ? left : options; };

const isOrdered = (name: string, p: ParamSpec) =>
  p.kind === 'score' || (p.kind === 'choice' && (p.ordered ?? /\b(size|scale|height|length|width|depth|amount|speed)\b/i.test(`${name} ${p.label}`)));

/** "Make it bigger", "make it stone", "another one". */
async function changeLast(chain: DeciderChain, input: StepInput, last: { call: ActionCall; index?: number }, spec: ActionSpec, trace: TraceEntry[]): Promise<StepResult> {
  const { step, candidates } = input;
  const said = core(input.text, input.helper).text;
  const params = { ...last.call.params };
  const again = AGAIN.test(said);
  const direction = BIGGER.test(said) ? 1 : SMALLER.test(said) ? -1 : 0;
  const compared = new Set<string>();
  let atLimit = false;
  if (direction) {
    const entry = Object.entries(spec.params).find(([name, p]) => isOrdered(name, p));
    if (entry) {
      const [name, p] = entry;
      compared.add(name);
      if (p.kind === 'choice') {
        const at = p.options.findIndex((o) => o.id === params[name]);
        const next = p.options[at + direction];
        if (next) params[name] = next.id;
        else atLimit = true;
      } else if (p.kind === 'score') {
        const by = Math.max(1, Math.round((p.max - p.min) / 5));
        const next = Math.min(p.max, Math.max(p.min, (params[name] as number) + direction * by));
        atLimit = next === params[name];
        params[name] = next;
      }
      trace.push({ stage: 'params', step, decider: 'code', question: name, answer: params[name], note: direction > 0 ? 'one more' : 'one less' });
    }
  }
  const rest = content(said).filter((w) => !['large', 'small', 'set', 'build', 'add'].includes(w) && !BIGGER.test(w) && !SMALLER.test(w));
  if (rest.length || !direction) {
    const values = await askValues(chain, input, spec, compared, [], trace);
    for (const [name, p] of Object.entries(spec.params)) {
      const value = p.kind === 'ref' ? undefined : stated(values[name]);
      if (value !== undefined) params[name] = value;
    }
  }
  // What replaces something that stands is partly paid for by it, so only the app can tell.
  const limited = again || last.index !== undefined
    ? Object.keys(spec.params).flatMap((name) => {
        const why = reasonsFor(input.limits, spec.id, name)[String(params[name])];
        return why === undefined || (!again && params[name] === last.call.params[name]) ? [] : [limitedTo(spec.id, name, String(params[name]), why)];
      })[0]
    : undefined;
  if (limited) return limited;
  if (again) {
    // Another one goes where the user points now, not on top of the first.
    for (const [name, p] of Object.entries(spec.params)) {
      if (p.kind === 'ref') params[name] = candidates.find((c) => c.refType === p.refType && c.focused)?.id ?? params[name]!;
    }
    return { kind: 'call', call: { action: spec.id, params } };
  }
  if (Object.keys(params).every((name) => params[name] === last.call.params[name])) {
    return { kind: 'clarify', question: atLimit ? `That's as ${direction > 0 ? 'big' : 'small'} as I can make it!` : 'What should I change about it?' };
  }
  return last.index !== undefined
    ? { kind: 'call', call: { ...last.call, params }, replaces: last.index }
    : { kind: 'call', call: { action: spec.id, params, amends: true } };
}
