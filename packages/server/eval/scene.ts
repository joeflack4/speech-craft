/** A made-up place to ask things in, seen through the game's own eyes: the same context and limits as in a real turn. */
import { B, MOSSLING, catalogueFor, findSpawn, freshVitals, type ActionCall, type PlayerView, type TurnInput } from '@speech-craft/shared';
import '../src/features';
import { fixesFor } from '../src/build-limits';
import { buildContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { spawnAnimal } from '../src/features/animals';
import { spawnCreature } from '../src/features/creatures';
import { pipTurn } from '../src/features/pip';
import { Game, type GamePlayer } from '../src/game';
import { addItem, bagOf } from '../src/inventory';
import { limitsFor } from '../src/limits';
import { GameState } from '../src/state';

/** Enough for wooden and brick things, and for wooden and stone tools. Not for a pond, a waterfall, a tower or a lighthouse. */
const BAG = { planks: 260, log: 70, glass: 24, door: 2, lamp: 3, brick: 60, cobble: 40 };
const SPEAKER = 'Tess';

export type SceneName = 'creative' | 'survival';

/** A field with a house and a tower that were built before, a tree that the player looks at, and a creature and an animal close by. */
export function makeScene(name: SceneName) {
  const state = new GameState(1337);
  const [x, , z] = findSpawn(1337).map(Math.floor) as [number, number, number];
  for (let dx = -50; dx <= 50; dx++) for (let dz = -50; dz <= 50; dz++) for (let h = 1; h < 64; h++) state.set(x + dx, h, z + dz, h < 30 ? B.dirt : h === 30 ? B.grass : B.air);
  const look = (dx: number, dz: number, dy = 30): PlayerView => ({ pos: [x + 0.5, 31, z + 0.5], yaw: 0, pitch: -0.2, hit: { block: [x + dx, dy, z + dz], adjacent: [x + dx, 31, z + dz + 1] } });
  const build = (structure: string, view: PlayerView) => {
    const call: ActionCall = { action: 'build_structure', params: { structure, material: 'auto', size: 2, at: 'place:crosshair' } };
    executeCalls(state, [call], buildContext(state, view, SPEAKER), SPEAKER);
  };
  build('house', look(-20, -8));
  build('tower', look(20, -8));
  // A tree that grew by itself.
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let h = 34; h <= 37; h++) state.set(x + dx, h, z - 9 + dz, B.leaves);
  for (let h = 31; h <= 35; h++) state.set(x, h, z - 9, B.log);
  state.drainEdits();

  const view = look(0, -9, 32);
  const player: GamePlayer = { id: 'p1', name: SPEAKER, pos: [...view.pos], yaw: view.yaw, pitch: view.pitch, guest: false, vitals: freshVitals() };
  const game = new Game(state, [x, 31, z], { players: () => [player], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
  game.changeSettings({ mode: name, peaceful: true });
  game.joined(player);
  if (name === 'survival') for (const [item, count] of Object.entries(BAG)) for (let left = count; left > 0; left -= 64) addItem(bagOf(game, player), { item, count: Math.min(64, left) });
  spawnCreature(game, MOSSLING, [x + 5, 31, z - 5]);
  spawnAnimal(game, 'fluffkin', [x - 6, 31, z - 4]);

  const limits = limitsFor(game, player);
  const fixes = fixesFor(game, player);
  return {
    limits, fixes, actions: catalogueFor(game.settings),
    input: (text: string, more: Partial<TurnInput>): TurnInput => {
      const { summary, candidates } = pipTurn(game, player, buildContext(state, view, SPEAKER), text);
      return { text, speaker: SPEAKER, history: [], context: { summary, candidates }, limits, fixes, ...more };
    },
  };
}
