/** When Pip is without its models, players are told and the host sees the counts. No model is called. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { DailyBudget } from '@speech-craft/effects';
import { PIP_WORDS, type Agent, type ServerMessage } from '@speech-craft/shared';
import { makeHelper } from '../src/agent';
import { PipHealth } from '../src/pip-health';
import { startServer } from '../src/server';

const answered = (decider: string) => ({ stage: 'guard', decider, request: true, answer: 'no' });
const failed = (decider: string, why = 'timeout') => ({ stage: 'guard', decider, request: true, note: `failed: ${why}` });

function setup(calls = 5) {
  let now = Date.UTC(2026, 0, 1, 12);
  const budget = () => new DailyBudget({ maxCallsPerDay: calls, maxTokensPerDay: 1000, now: () => now });
  const jev = budget();
  const chat = budget();
  return { jev, chat, health: new PipHealth({ jev, chat }, ['jev', 'llm', 'rules'], () => now), tomorrow: () => { now += 86_400_000; } };
}

describe("whether Pip's models can be had", () => {
  it('is simple without one of them, resting without both, and well again when they answer', () => {
    const { health } = setup();
    health.note([failed('jev'), answered('llm')]);
    expect(health.state()).toEqual({ mode: 'full' }); // Once may be a hiccup.
    health.note([failed('jev'), answered('llm')]);
    expect(health.state()).toEqual({ mode: 'simple', why: 'unreachable' });
    health.note([failed('jev'), failed('llm')], true);
    expect(health.state()).toEqual({ mode: 'resting', why: 'unreachable' });
    health.note([answered('jev'), answered('llm')]);
    expect(health.state()).toEqual({ mode: 'full' });
  });
  it('rests at once when a message could not be checked', () => {
    const { health } = setup();
    health.note([failed('jev'), failed('llm')], true);
    expect(health.state().mode).toBe('resting');
    // An answer that made no sense is from a model that is there.
    const other = setup().health;
    for (let i = 0; i < 3; i++) other.note([failed('llm', 'the answer was not JSON')]);
    expect(other.state()).toEqual({ mode: 'full' });
  });
  it('follows the daily limits, and clears with the new day', () => {
    const { jev, chat, health, tomorrow } = setup(2);
    jev.reserve(10);
    jev.reserve(10);
    expect(health.state()).toEqual({ mode: 'simple', why: 'limit' });
    chat.reserve(1000);
    expect(health.state()).toEqual({ mode: 'resting', why: 'limit' });
    expect(health.usage()).toMatchObject({ jev: { used: 2, left: 0 }, chat: { used: 1, left: 0 }, resets: Date.UTC(2026, 0, 2) });
    tomorrow();
    expect(health.state()).toEqual({ mode: 'full' });
    // A call too big for what is left says so in the trace, though the count isn't quite full.
    health.note([failed('llm', 'daily budget used up'), answered('jev')]);
    expect(health.state()).toEqual({ mode: 'simple', why: 'limit' });
    tomorrow();
    expect(health.state()).toEqual({ mode: 'full' });
  });
  it('has nothing to say without keys', async () => {
    const helper = await makeHelper(undefined, { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' });
    helper.health!.note([], true);
    expect(helper.health!.state()).toEqual({ mode: 'full' });
    expect(Object.keys(helper.health!.usage())).toEqual(['resets']);
  });
});

it('tells the players, words a limit truthfully, and gives the counts to this computer only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'speechcraft-pip-'));
  const { jev, chat, health } = setup(1);
  const agent: Agent = {
    handle: async () => ({ calls: [], reply: "I can't reach my online helper right now.", emote: 'sorry', blocked: { reason: 'unchecked' }, trace: [] }),
  };
  writeFileSync(join(dir, 'parents.json'), '{"agreed":{"yes":true,"to":"a model"}}');
  const server = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, agent, offlineAgent: agent, health });
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(d.toString())));
  await new Promise((resolve) => ws.once('open', resolve));
  ws.send(JSON.stringify({ type: 'hello', name: 'Ana' }));
  await vi.waitFor(() => expect(got.some((m) => m.type === 'welcome')).toBe(true));
  jev.reserve(1);
  chat.reserve(1);
  ws.send(JSON.stringify({ type: 'agent_request', text: 'build a house', view: { pos: [0, 40, 0], yaw: 0, pitch: 0 }, online: true }));
  await vi.waitFor(() => {
    expect(got.find((m) => m.type === 'feature' && m.name === 'pip:state')).toMatchObject({ data: { mode: 'resting', why: 'limit' } });
    expect(got.find((m) => m.type === 'agent_event' && m.stage === 'result')).toMatchObject({ reply: PIP_WORDS.resting.limit });
  });
  const res = await fetch(`http://127.0.0.1:${server.port}/api/pip-usage`);
  expect(await res.json()).toMatchObject({ jev: { used: 1, left: 0 }, chat: { used: 1, left: 0 } });
  const other = await fetch(`http://127.0.0.1:${server.port}/api/pip-usage`, { headers: { Origin: 'https://evil.example' } });
  expect(other.status).toBe(403);
  ws.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});
