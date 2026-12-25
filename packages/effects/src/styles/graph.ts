import type { Answer, DeciderChain, Option, Question } from '../decider.js';
import { describeCall } from '../describe.js';
import { CHAT, DONE, TELL, UNCLEAR } from '../intents.js';
import { accept, choose, groupOption, needed, type Menu, type StepInput, type StepResult } from '../steps.js';
import type { ActionCall, Limited, TraceEntry } from '../types.js';
import { inside, levelMenu, only } from './groups.js';
import type { Style } from './index.js';

export const HOPS = { min: 4, max: 15, default: 12 };
const FIRST = 'first';
const BACK = UNCLEAR; // "None of these": back to the start, with this door closed.
/** Sure enough that the message asks for something more. */
const MORE = 0.7;

const besides = (planned: string[], ask: string) => (planned.length ? `${ask} Leave out what is in \`already_planned\`.` : ask);

/**
 * Nodes with links between them; at each one the decider picks the next link.
 *   start -> a group, "just talking", or done.  group -> its actions, a group next to it, or back.
 *   action -> its values, and "is there more?" -> start again, or done.  action -> something is missing -> make that first, or tell.
 * It stops at the hop limit, and when it would come to a place where it was before with nothing new found out.
 */
export const graph: Style = {
  id: 'graph', label: 'Graph: step by step', about: 'Hops between kinds, actions and what is missing, and can turn back.', splitsItself: true,
  async decide(chain, given, trace) {
    const { step } = given;
    const limit = Math.min(HOPS.max, Math.max(HOPS.min, Math.round(given.hopLimit)));
    const say = (node: string, note: string) => trace.push({ stage: 'intent', step, decider: 'code', node, note });
    const results: StepResult[] = [];
    const planned: string[] = [];
    const seen = new Set<string>();
    let closed = new Set<string>();
    let path: string[] = [];
    let node = 'start';
    let sure = 1;
    let first: Answer | undefined;
    let hops = 0;
    let input = given;
    const finish = (result: StepResult) => results.push({ ...result, path });

    while (node !== DONE) {
      const facts = `${node}|${planned.join(';')}|${[...closed].sort().join()}`;
      if (seen.has(facts) || hops >= limit) {
        say(node, hops >= limit ? `stopped at ${limit} hops` : 'been here before, so it stops');
        if (!results.length) finish({ kind: 'clarify', question: "I'm not sure what you'd like. Can you say it another way?" });
        break;
      }
      seen.add(facts);
      hops++;

      const group = given.groups.find((g) => g.id === node);
      const action = given.actions.find((a) => a.id === node);
      if (action) {
        const more: Question = { id: 'more', kind: 'yesno', ask: 'Does the `message` ask for more than one separate thing to be done?', yes: `Besides "${action.title.toLowerCase()}"${planned.length ? ' and `already_planned`' : ''}, it asks for another thing as well.`, no: 'Everything in it is about one thing.' };
        const answers: Record<string, Answer> = {};
        const result = await accept(chain, input, { value: action.id, probability: sure }, trace, { node, hop: hops, also: { questions: [more], answers } });
        node = DONE;
        if (result.kind === 'clarify' && result.limited) {
          const first = await missing(chain, input, result.limited, trace, hops < limit ? ++hops : undefined);
          if (first) {
            path = [...path, action.id, 'missing', first.action];
            finish({ kind: 'call', call: first });
          }
          finish(first ? { ...result, question: `${result.question} Ask me again after that!` } : result);
          continue;
        }
        const said = result.kind === 'call' ? describeCall(result.call, action, input.candidates) : '';
        if (planned.includes(said)) {
          say(action.id, 'the same again, so it stops');
          continue;
        }
        finish(result);
        if (result.kind === 'call' && (answers.more?.probability ?? 0) >= MORE) {
          planned.push(said);
          input = { ...given, context: { ...given.context, planned }, earlierCall: (given.earlierCall ?? -1) + results.filter((r) => r.kind === 'call').length };
          [node, closed, path, sure, first] = ['start', new Set(), [], 1, undefined];
        }
        continue;
      }

      const menu = group ? groupMenu(input, node, closed) : startMenu(input, planned, closed);
      const single = group ? only(inside(input, node)) : undefined;
      const answer = single ? { value: single, probability: 1 } : await choose(chain, input, menu, trace, { node, hop: hops });
      const { value } = answer;
      if (value === DONE) break;
      const target = given.groups.some((g) => g.id === value) ? 'group' : given.actions.some((a) => a.id === value) ? 'action' : 'other';
      if (group) {
        path = [...path, node];
        const weak = target === 'action' && answer.probability < needed(input, given.actions.find((a) => a.id === value)!);
        if (target === 'other' || weak) {
          say(node, 'not here, so back to the start');
          [closed, path, node, sure, first] = [new Set([...closed, node]), [], 'start', 1, undefined];
          continue;
        }
        closed = new Set([...closed, node]);
      } else if (target === 'other') {
        if (planned.length) break; // Something was found already, so this is only the talk around it.
        finish(await accept(chain, input, answer, trace, { hop: hops + 1 }));
        break;
      }
      // A group is only the way to an action, which has to be sure enough by itself. What is hard to take back also needs
      // a sure start: all the kinds together that it is in.
      if (target === 'group') first ??= answer;
      const chosen = given.actions.find((a) => a.id === value);
      const kinds = first?.ranked?.filter((r) => chosen?.groups?.includes(r.value)).reduce((sum, r) => sum + r.probability, 0) ?? first?.probability ?? 1;
      sure = chosen ? Math.min(answer.probability, chosen.minProbability ? kinds : 1) : 1;
      node = String(value);
    }
    return results;
  },
};

function startMenu(input: StepInput, planned: string[], closed: ReadonlySet<string>): Menu {
  const menu = levelMenu(input, inside(input), 'kind');
  const options = menu.options.filter((o) => !closed.has(o.id));
  const done: Option = { id: DONE, label: 'Nothing else', hint: 'All that the message asks for is in `already_planned`' };
  return { ...menu, ask: besides(planned, menu.ask), options: planned.length ? [...options.filter((o) => o.id !== CHAT), done] : options };
}

/** A group's own actions, and links to the groups that share one with it. */
function groupMenu(input: StepInput, id: string, closed: ReadonlySet<string>): Menu {
  const menu = levelMenu(input, inside(input, id), id);
  const shares = (other: string) => input.actions.some((a) => a.groups?.includes(id) && a.groups.includes(other));
  const nextTo = input.groups.filter((g) => g.id !== id && !closed.has(g.id) && shares(g.id) && !menu.options.some((o) => o.id === g.id))
    .map((g) => { const o = groupOption(g, inside(input, g.id).actions); return { ...o, label: `Go to: ${o.label}`, vocabulary: [], phrases: [], examples: [] }; });
  const back = menu.options.filter((o) => o.id === BACK);
  return { ...menu, ask: besides(input.context.planned ?? [], menu.ask), options: [...menu.options.filter((o) => o.id !== BACK), ...nextTo, ...back] };
}

/** Something is missing: do what fixes that first, if the message asks for it. Null: only tell. */
async function missing(chain: DeciderChain, input: StepInput, limited: Limited, trace: TraceEntry[], hop: number | undefined): Promise<ActionCall | null> {
  const fix = hop === undefined ? undefined : input.fixes?.[`${limited.action}.${limited.param}`]?.[limited.option];
  const spec = input.actions.find((a) => a.id === fix?.call.action);
  if (!fix || !spec) {
    trace.push({ stage: 'intent', step: input.step, decider: 'code', node: 'missing', answer: TELL, note: limited.reason });
    return null;
  }
  const answers = await chain.ask([{
    id: 'missing', kind: 'choice', role: 'intent', ask: `The helper can't do it now: ${limited.reason}. What does the \`message\` say to do about that?`,
    options: [
      { id: TELL, label: 'Nothing', hint: "It doesn't say to get or make anything first. Only tell the person what is missing" },
      { id: FIRST, label: fix.offer.charAt(0).toUpperCase() + fix.offer.slice(1), hint: 'It asks to make or get what is needed too' },
    ],
  }], input.text, input.context, trace, { stage: 'intent', step: input.step, node: 'missing', hop, modelsOnly: true });
  return answers.missing?.value === FIRST && answers.missing.probability >= needed(input, spec) ? { action: spec.id, params: { ...fix.call.params } } : null;
}
