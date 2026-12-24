import { randomUUID } from 'node:crypto';
import { plainAddress } from './chat.js';
import { DeciderError } from './decider.js';
import { EMOTES, type Decision, type ExecResult, type Reply, type TraceEntry, type TurnEngine, type TurnInput } from './types.js';

export interface AgentServiceOptions {
  /** The service's address: https, or http on this computer. */
  url: string
  /** Known to the app's server only. Never put it in a browser. */
  appKey: string;
  /** Which agent, if the service has several. */
  agent?: string;
  /** Sent as X-Org-Id, as MultiPaaS expects. */
  orgId?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/**
 * The same agent, running somewhere else: a separate service that holds the model keys, limits and history.
 * No such service exists yet. This is the seam for one, with MultiPaaS's headers and request ids:
 *
 *   POST {url}/v1/turns/decide  {request_id, agent, turn}                     -> Decision
 *   POST {url}/v1/turns/reply   {request_id, agent, turn, decision, results}  -> Reply
 *
 * It isn't trusted with the app: `createAgent` checks each call it sends against the app's own catalogue.
 */
export class AgentServiceClient implements TurnEngine {
  readonly #appKey: string;
  private readonly url: string;
  private readonly options: Omit<AgentServiceOptions, 'appKey'>;

  constructor(options: AgentServiceOptions) {
    const { appKey, ...rest } = options;
    this.#appKey = appKey;
    this.options = rest;
    this.url = plainAddress(options.url, { local: true });
  }

  async decide(turn: TurnInput): Promise<Decision> {
    const sent = (await this.post('decide', { turn })) as Partial<Decision> | null;
    if (!sent || !['act', 'chat', 'clarify', 'blocked'].includes(sent.kind as string)) throw new DeciderError('unexpected answer');
    return {
      kind: sent.kind!,
      calls: Array.isArray(sent.calls) ? sent.calls : [],
      trace: traceOf(sent.trace),
      ...(typeof sent.focus === 'string' ? { focus: sent.focus } : {}),
      ...(typeof sent.question === 'string' ? { question: sent.question } : {}),
      ...(sent.kind === 'blocked' ? { blocked: { reason: typeof sent.blocked?.reason === 'string' ? sent.blocked.reason : 'off_topic' } } : {}),
    };
  }

  async reply(turn: TurnInput, decision: Decision, results?: ExecResult[]): Promise<Reply> {
    const { trace: _, ...decided } = decision;
    const sent = (await this.post('reply', { turn, decision: decided, results })) as Partial<Reply> | null;
    if (typeof sent?.reply !== 'string' || !sent.reply.trim()) throw new DeciderError('unexpected answer');
    return { reply: sent.reply.trim(), emote: EMOTES.find((e) => e === sent.emote) ?? 'neutral', trace: traceOf(sent.trace) };
  }

  private async post(what: 'decide' | 'reply', body: object): Promise<unknown> {
    const response = await (this.options.fetch ?? fetch)(`${this.url}/v1/turns/${what}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#appKey}`, 'X-Org-Id': this.options.orgId ?? 'app', 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: randomUUID(), agent: this.options.agent ?? 'helper', ...body }),
      redirect: 'error',
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DeciderError(`HTTP ${response.status}`);
    }
    return response.json();
  }
}

const traceOf = (sent: unknown): TraceEntry[] => (Array.isArray(sent) ? sent.slice(0, 200).filter((t) => t && typeof t === 'object') : []);
