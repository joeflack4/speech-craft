import type { Answer, DeciderChain } from '../decider.js';
import { UNCLEAR } from '../intents.js';
import { accept, allActions, choose, needed, type StepInput, type StepResult } from '../steps.js';
import type { TraceEntry } from '../types.js';
import { best, CLEAR, inside, isOther, levelMenu, only, sizeOf, together } from './groups.js';
import type { Style } from './index.js';

/** One more look, at everything. It can't lead anywhere but an answer, so there are no loops. */
export async function lookAtAll(chain: DeciderChain, input: StepInput, trace: TraceEntry[], hop: number): Promise<StepResult> {
  trace.push({ stage: 'intent', step: input.step, decider: 'code', note: 'not sure, so back up to the whole list' });
  return accept(chain, input, await choose(chain, input, allActions(input), trace, { node: 'everything', hop }), trace, { hop: hop + 1 });
}

/**
 * What kind of request, then which one of that kind, then its values.
 * Not sure of the kind (under 0.7): the two best are opened together, as one list. Still not sure enough: one look at
 * the whole list, as in "flat", and that answer counts. Each level is asked at most once.
 */
export const tree: Style = {
  id: 'tree', label: 'Tree: kind first', about: 'What kind of request, then which one of that kind, then its values.',
  async decide(chain, input, trace) {
    const path: string[] = [];
    let level = inside(input);
    let id = 'kind';
    let sure = 1;
    let open: string[] = [];
    for (let hop = 1; hop <= input.groups.length + 2; hop++) {
      const single = !open.length && id !== 'kind' ? only(level) : undefined;
      const answer: Answer = single ? { value: single, probability: 1 } : await choose(chain, input, levelMenu(input, level, id, open), trace, { node: id, hop });
      if (single) trace.push({ stage: 'intent', step: input.step, decider: 'code', node: id, answer: single, note: 'the only one there' });
      if (answer.value === UNCLEAR && answer.probability >= CLEAR && id === 'kind') return [await accept(chain, input, answer, trace)];

      const picks = best(answer);
      const [top] = picks;
      const action = top && input.actions.find((a) => a.id === top.value);
      if (top && answer.value === top.value && (action || isOther(top.value))) {
        const probability = Math.min(sure, top.probability);
        if (probability >= (action ? needed(input, action) : input.sure)) {
          return [{ ...await accept(chain, input, { value: top.value, probability }, trace, { node: top.value, hop: hop + 1 }), path: [...path, top.value] }];
        }
        if (id !== 'kind') return [await lookAtAll(chain, input, trace, hop + 1)];
      }
      const groups = picks.filter((p) => input.groups.some((g) => g.id === p.value));
      const next = together([...groups.map((g) => inside(input, g.value)), { groups: [], actions: input.actions.filter((a) => picks.some((p) => p.value === a.id)) }]);
      if (!groups.length || !sizeOf(next) || (answer.value === UNCLEAR && id !== 'kind')) return [await lookAtAll(chain, input, trace, hop + 1)];
      sure = Math.min(sure, picks.reduce((sum, p) => sum + p.probability, 0));
      open = picks.map((p) => p.value).filter(isOther);
      level = next;
      id = groups.map((g) => g.value).join('+');
      path.push(id);
    }
    return [await lookAtAll(chain, input, trace, input.groups.length + 3)];
  },
};
