import { beforeEach, describe, expect, it } from 'vitest';
import { B, FISH, FISHING, ROD, craftRecipe, defaultSettings, freshVitals, itemDef, smeltRecipe, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { spawnAnimal } from '../src/features/animals';
import { fishingDice } from '../src/features/fishing';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, countItems } from '../src/inventory';
import { recipeAnswer } from '../src/recipe-help';
import { GameState } from '../src/state';

const F = 40;
/** Stone ground with a pond toward -z, and a one-block puddle beside the player. */
function arena(mode: 'survival' | 'creative' = 'survival') {
  const state = new GameState(5, 3);
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) for (let y = F - 2; y <= F + 4; y++) {
    const wet = y === F && ((z <= -2 && z >= -5 && Math.abs(x) <= 3) || (x === 3 && z === 1));
    state.set(x, y, z, y > F ? B.air : wet ? B.water : B.stone);
  }
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [0.5, F + 1, 0.5], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on: false } } });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [0.5, F + 1, 0.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  bagOf(game, player)[0] = { item: ROD, count: 1 };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const cast = (block: unknown = [0, F, -3]) => game.message(player, 'fishing:cast', { block });
  const pull = () => game.message(player, 'fishing:pull', undefined);
  const count = () => { const have = countItems(bagOf(game, player)); return FISH.reduce((n, f) => n + (have[f.id] ?? 0), 0); };
  const got = (name: string) => sent.filter((m) => m.type === 'feature' && m.name === name).length;
  return { state, game, player, run, cast, pull, count, got };
}
const BITE = FISHING.wait[0] + 0.2;

beforeEach(() => { fishingDice.roll = () => 0.5; });
const atOnce = () => { fishingDice.roll = () => 0; };

describe('fishing', () => {
  it('gives one fish for a pull at the right moment', () => {
    atOnce();
    const w = arena();
    w.cast();
    w.run(BITE);
    expect(w.got('fishing:bite')).toBe(1);
    w.pull();
    w.pull();
    expect(w.count()).toBe(1);
    expect(w.got('fishing:done')).toBe(1);
  });

  it('gives nothing to a pull that is too soon or too late', () => {
    atOnce();
    const w = arena();
    w.cast();
    w.run(1);
    w.pull();
    w.run(20);
    expect(w.count()).toBe(0);
    w.cast();
    w.run(BITE + FISHING.window + 0.5);
    expect(w.got('fishing:calm')).toBe(1);
    expect(w.count()).toBe(0);
    // Left alone, it bites again and nothing comes by itself.
    w.run(60);
    expect(w.count()).toBe(0);
  });

  it('needs water, a pond of it, within reach, and a rod in hand', () => {
    atOnce();
    const w = arena();
    for (const block of [[0, F, 0], [3, F, 1], [0, F, -30], [0, F - 1, -3], 'water', [0.5, F, -3]]) w.cast(block);
    expect(w.got('fishing:line')).toBe(0);
    bagOf(w.game, w.player)[0] = { item: 'stick', count: 1 };
    w.cast();
    expect(w.got('fishing:line')).toBe(0);
  });

  it('ends when the rod is put away, the water goes or one walks off', () => {
    atOnce();
    for (const spoil of [
      (w: ReturnType<typeof arena>) => { bagOf(w.game, w.player)[0] = null; },
      (w: ReturnType<typeof arena>) => w.state.set(0, F, -3, B.stone),
      (w: ReturnType<typeof arena>) => { w.player.pos = [0.5, F + 1, 30]; },
      (w: ReturnType<typeof arena>) => w.game.changeSettings({ mode: 'creative' }),
    ]) {
      const w = arena();
      w.cast();
      spoil(w);
      w.run(BITE);
      w.pull();
      expect([w.got('fishing:done'), w.got('fishing:bite'), w.count()]).toEqual([1, 0, 0]);
    }
  });

  it('is for survival, and leaves the animals be', () => {
    atOnce();
    const creative = arena('creative');
    creative.cast();
    expect(creative.got('fishing:line')).toBe(0);
    const w = arena();
    const animal = spawnAnimal(w.game, 'fluffkin', [0.5, F + 1, -1.2])!;
    w.cast();
    w.run(BITE);
    w.pull();
    expect(w.game.entity(animal.id)).toBeDefined();
  });

  it('has fish that cook into better food, and a rod to make', () => {
    for (const fish of FISH) {
      expect(smeltRecipe(fish.id)!.output.item).toBe(`cooked_${fish.id}`);
      expect(itemDef(`cooked_${fish.id}`)!.food).toBeGreaterThan(fish.food);
    }
    expect(craftRecipe('fishing:rod')!.place).toBe('workbench');
    expect(recipeAnswer('how do I get a dapplefish?', { ...defaultSettings(), mode: 'survival' })).toMatch(/fishing rod/);
  });
});
