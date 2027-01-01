import { DailyBudget, estimateTokens } from './budget.js';
import { DeciderError } from './decider.js';

export const HF_ROUTER = 'https://router.huggingface.co/v1';
/** The model VizPilot's agent service pins, at the same provider. */
export const DEFAULT_MODEL = 'deepseek-ai/DeepSeek-V4.1-Flash-1214:fireworks-ai';

export interface ChatOptions {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
  budget?: DailyBudget;
  /** Dollars per million tokens, for the estimate when the provider doesn't say what a call cost. */
  price?: { input: number; output: number };
  /** Added to each request. The default switches "thinking" off, which is slow and isn't needed here. */
  extraBody?: Record<string, unknown>;
  fetch?: typeof fetch;
}

export interface ChatResult {
  /** The JSON object the model wrote. Unchecked. */
  data: Record<string, unknown>;
  costUsd: number;
  tokens: number;
}

/** https only, and no user, query or fragment. A key goes to this address. */
export function plainAddress(url: string, { local = false } = {}): string {
  const parsed = URL.parse(url);
  const isLocal = parsed?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if (!parsed || !(parsed.protocol === 'https:' || (local && isLocal)) || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TypeError(`Needs a plain https address${local ? ', or http on this computer' : ''}`);
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

/** Any OpenAI-compatible chat endpoint, asked for one small JSON object at a time. */
export class ChatClient {
  readonly model: string;
  readonly budget: DailyBudget;
  readonly #apiKey: string; // Private, so that logging this object can't show it.
  private readonly options: Omit<ChatOptions, 'apiKey'>;
  private readonly url: string;

  constructor(options: ChatOptions) {
    const { apiKey, ...rest } = options;
    this.#apiKey = apiKey;
    this.options = rest;
    this.url = `${plainAddress(options.baseUrl ?? HF_ROUTER)}/chat/completions`;
    this.model = options.model ?? DEFAULT_MODEL;
    this.budget = options.budget ?? new DailyBudget();
  }

  /** `within`: milliseconds, if this answer is wanted sooner than others. `temperature`: higher for talk with some life in it. */
  async json(system: string, user: string, maxTokens: number, within = Infinity, temperature = 0.2): Promise<ChatResult> {
    const reserved = estimateTokens(system + user) + maxTokens;
    if (!this.budget.reserve(reserved)) throw new DeciderError('daily budget used up');
    const response = await (this.options.fetch ?? fetch)(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        max_tokens: maxTokens,
        temperature,
        response_format: { type: 'json_object' },
        ...(this.options.extraBody ?? { reasoning_effort: 'none' }),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(Math.min(within, this.options.timeoutMs ?? 6000)),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DeciderError(`HTTP ${response.status}`);
    }
    const body = (await response.json()) as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number } };
    const input = body.usage?.prompt_tokens ?? estimateTokens(system + user);
    const output = body.usage?.completion_tokens ?? maxTokens;
    this.budget.settle(reserved, input + output);
    const price = this.options.price ?? { input: 0.075, output: 0.3 };
    const costUsd = typeof body.usage?.cost === 'number' ? body.usage.cost : (input * price.input + output * price.output) / 1e6;
    return { data: parseObject(body.choices?.[0]?.message?.content), costUsd, tokens: input + output };
  }
}

function parseObject(content: unknown): Record<string, unknown> {
  if (typeof content === 'string') {
    try {
      const parsed: unknown = JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch {
      // Below.
    }
  }
  throw new DeciderError('the answer was not JSON');
}

/** Puts text a user wrote between tags it can't close itself. */
export const quoted = (tag: string, text: string) => `<${tag}>\n${text.replace(/<\/?\s*[a-z_]+\s*>/gi, ' ')}\n</${tag}>`;
