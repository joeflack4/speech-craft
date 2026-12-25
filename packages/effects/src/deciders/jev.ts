import { DailyBudget, estimateTokens } from '../budget.js';
import { plainAddress } from '../chat.js';
import { OTHER } from '../intents.js';
import { DeciderError, type Answer, type AskContext, type AskResult, type Decider, type Option, type Question } from '../decider.js';

export const JEV_URL = 'https://api.typesafe.ai';
/** Pinned: thresholds tuned on one version may not fit the next. Supported until at least December 2028. */
export const JEV_MODEL = 'jev-1.16.0';
/** The API's own limits. */
const MAX_OPTIONS = 255;
const MAX_LEVELS = 10;

export interface JevOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  budget?: DailyBudget;
  /** Dollars per million input tokens. Output is free. */
  pricePerMTok?: number;
  fetch?: typeof fetch;
}

type JevQuestion =
  | { type: 'choice'; instructions: string; criteria: Record<string, string | null> }
  | { type: 'score'; instructions: string; criteria: string[] }
  | { type: 'noul'; instructions: string; criteria?: { true: string; false: string } };

/** TypeSafe's Jev: typed questions in, typed answers with probabilities out. https://docs.typesafe.ai/api/system-one.md */
export class JevDecider implements Decider {
  readonly name = 'jev';
  readonly isModel = true;
  readonly budget: DailyBudget;
  readonly #apiKey: string;
  private readonly options: Omit<JevOptions, 'apiKey'>;
  private readonly url: string;

  constructor(options: JevOptions) {
    const { apiKey, ...rest } = options;
    this.#apiKey = apiKey;
    this.options = rest;
    this.url = `${plainAddress(options.baseUrl ?? JEV_URL)}/v1/systemone`;
    this.budget = options.budget ?? new DailyBudget({ maxCallsPerDay: 20_000, maxTokensPerDay: 20_000_000 });
  }

  async ask(questions: Question[], text: string, context: AskContext): Promise<AskResult> {
    const asked = toJev(questions);
    if (!Object.keys(asked).length) return { answers: {} };
    const body = JSON.stringify({ model: this.options.model ?? JEV_MODEL, state: toState(text, context), questions: asked });
    const reserved = estimateTokens(body);
    if (!this.budget.reserve(reserved)) throw new DeciderError('daily budget used up');
    // No second try after 429 or 529: somebody waits, and the next decider can answer now.
    const response = await (this.options.fetch ?? fetch)(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#apiKey}`, 'Content-Type': 'application/json' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 2000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DeciderError(`HTTP ${response.status}`);
    }
    const sent = (await response.json()) as { answers?: Record<string, any>; usage?: { input_tokens?: number } };
    const tokens = sent.usage?.input_tokens ?? reserved;
    this.budget.settle(reserved, tokens);
    return { answers: fromJev(questions, sent.answers ?? {}), tokens, costUsd: (tokens * (this.options.pricePerMTok ?? 0.042)) / 1e6 };
  }
}

/** Named fields, so that a question can point at the message. */
function toState(text: string, context: AskContext): Record<string, unknown> {
  return {
    message: text,
    ...(context.earlier?.length ? { earlier_messages: context.earlier } : {}),
    ...(context.last ? { last_thing_done: context.last } : {}),
    ...(context.planned?.length ? { already_planned: context.planned } : {}),
    ...(context.it ? { it_means: context.it } : {}),
    ...(context.focus ? { user_points_at: context.focus } : {}),
    ...(context.summary ? { surroundings: context.summary } : {}),
  };
}

const meaning = (o: Option): string | null => {
  const text = [o.label === o.id ? '' : o.label, o.hint ?? '', o.examples?.length ? `Such as: ${o.examples.map((e) => `"${e}"`).join(', ')}` : ''].filter(Boolean).join('. ');
  return text || null;
};

const statedId = (id: string) => `${id}?`;

/** A Choice always picks something, so a Noul beside it asks whether the message says anything about it (the docs' "companion Noul"). */
export function toJev(questions: Question[]): Record<string, JevQuestion> {
  const out: Record<string, JevQuestion> = {};
  for (const q of questions) {
    if (q.kind === 'yesno') {
      out[q.id] = { type: 'noul', instructions: q.ask, ...(q.yes && q.no ? { criteria: { true: q.yes, false: q.no } } : {}) };
    } else if (q.kind === 'choice') {
      if (!q.options.length || q.options.length > MAX_OPTIONS) continue;
      out[q.id] = { type: 'choice', instructions: q.ask, criteria: Object.fromEntries(q.options.map((o) => [o.id, meaning(o)])) };
    } else {
      const levels = q.max - q.min + 1;
      if (levels > MAX_LEVELS) continue; // Jev is weak with numbers. Code reads stated ones.
      out[q.id] = { type: 'score', instructions: q.ask, criteria: Array.from({ length: levels }, (_, i) => `${q.min + i}${i === 0 ? ' (the least)' : i === levels - 1 ? ' (the most)' : ''}`) };
    }
    if (q.mayBeUnstated && out[q.id]) {
      // This wording and its criteria were compared with others on the live API: it told "somewhere cozy to live" from "build something" best.
      const names = q.kind === 'choice' ? q.options.filter((o) => o.id !== OTHER).slice(0, 40).map((o) => o.label).join(', ') : q.ask;
      out[statedId(q.id)] = {
        type: 'noul',
        instructions: q.kind === 'choice' ? `Does the \`message\` name or describe one of these: ${names}?` : `Does the \`message\` say or describe the answer to this: ${names}`,
        criteria: { true: 'It names one, uses another word for it, or describes what it is like or for.', false: 'It leaves it open.' },
      };
    }
  }
  return out;
}

const isShare = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;

export function fromJev(questions: Question[], sent: Record<string, any>): Record<string, Answer> {
  const answers: Record<string, Answer> = {};
  for (const q of questions) {
    const answer = sent[q.id];
    const stated = sent[statedId(q.id)]?.noul;
    if (q.mayBeUnstated && isShare(stated) && stated < 0.5) {
      const other = q.kind === 'choice' && answer?.choice === OTHER ? answer.probabilities?.[OTHER] : undefined;
      answers[q.id] = isShare(other) && other >= 0.5 ? { value: OTHER, probability: other } : { value: null, probability: 1 - stated };
    } else if (q.kind === 'yesno' && answer?.type === 'noul' && isShare(answer.noul)) {
      answers[q.id] = { value: answer.noul >= 0.5, probability: answer.noul };
    } else if (q.kind === 'choice' && answer?.type === 'choice' && typeof answer.choice === 'string') {
      const probability = answer.probabilities?.[answer.choice] ?? answer.confidence;
      if (!isShare(probability)) continue;
      answers[q.id] = { value: answer.choice, probability };
      if (q.role === 'intent') {
        answers[q.id]!.ranked = Object.entries((answer.probabilities ?? {}) as Record<string, unknown>).filter((e): e is [string, number] => isShare(e[1]))
          .sort((a, b) => b[1] - a[1]).map(([value, p]) => ({ value, probability: p }));
      }
    } else if (q.kind === 'score' && answer?.type === 'score' && answer.probabilities && typeof answer.probabilities === 'object') {
      // The likeliest level, not the average: the average of "1 or 5" is a 3 that nobody meant.
      const best = Object.entries(answer.probabilities as Record<string, unknown>).filter((e): e is [string, number] => isShare(e[1])).sort((a, b) => b[1] - a[1])[0];
      if (best) answers[q.id] = { value: q.min + Number(best[0]), probability: best[1] };
    }
  }
  return answers;
}
