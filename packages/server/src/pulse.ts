/** How the server keeps up: how late its beat comes, and how long saving takes. The last minutes only. */
import type { SaveTimes } from './save-file';

/** Milliseconds: the middle one, the one that 99 in 100 stay under, and the worst. */
export interface Spread { count: number; usual: number; p99: number; worst: number }
export interface PulseReport {
  beatLateMs: Spread;
  /** What the worlds did in a beat. */
  beatWorkMs: Spread;
  /** The longest that each save held up the game. */
  saveHeldMs: Spread;
  /** Each save from start to end. */
  saveMs: Spread;
}

class Last {
  private readonly values: number[] = [];
  private at = 0;
  constructor(private readonly most: number) {}
  add(value: number): void { this.values[this.at] = value; this.at = (this.at + 1) % this.most; }
  clear(): void { this.values.length = this.at = 0; }
  spread(): Spread {
    const sorted = Float64Array.from(this.values).sort();
    const at = (part: number) => Math.round((sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0) * 10) / 10;
    return { count: sorted.length, usual: at(0.5), p99: at(0.99), worst: at(1) };
  }
}

export class Pulse {
  /** Five minutes of beats. */
  private readonly late = new Last(4500);
  private readonly work = new Last(4500);
  private readonly held = new Last(200);
  private readonly took = new Last(200);
  private last?: number;

  constructor(private readonly everyMs: number, private readonly now: () => number = () => performance.now()) {}

  /** Runs one beat. Those with nobody there (`idle`) aren't counted: a host stops the clock then. */
  beat(run: () => void, idle: boolean): void {
    const at = this.now();
    if (!idle && this.last !== undefined) this.late.add(Math.max(0, at - this.last - this.everyMs));
    this.last = idle ? undefined : at;
    run();
    if (!idle) this.work.add(this.now() - at);
  }

  saved({ heldMs, tookMs }: SaveTimes): void { this.held.add(heldMs); this.took.add(tookMs); }

  report(): PulseReport {
    return { beatLateMs: this.late.spread(), beatWorkMs: this.work.spread(), saveHeldMs: this.held.spread(), saveMs: this.took.spread() };
  }

  /** Starts counting afresh. */
  clear(): void { for (const list of [this.late, this.work, this.held, this.took]) list.clear(); }
}
