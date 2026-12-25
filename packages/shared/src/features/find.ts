/** Asking Pip what there is to find: the action, and how far Pip knows about. */
import type { ActionSpec } from '../agent-contract';
import { CATALOGUE } from '../catalogue';

export const FIND = {
  /** Pip says nothing of places further off than this. */
  reach: 320,
};

export const FIND_ACTIONS: ActionSpec[] = [
  {
    id: 'find_place', groups: ['me'], clues: 'anything cool, exploring, anything to find, village near, ruins about', title: 'Places to explore', done: 'I had a look', minProbability: 0.55,
    description: 'Say whether there is anything to find nearby, such as a village, old ruins, a camp, a mine or a hidden room, and which way it is. Not for building one, and not for animals.',
    // None starts with "where" or "find", which the offline rules would then weigh against finding an animal.
    examples: ['is there anything to find here', 'are there any ruins near here', 'is there treasure around', 'what can I explore', 'is there a village nearby'],
    params: {
      place: {
        kind: 'choice', label: 'What to look for', default: 'anything',
        options: [
          { id: 'anything', label: 'anything', quiet: true },
          { id: 'village', label: 'village', hint: 'town, people', quiet: true },
          { id: 'ruins', label: 'ruins', hint: 'old walls', quiet: true },
          { id: 'camp', label: 'camp', hint: 'tent', quiet: true },
          { id: 'mine', label: 'mine', hint: 'tunnel', quiet: true },
          { id: 'room', label: 'hidden room', hint: 'treasure, secret room, chest', quiet: true },
        ],
      },
    },
  },
];
CATALOGUE.push(...FIND_ACTIONS);
