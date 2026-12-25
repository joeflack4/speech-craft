/**
 * Which copy of the hosted server owns the saves. The host should only ever run one copy, but for a moment there can be two:
 * at a deploy, or when one is being put to sleep while another wakes. Each copy holds its own worlds in memory, so only
 * one may write the saves, and the next must not read them before the last has finished writing.
 *
 * One small file in the bucket says who the owner is. It is only ever written over the version that was read, so two
 * copies can't both win. A copy that wants to start claims the file and waits for the owner to hand over; the owner
 * notices within a few seconds, sends its players away, copies its saves up once, and hands over.
 */
import { randomUUID } from 'node:crypto';
import { StoreConflict, type Store } from './backup';

type State =
  | { owner: string; state: 'held' | 'released' | 'handed'; at: number }
  /** `from` still owes its last copy of the saves. */
  | { owner: string; state: 'claiming'; from: string; at: number };

export interface LeaseOptions {
  store: Store;
  name?: string;
  /** This copy's own name. */
  id?: string;
  now?: () => number;
  /** How often the owner says it is still there, and looks for a claim. */
  renewMs?: number;
  /** An owner that hasn't said so for this long is taken to be asleep or gone. */
  staleMs?: number;
  /** How long a new copy waits for the owner to hand over. */
  waitMs?: number;
  pollMs?: number;
  /** Another copy has claimed or taken the saves. `handover`: it is waiting for this copy's last save. */
  onLost?: (how: 'handover' | 'taken') => void;
}

/** Another copy claimed the saves while this one was still waiting for them. */
export class LeaseLost extends Error {
  constructor() { super('another copy of the server took over while this one was starting'); this.name = 'LeaseLost'; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Lease {
  readonly id: string;
  readonly #store: Store;
  readonly #name: string;
  readonly #now: () => number;
  readonly #renewMs: number;
  readonly #staleMs: number;
  readonly #waitMs: number;
  readonly #pollMs: number;
  readonly #onLost: (how: 'handover' | 'taken') => void;
  #held = false;
  #lost: 'handover' | 'taken' | undefined;
  #lostAt = 0;
  #lastOk = 0;
  #timer: ReturnType<typeof setInterval> | undefined;
  #renewing: Promise<void> | undefined;
  /** The last word has been said: nothing more is written. */
  #done = false;

  constructor(options: LeaseOptions) {
    this.#store = options.store;
    this.#name = options.name ?? 'lease.json';
    this.id = options.id ?? randomUUID();
    this.#now = options.now ?? Date.now;
    this.#renewMs = options.renewMs ?? 5_000;
    this.#staleMs = options.staleMs ?? 30_000;
    this.#waitMs = options.waitMs ?? 20_000;
    this.#pollMs = options.pollMs ?? 500;
    this.#onLost = options.onLost ?? (() => {});
  }

  get held(): boolean { return this.#held; }
  get lost(): 'handover' | 'taken' | undefined { return this.#lost; }

  /**
   * Becomes the owner. Answers how: `free` (nobody had it), `handed` (the owner finished and handed over),
   * or `took` (the owner was asleep, gone, or too slow). Only then may the saves be fetched.
   */
  async acquire(): Promise<'free' | 'handed' | 'took'> {
    let claimedAt: number | undefined;
    let how: 'free' | 'handed' | 'took' = 'free';
    for (;;) {
      const now = await this.#read();
      const mine = { owner: this.id, state: 'held', at: this.#now() } as const;
      let want: State | undefined;
      if (!now) want = mine;
      else if (now.value.owner === this.id) {
        if (now.value.state === 'held' || now.value.state === 'handed') { if (now.value.state === 'handed') how = 'handed'; want = mine; }
        else if (now.value.state === 'released') want = mine;
        else if (this.#now() - (claimedAt ?? now.value.at) >= this.#waitMs) { how = 'took'; want = mine; } // still claiming, and the owner never answered
      } else if (claimedAt !== undefined) throw new LeaseLost(); // somebody claimed over this copy before it ever held anything
      else if (now.value.state === 'released') want = mine;
      else if (now.value.state === 'held' && this.#now() - now.value.at > this.#staleMs) { how = 'took'; want = mine; }
      else if (now.value.state === 'held') want = { owner: this.id, state: 'claiming', from: now.value.owner, at: this.#now() };
      // Another new copy is in the middle of taking over. Let it finish, then ask it; if it never does, take over.
      else if (this.#now() - now.value.at > this.#waitMs + this.#staleMs) { how = 'took'; want = mine; }
      if (want) {
        try {
          await this.#write(want, now?.gen ?? '0');
          if (want.state === 'held') { this.#held = true; this.#lastOk = this.#now(); return how; }
          claimedAt = this.#now();
        } catch (err) {
          if (!(err instanceof StoreConflict)) throw err;
          continue; // somebody else wrote first: look again
        }
      }
      await sleep(this.#pollMs);
    }
  }

  /** Keeps saying "still here" in the background, and notices a claim. */
  start(): void {
    if (this.#timer || !this.#held) return;
    this.#timer = setInterval(() => { void this.renew(); }, this.#renewMs);
    this.#timer.unref?.();
  }

  /** One look at the file. Never throws: a storage hiccup is tried again at the next beat. */
  renew(): Promise<void> {
    if (!this.#held) return Promise.resolve();
    this.#renewing ??= (async () => {
      try {
        const now = await this.#read();
        if (now && now.value.owner === this.id && now.value.state === 'held') {
          await this.#write({ owner: this.id, state: 'held', at: this.#now() }, now.gen);
          this.#lastOk = this.#now();
        } else {
          const waiting = !!now && now.value.state === 'claiming' && now.value.from === this.id;
          this.#lose(waiting ? 'handover' : 'taken');
        }
      } catch { /* a conflict or a hiccup: the next beat reads it again */ }
    })().finally(() => { this.#renewing = undefined; });
    return this.#renewing;
  }

  /**
   * May this copy write the saves right now? The owner may. So may a copy that was just asked to hand over, for as long
   * as the new one waits. A server that slept may not have looked for a while, so this looks first.
   */
  async mayWrite(): Promise<boolean> {
    if (this.#done) return false;
    if (this.#held && this.#now() - this.#lastOk > 2 * this.#renewMs) await this.renew();
    if (this.#held) return true;
    return this.#lost === 'handover' && this.#now() - this.#lostAt < this.#waitMs * 0.75;
  }

  /** The last word, after the last copy of the saves: hands over to whoever waits, or says the saves are free. */
  async release(): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    if (this.#renewing) await this.#renewing;
    if (this.#done) return;
    this.#done = true;
    if (!this.#held && this.#lost !== 'handover') return;
    for (let i = 0; i < 5; i++) {
      try {
        const now = await this.#read();
        if (!now) return;
        if (now.value.state === 'claiming' && now.value.from === this.id) await this.#write({ owner: now.value.owner, state: 'handed', at: this.#now() }, now.gen);
        else if (now.value.owner === this.id && now.value.state === 'held') await this.#write({ owner: this.id, state: 'released', at: this.#now() }, now.gen);
        this.#held = false;
        return;
      } catch (err) {
        if (!(err instanceof StoreConflict)) { console.error('could not hand the saves over:', (err as Error).message); return; }
      }
    }
  }

  #lose(how: 'handover' | 'taken'): void {
    if (!this.#held) return;
    this.#held = false;
    this.#lost = how;
    this.#lostAt = this.#now();
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    try { this.#onLost(how); } catch (err) { console.error('could not stop after losing the saves:', (err as Error).message); }
  }

  async #read(): Promise<{ value: State; gen: string } | undefined> {
    const got = await this.#store.read(this.#name);
    if (!got) return undefined;
    try {
      const value = JSON.parse(got.data.toString()) as State;
      if (typeof value?.owner === 'string' && typeof value.at === 'number' && ['held', 'released', 'handed', 'claiming'].includes(value.state)) return { value, gen: got.gen };
    } catch { /* spoiled: treat it as free, below */ }
    return { value: { owner: '', state: 'released', at: 0 }, gen: got.gen };
  }

  async #write(value: State, ifGen: string): Promise<void> {
    await this.#store.put(this.#name, Buffer.from(JSON.stringify(value)), ifGen);
  }
}
