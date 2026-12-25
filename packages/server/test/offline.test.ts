/** Pip without a model: how children spell, say what they need, and talk. With the game's own catalogue. */
import { createAgent, SessionMemory, type ActionSpec } from '@speech-craft/effects';
import { describe, expect, it } from 'vitest';
import { makeScene } from '../eval/scene';
import { HELPER } from '../src/agent';

const scene = makeScene('creative');
const helper = () => createAgent({ actions: scene.actions as ActionSpec[], ...HELPER, memory: new SessionMemory(), deciders: [], client: null, engine: null, execute: () => ({ ok: true }) });
const ask = (text: string) => helper().decide(scene.input(text, {}));

describe('offline', () => {
  it.each([
    ['mak a brij over ther', 'build_structure', { structure: 'bridge' }],
    ['giv me sum glas', 'give_block', { block: 'glass' }],
    ['my sheep keep running off', 'build_structure', { structure: 'fence_pen' }],
    ['a thing that goes round and round in the wind', 'build_structure', { structure: 'windmill' }],
    ['i like your hat can you make a bridge', 'build_structure', { structure: 'bridge' }],
    ['the house is too small', 'resize_object', { target: 'obj-1', change: 'bigger' }],
    ['that tower would look nicer in red', 'recolor_object', { target: 'obj-2', material: 'wool_red' }],
    ['all this rain is boring', 'set_weather', { weather: 'clear' }],
  ])('understands "%s"', async (text, action, params) => {
    expect((await ask(text)).calls).toMatchObject([{ action, params }]);
  });

  it.each([
    'do you like rainbows',
    'my nan has a big garden with flowers',
    'daddy is going to bed now',
    'the house looks really nice',
    "please don't knock the house down",
  ])('only talks about "%s"', async (text) => {
    expect((await ask(text)).calls).toEqual([]);
  });

  it('asks rather than builds or removes where it could be wrong', async () => {
    for (const text of ['get that tree out of here', 'take that dragon away', 'that tree is in the way']) {
      const d = await ask(text);
      expect(d.calls.map((c) => c.action), text).not.toContain('add_feature');
      expect(d.calls.map((c) => c.action), text).not.toContain('remove_object');
    }
  });

  it.each([['yes', 0], ['the first one', 0], ['the second one', 1]] as const)('takes "%s" for one of the two it named', async (answer, which) => {
    const agent = helper();
    const asked = await agent.handle(scene.input('that tree is in the way', {}));
    expect(asked.reply).toContain('remove it, or move it');
    const { calls } = await agent.handle(scene.input(answer, {}));
    expect(calls.map((c) => c.action)).toEqual([['remove_object', 'move_object'][which]]);
  });
});
