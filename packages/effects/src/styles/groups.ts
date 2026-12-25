/** The app's groups as a tree: the kinds of request on top, the actions at the bottom. */
import type { Answer } from '../decider.js';
import { CHANGE_LAST, CHAT, OTHER, UNCLEAR } from '../intents.js';
import { isBlocked } from '../limits.js';
import { actionOption, groupOption, otherAnswers, type Menu, type StepInput } from '../steps.js';
import type { ActionGroup, ActionSpec } from '../types.js';

/** What there is to choose from at one point: groups and actions side by side. */
export interface Level { groups: ActionGroup[]; actions: ActionSpec[] }

const holds = (a: ActionSpec, id: string, groups: readonly ActionGroup[]): boolean => !!a.groups?.includes(id) || groups.some((g) => g.parent === id && holds(a, g.id, groups));
const actionsIn = ({ actions, groups }: StepInput, id: string): ActionSpec[] => actions.filter((a) => holds(a, id, groups));

/** What is directly in a group. Without a group: the top, where actions without one are too. */
export function inside(input: StepInput, id?: string): Level {
  const { actions, groups } = input;
  return {
    groups: groups.filter((g) => g.parent === id && actionsIn(input, g.id).length),
    actions: actions.filter((a) => (id === undefined ? !a.groups?.some((g) => groups.some((known) => known.id === g)) : a.groups?.includes(id))),
  };
}
export const together = (levels: Level[]): Level => ({ groups: [...new Set(levels.flatMap((l) => l.groups))], actions: [...new Set(levels.flatMap((l) => l.actions))] });
export const sizeOf = ({ groups, actions }: Level) => groups.length + actions.length;
export const only = (level: Level): string | undefined => (sizeOf(level) === 1 ? (level.groups[0] ?? level.actions[0])!.id : undefined);

const NONE = { id: UNCLEAR, label: 'None of these', hint: 'It asks for something else, or not clearly for one of these' };

/** The question at one point of the tree. `also`: which of the other answers, such as "just talking", belong here. */
export function levelMenu(input: StepInput, level: Level, id: string, also: readonly string[] = []): Menu {
  const top = id === 'kind';
  return {
    id, ask: top ? 'What kind of request is the `message`?' : 'Which of these does the `message` ask the helper to do?',
    options: [
      ...level.groups.map((g) => groupOption(g, actionsIn(input, g.id))),
      ...level.actions.map(actionOption),
      ...(top ? otherAnswers(input) : [...otherAnswers(input).filter((o) => o.id !== UNCLEAR && also.includes(o.id)), NONE]),
    ],
    blocked: new Set([...level.groups.filter((g) => actionsIn(input, g.id).every((a) => isBlocked(input.limits, a))), ...level.actions.filter((a) => isBlocked(input.limits, a))].map((x) => x.id)),
  };
}

/** Surer than this, and only that branch is opened. */
export const CLEAR = 0.7;
/** A runner-up less likely than this isn't looked at. */
const WORTH_A_LOOK = 0.1;

/** What an answer leaves open: one choice when it's clear, otherwise the two best, without "not clear" and "not listed". */
export function best(answer: Answer): { value: string; probability: number }[] {
  const real = (v: string) => v !== UNCLEAR && v !== OTHER;
  const all = (answer.ranked?.length ? answer.ranked : [{ value: String(answer.value), probability: answer.probability }]).filter((r) => real(r.value));
  if (!all.length) return [];
  return answer.value === all[0]!.value && answer.probability >= CLEAR ? [all[0]!] : all.filter((r) => r.probability >= WORTH_A_LOOK).slice(0, 2);
}
export const isOther = (id: string) => id === CHAT || id === CHANGE_LAST;
