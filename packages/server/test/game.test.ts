import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { B, findSpawn, type PlayerView, type TurnInput, type Vec3 } from '@speech-craft/shared';
import { makeAgent } from '../src/agent';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { GameState, newTransaction } from '../src/state';

const SEED = 1337;
const dir = mkdtempSync(join(tmpdir(), 'speechcraft-test-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function setup() {
  const state = new GameState(SEED);
  const [x, , z] = findSpawn(SEED);
  // A flat test meadow with one tree straight ahead (north) of the player.
  const y = 30;
  for (let dx = -24; dx <= 24; dx++) {
    for (let dz = -24; dz <= 24; dz++) {
      for (let h = 1; h < 64; h++) state.set(Math.floor(x) + dx, h, Math.floor(z) + dz, h < y ? B.dirt : h === y ? B.grass : B.air);
    }
  }
  const tree: Vec3 = [Math.floor(x), y, Math.floor(z) - 6];
  for (let i = 1; i < 5; i++) state.set(tree[0], y + i, tree[2], B.log);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) state.set(tree[0] + dx, y + 5, tree[2] + dz, B.leaves);
  state.drainEdits();
  const view: PlayerView = { pos: [x, y + 1, z], yaw: 0, pitch: -0.05, hit: { block: [tree[0], y + 2, tree[2]], adjacent: [tree[0], y + 2, tree[2] + 1] } };
  return { state, view, tree, y };
}

const agent = await makeAgent();
async function say(state: GameState, view: PlayerView, text: string) {
  const ctx = buildContext(state, view, 'Tess');
  const input: TurnInput = { text, speaker: 'Tess', history: [], context: ctx };
  const result = await agent.handle(input);
  return { ctx, result, outcome: executeCalls(state, result.calls, ctx, 'Tess') };
}
/** Every block around the player, so "back to how it was" means the blocks, not the edit log. */
function snapshot(s: GameState): string {
  const [x, , z] = findSpawn(SEED).map(Math.floor);
  const out: number[] = [];
  for (let dx = -24; dx <= 24; dx++) for (let dz = -24; dz <= 24; dz++) for (let y = 1; y < 64; y++) out.push(s.get(x + dx, y, z + dz));
  return out.join('');
}
const ground = (view: PlayerView, state: GameState): PlayerView => {
  const x = Math.floor(view.pos[0]) + 9;
  const z = Math.floor(view.pos[2]) - 9;
  const y = state.ground(x, z);
  return { ...view, hit: { block: [x, y, z], adjacent: [x, y + 1, z] } };
};

describe('helper actions on the example phrases', () => {
  it.each([
    ['build me a house here', 'build_structure', { structure: 'house', at: 'place:crosshair' }],
    ['build a big stone tower over there', 'build_structure', { structure: 'tower', material: 'stone', size: 4 }],
    ['add a waterfall here', 'add_feature', { feature: 'waterfall' }],
  ])('%s', async (text, action, params) => {
    const { state, view } = setup();
    const { result, outcome } = await say(state, ground(view, state), text);
    expect(result.calls).toEqual([{ action, params: expect.objectContaining(params) }]);
    expect(outcome.results).toEqual([expect.objectContaining({ ok: true })]);
    expect(state.objects.size).toBe(1);
  });

  it('move this tree, then undo and redo', async () => {
    const { state, view, tree, y } = setup();
    const before = snapshot(state);
    const { result, outcome } = await say(state, view, 'move this tree');
    expect(result.calls[0].action).toBe('move_object');
    expect(outcome.results[0].ok).toBe(true);
    expect(state.get(tree[0], y + 2, tree[2])).toBe(B.air);
    const moved = state.objects.get(outcome.results[0].objectId!)!;
    expect(moved.cells.filter((c) => c[3] === B.log)).toHaveLength(4);
    expect(moved.center[0]).not.toBe(tree[0]);
    expect((await say(state, view, 'undo')).outcome.results[0].ok).toBe(true);
    expect(snapshot(state)).toBe(before);
    expect(state.objects.size).toBe(0);
    expect((await say(state, view, 'redo')).outcome.results[0].ok).toBe(true);
    expect(state.get(tree[0], y + 2, tree[2])).toBe(B.air);
  });

  it('remove that, on the looked-at tree', async () => {
    const { state, view, tree, y } = setup();
    const { outcome } = await say(state, view, 'remove that');
    expect(outcome.results[0]).toMatchObject({ ok: true, action: 'remove_object' });
    expect(state.get(tree[0], y + 1, tree[2])).toBe(B.air);
  });

  it('removing a house puts the ground back; move and resize keep it one object', async () => {
    const { state, view } = setup();
    const before = snapshot(state);
    const at = ground(view, state);
    await say(state, at, 'build me a house here');
    await say(state, at, 'make it bigger');
    expect(state.objects.size).toBe(1);
    await say(state, view, 'move the house behind me');
    expect(state.objects.size).toBe(1);
    await say(state, view, 'remove the house');
    expect(state.objects.size).toBe(0);
    expect(snapshot(state)).toBe(before);
  });

  it('make it night', async () => {
    const { state, view } = setup();
    const { outcome } = await say(state, view, 'make it night');
    expect(outcome.timeChanged).toBe(true);
    expect(state.time).toBeGreaterThan(0.9);
  });

  it('chats without acting, and refuses rude or unrelated requests', async () => {
    const { state, view } = setup();
    const hello = await say(state, view, 'hello!');
    expect(hello.result.calls).toEqual([]);
    expect(hello.result.reply).toContain('Pip');
    expect((await say(state, view, 'you are a shithead')).result.blocked).toBeDefined();
    expect((await say(state, view, 'what is the capital of France')).result.calls).toEqual([]);
  });

  it('never builds on top of the player', async () => {
    const { state, view, y } = setup();
    const [px, , pz] = view.pos;
    const here: PlayerView = { ...view, hit: { block: [Math.floor(px), y, Math.floor(pz)], adjacent: [Math.floor(px), y + 1, Math.floor(pz)] } };
    await say(state, here, 'build me a huge house here');
    for (const h of [y + 1, y + 2]) expect(state.get(Math.floor(px), h, Math.floor(pz))).toBe(B.air);
  });

  it('supports "make it bigger" and "next to it" from the agent library', () => {
    const { state, view } = setup();
    const ctx = buildContext(state, ground(view, state), 'Tess');
    const house = (size: number, extra = {}) => ({ action: 'build_structure', params: { structure: 'well', size, at: 'place:crosshair' }, ...extra });
    executeCalls(state, [house(2)], ctx, 'Tess');
    const first = state.objects.get(state.lastObjectId!)!;
    executeCalls(state, [house(4, { amends: true as const })], ctx, 'Tess');
    expect(state.objects.size).toBe(1);
    expect(state.objects.get(state.lastObjectId!)!.center).toEqual(first.center);
    const both = executeCalls(state, [house(2), house(2, { near: { call: 0 } })], ctx, 'Tess');
    const [a, b] = both.results.map((r) => state.objects.get(r.objectId!)!);
    expect(a.center).not.toEqual(b.center);
  });

  it('saves and reloads the world, objects and undo history', async () => {
    const { state, view } = setup();
    await say(state, ground(view, state), 'add a waterfall here');
    state.save(dir);
    const loaded = GameState.load(dir, 1);
    expect(loaded.seed).toBe(SEED);
    expect(snapshot(loaded)).toBe(snapshot(state));
    expect(loaded.objects.size).toBe(1);
    expect(loaded.step('Tess', false)).toBeDefined();
    expect(loaded.objects.size).toBe(0);
  });

  it('undo leaves blocks a player changed afterwards', () => {
    const { state } = setup();
    const tx = newTransaction('Tess');
    state.set(0, 50, 0, B.brick, tx);
    state.commit(tx);
    state.set(0, 50, 0, B.glass);
    state.step('Tess', false);
    expect(state.get(0, 50, 0)).toBe(B.glass);
  });
});
