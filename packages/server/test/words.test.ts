/** What Pip makes of whole messages, with the game's own catalogue and offline rules: nothing is left out without a word. */
import { alike, createAgent, SessionMemory, STYLES, type ActionSpec, type Decider, type TurnInput } from '@speech-craft/effects';
import { CATALOGUE } from '@speech-craft/shared';
import { describe, expect, it } from 'vitest';
import { makeScene } from '../eval/scene';
import { HELPER } from '../src/agent';

const scene = makeScene('creative');
const MADE = { id: 'obj-made', refType: 'object', label: 'the pyramid you built, 6 blocks away' };
const helper = () => createAgent({ actions: scene.actions as ActionSpec[], ...HELPER, memory: new SessionMemory(), deciders: [], client: null, engine: null, execute: () => ({ ok: true, object: MADE }) });
const input = (text: string, style = 'flat', made = false): TurnInput => {
  const turn = scene.input(text, { thinking: { style } }) as TurnInput;
  if (made) turn.context.candidates.push(MADE);
  return turn;
};
const told = (calls: { action: string; params: Record<string, unknown> }[]) => calls.map((c) => c.action);

it('takes no name of ours for a misspelling of another', () => {
  helper();
  const texts = CATALOGUE.flatMap((a) => [a.title, ...a.examples, ...Object.values(a.params).flatMap((p) => (p.kind === 'choice' ? p.options.flatMap((o) => [o.label, o.id.replace(/_/g, ' '), o.hint ?? '']) : []))]);
  const words = [...new Set(texts.flatMap((t) => t.toLowerCase().match(/[a-z]{5,}/g) ?? []).map((w) => (/[^su]s$/.test(w) ? w.slice(0, -1) : w)))];
  // 0.75 is what a spelling mistake scores.
  expect(words.flatMap((a) => words.filter((b) => a < b && alike(a, b) === 0.75).map((b) => `${a} ${b}`))).toEqual([]);
  expect(alike('howse', 'house')).toBe(0.75);
});

describe.each(STYLES.map((s) => s.id))('%s', (style) => {
  it.each([
    ['build a dragon and make it storm', ['build_structure', 'set_weather']],
    ['build a snowman and make it snow', ['build_structure', 'set_weather']],
    ['turn the house around and make it rain', ['turn_object', 'set_weather']],
    ['turn the house left', ['turn_object']],
    ['rotate the tower then stop the rain', ['turn_object', 'set_weather']],
    ['make me a sword and get that mossling', ['craft_item', 'attack']],
    ['take the tree away and put a fountain there', ['remove_object', 'build_structure']],
  ])('%s', async (text, actions) => {
    expect(told((await helper().decide(input(text, style))).calls)).toEqual(actions);
  });

  it('names the part that it did not do', async () => {
    const { calls, reply } = await helper().handle(input('take the dragon away and make it night', style));
    expect(told(calls)).toEqual(['set_time']);
    expect(reply).toContain('I didn\'t do "take the dragon away" yet');
  });

  it('does nothing about a thing that is not there', async () => {
    const { calls, reply } = await helper().handle(input('take the dragon away', style));
    expect(calls).toEqual([]);
    expect(reply).toContain('dragon');
  });

  it('changes what was just made, and replaces it for another kind of thing', async () => {
    for (const [text, expected] of [
      ['bigger', { action: 'resize_object', params: { target: MADE.id, change: 'bigger' } }],
      ["that's too big, make it small", { action: 'resize_object', params: { target: MADE.id, change: 'smaller' } }],
      ['blue instead', { action: 'recolor_object', params: { target: MADE.id, material: 'wool_blue' } }],
      ['over by the tower instead', { action: 'move_object', params: { target: MADE.id, to: 'place:near:obj-2' } }],
      ['no, an igloo instead', { action: 'build_structure', params: { structure: 'igloo' }, amends: true }],
    ] as const) {
      const agent = helper();
      await agent.handle(input('build a pyramid', style));
      const { calls } = await agent.handle(input(text, style, true));
      expect(calls, text).toMatchObject([expected]);
    }
  });

  it('builds it again in its place where the app never said what it made', async () => {
    const agent = createAgent({ actions: scene.actions as ActionSpec[], ...HELPER, memory: new SessionMemory(), deciders: [], client: null, engine: null, execute: () => ({ ok: true }) });
    await agent.handle(input('build a pyramid', style));
    expect((await agent.handle(input('make it out of brick', style))).calls[0]).toBeDefined();
  });
});

it.each([
  ['build a well behind me', { at: 'place:behind' }],
  ['put a pond neer the towr', { at: 'place:near:obj-2' }],
  ["it's gloomy by the house, can we have a lamp post", { feature: 'lamp_post' }],
])('keeps the place: %s', async (text, params) => {
  const [call] = (await helper().decide(input(text))).calls;
  expect(call!.params.at === 'place:crosshair' ? call!.near : call!.params).toMatchObject(call!.params.at === 'place:crosshair' ? { candidate: expect.stringContaining('obj-1') } : params);
});

it.each([
  ['see the tower? make it blue', 'recolor_object', { target: 'obj-2' }],
  ['take me home', 'teleport_player', { to: 'place:near:obj-1' }],
  ['we need a table and a chair in house', 'add_furniture', { where: 'obj-1' }],
])('knows what it is about: %s', async (text, action, params) => {
  expect((await helper().decide(input(text))).calls).toMatchObject([{ action, params }]);
});

it('names what can not be had', async () => {
  const survival = makeScene('survival');
  const agent = createAgent({ actions: survival.actions as ActionSpec[], ...HELPER, deciders: [], client: null, engine: null });
  const d = await agent.decide(survival.input('give me some snow', {}));
  expect(d).toMatchObject({ calls: [], limited: [{ option: 'snow' }], question: expect.stringMatching(/snow.*collect blocks yourself/i) });
});

it('takes "it" for what the sentence named, not for what is pointed at', async () => {
  const model: Decider = {
    name: 'stub', isModel: true,
    async ask(questions) {
      return { answers: Object.fromEntries(questions.map((q) => [q.id, q.id === 'intent' ? { value: 'add_door', probability: 1 } : { value: q.kind === 'yesno' ? false : null, probability: q.kind === 'yesno' ? 0 : 0.9 }])) };
    },
  };
  const agent = createAgent({ actions: scene.actions as ActionSpec[], ...HELPER, deciders: [model], client: null, engine: null });
  expect((await agent.decide(input('I want to go in the tower but it needs a door'))).calls).toMatchObject([{ action: 'add_door', params: { target: 'obj-2' } }]);
});

it.each([
  ['paint the tower yellow and the house green', ['recolor_object', 'recolor_object']],
  ['turn the tower around and then make it night and rainy', ['turn_object', 'set_time', 'set_weather']],
])('does all of it: %s', async (text, actions) => {
  expect(told((await helper().decide(input(text))).calls)).toEqual(actions);
});

it('says so where a part after "then" is not understood', async () => {
  const { calls, reply } = await helper().handle(input('build a rocket and then flibber the wug about'));
  expect(told(calls)).toEqual(['build_structure']);
  expect(reply).toContain('I didn\'t do "flibber the wug about" yet');
});

it('takes a question for the action whose examples ask it', async () => {
  for (const text of ['is there anything to find here?', 'are there any ruins near here?']) expect(told((await helper().decide(input(text))).calls), text).toEqual(['find_place']);
  for (const text of ['what can you do?', 'is there a god?', 'what is a castle?']) expect(told((await helper().decide(input(text))).calls), text).toEqual([]);
});

it('does not turn "give me some snow" into snowy weather, whatever a model says', async () => {
  const survival = makeScene('survival');
  const model: Decider = {
    name: 'stub', isModel: true,
    async ask(questions) {
      return { answers: Object.fromEntries(questions.map((q) => [q.id, q.id === 'intent' ? { value: 'set_weather', probability: 1 } : { value: q.kind === 'yesno' ? false : null, probability: q.kind === 'yesno' ? 0 : 0.9 }])) };
    },
  };
  const agent = createAgent({ actions: survival.actions as ActionSpec[], ...HELPER, deciders: [model], client: null, engine: null });
  expect(await agent.decide(survival.input('can you just give me some snow', {}))).toMatchObject({ calls: [], limited: [{ action: 'give_block', option: 'snow' }] });
});
