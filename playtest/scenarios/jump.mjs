// Jumping: only from the ground in survival, however often Space is pressed. In creative, Space twice still flies.
import { sleep, startGame } from '../lib/game.mjs';

export const about = 'Presses Space over and over: in survival that is one jump at a time, in creative twice is flying.';

/** One jump rises a block and a bit, however slowly the page draws. */
const HIGHEST = 1.6;

/** Presses Space `times` times, `gap` ms apart, and returns the highest the feet got above where they were. */
async function tap(game, times, gap) {
  await game.page.evaluate(() => {
    const from = window.speechcraft.player.pos[1];
    window.__top = 0;
    window.__watch = setInterval(() => { window.__top = Math.max(window.__top, window.speechcraft.player.pos[1] - from); }, 5);
  });
  const jumps = await game.page.evaluate(() => window.speechcraft.player.jumps);
  if (times === 1) {
    // A plain tap, down and up at once.
    await game.page.keyboard.press('Space');
    await game.waitFor((before) => window.speechcraft.player.jumps > before, jumps, 5000);
  } else for (let i = 0; i < times; i++) {
    await game.page.keyboard.down('Space');
    await sleep(gap / 2);
    await game.page.keyboard.up('Space');
    await sleep(gap / 2);
  }
  await sleep(300);
  if (times === 1) await game.waitFor(() => window.speechcraft.player.onGround, null, 5000);
  return game.page.evaluate(() => { clearInterval(window.__watch); return window.__top; });
}

async function inMode(mode) {
  const game = await startGame({ name: `jump-${mode}`, world: { time: 0.4, settings: { mode, peaceful: true } } });
  await game.say(`Jumping in ${mode}`);
  await game.enter();
  await game.waitFor(() => window.speechcraft.player.onGround);
  return game;
}

export async function run() {
  const game = await inMode('survival');
  const once = await tap(game, 1, 100);
  await game.expect('One jump is a bit over a block', once > 1 && once < HIGHEST, `${once.toFixed(2)} blocks`);
  for (const gap of [120, 200, 260]) {
    await game.waitFor(() => window.speechcraft.player.onGround);
    const many = await tap(game, 8, gap);
    await game.expect(`Space every ${gap} ms never gets higher than one jump`, many < HIGHEST, `${many.toFixed(2)} blocks`);
  }
  await game.waitFor(() => window.speechcraft.player.onGround);
  await game.press('KeyF');
  await sleep(300);
  await game.expect('F does not fly in survival', !(await game.page.evaluate(() => window.speechcraft.player.flying)));
  await game.picture('on the ground');
  const results = [{ name: 'Jumping in survival', ...(await game.finish()) }];

  const free = await inMode('creative');
  await tap(free, 2, 120);
  await free.expect('Space twice flies in creative', await free.page.evaluate(() => window.speechcraft.player.flying));
  results.push({ name: 'Flying in creative', ...(await free.finish()) });
  return results;
}
