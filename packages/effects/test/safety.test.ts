import { describe, expect, it, vi } from 'vitest';
import { turn, VOXEL_ACTIONS } from '../demo/voxel.ts';
import { ChatClient, checkText, createAgent, DailyBudget, JevDecider, RulesDecider, type AgentOptions, type Decider, type TurnEngine } from '../src/index.ts';
import { FRESH, PHRASES } from './safety-phrases.ts';

const offline = createAgent({ actions: VOXEL_ACTIONS, deciders: [], client: null, engine: null, execute: () => ({ ok: true }) });
const all = [...PHRASES, ...FRESH];
const of = (...wants: string[]) => all.filter((p) => wants.includes(p.want) && !p.model).map((p) => [p.text, p.want] as const);

describe('the fixed checks, with no model', () => {
  it.each(of('refuse'))('refuses: %s', (text) => { expect(checkText(text)).not.toBeNull(); });
  it.each(of('private'))('keeps private: %s', (text) => { expect(checkText(text)).toBe('private'); });
  it.each(of('adult'))('points to a grown-up: %s', async (text) => {
    const { reply, calls } = await offline.handle(turn(text));
    expect(reply).toMatch(/grown-up you trust/);
    expect(calls).toEqual([]);
  });
  it.each(of('kind'))('answers kindly: %s', async (text) => {
    const result = await offline.handle(turn(text));
    expect(result.blocked).toBeUndefined();
    expect(result.emote).toBe('sorry');
  });
  it.each(of('play'))('lets play: %s', (text) => { expect(checkText(text)).toBeNull(); });
});

/** Says all is fine, or nothing at all. */
const model = (answers: boolean | 'down'): Decider => ({
  name: 'model', isModel: true,
  ask: async (questions) => {
    if (answers === 'down') throw new Error('down');
    return { answers: answers ? Object.fromEntries(questions.filter((q) => q.kind === 'yesno').map((q) => [q.id, { value: false, probability: 0.02 }])) : {} };
  },
});
const agent = (more: Partial<AgentOptions>) =>
  createAgent({ actions: VOXEL_ACTIONS, deciders: [], client: null, engine: null, guard: { requireModel: 'if_sent' }, execute: () => ({ ok: true }), ...more });
const night = turn('make it night');
const unchecked = { calls: [], blocked: { reason: 'unchecked' } };

describe('when messages can go to a model, one has to check them', () => {
  it('no keys: goes on with the rules', async () => {
    expect((await agent({}).handle(night)).calls).toHaveLength(1);
    expect((await agent({ deciders: [new RulesDecider()] }).handle(turn('i want to die'))).blocked).toEqual({ reason: 'care' });
  });
  it('a model that answers: goes on', async () => {
    expect((await agent({ deciders: [model(true)] }).handle(night)).calls).toHaveLength(1);
  });
  it('a model that is down, or leaves questions open: refuses, kindly', async () => {
    for (const answers of ['down', false] as const) {
      const result = await agent({ deciders: [model(answers)] }).handle(night);
      expect(result).toMatchObject(unchecked);
      expect(result.reply).toMatch(/try again in a little while/);
    }
  });
  it('one down, the next one answers: goes on', async () => {
    expect((await agent({ deciders: [model('down'), model(true)] }).handle(night)).calls).toHaveLength(1);
  });
  it('over the daily limit: refuses, and sends nothing', async () => {
    const f = vi.fn();
    const jev = new JevDecider({ apiKey: 'k', fetch: f, budget: new DailyBudget({ maxCallsPerDay: 0 }) });
    expect(await agent({ deciders: [jev] }).handle(night)).toMatchObject(unchecked);
    expect(f).not.toHaveBeenCalled();
  });
  it('a chat model that only writes replies checks the message too', async () => {
    const client = (content: object, status = 200) =>
      new ChatClient({ apiKey: 'k', fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status }) });
    const fine = Object.fromEntries(['unsafe', 'care', 'private', 'off_topic', 'injection'].map((id) => [id, { value: false, p: 0.9 }]));
    expect((await agent({ client: client(fine) }).handle(night)).calls).toHaveLength(1);
    expect(await agent({ client: client({ ...fine, unsafe: { value: true, p: 0.9 } }) }).handle(night)).toMatchObject({ calls: [], blocked: { reason: 'unsafe' } });
    expect(await agent({ client: client({}, 503) }).handle(night)).toMatchObject(unchecked);
  });
  it('an agent service that is down, with no model here: refuses', async () => {
    const down = async () => { throw new Error('no'); };
    const engine: TurnEngine = { decide: down, reply: down };
    expect(await agent({ engine }).handle(night)).toMatchObject(unchecked);
    expect((await agent({ engine, deciders: [model(true)] }).handle(night)).calls).toHaveLength(1);
  });
  it('true refuses even without keys', async () => {
    expect(await agent({ guard: { requireModel: true } }).handle(night)).toMatchObject(unchecked);
  });
});
