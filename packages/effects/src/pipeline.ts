import type { ChatClient } from './chat.js';
import { DeciderChain, type AskContext, type Decider } from './decider.js';
import { LlmDecider } from './deciders/llm.js';
import { describeBriefly } from './describe.js';
import { checkText, checkWithModel, refusal, type BlockReason, type GuardOptions } from './guard.js';
import { SessionMemory } from './memory.js';
import type { Persona } from './persona.js';
import { writeReply } from './reply.js';
import { sayLimit } from './limits.js';
import { segment } from './segment.js';
import type { StepResult } from './steps.js';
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

    // At the same time, to save a second. Nothing that comes out of it is used before the check says yes.
    const guardTrace: TraceEntry[] = [];
    const [bad, planned] = await Promise.all([
      checkWithModel(this.checkers, persona, input.text, context, guard, guardTrace, this.options.sent),
      this.plan(input, context, session.last?.call, client, onProgress),
    ]);
    trace.push(...guardTrace, ...planned.trace);
    if (bad) return blocked(bad);
    const { trace: _, ...decision } = planned;
    if (decision.focus) onProgress({ stage: 'focus', detail: decision.focus });
    return { ...decision, trace };
  }

  private async plan(input: TurnInput, context: AskContext, lastCall: ActionCall | undefined, client: ChatClient | null, onProgress: OnProgress): Promise<Decision> {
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
    const { steps, cut } = await segment(input.text, actions, maxSteps, style.splitsItself || (names && !names.includes('llm')) ? null : client, trace);
    onProgress({ stage: 'understanding' });

    const calls: ActionCall[] = [];
    const questions: string[] = [];
    const limited: Limited[] = [];
    const knownIds = new Set(Object.values(lastCall?.params ?? {}).filter((v) => typeof v === 'string'));
    for (const [step, text] of steps.entries()) {
      const index = calls.length - 1;
      const last = index >= 0 ? { call: calls[index]!, index } : lastCall ? { call: lastCall } : undefined;
      const changeable = last && actions.find((a) => a.id === last.call.action && Object.values(a.params).some((p) => p.kind === 'choice' || p.kind === 'score'));
      const found = await style.decide(chain, {
        text, step, actions, groups, candidates, context, filter, hopLimit, ...(input.limits ? { limits: input.limits } : {}), sure: minProbability, helper: persona.name,
        previous: (refType) => memory.previous(sessionOf(input), refType, candidates, input.history),
        ...(changeable ? { last } : {}),
        ...(index >= 0 ? { earlierCall: index } : {}),
      }, trace);
      for (const result of found) {
        trace.push({ stage: 'path', step, decider: 'code', answer: pathOf(result, actions) });
        if (result.kind === 'clarify') {
          questions.push(result.question);
          if (result.limited) limited.push(result.limited);
        }
        if (result.kind !== 'call') continue;
        const checked = checkCall(result.call, actions, candidates, knownIds);
        if ('problem' in checked) {
          trace.push({ stage: 'validate', step, decider: 'code', answer: 'dropped', note: checked.problem });
          questions.push('Can you say that another way?');
        } else if (result.replaces !== undefined) calls[result.replaces] = checked.call;
        else if (calls.length < maxCalls) calls.push(checked.call);
        else trace.push({ stage: 'validate', step, decider: 'code', answer: 'dropped', note: `more than ${maxCalls} calls` });
      }
    }
    trace.push({
      stage: 'style', decider: 'code', answer: style.id, ms: Math.round(performance.now() - start),
      note: `${input.limits && Object.keys(input.limits).length ? `lists ${filter ? 'without' : 'with'} what can't be done` : 'nothing ruled out'}${style.id === 'graph' ? `, ${hopLimit} hops at most` : ''}`,
    });

    const focus = this.focusOf(calls, input);
    // What can't be done is said before anything is asked.
    const question = (limited.length ? [...new Set(questions)].filter((q) => limited.some((l) => q.startsWith(sayLimit(l.reason)))).slice(0, 2).join(' ') : questions[0]) ?? (cut && calls.length ? 'That was a lot, so I started with the first part. What comes after that?' : undefined);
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
