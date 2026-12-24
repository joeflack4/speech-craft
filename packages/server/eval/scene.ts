/** A made-up place to ask things in, seen through the game's own eyes: the same context and limits as in a real turn. */
import { B, findSpawn, type ActionCall, type PlayerView, type TurnInput } from '@speech-craft/shared';
import { buildLimits } from '../src/build-limits';
import { buildContext, type TurnContext } from '../src/context';
import { executeCalls } from '../src/executor';
import { GameState } from '../src/state';

/** Enough for wooden and brick things. Not for a pond, a waterfall, a tower or a lighthouse. */
const BAG = { planks: 260, log: 70, glass: 24, door: 2, lamp: 3, brick: 60, cobble: 40 };
const SPEAKER = 'Tess';

export type SceneName = 'creative' | 'survival';

/** A field with a house and a tower that were built before, and a tree that the player looks at. */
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

  const context = buildContext(state, look(0, -9, 32), SPEAKER);
  const limits = name === 'survival' ? buildLimits(BAG) : {};
  return {
    context, limits,
    input: (text: string, more: Partial<TurnInput>): TurnInput => ({
      text, speaker: SPEAKER, history: [], context: { summary: context.summary, candidates: context.candidates }, limits, ...more,
    }),
  };
}
export type Scene = ReturnType<typeof makeScene> & { context: TurnContext };
