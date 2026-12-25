/** Pip's ways of thinking, and what the bag rules out, as the game wires them up. */
import { describe, expect, it } from 'vitest';
import { STYLES, checkCatalogue, createAgent, type ActionSpec, type Decider } from '@speech-craft/effects';
import { CATALOGUE, GROUPS, catalogueFor, defaultSettings, featureSettings, patchSettings, settingFields, thinkingFrom, type ThinkingOptions } from '@speech-craft/shared';
import { makeScene } from '../eval/scene';
import { HELPER, makeHelper } from '../src/agent';
import { buildLimits } from '../src/build-limits';

const CHAT = 'chat';
const offline = { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' };

const scenes = { creative: makeScene('creative'), survival: makeScene('survival') };

describe('the settings', () => {
  it('offer every style there is', () => {
    const style = settingFields('thinking').find((f) => f.key === 'style');
    expect(style?.type === 'choice' && style.options.map((o) => o.id)).toEqual(STYLES.map((s) => s.id));
  });
  it('reach the helper, and are kept within bounds', () => {
    const next = patchSettings(defaultSettings(), { features: { thinking: { style: 'graph', hops: 99, filter: false, deciders: 'jev' } } });
    expect(thinkingFrom(featureSettings<ThinkingOptions>(next, 'thinking'))).toEqual({ style: 'graph', hopLimit: 15, filter: false, deciders: ['jev'] });
    expect(thinkingFrom(featureSettings<ThinkingOptions>(defaultSettings(), 'thinking'))).toEqual({ style: 'flat', hopLimit: 12, filter: true });
  });
  it('have groups that fit the catalogue', () => {
    expect(() => checkCatalogue(CATALOGUE, GROUPS)).not.toThrow();
    expect(CATALOGUE.filter((a) => !a.groups?.length)).toEqual([]);
  });
});

describe('what the bag rules out', () => {
  it('names what is missing for the easiest way to build it', () => {
    const why = buildLimits({})['build_structure.structure'];
    expect(why.house).toMatch(/^even the smallest house needs \d+ more planks/);
    expect(buildLimits({ planks: 60 })['build_structure.structure'].house).toMatch(/\d+ more/);
    expect(buildLimits({})['add_feature.feature'].flowers).toBeUndefined(); // Free.
  });
  it('lets through what can be paid for in any material', () => {
    const rich = { planks: 300, log: 80, glass: 30, door: 2, lamp: 3, cobble: 60 };
    const why = buildLimits(rich)['build_structure.structure'];
    expect(why.house).toBeUndefined();
    expect(why.lighthouse).toContain('white wool');
  });
  it('is quick enough for every message', () => {
    buildLimits({});
    const start = performance.now();
    for (let i = 0; i < 50; i++) buildLimits({ planks: 40, cobble: 30, glass: 4 });
    expect((performance.now() - start) / 50).toBeLessThan(10);
  });
});

describe.each(STYLES.map((s) => s.id))('%s in the game', (style) => {
  const ask = async (scene: 'creative' | 'survival', text: string) => {
    const { agent } = await makeHelper(undefined, offline);
    return agent.decide!(scenes[scene].input(text, { thinking: { style } }));
  };
  it.each([
    ['creative', 'build me a house here', 'build_structure'], ['creative', 'attack that mossling', 'attack'], ['creative', 'stop fighting', 'stop_fighting'],
    ['creative', 'make a castle', 'build_plan'], ['creative', 'put a bed in the house', 'add_furniture'], ['creative', 'I want a bed in the house', 'add_furniture'],
    ['creative', 'bring me the fluffkin', 'bring_animal'], ['creative', 'where is the fluffkin', 'find_animal'],
    ['survival', 'craft me a pickaxe', 'craft_item'], ['survival', 'build a cabin', 'build_structure'], ['creative', 'plant a field here', 'plant_field'],
  ] as const)('%s: %s', async (scene, text, action) => {
    expect((await ask(scene, text)).calls).toMatchObject([{ action }]);
  });
  it('furnishes once for a list, and knows a tree house', async () => {
    expect((await ask('creative', 'put a blue rug and a table in the house')).calls).toMatchObject([{ action: 'add_furniture', params: { where: expect.stringMatching(/^obj/) } }]);
    expect((await ask('creative', 'build a tree house')).calls).toMatchObject([{ params: { structure: 'treehouse' } }]);
  });
  it('knows which house, and left from right', async () => {
    const house = scenes.creative.input('x', {}).context.candidates.find((c) => c.label.startsWith('the house'))!.id;
    expect((await ask('creative', 'the house is so empty, can you decorate it')).calls).toMatchObject([{ action: 'add_furniture', params: { where: house } }]);
    expect((await ask('creative', 'I do not like that tower any more, get rid of it')).calls.map((c) => c.params.target)).not.toContain(scenes.creative.input('x', {}).context.candidates.find((c) => c.refType === 'object' && c.focused)!.id);
    expect((await ask('creative', 'build a tower on the left')).calls).toMatchObject([{ params: { at: 'place:left' } }]);
  });
  it.each(["I don't like that tower any more, make it go away", 'see the tower over there? get rid of it', 'the tower blocks my view, remove it'])('takes away the tower, and not the tree that is pointed at: %s', async (text) => {
    // A model that is sure of what to do, so that only "it" is left to find out.
    const said = [CHAT, 'remove_object'];
    const model: Decider = { name: 'fake', isModel: true, ask: async (qs) => {
      const first = qs.some((q) => q.id === 'intent' || q.id === 'kind') ? said.length > 1 ? said.shift()! : said[0]! : said[0]!;
      return { answers: Object.fromEntries(qs.map((q) => [q.id, q.kind === 'yesno' ? { value: false, probability: 0 }
        : q.kind === 'choice' && q.role === 'intent' ? { value: q.options.some((o) => o.id === first) ? first : 'change', probability: 0.95 } : { value: null, probability: 0.9 }])) };
    } };
    const { actions, input } = scenes.creative;
    const { calls } = await createAgent({ actions: actions as ActionSpec[], ...HELPER, deciders: [model], client: null, engine: null }).decide(input(text, { thinking: { style } }));
    const tower = input('x', {}).context.candidates.find((c) => c.label.startsWith('the tower'))!.id;
    expect(calls).toEqual([{ action: 'remove_object', params: { target: tower } }]);
  });
  it('offers to make the ladders for a tower', async () => {
    const d = await ask('survival', 'build a tower');
    expect(d.question).toMatch(/8 more ladder\. I can make \d+ ladders first\. Shall I\?$/);
    expect(d.calls).toEqual([]);
  });
  it.each([['build a lighthouse', 'lighthouse', /white wool/], ['make a pond', 'pond', /sand/], ['give me glass', 'glass', /^No glass just yet: .*collect blocks yourself/]])('says why not: %s', async (text, option, reason) => {
    const d = await ask('survival', text);
    expect(d).toMatchObject({ kind: 'clarify', calls: [], limited: [{ option }] });
    expect(d.question).toMatch(reason);
  });
});

it('only offers what the world has', () => {
  expect(catalogueFor(defaultSettings()).map((a) => a.id)).toEqual(CATALOGUE.map((a) => a.id));
});
