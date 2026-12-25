import type { Offered } from './offline.js';
import type { ActionCall, ActionSpec, Candidate, ExecResult, HistoryEntry } from './types.js';
import { alike, content } from './words.js';

export interface Session {
  /** The last call that made something which can be changed ("make it bigger"), and what it was in words. */
  last?: { call: ActionCall; said: string; /** What it made, if the app said. */ object?: string };
  /** The very last call, whatever it did. */
  recent?: ActionCall;
  /** What "it" means now, for each kind of thing. */
  refs: Record<string, { id: string; at: number }>;
  history: HistoryEntry[];
  /** What was offered in the last message, for a "yes" in the next one. */
  offer?: { offered: Offered[]; at: number };
}

/** What is worth keeping over a restart: ids and kinds, never anything that was said. */
export interface Kept {
  /** The id of the thing "it" means. */
  it?: string;
  /** The last call, for "make it bigger". */
  last?: ActionCall;
}

const ID = /^[\w:@.,-]{1,60}$/;
/** Anything longer isn't kept. */
const MAX_KEPT = 600;

export interface MemoryOptions {
  maxSessions?: number;
  /** Messages kept for each session, for apps that send no history. */
  maxHistory?: number;
  /** After this long, "it" no longer means what it did. */
  forgetAfterMs?: number;
  now?: () => number;
}

/** What `to` asked for, after a change to what it made. */
function changed(to: ActionCall, spec: ActionSpec, change: ActionCall): void {
  const { param, by } = spec.changes!;
  const value = change.params[by];
  const old = to.params[param];
  if (value === null || value === undefined) return;
  if (typeof old === 'number') to.params[param] = old + (value === 'bigger' ? 1 : value === 'smaller' ? -1 : 0);
  else if (old !== undefined && value !== 'bigger' && value !== 'smaller') to.params[param] = value;
}

/** Short-term memory, in this process only. */
export class SessionMemory {
  private readonly sessions = new Map<string, Session>();
  constructor(private readonly options: MemoryOptions = {}) {}

  get size(): number {
    return this.sessions.size;
  }

  get(id: string): Session {
    const session = this.sessions.get(id) ?? { refs: {}, history: [] };
    // Back to the end of the Map, so that the first one is the longest unused.
    this.sessions.delete(id);
    this.sessions.set(id, session);
    while (this.sessions.size > (this.options.maxSessions ?? 1000)) this.sessions.delete(this.sessions.keys().next().value!);
    return session;
  }

  /** What "it" means for this kind of thing, if it's still around. */
  previous(id: string, refType: string, candidates: readonly Candidate[], history: readonly HistoryEntry[]): string | undefined {
    const ref = this.get(id).refs[refType];
    const fresh = ref && this.now() - ref.at < (this.options.forgetAfterMs ?? 10 * 60_000);
    if (fresh && candidates.some((c) => c.id === ref.id && c.refType === refType)) return ref.id;
    // After a restart: the last thing that was talked about, if only one is called that.
    for (const entry of history.slice(-4).reverse()) {
      const said = content(entry.text);
      const named = candidates.filter((c) => c.refType === refType && content(c.label).length > 0 && content(c.label).every((w) => said.some((s) => alike(s, w) > 0)));
      if (named.length === 1) return named[0]!.id;
    }
    return undefined;
  }

  record(id: string, call: ActionCall, spec: ActionSpec, said: string, result: ExecResult | undefined): void {
    if (result && !result.ok) return;
    const session = this.get(id);
    session.recent = structuredClone(call);
    const params = Object.entries(spec.params);
    const refs = params.filter(([, p]) => p.kind === 'ref');
    if (!params.length) delete session.last; // Such as undo: what was there may be gone.
    else if (spec.changes) {
      // The same thing is still the last one made, as it is now. Another one isn't.
      const { last } = session;
      if (last?.object && refs.some(([name, p]) => p.kind === 'ref' && p.refType !== 'place' && call.params[name] === last.object)) changed(last.call, spec, call);
      else delete session.last;
    } else if (refs.length && params.some(([, p]) => p.kind === 'choice' || p.kind === 'score')) {
      session.last = { call: structuredClone(call), said, ...(result?.object ? { object: result.object.id } : {}) };
    }
    for (const [name, p] of refs) {
      const value = call.params[name];
      if (p.kind === 'ref' && typeof value === 'string') session.refs[p.refType] = { id: value, at: this.now() };
    }
    if (result?.object) session.refs[result.object.refType] = { id: result.object.id, at: this.now() };
  }

  offer(id: string, ...offered: Offered[]): void {
    this.get(id).offer = { offered, at: this.now() };
  }

  /** Only the very next message can take it up. */
  takeOffer(id: string): Offered[] | undefined {
    const session = this.get(id);
    const { offer } = session;
    delete session.offer;
    return offer && this.now() - offer.at < 2 * 60_000 ? offer.offered : undefined;
  }

  say(id: string, ...entries: HistoryEntry[]): void {
    const session = this.get(id);
    session.history = [...session.history, ...entries].slice(-(this.options.maxHistory ?? 12));
  }

  keep(id: string): Kept {
    const session = this.sessions.get(id);
    const it = session?.refs.object?.id;
    const call = session?.last?.call;
    const kept: Kept = it && ID.test(it) ? { it } : {};
    const plain = (v: unknown) => (typeof v === 'string' ? ID.test(v) : v === null || typeof v === 'number' || typeof v === 'boolean');
    if (call && ID.test(call.action) && Object.entries(call.params).every(([name, v]) => ID.test(name) && plain(v))) {
      const last: ActionCall = { action: call.action, params: { ...call.params }, ...(call.defaulted ? { defaulted: call.defaulted.filter((n) => Object.hasOwn(call.params, n)) } : {}) };
      if (JSON.stringify(last).length <= MAX_KEPT) kept.last = last;
    }
    return kept;
  }

  /** Puts back what was kept, for a session that has nothing yet. */
  restore(id: string, { it, last }: Kept): void {
    if (this.sessions.has(id) || (!it && !last)) return;
    const session = this.get(id);
    if (it) session.refs.object = { id: it, at: this.now() };
    if (last) session.last = { call: structuredClone(last), said: [last.action, ...Object.values(last.params).filter((v) => v !== null)].join(' ').replace(/_/g, ' ') };
  }

  /** For one turn: "it" means this, unless it already means something. Call what comes back to take it away again. */
  lend(id: string, refType: string, ref: string): () => void {
    const { refs } = this.get(id);
    if (refs[refType]) return () => {};
    const lent = (refs[refType] = { id: ref, at: this.now() });
    return () => { if (refs[refType] === lent) delete refs[refType]; };
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }
}
