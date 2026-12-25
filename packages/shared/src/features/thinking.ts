/** How Pip works out what a message asks for, to try out side by side. The styles are in packages/effects/src/styles. */
import type { Thinking } from '../agent-contract';
import { registerFeatureSettings } from '../world-settings';

export type ThinkingOptions = { style: string; hops: number; filter: boolean; deciders: string };

registerFeatureSettings('thinking', [
  { key: 'style', label: 'Style', type: 'choice', default: 'flat', options: [
    { id: 'flat', label: 'One flat list' }, { id: 'tree', label: 'Tree: kind first' }, { id: 'tree-fast', label: 'Tree, all at once' }, { id: 'graph', label: 'Graph: step by step' },
  ] },
  { key: 'hops', label: 'Most hops (graph only)', type: 'number', min: 4, max: 15, step: 1, default: 12 },
  { key: 'filter', label: "Leave out what can't be done now", type: 'toggle', default: true },
  { key: 'deciders', label: 'Who decides', type: 'choice', default: 'all', options: [
    { id: 'all', label: 'Everyone, in turn' }, { id: 'jev', label: 'Jev' }, { id: 'llm', label: 'Chat model' }, { id: 'rules', label: 'Simple rules' },
  ] },
], { host: true });

export const thinkingFrom = ({ style, hops, filter, deciders }: ThinkingOptions): Thinking =>
  ({ style, hopLimit: hops, filter, ...(deciders === 'all' ? {} : { deciders: [deciders] }) });
