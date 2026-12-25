/**
 * Whether Pip's models can be had: from their daily limits, and from what happened to the calls of each turn. Nothing
 * here calls a model.
 */
import type { PipState, PipUsage } from '@speech-craft/shared';

type Source = 'jev' | 'chat';
type Why = NonNullable<PipState['why']>;
export interface Budget { readonly maxCalls: number; readonly maxTokens: number; readonly used: { day: string; calls: number; tokens: number } }
export type Budgets = Partial<Record<Source, Budget>>;

/** One failure may be a hiccup. */
const MISSES = 2;

const spent = (b: Budget) => b.used.calls >= b.maxCalls || b.used.tokens >= b.maxTokens;

export class PipHealth {
  private readonly down = new Map<Source, { why: Why; day: string }>();
  private readonly misses = new Map<Source, number>();
  private readonly sources: Source[];
  private readonly checkers: Source[];

  /** `deciders`: the names of those that decide. They are the ones that check messages; without any, the chat model does. */
  constructor(private readonly budgets: Budgets, deciders: readonly string[], private readonly now: () => number = Date.now) {
    this.sources = (['jev', 'chat'] as const).filter((s) => budgets[s]);
    const checkers = this.sources.filter((s) => deciders.includes(s === 'chat' ? 'llm' : s));
    this.checkers = checkers.length ? checkers : this.sources;
  }

  /** After a turn whose words could go to the models. `refused`: no model could check them. */
  note(trace: readonly unknown[], refused = false): void {
    const calls = trace as { decider?: string; request?: boolean; note?: string }[];
    for (const source of this.sources) {
      const mine = calls.filter((c) => c.request && c.decider === (source === 'jev' ? 'jev' : 'llm'));
      // An answer that made no sense still came from a model that was there.
      const failed = mine.filter((c) => c.note?.startsWith('failed') && !c.note.includes('not JSON'));
      const day = this.budgets[source]!.used.day;
      if (mine.length > failed.length) {
        this.down.delete(source);
        this.misses.delete(source);
        continue;
      }
      if (failed.some((c) => c.note!.includes('budget'))) { this.down.set(source, { why: 'limit', day }); continue; }
      if (failed.length) this.misses.set(source, (this.misses.get(source) ?? 0) + 1);
      if ((refused && this.checkers.includes(source)) || (this.misses.get(source) ?? 0) >= MISSES) this.down.set(source, { why: 'unreachable', day });
    }
  }

  private why(source: Source): Why | undefined {
    const budget = this.budgets[source]!;
    if (spent(budget)) return 'limit';
    const down = this.down.get(source);
    // A limit is over with its day.
    if (down?.why === 'limit' && down.day !== budget.used.day) this.down.delete(source);
    return this.down.get(source)?.why;
  }

  state(): PipState {
    const out = this.sources.map((s) => [s, this.why(s)] as const).filter((e): e is readonly [Source, Why] => !!e[1]);
    if (!out.length) return { mode: 'full' };
    const resting = this.checkers.every((s) => out.some(([o]) => o === s));
    return { mode: resting ? 'resting' : 'simple', why: out.every(([, why]) => why === 'limit') ? 'limit' : 'unreachable' };
  }

  /** Calls only: no keys, models or costs. */
  usage(): PipUsage {
    const count = (b: Budget) => ({ used: b.used.calls, left: spent(b) ? 0 : b.maxCalls - b.used.calls });
    const day = new Date(this.now());
    return {
      ...(this.budgets.jev ? { jev: count(this.budgets.jev) } : {}),
      ...(this.budgets.chat ? { chat: count(this.budgets.chat) } : {}),
      // The counts go by the day in UTC.
      resets: Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1),
    };
  }
}
