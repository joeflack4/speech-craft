import type { TraceEntry } from './types.js';

/** One closed question. A decider can only answer with something the question offers, or null. */
export type Question = { id: string; ask: string; /** May the answer be "the user didn't say"? Then null is an answer. */ mayBeUnstated?: boolean } & (
  | { kind: 'choice'; options: Option[]; /** What the question is for, so that the rules know how to read the text. */ role: 'intent' | 'param' | 'ref' }
  | { kind: 'score'; min: number; max: number }
  | { kind: 'yesno'; yes?: string; no?: string }
);

export interface Option {
  id: string;
  label: string;
  hint?: string;
  examples?: string[];
  /** Intent only: the words of the action's own options, such as "castle". */
  vocabulary?: string[];
  /** Intent only: more ways to ask for it, for the rules. Models don't get these. */
  phrases?: string[];
}

/** What a decider may know besides the text. Kept small: models decide worse with more. */
export interface AskContext {
  summary?: string;
  /** What the user points at. */
  focus?: string;
  /** The last few messages, oldest first. */
  earlier?: string[];
  /** What was done last. */
  last?: string;
  /** What "it" is, from an earlier sentence of the same message. */
  it?: string;
  /** What this same message was already found to ask for. */
  planned?: string[];
  helperName?: string;
}

/** `probability` is how sure the decider is of `value`, 0 to 1. For yesno, it's always the probability of yes. */
export interface Answer {
  value: string | number | boolean | null;
  probability: number;
  /** For an intent, if the decider knows: every option with its probability, best first. */
  ranked?: { value: string; probability: number }[];
}

export interface AskResult {
  answers: Record<string, Answer>;
  costUsd?: number;
  tokens?: number;
}

export interface Decider {
  readonly name: string;
  /** False for the offline rules, which can't judge what is appropriate or off topic. */
  readonly isModel: boolean;
  /** Answers what it can and leaves out the rest. Throws if it can't be reached. */
  ask(questions: Question[], text: string, context: AskContext): Promise<AskResult>;
}

/** Is this an answer the question allows? The only way in for anything a model says. */
export function isValid(question: Question, answer: Answer | undefined): answer is Answer {
  if (!answer || typeof answer.probability !== 'number' || !(answer.probability >= 0 && answer.probability <= 1)) return false;
  const { value } = answer;
  if (value === null) return question.mayBeUnstated === true;
  if (question.kind === 'choice') return typeof value === 'string' && question.options.some((o) => o.id === value);
  if (question.kind === 'score') return Number.isInteger(value) && (value as number) >= question.min && (value as number) <= question.max;
  return typeof value === 'boolean';
}

const FAILURES_BEFORE_REST = 2;
const REST_MS = 30_000;

/** Asks the deciders in order. What one can't answer goes to the next. */
export class DeciderChain {
  constructor(
    readonly deciders: readonly Decider[], private readonly now: () => number = Date.now,
    private readonly health = new Map<Decider, { failures: number; restsUntil: number }>(),
  ) {}

  /** The same deciders and their health, but only the named ones and those that aren't models. */
  only(names: readonly string[]): DeciderChain {
    return new DeciderChain(this.deciders.filter((d) => !d.isModel || names.includes(d.name)), this.now, this.health);
  }

  get hasModel(): boolean {
    return this.deciders.some((d) => d.isModel);
  }

  /** There are models, and each is left alone for a while after failing. */
  get resting(): boolean {
    const models = this.deciders.filter((d) => d.isModel);
    return models.length > 0 && models.every((d) => (this.health.get(d)?.restsUntil ?? 0) > this.now());
  }

  async ask(
    questions: Question[], text: string, context: AskContext, trace: TraceEntry[],
    { stage, step, node, hop, modelsOnly = false }: { stage: TraceEntry['stage']; step?: number; node?: string; hop?: number; modelsOnly?: boolean },
  ): Promise<Record<string, Answer>> {
    const answers: Record<string, Answer> = {};
    let open = questions;
    const at = { ...(step === undefined ? {} : { step }), ...(node === undefined ? {} : { node }), ...(hop === undefined ? {} : { hop }) };
    for (const decider of this.deciders) {
      if (!open.length) break;
      if (modelsOnly && !decider.isModel) continue;
      const health = this.health.get(decider) ?? { failures: 0, restsUntil: 0 };
      if (health.restsUntil > this.now()) continue;
      const start = performance.now();
      try {
        const result = await decider.ask(open, text, context);
        this.health.delete(decider);
        const ms = Math.round(performance.now() - start);
        open.forEach((q, i) => {
          const answer = Object.hasOwn(result.answers, q.id) ? result.answers[q.id] : undefined;
          const entry: TraceEntry = { stage, ...at, decider: decider.name, question: q.id, ms };
          if (q.kind === 'choice') entry.options = q.options.map((o) => o.id);
          // One call answers them all, so it's counted once.
          if (i === 0) Object.assign(entry, decider.isModel ? { request: true } : {}, result.costUsd === undefined ? {} : { costUsd: result.costUsd }, result.tokens === undefined ? {} : { tokens: result.tokens });
          if (isValid(q, answer)) {
            answers[q.id] = answer;
            trace.push({ ...entry, answer: answer.value, probability: Math.round(answer.probability * 1000) / 1000 });
          } else trace.push({ ...entry, note: answer ? 'dropped: not one of the options' : 'no answer' });
        });
        open = open.filter((q) => !answers[q.id]);
      } catch (error) {
        const failures = health.failures + 1;
        this.health.set(decider, { failures, restsUntil: failures >= FAILURES_BEFORE_REST ? this.now() + REST_MS : 0 });
        // Only messages made in this package are shown. Others could hold an address or a key.
        trace.push({ stage, ...at, decider: decider.name, ...(decider.isModel ? { request: true as const } : {}), ms: Math.round(performance.now() - start), note: `failed: ${reason(error)}` });
      }
    }
    return answers;
  }
}

/** An error whose message is safe to show in a trace. */
export class DeciderError extends Error {
  override name = 'DeciderError';
}
export function reason(error: unknown): string {
  if (error instanceof DeciderError) return error.message;
  const name = error instanceof Error ? error.name : 'error';
  return name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : name;
}
