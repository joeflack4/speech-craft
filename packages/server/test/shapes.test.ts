import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  B, BLOCKS, TEST_CREATURE, freshVitals, shapeId, toggled, type PlayerView, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import { makeAgent } from '../src/agent';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import '../src/features';
import { Game, type GamePlayer } from '../src/game';
import { GameState, newTransaction } from '../src/state';

const dir = mkdtempSync(join(tmpdir(), 'speechcraft-shapes-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A flat stone floor at height 40. */
function arena() {
  const state = new GameState(1337);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y < 50; y++) state.set(x, y, z, y === 40 ? B.stone : B.air);
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 41, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, [0.5, 41, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  const place = (x: number, y: number, z: number, b: number) => game.edit(player, [x, y, z, b]);
  const use = (block: Vec3) => game.interact(player, { block });
  return { state, game, player, place, use };
}

describe('doors and the rest', () => {
  it('places, opens and breaks a door as one', () => {
    const { state, place, use } = arena();
    expect(place(0, 41, -2, B.door)).toBe(true);
    expect([state.get(0, 41, -2), state.get(0, 42, -2)]).toEqual([B.door, shapeId('door', 0, 1)]);
    use([0, 42, -2]);
    expect([state.get(0, 41, -2), state.get(0, 42, -2)]).toEqual([toggled(B.door), toggled(shapeId('door', 0, 1))]);
    use([0, 41, -2]);
    expect(state.get(0, 42, -2)).toBe(shapeId('door', 0, 1));
    place(0, 42, -2, B.air);
    expect([state.get(0, 41, -2), state.get(0, 42, -2)]).toEqual([B.air, B.air]);
  });
  it('refuses what only a changed game would ask for', () => {
    const { state, place } = arena();
    for (const bad of [shapeId('door', 0, 1), toggled(B.door), toggled(B.gate), B.ladder]) expect(place(0, 41, -2, bad)).toBe(false);
    expect(place(0, 45, -2, B.door)).toBe(false);
    expect(place(0, 40, -2, B.wood_slab)).toBe(false);
    expect(state.get(0, 40, -2)).toBe(B.stone);
  });
  it('takes down what stood or hung on a broken block', () => {
    const { state, place } = arena();
    place(0, 41, -2, B.stone);
    place(0, 41, -1, shapeId('ladder', 0));
    place(2, 41, -2, B.stone);
    place(2, 42, -2, B.door);
    place(0, 41, -2, B.air);
    expect(state.get(0, 41, -1)).toBe(B.air);
    place(2, 41, -2, B.air);
    expect([state.get(2, 42, -2), state.get(2, 43, -2)]).toEqual([B.air, B.air]);
  });
  it('will not shut a door on a player or a creature', () => {
    const { state, game, player, place, use } = arena();
    place(0, 41, -2, B.door);
    use([0, 41, -2]);
    player.pos = [0.5, 41, -1.2];
    use([0, 41, -2]);
    expect(state.get(0, 41, -2)).toBe(toggled(B.door));
    player.pos = [0.5, 41, 0.5];
    game.spawn(TEST_CREATURE, [0.5, 41, -1.2]);
    use([0, 41, -2]);
    expect(state.get(0, 41, -2)).toBe(toggled(B.door));
    for (const e of game.entities) game.despawn(e);
    use([0, 41, -2]);
    expect(state.get(0, 41, -2)).toBe(B.door);
  });
  it.each([['door', B.door, false], ['open door', toggled(B.door), true], ['fence', B.fence, false], ['slab', B.stone_slab, true]] as const)(
    'creatures and a %s', (_what, block, passes) => {
      const { state, game, player } = arena();
      player.pos = [0.5, 41, 8.5];
      for (let x = -12; x <= 12; x++) {
        state.set(x, 41, -2, block);
        if (BLOCKS[block].shape?.family === 'door') state.set(x, 42, -2, shapeId('door', 0, 1, BLOCKS[block].shape!.open));
      }
      const e = game.spawn(TEST_CREATURE, [0.5625, 41, 0.5])!;
      game.changeSettings({ features: { 'test-creature': { chase: false } } });
      // It starts in the middle of the doorway, and only the push should move it, not a stroll of its own.
      e.memory.nextTurn = Infinity;
      for (let i = 0; i < 45; i++) {
        e.vel = [0, e.vel[1], 0];
        e.push = [0, -3];
        game.tick();
      }
      expect(e.pos[2] < -2).toBe(passes);
      expect(state.get(0, 41, -2)).toBe(block);
    });
  it('is saved, loaded and leaves old worlds alone', () => {
    const { state, place, use } = arena();
    place(0, 41, -2, B.door);
    use([0, 41, -2]);
    place(3, 41, -2, shapeId('wood_stairs', 2, 1));
    state.save(dir);
    const loaded = GameState.load(dir, 1);
    for (const [x, y] of [[0, 41], [0, 42], [3, 41]]) expect(loaded.get(x, y, -2)).toBe(state.get(x, y, -2));
    // A save from before there were shapes.
    writeFileSync(join(dir, 'world.json'), JSON.stringify({ version: 1, seed: 7, edits: [[0, 50, 0, 20], [1, 50, 0, 11]] }));
    const old = GameState.load(dir, 1);
    expect([old.get(0, 50, 0), old.get(1, 50, 0)]).toEqual([B.flower, B.brick]);
  });
});

const agent = await makeAgent();
function world() {
  const state = new GameState(1337);
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = 1; y < 50; y++) state.set(x, y, z, y < 30 ? B.dirt : y === 30 ? B.grass : B.air);
  const view: PlayerView = { pos: [0.5, 31, 8.5], yaw: 0, pitch: -0.1, hit: null };
  const say = async (text: string) => {
    const ctx = buildContext(state, view, 'Tess');
    const result = await agent.handle({ text, speaker: 'Tess', history: [], context: ctx });
    return { result, outcome: executeCalls(state, result.calls, ctx, 'Tess') };
  };
  /** A walled hut with no door, as Pip might have built it before there were any. */
  const hut = (gap: boolean) => {
    const cells: [number, number, number, number][] = [];
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 31; y <= 33; y++) {
      if (Math.abs(x) !== 2 && Math.abs(z) !== 2) continue;
      cells.push([x, y, z, gap && x === 0 && z === 2 && y < 33 ? B.air : B.planks]);
    }
    const tx = newTransaction('Tess');
    state.stamp(cells, { kind: 'house', name: 'house', by: 'Tess', baseY: 30, center: [0, 0], natural: false }, tx);
    state.commit(tx);
  };
  const doors = () => {
    let n = 0;
    for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) for (let y = 31; y < 50; y++) if (BLOCKS[state.get(x, y, z)].shape?.family === 'door') n++;
    return n;
  };
  return { state, say, hut, doors };
}

describe('asking Pip for a door', () => {
  it.each([true, false])('puts one in the wall facing the player (doorway there: %s)', async (gap) => {
    const { state, say, hut, doors } = world();
    hut(gap);
    const { result, outcome } = await say('add a door to the house');
    expect(result.calls[0].action).toBe('add_door');
    expect(outcome.results[0]).toMatchObject({ ok: true });
    expect([state.get(0, 31, 2), state.get(0, 32, 2)]).toEqual([B.door, shapeId('door', 0, 1)]);
    expect(doors()).toBe(2);
    expect((await say('add a door to the house')).outcome.results[0].ok).toBe(false);
    await say('undo');
    expect(doors()).toBe(0);
    expect(state.get(0, 31, 2)).toBe(gap ? B.air : B.planks);
    await say('redo');
    expect(doors()).toBe(2);
    await say('remove the house');
    expect(doors()).toBe(0);
    expect(state.get(0, 31, 2)).toBe(B.air);
  });
  it('moves a house with its door, open or shut', async () => {
    const { state, say, doors } = world();
    await say('build me a house here');
    const obj = state.objects.get(state.lastObjectId!)!;
    for (const [x, y, z, b] of obj.cells) if (BLOCKS[b].shape?.family === 'door') state.set(x, y, z, toggled(b));
    await say('move the house to my left');
    expect(doors()).toBe(2);
    await say('remove the house');
    expect(doors()).toBe(0);
  });
});
