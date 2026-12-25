import type { ChatClient } from './chat.js';
import { DeciderChain, type AskContext, type Decider } from './decider.js';
import { LlmDecider } from './deciders/llm.js';
import { describeBriefly } from './describe.js';
import { checkText, checkWithModel, refusal, type BlockReason, type GuardOptions } from './guard.js';
import { SessionMemory, type Session } from './memory.js';
import type { Persona } from './persona.js';
import { writeReply } from './reply.js';
import { reasonsFor, sayLimit } from './limits.js';
import { findNear, isPlace, isWhere, mentions, type Mentioned } from './refs.js';
import { aliasesOf, mainChoice, namedElsewhere } from './names.js';
import { joinNames, segment } from './segment.js';
import { takenUp, understand, type Offered } from './offline.js';
import { tidy } from './spelling.js';
import { hostile } from './careful.js';
import { clean, core, isRequest, REMARK, timesSaid, YES } from './words.js';
import type { StepInput, StepResult } from './steps.js';
import { HOPS, styleOf } from './styles/index.js';
import type { ActionCall, ActionGroup, ActionSpec, Decision, ExecResult, Limited, OnProgress, Reply, Thinking, TraceEntry, TurnEngine, TurnInput } from './types.js';
import { checkCall } from './validate.js';
import { describeCall } from './describe.js';

export interface PipelineOptions {
  actions: readonly ActionSpec[];
  /** The kinds of request, for the styles that ask for that first. */
  groups: readonly ActionGroup[];
  /** How it decides when a turn doesn't say. */
  thinking: Thinking;
  persona: Persona;
  deciders: readonly Decider[];
  /** Writes replies and helps to split requests. Null: templates and rules only. */
  client: ChatClient | null;
  guard: GuardOptions;
  /** Messages also go to a service outside this process. */
  sent?: boolean;
  /** The answer to "what can you do?". */
  help?: string;
  memory: SessionMemory;
  maxSteps: number;
  maxCalls: number;
  minProbability: number;
}

/** Where it went, such as build, build_structure, castle. */
function pathOf(result: StepResult, actions: readonly ActionSpec[]): string[] {
  const limited = result.kind === 'clarify' ? result.limited : undefined;
  const call = result.kind === 'call' ? result.call : undefined;
  const action = call?.action ?? limited?.action;
  const spec = actions.find((a) => a.id === action);
  const main = Object.entries(spec?.params ?? {}).find(([, p]) => p.kind === 'choice' && p.default === undefined)?.[0];
  const value = limited?.option ?? (main && call ? String(call.params[main]) : undefined);
  const path = result.path ?? [];
  return [
    ...path, ...(action && path.at(-1) !== action ? [action] : []), ...(value ? [value] : []),
    ...(limited ? ["can't be done now"] : result.kind === 'clarify' ? ['asks'] : result.kind === 'chat' && path.at(-1) !== 'chat' ? ['chat'] : []),
  ];
}

/** What the last sentence that was about something of this kind was about. */
function earlierIn(told: { text: string; calls: ActionCall[] }[], refType: string, actions: readonly ActionSpec[], candidates: TurnInput['context']['candidates']): Mentioned | undefined {
  for (const { text, calls } of [...told].reverse()) {
    for (const call of [...calls].reverse()) {
      const params = Object.entries(actions.find((a) => a.id === call.action)?.params ?? {});
      const target = params.find(([name, p]) => p.kind === 'ref' && p.refType === refType && !isPlace(p) && typeof call.params[name] === 'string');
      if (target) return { ids: [call.params[target[0]] as string] };
      // It was only just asked for, so it can't be pointed at yet.
      const makes = params.some(([, p]) => isPlace(p)) && params.some(([, p]) => p.kind === 'choice') && !params.some(([, p]) => p.kind === 'ref' && !isPlace(p));
      if (makes) return { made: true };
    }
    const named = mentions(text, refType, candidates);
    if (named) return named;
  }
  return undefined;
}

/** For a sentence with "it" in it: what that is, in place of what is pointed at. */
function withIt(context: AskContext, text: string, told: { text: string; calls: ActionCall[] }[], actions: readonly ActionSpec[], candidates: TurnInput['context']['candidates']): AskContext {
  if (!told.length || !/\b(it|that|this|them|those|these)\b/i.test(text)) return context;
  for (const refType of new Set(candidates.filter((c) => !isPlace({ kind: 'ref', label: '', refType: c.refType })).map((c) => c.refType))) {
    const named = earlierIn(told, refType, actions, candidates);
    if (!named || !('ids' in named)) continue;
    const { focus: _, ...rest } = context;
    return { ...rest, it: candidates.find((c) => c.id === named.ids[0])!.label };
  }
  return context;
}

/** The same thing said twice in one message. Another house is another house, but one undo is enough, and gone is gone. */
function sameAgain(a: ActionCall, b: ActionCall, spec: ActionSpec, text: string): boolean {
  if (a.action !== b.action) return false;
  if (spec.readsAll) return true;
  const params = Object.entries(spec.params);
  // "It's too big, make it small" is one change to one thing.
  const oneThing = params.some(([name, p]) => p.kind === 'ref' && !isWhere(name, p)) && params.every(([name, p]) => p.kind !== 'ref' || !isWhere(name, p)) && !/\b(again|twice|even|more)\b/i.test(text);
  const once = oneThing || params.every(([name, p]) => (p.kind === 'ref' ? !isWhere(name, p) : p.kind === 'choice' && !params.some(([, q]) => q.kind === 'ref')));
  return once && params.every(([name]) => a.params[name] === b.params[name]);
}
function takeOver(to: ActionCall, from: ActionCall, name: string): void {
  to.params[name] = from.params[name]!;
  to.defaulted = to.defaulted!.filter((n) => n !== name);
}

export const sessionOf = (input: TurnInput) => input.sessionId ?? input.speaker;

/** The agent, running inside the app's own server. */
export class LocalEngine implements TurnEngine {
  private readonly chain: DeciderChain;
  /** Who checks messages. Where the chat model only writes replies, it still gets the message, so it checks it too. */
  private readonly checkers: DeciderChain;
  constructor(private readonly options: PipelineOptions) {
    this.chain = new DeciderChain(options.deciders);
    this.checkers = this.chain.hasModel || !options.client ? this.chain : new DeciderChain([new LlmDecider(options.client)]);
  }

  async decide(given: TurnInput, onProgress: OnProgress = () => {}): Promise<Decision> {
    const { actions, persona, guard, memory, client } = this.options;
    const input = this.withHistory(given);
    const trace: TraceEntry[] = [];
    const blocked = (reason: BlockReason): Decision => ({ kind: 'blocked', calls: [], blocked: { reason }, trace });

    onProgress({ stage: 'guard' });
    const fixed = checkText(input.text, guard);
    trace.push({ stage: 'guard', decider: 'code', question: 'fixed checks', answer: fixed ?? 'fine' });
    if (fixed) return blocked(fixed);

    const { candidates } = input.context;
    const earlier = input.history.slice(-4).map((h) => `${h.role === 'agent' ? persona.name : 'User'}: ${h.text.slice(0, 200)}`);
    const session = memory.get(sessionOf(input));
    const focused = candidates.filter((c) => c.focused);
    const context: AskContext = {
      helperName: persona.name,
      ...(input.context.summary ? { summary: input.context.summary.slice(0, 1000) } : {}),
      ...(focused.length ? { focus: focused.map((c) => c.label).join(', ') } : {}),
      ...(earlier.length ? { earlier } : {}),
      ...(session.last ? { last: session.last.said } : {}),
    };

    // With no model to judge it, an unkind wish is turned down here.
    if (!this.chain.hasModel && (hostile(input.text) || hostile(tidy(input.text, this.options.actions)))) {
      trace.push({ stage: 'guard', decider: 'code', question: 'unkind', answer: 'unsafe' });
      return { kind: 'blocked', calls: [], blocked: { reason: 'unsafe' }, trace };
    }

    // At the same time, to save a second. Nothing that comes out of it is used before the check says yes.
    const guardTrace: TraceEntry[] = [];
    const [bad, planned] = await Promise.all([
      checkWithModel(this.checkers, persona, input.text, context, guard, guardTrace, this.options.sent),
      this.plan(input, context, session, client, onProgress),
    ]);
    trace.push(...guardTrace, ...planned.trace);
    if (bad) return blocked(bad);
    const { trace: _, ...decision } = planned;
    if (decision.focus) onProgress({ stage: 'focus', detail: decision.focus });
    return { ...decision, trace };
  }

  private async plan(input: TurnInput, context: AskContext, session: Session, client: ChatClient | null, onProgress: OnProgress): Promise<Decision> {
    const { recent } = session;
    const lastCall = session.last?.call;
    const { actions, groups, thinking: usual, persona, memory, maxSteps, maxCalls, minProbability } = this.options;
    const { candidates } = input.context;
    const thinking = input.thinking ?? {};
    const style = styleOf(thinking.style, usual.style);
    const filter = thinking.filter ?? usual.filter ?? true;
    const hopLimit = thinking.hopLimit ?? usual.hopLimit ?? HOPS.default;
    const names = thinking.deciders ?? usual.deciders;
    const chain = names ? this.chain.only(names) : this.chain;
    const start = performance.now();
    const trace: TraceEntry[] = [];
    // Where no model reads it, spelling and the like are put right first.
    const offline = !chain.hasModel;
    const guessed = new Map<string, string>();
    const corrected = tidy(input.text, actions, guessed);
    const heard = offline ? corrected : input.text;
    const { steps, cut } = await segment(joinNames(heard, actions), actions, maxSteps, style.splitsItself || (names && !names.includes('llm')) ? null : client, trace);
    onProgress({ stage: 'understanding' });
    const offered = memory.takeOffer(sessionOf(input));
    const taken = offered && takenUp(heard, offered, YES)?.call;
    if (taken) {
      const checked = checkCall(taken, actions, candidates);
      const why = Object.entries(taken.params).map(([name, v]) => reasonsFor(input.limits, taken.action, name)[String(v)]).find(Boolean);
      if (why) return { kind: 'clarify', calls: [], question: sayLimit(why), trace };
      if ('call' in checked) return { kind: 'act', calls: [checked.call], trace: [...trace, { stage: 'path', decider: 'code', answer: ['yes', ...pathOf({ kind: 'call', call: checked.call }, actions)], note: 'what was offered just before' }] };
    }

    const choices: Offered[] = [];
    const calls: ActionCall[] = [];
    const questions: string[] = [];
    const limited: Limited[] = [];
    /** Each sentence and what came of it, for "it" in the ones after. */
    const told: { text: string; calls: ActionCall[] }[] = [];
    const knownIds = new Set(Object.values(lastCall?.params ?? {}).filter((v) => typeof v === 'string'));
    /** What came of sentences that only say how things are. A request for the same thing counts instead. */
    const fromRemarks = new Set<ActionCall>();
    /** Where a sentence that only says how things are was about: "it's dark by the house". */
    let remarked: ActionCall['near'];
    /** What wasn't clear in sentences that asked for nothing: said only if there is nothing else to say. */
    const remarks: string[] = [];
    for (const [step, text] of steps.entries()) {
      const index = calls.length - 1;
      const last = index >= 0 ? { call: calls[index]!, index } : lastCall ? { call: lastCall, ...(session.last?.object ? { object: session.last.object } : {}) } : undefined;
      const remark = steps.length > 1 && REMARK.test(clean(text)) && !core(text, persona.name).asked;
      const changeable = last && actions.find((a) => a.id === last.call.action && !a.changes && Object.values(a.params).some((p) => p.kind === 'choice' || p.kind === 'score'));
      const earlier = (refType: string) => earlierIn(told, refType, actions, candidates);
      const about: StepInput = {
        text, guessed, step, actions, groups, candidates, context: withIt(context, text, told, actions, candidates), earlier, filter, hopLimit, ...(input.limits ? { limits: input.limits } : {}), ...(input.fixes ? { fixes: input.fixes } : {}), sure: minProbability, helper: persona.name,
        previous: (refType) => memory.previous(sessionOf(input), refType, candidates, input.history),
        ...(changeable ? { last } : {}),
        ...(recent && index < 0 ? { recent } : {}),
        ...(index >= 0 ? { earlierCall: index } : {}),
      };
      let found: StepResult[] = [];
      const mark = trace.length;
      if (!offline) found = await style.decide(chain, about, trace);
      // Where the models can't be had, the rules answered in their place: then they read it as they do with no model.
      const asked = trace.slice(mark).filter((t) => (t.stage === 'intent' || t.stage === 'params') && t.decider !== 'code');
      const down = !offline && (chain.resting || asked.some((t) => t.note?.startsWith('failed')))
        && !asked.some((t) => !t.note?.startsWith('failed') && chain.deciders.some((d) => d.isModel && d.name === t.decider));
      if (offline || down) {
        if (!offline && (hostile(input.text) || hostile(corrected))) return { kind: 'clarify', calls: [], question: refusal('unsafe', persona, describeBriefly(actions)), trace };
        const understood = await understand(offline ? chain : chain.only([]), style, offline ? about : { ...about, text: tidy(text, actions), guessed }, trace);
        found = understood.results;
        choices.push(...(understood.offered ?? []));
      }
      const own: ActionCall[] = [];
      told.push({ text, calls: own });
      /** A part that isn't done is named, so that nothing is left out without a word. */
      const notDone = (question: string, always = false) => {
        if (steps.length === 1 || always) questions.push(question);
        else if (remark) remarks.push(question);
        else questions.push(`I didn't do "${text.replace(/[\s.!?,]+$/, '')}" yet. ${question}`);
      };
      if (remark) remarked = findNear(text, candidates, undefined, undefined, aliasesOf(actions)) ?? remarked;
      for (const result of found) {
        trace.push({ stage: 'path', step, decider: 'code', answer: pathOf(result, actions) });
        if (result.kind === 'clarify') {
          notDone(result.question, !!result.limited);
          if (result.limited) limited.push(result.limited);
        }
        if (result.kind === 'chat' && steps.length > 1 && !remark && (isRequest(text, persona.name) || namedElsewhere(text, actions, ''))) notDone("I didn't understand that part. Can you say it another way?");
        if (result.kind !== 'call') continue;
        const checked = checkCall(result.call, actions, candidates, knownIds);
        if ('problem' in checked) {
          trace.push({ stage: 'validate', step, decider: 'code', answer: 'dropped', note: checked.problem });
          notDone('Can you say that another way?');
          continue;
        }
        const { call } = checked;
        const at = Object.entries(actions.find((a) => a.id === call.action)!.params).find(([, p]) => isPlace(p))?.[0];
        // "It's gloomy by the tower, stick a lamp there": there is by the tower.
        if (remarked && at && !call.near && (call.defaulted?.includes(at) || /\bthere\b/i.test(text))) call.near = remarked;
        if (result.replaces !== undefined) {
          calls[result.replaces] = call;
          continue;
        }
        const spec = actions.find((a) => a.id === call.action)!;
        if (remark) fromRemarks.add(call);
        // "It's too dark, can we have a light": one light, not one for each sentence.
        const main = mainChoice(spec)?.[0];
        const before = remark || !main ? -1 : calls.findIndex((c) => fromRemarks.has(c) && c.action === call.action && (!!spec.changes || c.params[main] === call.params[main]));
        if (before >= 0) {
          call.near ??= calls[before]!.near;
          calls[before] = call;
          own.push(call);
          continue;
        }
        const same = calls.find((c) => sameAgain(c, call, spec, input.text));
        if (same) {
          if (spec.readsAll) for (const name of Object.keys(spec.params)) if (same.defaulted?.includes(name) && !call.defaulted?.includes(name)) takeOver(same, call, name);
          trace.push({ stage: 'validate', step, decider: 'code', answer: 'dropped', note: 'said twice, so done once' });
          continue;
        }
        own.push(call);
        for (let times = Object.keys(spec.params).length ? 1 : timesSaid(text); times > 0; times--) {
          if (calls.length < maxCalls) calls.push(call);
          else trace.push({ stage: 'validate', step, decider: 'code', answer: 'dropped', note: `more than ${maxCalls} calls` });
        }
      }
    }
    trace.push({
      stage: 'style', decider: 'code', answer: style.id, ms: Math.round(performance.now() - start),
      note: `${input.limits && Object.keys(input.limits).length ? `lists ${filter ? 'without' : 'with'} what can't be done` : 'nothing ruled out'}${style.id === 'graph' ? `, ${hopLimit} hops at most` : ''}`,
    });

    // Only one thing is offered, and only if it wasn't done already.
    const [only] = limited;
    const fix = limited.length === 1 ? input.fixes?.[`${only!.action}.${only!.param}`]?.[only!.option] : undefined;
    if (fix && !calls.some((c) => c.action === fix.call.action)) {
      memory.offer(sessionOf(input), { name: '', call: { action: fix.call.action, params: { ...fix.call.params } } });
      const at = questions.findIndex((q) => q.includes(only!.reason.replace(/[.!\s]+$/, '')));
      questions[at] = `${questions[at]} I can ${fix.offer}. Shall I?`;
    }

    else if (choices.length && !calls.length && questions.length === 1) memory.offer(sessionOf(input), ...choices);
    if (!calls.length && !questions.length) questions.push(...remarks);
    const focus = this.focusOf(calls, input);
    // What can't be done is said before anything is asked.
    const gives = (q: string, l: Limited) => q.includes(l.reason.replace(/[.!\s]+$/, ''));
    const question = (limited.length ? [...new Set(questions)].filter((q) => limited.some((l) => gives(q, l))).slice(0, 2).join(' ') : [...new Set(questions)].slice(0, 3).join(' ') || undefined) ?? (cut && calls.length ? 'That was a lot, so I started with the first part. What comes after that?' : undefined);
    return {
      kind: calls.length ? 'act' : question ? 'clarify' : 'chat',
      calls, trace, ...(focus ? { focus } : {}), ...(question ? { question } : {}), ...(limited.length ? { limited } : {}),
    };
  }

  /** What to look at: what the user named or pointed at, before what was only assumed. */
  private focusOf(calls: ActionCall[], input: TurnInput): string | undefined {
    const { candidates } = input.context;
    const isHere = (v: unknown): v is string => typeof v === 'string' && candidates.some((c) => c.id === v);
    for (const usesDefaults of [false, true]) {
      for (const call of calls) {
        const spec = this.options.actions.find((a) => a.id === call.action);
        for (const [name, p] of Object.entries(spec?.params ?? {})) {
          if (p.kind === 'ref' && isHere(call.params[name]) && (usesDefaults || !call.defaulted?.includes(name))) return call.params[name] as string;
        }
        if (call.near && 'candidate' in call.near) return call.near.candidate;
      }
    }
    if (calls.length) return undefined;
    const focused = candidates.filter((c) => c.focused);
    if (/\b(this|that|these|those|it)\b/i.test(input.text)) return (focused.find((c) => !/place|position|location|spot/i.test(c.refType)) ?? focused[0])?.id;
    return /\b(here|there)\b/i.test(input.text) ? focused[0]?.id : undefined;
  }

  async reply(given: TurnInput, decision: Decision, results?: ExecResult[], onProgress: OnProgress = () => {}): Promise<Reply> {
    const { actions, persona, memory, guard, client } = this.options;
    onProgress({ stage: 'replying' });
    const input = this.withHistory(given);
    const id = sessionOf(input);
    decision.calls.forEach((call, i) => {
      const spec = actions.find((a) => a.id === call.action);
      if (spec) memory.record(id, call, spec, describeCall(call, spec, input.context.candidates), results ? (results[i] ?? { ok: false }) : undefined);
    });
    if (decision.kind === 'blocked') {
      const reason = (decision.blocked?.reason ?? 'off_topic') as BlockReason;
      // Not kept in the history: a refused text shouldn't reach a model with the next message.
      return { reply: refusal(reason, persona, describeBriefly(actions)), emote: ['care', 'danger', 'stranger', 'unchecked'].includes(reason) ? 'sorry' : reason === 'empty' ? 'confused' : 'neutral', trace: [{ stage: 'reply', decider: 'template', note: `refused: ${reason}` }] };
    }
    const { help } = this.options;
    const reply = await writeReply(input, decision, results, { actions, persona, chain: this.chain, client, guard, ...(help ? { help } : {}) });
    memory.say(id, { role: 'user', speaker: given.speaker, text: given.text }, { role: 'agent', text: reply.reply });
    return reply;
  }

  /** The app's history if it sends one, otherwise our own. Without messages that the fixed checks refuse. */
  private withHistory(input: TurnInput): TurnInput {
    const history = input.history.length ? input.history : this.options.memory.get(sessionOf(input)).history;
    return { ...input, history: history.slice(-12).filter((h) => h.role === 'agent' || checkText(h.text, this.options.guard) === null) };
  }
}
