/** Pip hands out shaped blocks, and the offline rules hear where a door is to go. */
import { describe, expect, it } from 'vitest';
import { B, GIVE_BLOCKS } from '@speech-craft/shared';
import { makeScene } from '../eval/scene';
import { makeHelper } from '../src/agent';

const scene = makeScene('creative');
const ask = async (text: string) => {
  const { agent } = await makeHelper(undefined, { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' });
  return (await agent.decide!(scene.input(text, { sessionId: text }))).calls;
};

describe('shaped blocks from Pip', () => {
  it('offers only real items', () => {
    for (const id of GIVE_BLOCKS) expect((B as Record<string, number>)[id]).toBeDefined();
  });
  it.each([['door', 'door'], ['ladder', 'ladder'], ['stone stairs', 'stone_stairs'], ['fence', 'fence'], ['trapdoor', 'trapdoor'], ['slab', 'wood_slab']])('gives a %s', async (word, block) => {
    expect(await ask(`give me a ${word}`)).toMatchObject([{ action: 'give_block', params: { block } }]);
  });
  it.each(['put a door on it', 'put a door on that', 'add a door to it'])('%s', async (text) => {
    expect(await ask(text)).toMatchObject([{ action: 'add_door' }]);
  });
  it('puts a door on the thing named after "on"', async () => {
    expect(await ask('put a door on the house')).toMatchObject([{ action: 'add_door', params: { target: 'obj-1' } }]);
  });
  it('still builds stairs when asked for stairs going up', async () => {
    expect(await ask('stairs going up')).toMatchObject([{ action: 'build_structure', params: { structure: 'staircase' } }]);
  });
});
