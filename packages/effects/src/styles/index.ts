import type { DeciderChain } from '../decider.js';
import type { StepInput, StepResult } from '../steps.js';
import type { TraceEntry } from '../types.js';
import { flat } from './flat.js';
import { graph } from './graph.js';
import { treeFast } from './tree-fast.js';
import { tree } from './tree.js';

/** One way to get from a part of a message to the calls it asks for. */
export interface Style {
  id: string;
  label: string;
  about: string;
  /** It looks for several requests in one part itself, so a chat model isn't asked to split it. */
  splitsItself?: true;
  decide(chain: DeciderChain, input: StepInput, trace: TraceEntry[]): Promise<StepResult[]>;
}

export const STYLES: readonly Style[] = [flat, tree, treeFast, graph];
export const DEFAULT_STYLE = 'flat';
/** An unknown id means the one after it, and in the end the default. */
export const styleOf = (...ids: (string | undefined)[]): Style => ids.flatMap((id) => STYLES.filter((s) => s.id === id))[0] ?? flat;
export { HOPS } from './graph.js';
