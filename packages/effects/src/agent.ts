import type { ChatClient } from './chat.js';
import { backendsFromEnv, type Env } from './config.js';
import { reason, type Decider } from './decider.js';
import { RulesDecider } from './deciders/rules.js';
import { describeCatalogue } from './describe.js';
import { checkReply, checkText, type GuardOptions } from './guard.js';
import { SessionMemory } from './memory.js';
import { PIP, type Persona } from './persona.js';
import { LocalEngine } from './pipeline.js';
import type { ActionGroup, ActionSpec, Agent, Decision, ExecResult, Execute, OnProgress, ProgressEvent, Reply, Thinking, TraceEntry, TurnEngine, TurnInput, TurnResult } from './types.js';
import { checkCall, checkCatalogue } from './validate.js';

export interface AgentOptions {
  /** Everything the agent can do. It can never do anything else. */
  actions: ActionSpec[];
  /** The kinds of request, in a tree if some have a parent. The styles other than "flat" ask for these first. */
  groups?: ActionGroup[];
  /** How it decides, unless a turn says otherwise. */
  thinking?: Thinking;
  /** Does a call in the app. Used by `handle`. Without it, `handle` only returns the calls. */
  execute?: Execute;
  persona?: Partial<Persona>;
  /** The answer to "what can you do?". By default, one line for each action, which is long for a big catalogue. */
  help?: string;
  guard?: GuardOptions;
  /** In this order, with the rules always last. By default from the environment. */
  deciders?: Decider[];
  /** Writes the replies. Null: templates. By default from the environment. */
  client?: ChatClient | null;
  /** Another engine in place of the one in this process, such as an `AgentServiceClient`. By default from the environment. */
  engine?: TurnEngine | null;
  memory?: SessionMemory;
  /** Steps taken from one message. 4 by default. */
  maxSteps?: number;
  /** Calls made for one message. 4 by default. */
  maxCalls?: number;
  /** How sure it has to be before it acts. 0.5 by default. Below that, it asks. */
  minProbability?: number;
  /** Where the defaults above come from: `loadEnv()` by default, which also reads the nearest `.env`. */
  env?: Env;
}

export function createAgent(options: AgentOptions): Agent {
  const { actions, execute } = options;
  const groups = options.groups ?? [];
  checkCatalogue(actions, groups);
  const fromEnv = options.deciders !== undefined && options.client !== undefined && options.engine !== undefined ? null : backendsFromEnv(options.env);
  const given = options.deciders ?? fromEnv!.deciders;
  const maxCalls = options.maxCalls ?? 4;
  const local = new LocalEngine({
    actions,
    groups,
    thinking: options.thinking ?? {},
    persona: { ...PIP, ...options.persona },
    deciders: given.some((d) => d instanceof RulesDecider) ? given : [...given, new RulesDecider()],
    client: options.client === undefined ? fromEnv!.client : options.client,
    ...(options.help ? { help: options.help } : {}),
    guard: options.guard ?? {},
    sent: (options.engine === undefined ? fromEnv!.service : options.engine) !== null,
    memory: options.memory ?? new SessionMemory(),
    maxSteps: options.maxSteps ?? 4,
    maxCalls,
    minProbability: options.minProbability ?? 0.5,
  });
  const remote = options.engine === undefined ? fromEnv!.service : options.engine;

  const withoutRefused = (input: TurnInput): TurnInput => ({ ...input, history: input.history.filter((h) => h.role === 'agent' || checkText(h.text, options.guard) === null) });

  async function decide(input: TurnInput, onProgress?: OnProgress): Promise<Decision> {
    // What the fixed checks refuse, such as a phone number, doesn't leave this process.
    if (!remote || checkText(input.text, options.guard)) return local.decide(input, onProgress);
    try {
      const decision = await remote.decide(withoutRefused(input), onProgress);
      const trace: TraceEntry[] = [...decision.trace];
      const calls = decision.kind !== 'act' ? [] : decision.calls.slice(0, maxCalls).flatMap((call) => {
        const checked = checkCall(call, actions, input.context.candidates);
        if ('call' in checked) return [checked.call];
        trace.push({ stage: 'validate', decider: 'code', answer: 'dropped', note: checked.problem });
        return [];
      });
      const { focus, ...rest } = decision;
      const seen = focus !== undefined && input.context.candidates.some((c) => c.id === focus);
      return { ...rest, kind: decision.kind === 'act' && !calls.length ? 'clarify' : decision.kind, calls, trace, ...(seen ? { focus } : {}) };
    } catch (error) {
      const decision = await local.decide(input, onProgress);
      return { ...decision, trace: [{ stage: 'service', decider: 'service', note: `failed: ${reason(error)}` }, ...decision.trace] };
    }
  }

  async function reply(input: TurnInput, decision: Decision, results?: ExecResult[], onProgress?: OnProgress): Promise<Reply> {
    if (!remote || decision.kind === 'blocked') return local.reply(input, decision, results, onProgress);
    try {
      const written = await remote.reply(withoutRefused(input), decision, results, onProgress);
      const problem = checkReply(written.reply, { didSomething: decision.calls.length > 0 && (!results || results.some((r) => r.ok)), ...(options.guard ? { options: options.guard } : {}) });
      if (!problem) return written;
      return await local.reply(input, decision, results, onProgress);
    } catch {
      // The work is done already, so it's only the words that are missing.
      return local.reply(input, decision, results, onProgress);
    }
  }

  return {
    decide,
    reply,
    describe: () => describeCatalogue(actions),
    async handle(input, onProgress) {
      const tell = (event: ProgressEvent) => {
        try {
          onProgress?.(event);
        } catch {
          // A broken listener shouldn't stop the turn.
        }
      };
      const trace: TraceEntry[] = [];
      let decision: Decision = { kind: 'clarify', calls: [], trace: [] };
      let results: ExecResult[] | undefined;
      const result = (said: Pick<Reply, 'reply' | 'emote'>): TurnResult => ({
        calls: decision.calls, reply: said.reply, emote: said.emote, trace,
        ...(decision.focus ? { focus: decision.focus } : {}), ...(decision.blocked ? { blocked: decision.blocked } : {}), ...(results ? { results } : {}),
      });
      try {
        decision = await decide(input, tell);
        trace.push(...decision.trace);
        if (execute && decision.calls.length) {
          results = [];
          for (const [index, call] of decision.calls.entries()) {
            tell({ stage: 'acting', detail: actions.find((a) => a.id === call.action)!.title });
            const start = performance.now();
            let done: ExecResult;
            try {
              done = (await execute(call, { index, input })) ?? { ok: true };
            } catch {
              done = { ok: false }; // The app's error text could be anything, so it isn't shown to the user.
            }
            results.push(done);
            trace.push({ stage: 'execute', decider: 'app', step: index, question: call.action, answer: done.ok ? 'done' : 'failed', ms: Math.round(performance.now() - start) });
          }
        }
        const said = await reply(input, decision, results, tell);
        trace.push(...said.trace);
        return result(said);
      } catch (error) {
        trace.push({ stage: 'reply', decider: 'code', note: `failed: ${reason(error)}` });
        return result({ reply: 'Oops, I got a bit mixed up. Can you try that again?', emote: 'sorry' });
      } finally {
        tell({ stage: 'done' });
      }
    },
  };
}
