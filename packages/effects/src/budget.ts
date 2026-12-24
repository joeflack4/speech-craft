import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface BudgetOptions {
  maxCallsPerDay?: number;
  maxTokensPerDay?: number;
  /** Keeps the count over a restart. Without it, a restart starts at zero. */
  file?: string;
  now?: () => number;
}

/** A daily limit (UTC) on calls and tokens. When it's used up, the agent goes on with rules and templates. */
export class DailyBudget {
  private day = '';
  private calls = 0;
  private tokens = 0;
  readonly maxCalls: number;
  readonly maxTokens: number;

  constructor(private readonly options: BudgetOptions = {}) {
    this.maxCalls = options.maxCallsPerDay ?? 2000;
    this.maxTokens = options.maxTokensPerDay ?? 1_500_000;
    if (!options.file) return;
    try {
      const saved = JSON.parse(readFileSync(options.file, 'utf8'));
      if (typeof saved.day === 'string' && Number.isFinite(saved.calls) && Number.isFinite(saved.tokens)) ({ day: this.day, calls: this.calls, tokens: this.tokens } = saved);
    } catch {
      // No file yet, or a broken one: start at zero.
    }
  }

  /** Sets the tokens aside before the call, so that calls at the same time can't pass the limit together. */
  reserve(tokens: number): boolean {
    this.today();
    if (this.calls + 1 > this.maxCalls || this.tokens + tokens > this.maxTokens) return false;
    this.calls++;
    this.tokens += tokens;
    this.save();
    return true;
  }

  /** Corrects the estimate once the real number is known. */
  settle(reserved: number, actual: number): void {
    this.today();
    this.tokens = Math.max(0, this.tokens + actual - reserved);
    this.save();
  }

  get used(): { day: string; calls: number; tokens: number } {
    this.today();
    return { day: this.day, calls: this.calls, tokens: this.tokens };
  }

  private today(): void {
    const day = new Date((this.options.now ?? Date.now)()).toISOString().slice(0, 10);
    if (day !== this.day) [this.day, this.calls, this.tokens] = [day, 0, 0];
  }

  private save(): void {
    const { file } = this.options;
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify({ day: this.day, calls: this.calls, tokens: this.tokens }));
      renameSync(`${file}.tmp`, file);
    } catch {
      // The limit still holds in memory.
    }
  }
}

/** About four characters a token. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);
