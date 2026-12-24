import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  B, BLOCKS, MOSSLING, blockLight, freshVitals, placement, shapeId, type ActionCall, type GameMode, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import { makeAgent } from '../src/agent';
import { buildContext } from '../src/context';
import { DARK_BLOCK, isCovered, isDark } from '../src/darkness';
import { drops } from '../src/dropped-items';
import { executeCalls } from '../src/executor';
import '../src/features';
import { mayAppear } from '../src/features/creatures';
import { breakable } from '../src/features/raid';
import { dropTorches } from '../src/features/shaped-blocks';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf, countItems } from '../src/inventory';
import { breakBlock, mend } from '../src/raid-damage';
import { GameState } from '../src/state';

const dir = mkdtempSync(join(tmpdir(), 'speechcraft-light-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const F = 40;
const UP = F + 1;

/** A wide stone floor in the sky, at midnight unless said. */
function arena(mode: GameMode = 'survival', time = 0) {
  const state = new GameState(1337);
  for (let x = -24; x <= 24; x++) for (let z = -24; z <= 40; z++) for (let y = F; y < 64; y++) state.set(x, y, z, y === F ? B.stone : B.air);
  state.drainEdits();
  state.setTime(time);
  vi.spyOn(state.world, 'placed').mockReturnValue(false);
  const sent: ServerMessage[] = [];
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, UP, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  const game = new Game(state, [0.5, UP, -100], { players: () => [player], send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode });
  game.joined(player);
  const torches = () => (mode === 'survival' ? countItems(bagOf(game, player)).torch ?? 0 : 0);
  /** Every torch: in the bag, lying about or standing in the world near the middle. */
  const everyTorch = () => {
    let n = torches() + drops(game).filter((d) => d.state.item === 'torch').reduce((sum, d) => sum + Number(d.state.count), 0);
    for (let x = -6; x <= 6; x++) for (let y = F; y < F + 6; y++) for (let z = -8; z <= 6; z++) if (BLOCKS[state.get(x, y, z)].shape?.family === 'torch') n++;
    return n;
  };
  return { state, game, player, torches, everyTorch };
}
const hit = (block: Vec3, adjacent: Vec3) => ({ block, adjacent, point: [adjacent[0] + 0.5, adjacent[1] + 0.2, adjacent[2] + 0.5] as Vec3 });

describe('torches', () => {
  it('go on floors and on the wall that was clicked, and nowhere else', () => {
    const { state } = arena('creative');
    state.set(3, UP, -3, B.stone);
    const at = (block: Vec3, adjacent: Vec3) => placement(state.get, B.torch, 'n', hit(block, adjacent));
    expect(at([0, F, 0], [0, UP, 0])).toEqual([[0, UP, 0, B.torch]]);
    // The four sides of the block, each on the wall that faces it.
    for (const [adjacent, facing] of [[[3, UP, -2], 1], [[2, UP, -3], 2], [[3, UP, -4], 3], [[4, UP, -3], 4]] as [Vec3, number][]) {
      expect(at([3, UP, -3], adjacent)).toEqual([[...adjacent, shapeId('torch', facing)]]);
    }
    expect(at([0, UP + 8, 0], [0, UP + 7, 0])).toBe('A torch needs a floor or a wall');
    state.set(1, UP, 1, B.water);
    expect(at([1, F, 1], [1, UP, 1])).toBe("A torch can't burn under water");
  });

  it('refuses a torch with nothing to hold it, whatever a changed game asks', () => {
    const { game, player } = arena('creative');
    expect(game.edit(player, [0, UP + 3, -2, B.torch])).toBe(false);
    expect(game.edit(player, [0, UP, -2, shapeId('torch', 1)])).toBe(false);
    expect(game.edit(player, [0, UP, -2, B.torch])).toBe(true);
  });

  it('fall into the bag when their wall or floor goes, none lost and none made', () => {
    const { state, game, player, torches, everyTorch } = arena();
    state.set(0, UP, -2, B.dirt);
    state.set(0, UP + 1, -2, B.torch);
    state.set(1, UP, -2, shapeId('torch', 4));
    expect(everyTorch()).toBe(2);
    // Dig the dirt that holds both.
    game.message(player, 'survival:dig', { block: [0, UP, -2], slot: 0 });
    const later = Date.now() + 5000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    expect(game.edit(player, [0, UP, -2, B.air])).toBe(true);
    expect([state.get(0, UP + 1, -2), state.get(1, UP, -2)]).toEqual([B.air, B.air]);
    expect(torches()).toBe(2);
    expect(everyTorch()).toBe(2);
  });

  it('come down when Pip takes their wall away', () => {
    const { state, game, player, torches } = arena();
    state.set(0, UP, -2, shapeId('torch', 2));
    state.set(1, UP, -2, B.planks);
    state.drainEdits();
    state.set(1, UP, -2, B.air);
    dropTorches(game, player, state.changedCells());
    expect([state.get(0, UP, -2), torches()]).toEqual([B.air, 1]);
  });

  it('come down with their wall in a raid, and go back up with it', () => {
    const { state, game } = arena();
    state.set(0, UP, -2, B.planks);
    state.set(0, UP, -1, shapeId('torch', 1));
    // Too small for a raider to hit.
    vi.mocked(state.world.placed).mockReturnValue(true);
    expect(breakable(game, [0, UP, -1])).toBe(false);
    expect(breakBlock(state, [0, UP, -2])).toBe(true);
    expect(breakBlock(state, [0, UP, -1])).toBe(true);
    expect(mend(state)).toEqual({ fixed: 2, left: 0 });
    expect([state.get(0, UP, -2), state.get(0, UP, -1)]).toEqual([B.planks, shapeId('torch', 1)]);
  });

  it('are used up by putting them down, on a floor or a wall', () => {
    const { state, game, player, torches } = arena();
    addItem(bagOf(game, player), { item: 'torch', count: 2 });
    state.set(1, UP, -2, B.planks);
    expect(game.edit(player, [0, F + 1, -1, B.torch])).toBe(true);
    expect(game.edit(player, [0, UP, -2, shapeId('torch', 2)])).toBe(true);
    expect(torches()).toBe(0);
    expect(game.edit(player, [2, UP, -2, shapeId('torch', 4)])).toBe(false);
  });

  it('are made four at a time from coal and a stick', () => {
    const { game, player, torches } = arena();
    addItem(bagOf(game, player), { item: 'coal', count: 1 });
    addItem(bagOf(game, player), { item: 'stick', count: 1 });
    game.message(player, 'survival:craft', { id: 'torch' });
    expect(torches()).toBe(4);
    expect(countItems(bagOf(game, player)).coal ?? 0).toBe(0);
  });

  it('are given by Pip in creative only', async () => {
    const agent = await makeAgent();
    for (const mode of ['creative', 'survival'] as const) {
      const { state, game, player } = arena(mode);
      const ctx = buildContext(state, { pos: player.pos, yaw: 0, pitch: 0, hit: null }, player.name);
      const result = await agent.handle({ text: 'give me a torch', speaker: player.name, history: [], context: ctx });
      const out = executeCalls(state, result.calls, ctx, player.name, mode === 'survival' ? bagOf(game, player) : undefined);
      expect([out.give, out.results[0].ok]).toEqual(mode === 'creative' ? [B.torch, true] : [undefined, false]);
    }
  });

  it("are not made out of nothing by Pip's campfire", () => {
    const { state, game, player } = arena();
    const bag = bagOf(game, player);
    for (const item of ['cobble', 'log', 'lamp', 'wool_red', 'dirt']) addItem(bag, { item, count: 64 });
    const view = { pos: player.pos, yaw: 0, pitch: -0.4, hit: { block: [0, F, -10] as Vec3, adjacent: [0, UP, -10] as Vec3 } };
    const calls: ActionCall[] = [{ action: 'build_structure', params: { structure: 'campfire', at: 'place:crosshair' } }];
    const out = executeCalls(state, calls, buildContext(state, view, player.name), player.name, bag);
    expect(out.results[0].ok, out.results[0].message).toBe(true);
    expect(countItems(bag).torch).toBeUndefined();
    // Its lamp is out in the open, so it lights the ground round it.
    const [x, , z] = out.results[0].position!.map(Math.floor);
    expect(blockLight(state.get, x + 2, UP + 1, z)).toBeGreaterThan(8);
  });
});

describe('where it is dark', () => {
  const FAR: Vec3 = [0.5, UP, 20.5];

  it('keeps creatures away from a torch, as far as its light is strong', () => {
    const { state, game } = arena();
    expect(mayAppear(game, MOSSLING, FAR)).toBe(true);
    // 13, less the steps: 5 at eight blocks and 4 at nine.
    state.set(8, UP, 20, B.torch);
    expect(blockLight(state.get, 0, UP, 20)).toBe(DARK_BLOCK + 1);
    expect(isDark(game, FAR)).toBe(false);
    expect(mayAppear(game, MOSSLING, FAR)).toBe(false);
    state.set(8, UP, 20, B.air);
    state.set(9, UP, 20, B.torch);
    expect(mayAppear(game, MOSSLING, FAR)).toBe(true);
  });

  it('counts a closed room and a cave as dark by day, and not the shade of one block', () => {
    const { state, game } = arena('survival', 0.5);
    state.set(0, UP + 2, 20, B.stone);
    expect(isCovered(game, FAR)).toBe(false);
    for (let x = -3; x <= 3; x++) for (let z = 17; z <= 23; z++) for (let y = UP; y <= UP + 3; y++) {
      if (Math.abs(x) === 3 || z === 17 || z === 23 || y === UP + 3) state.set(x, y, z, B.planks);
    }
    expect([isCovered(game, FAR), isDark(game, FAR)]).toEqual([true, true]);
    // A slab under the feet keeps light out of its own cell, not out of the room above.
    state.set(1, UP, 20, B.stone_slab);
    state.set(1, UP + 1, 20, B.torch);
    expect(isDark(game, [1.5, UP + 0.5, 20.5])).toBe(false);
  });
});

describe('saved worlds', () => {
  it('load as they were, old and new', () => {
    writeFileSync(join(dir, 'world.json'), JSON.stringify({ version: 1, seed: 7, edits: [[0, 50, 0, 13], [1, 50, 0, 11]] }));
    const old = GameState.load(dir, 1);
    expect([old.gen, old.get(0, 50, 0), old.get(1, 50, 0)]).toEqual([1, B.lamp, B.brick]);
    old.set(2, 50, 0, shapeId('torch', 4));
    old.save(dir);
    const again = GameState.load(dir, 1);
    expect([again.gen, again.get(0, 50, 0), again.get(2, 50, 0)]).toEqual([1, B.lamp, shapeId('torch', 4)]);
  });
});
