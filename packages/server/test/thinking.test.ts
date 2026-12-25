/** Pip's ways of thinking, and what the bag rules out, as the game wires them up. */
import { describe, expect, it } from 'vitest';
import { STYLES, checkCatalogue } from '@speech-craft/effects';
import { CATALOGUE, GROUPS, catalogueFor, defaultSettings, featureSettings, patchSettings, settingFields, thinkingFrom, type ThinkingOptions } from '@speech-craft/shared';
import { makeScene } from '../eval/scene';
import { makeHelper } from '../src/agent';
import { buildLimits } from '../src/build-limits';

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
    ['survival', 'craft me a pickaxe', 'craft_item'], ['survival', 'build a cabin', 'build_structure'], ['creative', 'plant a field here', 'plant_field'],
  ] as const)('%s: %s', async (scene, text, action) => {
    expect((await ask(scene, text)).calls).toMatchObject([{ action }]);
  });
  it.each([['build a lighthouse', 'lighthouse', /white wool/], ['make a pond', 'pond', /sand/], ['give me glass', '', /collect blocks yourself/]])('says why not: %s', async (text, option, reason) => {
    const d = await ask('survival', text);
    expect(d).toMatchObject({ kind: 'clarify', calls: [], limited: [{ option }] });
    expect(d.question).toMatch(reason);
  });
});

it('only offers what the world has', () => {
  expect(catalogueFor(defaultSettings()).map((a) => a.id)).toEqual(CATALOGUE.map((a) => a.id));
});
