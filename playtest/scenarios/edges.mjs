// Can the player look every way, wherever the window is? One game is started for each place.
import { run as how, startGame } from '../lib/game.mjs';
import { bounds, places } from '../lib/places.mjs';

/** Window places and the real capture of the mouse only exist in a real run. */
export const only = 'real';
export const about = 'Looks right, left, down and up with the real mouse, with the window in the middle of the screen, off three of its edges, and full screen.';

export async function run({ only: wanted }) {
  const { oldCapture } = how;
  const results = [];
  for (const [key, place] of Object.entries(places())) {
    if (wanted && !wanted.includes(key)) continue;
    console.log(`\n${place.label}${oldCapture ? ' (old mouse capture)' : ''}`);
    const game = await startGame({ name: `edges-${key}-${oldCapture ? 'old' : 'new'}`, window: bounds(place), fullscreen: !!place.fullscreen });
    await game.say(`${place.label}\n${oldCapture ? 'Old mouse capture' : 'New mouse capture'}`);
    await game.enter();
    await game.checkLook(`${place.label}, ${oldCapture ? 'old' : 'new'} mouse capture`);
    await game.checkLook(`${place.label}, ${oldCapture ? 'old' : 'new'} mouse capture, second time`);
    results.push({ name: place.label, ...(await game.finish()) });
  }
  return results;
}
