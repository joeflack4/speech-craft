import { describe, expect, it } from 'vitest';
import { turn, VOXEL_ACTIONS } from '../demo/voxel.ts';
import { ChatClient, createAgent, RulesDecider } from '../src/index.ts';
import { REPLY_WAIT } from '../src/reply.ts';

const says = (reply: string, seen: string[] = []) => ({ model: 'stub', async json(_system: string, user: string) { seen.push(user); return { data: { reply, emote: 'happy' }, costUsd: 0, tokens: 0 }; } }) as unknown as ChatClient;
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

describe('the wait for a model\'s words', () => {
  const engine = (within: unknown[]) => createAgent({
    actions: VOXEL_ACTIONS, deciders: [new RulesDecider()], engine: null,
    client: { model: 'stub', async json(system: string, _u: string, _n: number, ms?: number) { if (system.startsWith('You are')) within.push(ms); return { data: { reply: 'Lovely.', emote: 'happy' }, costUsd: 0, tokens: 0 }; } } as unknown as ChatClient,
  });
  it('is short when something was done, as that can be said in our own words', async () => {
    const within: unknown[] = [];
    const agent = engine(within);
    await agent.handle(turn('build me a house here'));
    await agent.handle(turn('hello Pip'));
    expect(within).toEqual([REPLY_WAIT, undefined]);
  });
  it('gives up on a slow one', async () => {
    const slow = (async (_url: unknown, { signal }: { signal: AbortSignal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))) as typeof fetch;
    const client = new ChatClient({ apiKey: 'stub', fetch: slow });
    await expect(client.json('s', 'u', 10, 20)).rejects.toThrow();
  });
  it('isn\'t there when the app says it in its own words', async () => {
    const within: unknown[] = [];
    const agent = engine(within);
    const input = turn('build me a house here');
    const decision = await agent.decide!(input);
    await agent.reply!({ ...input, plain: true }, decision, [{ ok: true }]);
    expect(within).toEqual([]);
  });
});
