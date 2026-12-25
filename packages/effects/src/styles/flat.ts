import { accept, allActions, choose } from '../steps.js';
import type { Style } from './index.js';

/** Every action in one list, then its values. */
export const flat: Style = {
  id: 'flat', label: 'One flat list', about: 'Every action in one list, then its values.',
  async decide(chain, input, trace) {
    return [await accept(chain, input, await choose(chain, input, allActions(input), trace), trace)];
  },
};
