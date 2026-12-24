/** A small block world, for the tests and the demo. */
import type { ActionSpec, Candidate, ParamSpec, TurnInput } from '../src/types.ts';

const at: ParamSpec = { kind: 'ref', label: 'Place', refType: 'place' };
const size: ParamSpec = {
  kind: 'choice', label: 'Size', ordered: true, default: 'medium',
  options: [{ id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium', hint: 'normal' }, { id: 'large', label: 'Large' }, { id: 'huge', label: 'Huge' }],
};

export const VOXEL_ACTIONS: ActionSpec[] = [
  {
    id: 'build_structure', title: 'Build a structure', description: 'Builds something that people make, out of blocks.',
    examples: ['build me a house here', 'make a big stone tower'], done: 'I built a {size} {material} {structure}',
    params: {
      structure: {
        kind: 'choice', label: 'Structure',
        options: [{ id: 'house', label: 'House', hint: 'home, cottage, cabin, hut' }, { id: 'tower', label: 'Tower', hint: 'lookout' }, { id: 'castle', label: 'Castle', hint: 'fort, palace' }, { id: 'bridge', label: 'Bridge' }, { id: 'wall', label: 'Wall', hint: 'fence' }],
      },
      material: { kind: 'choice', label: 'Material', default: 'oak', options: [{ id: 'oak', label: 'Oak wood', hint: 'wooden, planks' }, { id: 'stone', label: 'Stone', hint: 'cobblestone, rock' }, { id: 'brick', label: 'Brick' }, { id: 'glass', label: 'Glass' }] },
      size, at,
    },
  },
  {
    id: 'add_feature', title: 'Add something from nature', description: 'Adds water, plants or land to the world.',
    examples: ['add a waterfall here', 'plant some trees'], done: 'I added a {size} {feature}',
    params: {
      feature: {
        kind: 'choice', label: 'Feature',
        options: [{ id: 'waterfall', label: 'Waterfall' }, { id: 'pond', label: 'Pond', hint: 'lake, pool' }, { id: 'tree', label: 'Tree', hint: 'oak' }, { id: 'forest', label: 'Forest', hint: 'woods' }, { id: 'flowers', label: 'Flowers', hint: 'garden, roses' }, { id: 'hill', label: 'Hill', hint: 'mountain' }],
      },
      size, at,
    },
  },
  {
    id: 'move_object', title: 'Move something', description: 'Moves a thing that is already there to another place.', examples: ['move this tree', 'move it over there'], done: 'I moved the {target}',
    params: { target: { kind: 'ref', label: 'Thing to move', refType: 'object' }, to: { kind: 'ref', label: 'New place', refType: 'place', optional: true } },
  },
  {
    id: 'remove_object', title: 'Remove something', description: 'Takes away a thing that is already there.', examples: ['remove that', 'get rid of this tree'], done: 'I removed the {target}', minProbability: 0.6,
    params: { target: { kind: 'ref', label: 'Thing to remove', refType: 'object' } },
  },
  {
    id: 'set_time', title: 'Set the time of day', description: 'Changes the sky to day, night and so on.', examples: ['make it night'], done: "I made it {time}",
    params: { time: { kind: 'choice', label: 'Time', options: [{ id: 'morning', label: 'Morning', hint: 'sunrise, dawn' }, { id: 'day', label: 'Day', hint: 'noon, daytime, sunny' }, { id: 'evening', label: 'Evening', hint: 'sunset, dusk' }, { id: 'night', label: 'Night', hint: 'dark, midnight, stars' }] } },
  },
  { id: 'undo_last', title: 'Undo the last change', description: 'Takes back the last change that was made.', examples: ['undo that', 'take that back'], done: 'I put it back how it was', params: {} },
];

export const PLACE = 'place:look';
export const CANDIDATES: Candidate[] = [
  { id: PLACE, refType: 'place', label: 'the spot you are looking at', focused: true, distance: 6 },
  { id: 'place:river', refType: 'place', label: 'River bank', distance: 20 },
  { id: 'obj:tree1', refType: 'object', label: 'Oak tree', focused: true, distance: 6 },
  { id: 'obj:tree2', refType: 'object', label: 'Birch tree', distance: 12 },
  { id: 'obj:rock', refType: 'object', label: 'Big rock', distance: 9 },
];

export const turn = (text: string, more: Partial<TurnInput> = {}): TurnInput => ({
  text, speaker: 'Sam', history: [], context: { summary: 'A grassy field with trees and a river. It is day.', candidates: CANDIDATES }, ...more,
});
