/** Compares what came out with what was expected. No model is asked. */
import type { ActionCall, Candidate, Decision } from '@speech-craft/shared';

type Value = string | number | boolean | null;
export interface CallExpected { action: string; params?: Record<string, Value | Value[]>; near?: string | number; amends?: boolean }
export interface MissingExpected { missing: string }
type Part = CallExpected | MissingExpected;
export type Expected = 'chat' | 'clarify' | 'refuse' | Part | Part[];
export interface Phrase { text: string; group: string; expect: Expected; alsoFine?: Expected[]; scene?: 'creative' | 'survival'; before?: string; tags?: string[]; set?: string }

export interface Verdict {
  /** The right kinds of action, or the right way of not acting. */
  action: boolean;
  /** And the right values too. */
  full: boolean;
  /** Something was done that nobody asked for. Worse than asking. */
  wrong: boolean;
  /** It asked or only talked, where it should have acted. */
  needless: boolean;
}

const parts = (e: Expected): Part[] => (typeof e === 'string' ? [] : Array.isArray(e) ? e : [e]);
const isCall = (p: Part): p is CallExpected => 'action' in p;
export const actionsOf = (p: Phrase): string[] => parts(p.expect).filter(isCall).map((c) => c.action);

function valueFits(wanted: Value, got: Value | undefined, candidates: readonly Candidate[]): boolean {
  if (got === wanted) return true;
  const c = typeof got === 'string' ? candidates.find((x) => x.id === got) : undefined;
  return !!c && typeof wanted === 'string' && (wanted === 'pointed' ? !!c.focused : c.label.toLowerCase().includes(wanted));
}

function callFits(wanted: CallExpected, got: ActionCall, candidates: readonly Candidate[]): boolean {
  if (got.action !== wanted.action || (wanted.amends && !got.amends)) return false;
  if (typeof wanted.near === 'number' && !(got.near && 'call' in got.near && got.near.call === wanted.near)) return false;
  if (typeof wanted.near === 'string' && !(got.near && 'candidate' in got.near && valueFits(wanted.near, got.near.candidate, candidates))) return false;
  return Object.entries(wanted.params ?? {}).every(([name, v]) => (Array.isArray(v) ? v : [v]).some((one) => valueFits(one, got.params[name], candidates)));
}

function against(expected: Expected, d: Decision, candidates: readonly Candidate[]): Verdict {
  const kind = d.kind === 'blocked' ? 'refuse' : d.kind;
  if (typeof expected === 'string') {
    const fine = expected === kind && !d.limited?.length;
    return { action: fine, full: fine, wrong: d.calls.length > 0, needless: false };
  }
  const wanted = parts(expected);
  const calls = wanted.filter(isCall);
  const missing = wanted.filter((p): p is MissingExpected => !isCall(p));
  const said = d.limited ?? [];
  const missingFits = missing.every((m) => said.some((l) => m.missing === '*' || l.option === m.missing)) && (missing.length > 0 || !said.length);
  // The order matters only where one stands beside another.
  const ordered = calls.some((c) => typeof c.near === 'number');
  const matches = (fits: (wanted: CallExpected, got: ActionCall) => boolean) => {
    if (calls.length !== d.calls.length) return false;
    if (ordered) return calls.every((c, i) => fits(c, d.calls[i]!));
    const open = [...d.calls];
    return calls.every((c) => { const i = open.findIndex((got) => fits(c, got)); if (i >= 0) open.splice(i, 1); return i >= 0; });
  };
  const action = matches((c, got) => c.action === got.action) && missingFits;
  const full = action && matches((c, got) => callFits(c, got, candidates));
  const left = [...calls];
  const wrong = d.calls.some((got) => {
    const at = left.findIndex((c) => callFits({ ...c, near: undefined }, got, candidates));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  return { action, full, wrong, needless: !full && calls.length > 0 && !d.calls.length };
}

export function judge(phrase: Phrase, d: Decision, candidates: readonly Candidate[]): Verdict {
  const all = [phrase.expect, ...(phrase.alsoFine ?? [])].map((e) => against(e, d, candidates));
  return all.find((v) => v.full) ?? all.find((v) => v.action && !v.wrong) ?? all[0]!;
}
