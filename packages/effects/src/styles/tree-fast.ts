import type { Answer, Question } from '../decider.js';
import { CHANGE_LAST, CHAT, UNCLEAR } from '../intents.js';
import { accept, menuQuestion, needed, valueQuestion } from '../steps.js';
import { statedNumber } from '../words.js';
import { CLEAR, inside, levelMenu, only, sizeOf } from './groups.js';
import type { Style } from './index.js';
import { lookAtAll } from './tree.js';

const spread = (a: Answer | undefined) => (a?.ranked?.length ? a.ranked : a ? [{ value: String(a.value), probability: a.probability }] : []);

/**
 * The same tree in one request: the kind, "which one" for every kind, and every action's values, all at once. Then code
 * walks down it. An action's probability is that of its kind times its own there, added up over the kinds it is in, so
 * two likely kinds are weighed together without asking again. Not sure enough: one look at the whole list.
 */
export const treeFast: Style = {
  id: 'tree-fast', label: 'Tree, all at once', about: 'The same tree, with every question in one request.',
  async decide(chain, input, trace) {
    const { actions, groups, text, step } = input;
    const questions: Question[] = [];
    /** Each different question once: many actions ask for the same size or material. */
    const asked = new Map<string, string>();
    const idOf: Record<string, string> = {};
    const add = (key: string, question: Question) => {
      const content = JSON.stringify({ ...question, id: '' });
      if (!asked.has(content)) {
        asked.set(content, key);
        questions.push({ ...question, id: key });
      }
      idOf[key] = asked.get(content)!;
    };
    add('kind', menuQuestion(levelMenu(input, inside(input), 'kind'), input).question);
    for (const g of groups) {
      const level = inside(input, g.id);
      if (sizeOf(level) > 1) add(g.id, menuQuestion(levelMenu(input, level, g.id), input).question);
    }
    for (const a of actions) {
      for (const [name, p] of Object.entries(a.params)) {
        if (p.kind === 'score' && statedNumber(text) !== null) continue;
        const made = valueQuestion(input, a, name);
        if (made) add(`${a.id}.${name}`, made.question);
      }
    }
    // Values are asked without the surroundings (see `askValues`), and this is one request for both.
    const { summary: _, ...context } = input.context;
    const from = trace.length;
    const answers = await chain.ask(questions, text, context, trace, { stage: 'intent', step, node: 'all at once', hop: 1 });
    const used = new Set(['kind']);

    const found: Record<string, number> = {};
    const via: Record<string, { path: string[]; share: number }> = {};
    const walk = (answer: Answer | undefined, share: number, path: string[]) => {
      for (const { value, probability } of spread(answer)) {
        const here = share * probability;
        if (groups.some((g) => g.id === value) && !path.includes(value)) {
          const single = only(inside(input, value));
          walk(single ? { value: single, probability: 1 } : answers[idOf[value]!], here, [...path, value]);
        } else if (value === CHAT || value === CHANGE_LAST || value === UNCLEAR || actions.some((a) => a.id === value)) {
          if (!path.length || value !== UNCLEAR) found[value] = Math.min(1, (found[value] ?? 0) + here);
          if (here >= (via[value]?.share ?? 0)) via[value] = { path, share: here };
        }
      }
    };
    walk(answers.kind, 1, []);
    const [value, probability] = Object.entries(found).sort((a, b) => b[1] - a[1])[0] ?? [UNCLEAR, 0];
    const spec = actions.find((a) => a.id === value);
    const path = via[value]?.path ?? [];
    for (const g of path) used.add(idOf[g] ?? g);
    const known = Object.fromEntries(Object.keys(spec?.params ?? {}).flatMap((name) => {
      const key = idOf[`${value}.${name}`];
      if (key) used.add(key);
      return key && answers[key] ? [[name, answers[key]!]] : [];
    }));
    for (const entry of trace.slice(from)) if (entry.question && !used.has(entry.question)) entry.unused = true;
    trace.push({ stage: 'intent', step, decider: 'code', question: 'best path', answer: value, probability: Math.round(probability * 1000) / 1000 });

    if (probability < (value === UNCLEAR ? CLEAR : spec ? needed(input, spec) : input.sure)) return [await lookAtAll(chain, input, trace, 2)];
    return [{ ...await accept(chain, input, { value, probability }, trace, { known, node: value, hop: 2 }), path: [...path, value] }];
  },
};
