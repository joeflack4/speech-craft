/** Small survival leftovers (issue 62): slabs, stairs, falling doors and ladders, chest fronts and the rest. */
import { describe, expect, it } from 'vitest';
import {
  B, PLAN_IDS, STRUCTURES, bodyBumps, blockBoxes, fenceJoins, freshVitals, placement, shapeId,
  type ActionCall, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import '../src/features';
import { dropLoose } from '../src/features/shaped-blocks';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { GameState } from '../src/state';

/** A flat stone floor at height 40, and one player on it. */
function arena(mode: 'creative' | 'survival' = 'creative') {
  const state = new GameState(1337);
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 40; y < 50; y++) state.set(x, y, z, y === 40 ? B.stone : B.air);
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, 41, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, [0.5, 41, 0.5], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true });
  game.joined(player);
  const hold = (item: string, count = 1) => { const bag = bagOf(game, player); bag.fill(null); addItem(bag, { item, count }); game.message(player, 'survival:select', { slot: 0 }); };
  const have = () => ({ ...countItems(bagOf(game, player)) });
  return { state, game, player, sent, hold, have };
}
const top = (block: Vec3) => ({ block, adjacent: [block[0], block[1] + 1, block[2]] as Vec3, point: [block[0] + 0.5, block[1] + 0.5, block[2] + 0.5] as Vec3 });

describe('two slabs', () => {
  it.each([['wood_slab', 'planks'], ['stone_slab', 'stone']] as const)('%s and another make %s', (slab, whole) => {
    const { state } = arena();
    state.set(0, 41, -2, B[slab]);
    expect(placement(state.get, B[slab], 'n', top([0, 41, -2]))).toEqual([[0, 41, -2, B[whole]]]);
    // Aimed into the cell of a slab, from the side of a block beside it.
    expect(placement(state.get, B[slab], 'n', { block: [1, 41, -2], adjacent: [0, 41, -2], point: [1, 41.8, -1.5] })).toEqual([[0, 41, -2, B[whole]]]);
    // From underneath an upper one.
    state.set(3, 42, -2, shapeId(slab, 0, 1));
    expect(placement(state.get, B[slab], 'n', { block: [3, 42, -2], adjacent: [3, 41, -2], point: [3.5, 42.5, -1.5] })).toEqual([[3, 42, -2, B[whole]]]);
  });
  it('of different kinds, or on the closed face, stay two', () => {
    const { state } = arena();
    state.set(0, 41, -2, B.wood_slab);
    expect(placement(state.get, B.stone_slab, 'n', top([0, 41, -2]))).toEqual([[0, 42, -2, B.stone_slab]]);
    state.set(0, 41, -2, shapeId('wood_slab', 0, 1));
    expect(placement(state.get, B.wood_slab, 'n', top([0, 41, -2]))).toEqual([[0, 42, -2, B.wood_slab]]);
  });
  it('use up one slab in survival, and only a slab will do', () => {
    const { state, game, player, hold, have } = arena('survival');
    state.set(0, 41, -2, B.wood_slab);
    hold('planks', 3);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(false);
    hold('stone_slab', 3);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(false);
    hold('wood_slab', 3);
    expect(game.edit(player, [0, 41, -2, B.stone])).toBe(false);
    expect(game.edit(player, [0, 41, -2, B.planks])).toBe(true);
    expect(state.get(0, 41, -2)).toBe(B.planks);
    expect(have()).toEqual({ wood_slab: 2 });
  });
});

describe('what Pip takes the support from', () => {
  const clear = (state: GameState, game: Game, player: GamePlayer, ...cells: Vec3[]) => {
    state.drainEdits();
    for (const c of cells) state.set(...c, B.air);
    dropLoose(game, player, state.changedCells());
  };
  it.each(['creative', 'survival'] as const)('falls in %s: a door with its floor, a ladder with its wall', (mode) => {
    const { state, game, player, have } = arena(mode);
    state.set(2, 41, -3, B.stone);
    state.set(2, 42, -3, B.door);
    state.set(2, 43, -3, shapeId('door', 0, 1));
    state.set(-2, 41, -3, B.stone);
    state.set(-2, 41, -2, shapeId('ladder', 0));
    clear(state, game, player, [2, 41, -3], [-2, 41, -3]);
    expect([state.get(2, 42, -3), state.get(2, 43, -3), state.get(-2, 41, -2)]).toEqual([B.air, B.air, B.air]);
    expect(have()).toEqual(mode === 'survival' ? { door: 1, ladder: 1 } : {});
  });
  it('stays in everything Pip builds', () => {
    const wrong: string[] = [];
    const builds: ActionCall[] = [
      ...STRUCTURES.map((structure): ActionCall => ({ action: 'build_structure', params: { structure, material: 'auto', size: 4, at: 'place:crosshair' } })),
      ...PLAN_IDS.map((plan): ActionCall => ({ action: 'build_plan', params: { plan, material: 'auto', size: 2, at: 'place:crosshair' } })),
    ];
    for (const call of builds) {
      const { state, game, player } = arena();
      const view = { pos: [0.5, 41, 30.5] as Vec3, yaw: 0, pitch: 0, hit: { block: [0, 40, 0] as Vec3, adjacent: [0, 41, 0] as Vec3 } };
      state.drainEdits();
      expect(executeCalls(state, [call], buildContext(state, view, 'Ana'), 'Ana').results[0]).toMatchObject({ ok: true });
      const built = state.changedCells();
      const before = built.map((c) => state.get(...c));
      dropLoose(game, player, built);
      if (built.some((c, i) => state.get(...c) !== before[i])) wrong.push(String(Object.values(call.params)[0]));
    }
    expect(wrong).toEqual([]);
  });
});

describe('stairs at a corner', () => {
  /** Stairs going up north at the middle, with a second one that runs across. */
  const corner = (z: number, facing: number, half = 0) => {
    const { state } = arena();
    const stair = shapeId('wood_stairs', 0, half);
    state.set(0, 41, 0, stair);
    state.set(0, 41, z, shapeId('stone_stairs', facing, half));
    return { state, joins: fenceJoins(state.get, stair, 0, 41, 0), stair };
  };
  it.each([[-1, 3, 1], [-1, 1, 2], [1, 3, 3], [1, 1, 4]])('with one at z %i facing %i is shape %i', (z, facing, joins) => {
    expect(corner(z, facing).joins).toBe(joins);
    expect(corner(z, facing, 1).joins).toBe(joins);
  });
  it('is straight alone, beside its own run, or across the other half', () => {
    const { state, stair } = corner(-1, 1);
    state.set(-1, 41, 0, stair);
    expect(fenceJoins(state.get, stair, 0, 41, 0)).toBe(0);
    const other = corner(-1, 1).state;
    other.set(0, 41, -1, shapeId('stone_stairs', 1, 1));
    expect(fenceJoins(other.get, stair, 0, 41, 0)).toBe(0);
  });
  it('is what you walk into', () => {
    const { state, joins, stair } = corner(-1, 1);
    expect(blockBoxes(stair, joins)).toEqual([[0, 0, 0, 1, 0.5, 1], [0.5, 0.5, 0, 1, 1, 0.5]]);
    // The quarter an outer corner lost is free above the step.
    expect(bodyBumps(state.get, [0.25, 41.5, 0.25], 0.4, 0.4)).toBeNull();
    expect(bodyBumps(state.get, [0.75, 41.5, 0.25], 0.4, 0.4)).not.toBeNull();
  });
});
