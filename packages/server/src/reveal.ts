/**
 * Makes a big build appear part by part. The world already has all of it, so undo, costs and saving are not affected:
 * only the telling is held back. What is sent for a block is what is there at that moment.
 */
import type { Edit, Vec3 } from '@speech-craft/shared';
import type { GameState } from './state';

/** Over this long, at most, with no more than this between parts. */
const TOTAL_MS = 4000;
const STEP_MS = 600;

/** Takes the changes waiting to be sent. Changes outside the stages go at once, the rest when the returned start() runs. */
export function holdBack(state: GameState, stages: readonly Vec3[][], send: (edits: Edit[], source: 'agent' | 'player') => void): () => void {
  const later = new Set(stages.flat().map(String));
  const now = state.drainEdits().filter(([x, y, z]) => !later.has(String([x, y, z])));
  if (now.length) send(now, 'agent');
  let started = false;
  return () => {
    if (started) return;
    started = true;
    const gap = Math.min(STEP_MS, TOTAL_MS / stages.length);
    stages.forEach((cells, i) => {
      // The first is Pip's, with its sound and the client's own spreading out. The parts after it are shown as they come.
      const tell = () => send(cells.map(([x, y, z]): Edit => [x, y, z, state.get(x, y, z)]), i ? 'player' : 'agent');
      if (i) setTimeout(tell, i * gap).unref(); else tell();
    });
  };
}
