/** The real agent library with only its offline rules, against the real executor. No network. */
import { describe, expect, it } from 'vitest';
import { createAgent } from '@speech-craft/effects';
import { B, CATALOGUE, findSpawn, type Agent, type PlayerView, type TurnInput } from '@speech-craft/shared';
import { loadModeration, makeHelper } from '../src/agent';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { GameState, type WorldObject } from '../src/state';

const offline = { EFFECTS_DECIDERS: 'rules', HF_TOKEN_PATH: '/nonexistent' };

function setup() {
  const state = new GameState(1337);
  const [x, , z] = findSpawn(1337).map(Math.floor);
  for (let dx = -40; dx <= 40; dx++) for (let dz = -40; dz <= 40; dz++) for (let h = 1; h < 64; h++) state.set(x + dx, h, z + dz, h < 30 ? B.dirt : h === 30 ? B.grass : B.air);
  state.drainEdits();
  const agent = createAgent({ actions: CATALOGUE, env: offline, client: null }) as Agent;
  const look = (dx: number, dz: number): PlayerView => ({ pos: [x + 0.5, 31, z + 0.5], yaw: 0, pitch: -0.2, hit: { block: [x + dx, 30, z + dz], adjacent: [x + dx, 31, z + dz] } });
  const say = async (text: string, view = look(0, -12)) => {
    const ctx = buildContext(state, view, 'Tess');
    const input: TurnInput = { text, speaker: 'Tess', sessionId: 's1', history: [], context: ctx };
    const decision = await agent.decide!(input);
    const { results } = executeCalls(state, decision.calls, ctx, 'Tess');
    const said = await agent.reply!(input, decision, results.map((r) => ({ ok: r.ok, message: r.message, object: r.objectId ? { id: r.objectId, refType: 'object' } : undefined })));
    return { decision, results, reply: said.reply };
  };
  const mine = (): WorldObject => state.objects.get(state.lastBy.get('Tess')!)!;
  return { state, say, look, mine };
}

const apart = (a: WorldObject, b: WorldObject) => a.min[0] > b.max[0] || a.max[0] < b.min[0] || a.min[2] > b.max[2] || a.max[2] < b.min[2];

describe('the agent library in the game', () => {
  it('builds, makes it bigger in place, then moves "it"', async () => {
    const { state, say, look, mine } = setup();
    expect((await say('build me a house here')).results).toMatchObject([{ ok: true }]);
    const first = { id: mine().id, center: mine().center, size: mine().recipe!.args.size };
    await say('make it bigger', look(10, -10));
    expect(state.objects.size).toBe(1);
    expect(mine()).toMatchObject({ id: first.id, center: first.center });
    expect(mine().recipe!.args.size).toBeGreaterThan(first.size);
    const moved = await say('now move it over there', look(16, -20));
    expect(moved.results).toMatchObject([{ action: 'move_object', ok: true }]);
    expect(mine().center).toEqual([look(16, -20).hit!.adjacent[0], look(16, -20).hit!.adjacent[2]]);
    expect(moved.reply.toLowerCase()).toContain('moved');
  });

  it('puts "next to it" beside without overlapping, including in one sentence', async () => {
    const { state, say } = setup();
    await say('build me a house here');
    await say('add a waterfall next to it');
    let [a, b] = [...state.objects.values()];
    expect(apart(a, b)).toBe(true);
    const both = await say('build a house here and put a pond next to it');
    expect(both.results.map((r) => r.ok)).toEqual([true, true]);
    [a, b] = [...state.objects.values()].slice(-2);
    expect(apart(a, b)).toBe(true);
  });

  it('forces the stub for AGENT=stub and builds the real helper otherwise', async () => {
    expect((await makeHelper(undefined, { AGENT: 'stub' })).kind).toBe('stub');
    const real = await makeHelper(undefined, offline);
    expect(real).toMatchObject({ kind: 'effects', deciders: ['rules'] });
  });

  it('hides rude and private player chat, not ordinary chat', async () => {
    const moderate = await loadModeration();
    expect(moderate('come see my house')).toBeNull();
    expect(moderate('can you write my essay')).toBeNull();
    expect(moderate('you sh1t')).toBe('unsafe');
    expect(moderate('my phone number is 555 123 4567')).toBe('private');
  });
});

