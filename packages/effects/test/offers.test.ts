import { describe, expect, it } from 'vitest';
import { turn, VOXEL_ACTIONS } from '../demo/voxel.ts';
import { createAgent, RulesDecider, type ChatClient } from '../src/index.ts';

const says = (reply: string, seen: string[] = []): ChatClient => ({ model: 'stub', async json(_system: string, user: string) { seen.push(user); return { data: { reply, emote: 'happy' }, costUsd: 0, tokens: 0 }; } }) as unknown as ChatClient;
const answer = async (text: string, written: string, more = {}, seen: string[] = []) =>
  (await createAgent({ actions: VOXEL_ACTIONS, deciders: [new RulesDecider()], client: says(written, seen), engine: null, execute: () => ({ ok: true }) }).handle(turn(text, more))).reply;

describe('what Pip offers', () => {
  it.each([
    'Hi there! I can paint you a rainbow dragon. It is a lovely day.',
    'Hi there! Would you like a puppy? It is a lovely day.',
    "Hi there! Next time I'll teach you to fly! It is a lovely day.",
  ])('cuts what code did not suggest: %s', async (written) => {
    expect(await answer('hello Pip', written)).toBe('Hi there! It is a lovely day.');
  });
  it('lets the model word what is on the list', async () => {
    const seen: string[] = [];
    const reply = 'Hi! Shall we build a house together?';
    expect(await answer('hello Pip', reply, {}, seen)).toBe(reply);
    expect(seen.at(-1)).toContain('you_could_suggest');
  });
  it('suggests only what can be had now', async () => {
    const seen: string[] = [];
    const limits = { 'build_structure.structure': { house: 'you need wood', tower: 'you need stone' } };
    await answer('hello Pip', 'Hello!', { limits }, seen);
    const facts = seen.at(-1)!.slice(0, seen.at(-1)!.indexOf('</facts>'));
    expect(facts).not.toContain('house here');
  });
  it('takes a template when nothing honest is left', async () => {
    expect(await answer('hello Pip', 'I can make you a unicorn!')).toContain("Hi, I'm Pip");
  });
});
