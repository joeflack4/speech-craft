/** Time and wires that a test moves along by itself, so that a run goes as fast as it can and can be had again exactly. */
import { EventEmitter } from 'node:events';
import type { WebSocket } from 'ws';

interface Timer { id: number; at: number; every?: number; run: () => void }
/** What a timer looks like to the code that asked for it. */
interface Handle { id: number; ref(): Handle; unref(): Handle; hasRef(): boolean }

/**
 * Takes over `Date.now` and the timers of the whole process until `end`. Nothing moves but by `forward`. Waiting for a
 * promise still works: use `setImmediate`, which stays real.
 */
export class PretendClock {
  now = Date.UTC(2026, 0, 1);
  private readonly timers = new Map<number, Timer>();
  private nextId = 1;
  private readonly real = { now: Date.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };

  constructor() {
    const { real } = this;
    const add = (repeat: boolean) => (run: (...args: unknown[]) => void, ms = 0, ...args: unknown[]): Handle => {
      const id = this.nextId++;
      const wait = Math.max(1, ms);
      this.timers.set(id, { id, at: this.now + wait, every: repeat ? wait : undefined, run: () => run(...args) });
      const handle: Handle = { id, ref: () => handle, unref: () => handle, hasRef: () => true };
      return handle;
    };
    // One that was started before this took over is still a real one.
    const drop = (stop: (t: any) => void) => (handle: unknown) => { if (!this.timers.delete((handle as Handle | undefined)?.id ?? -1)) stop(handle); };
    Date.now = () => this.now;
    globalThis.setTimeout = add(false) as unknown as typeof setTimeout;
    globalThis.setInterval = add(true) as unknown as typeof setInterval;
    globalThis.clearTimeout = drop(real.clearTimeout) as typeof clearTimeout;
    globalThis.clearInterval = drop(real.clearInterval) as typeof clearInterval;
  }

  /** Lets time pass, running what falls due on the way in order. */
  forward(ms: number): void {
    const until = this.now + ms;
    for (;;) {
      let next: Timer | undefined;
      for (const t of this.timers.values()) if (t.at <= until && (!next || t.at < next.at)) next = t;
      if (!next) break;
      this.now = Math.max(this.now, next.at);
      if (next.every) next.at += next.every; else this.timers.delete(next.id);
      next.run();
    }
    this.now = until;
  }

  end(): void {
    Date.now = this.real.now;
    const { setTimeout, clearTimeout, setInterval, clearInterval } = this.real;
    Object.assign(globalThis, { setTimeout, clearTimeout, setInterval, clearInterval });
  }
}

type Deliver = (text: string, hand: () => void) => void;

/** One end of a pretend connection: as much of a WebSocket as the server and the bot use. */
class End extends EventEmitter {
  readonly OPEN = 1;
  readonly CLOSED = 3;
  readyState = 1;
  readonly bufferedAmount = 0;
  other!: End;
  private readonly waiting: { at: number; run: () => void }[] = [];

  /** `late`: how many milliseconds a message to this end takes. `deliver` may look before and after one is handled. */
  constructor(private readonly late: () => number, private readonly deliver: Deliver = (_, hand) => hand()) { super(); }

  private queue(run: () => void): void {
    // Never past the one before it, as on a real connection.
    this.waiting.push({ at: Math.max(this.waiting.at(-1)?.at ?? 0, Date.now() + this.late()), run });
  }
  /** Hands over what has arrived by now, or everything that is on its way. Returns how many. */
  receive(all = false): number {
    let n = 0;
    for (; this.waiting.length && (all || this.waiting[0].at <= Date.now()); n++) this.waiting.shift()!.run();
    return n;
  }

  send(text: string): void {
    if (this.readyState !== this.OPEN) return;
    const { other } = this;
    other.queue(() => { if (other.readyState === other.OPEN) other.deliver(text, () => other.emit('message', text)); });
  }
  private ended(code: number): void {
    if (this.readyState === this.CLOSED) return;
    this.readyState = this.CLOSED;
    this.emit('close', code, '');
  }
  /** A goodbye: what was sent before it still arrives. */
  close(code = 1005): void {
    if (this.readyState !== this.OPEN) return;
    this.readyState = 2;
    this.other.queue(() => { this.other.ended(code); this.queue(() => this.ended(code)); });
  }
  /** The wire is cut: neither end hears why. */
  terminate(): void {
    for (const end of [this, this.other]) { end.waiting.length = 0; end.ended(1006); }
  }
  ping(): void {}
}

export interface Wire { page: WebSocket; server: WebSocket; move(all?: boolean): void; toServer(): number; toPage(): number }

/** Two ends joined by a slow wire. Messages move only when `move` is called. */
export function pretendWire(late: () => number, deliver?: Deliver): Wire {
  const page = new End(late);
  const server = new End(late, deliver);
  page.other = server;
  server.other = page;
  return {
    page: page as unknown as WebSocket, server: server as unknown as WebSocket,
    move(all = false) { while (server.receive(all) + page.receive(all) > 0 && all); },
    toServer: () => server.receive(true),
    toPage: () => page.receive(true),
  };
}
