// Two players in one world, each with a browser of their own: one builds by hand, the other sees it, and one leaves
// and comes back with the same bag. Chat, late joining and lost connections are for the browser tests in e2e/.
import { sleep, startGame } from '../lib/game.mjs';
import { dig, putOn, take, top } from '../lib/play.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

/** A real run has only one game in view. */
export const only = 'quiet';
export const about = 'A second player joins: building by hand seen by both, then leaving and coming back with the same bag.';

const [X, Y, Z] = SPAWN.map(Math.floor);
const bag = (game) => game.page.evaluate(() => [...document.querySelectorAll('#hotbar .slot')].map((s) => s.ariaLabel).join(', '));

export async function run() {
  const host = await startGame({
    name: 'together',
    world: {
      time: 0.4, blocks: lawn(7, 9), settings: { mode: 'survival', peaceful: true },
      players: { Builder: { bag: [['planks', 8]] }, Friend: { bag: [['brick', 5], ['apple', 2]] } },
    },
  });
  await host.say('Two players: the one who builds');
  await host.enter();
  const friend = await host.join('Friend');
  await friend.say('Two players: the friend');
  await friend.rename('Friend');
  await friend.enter();
  await host.need('The builder sees that the friend is there', () => window.speechcraft.stats().others === 1);
  await friend.need('The friend sees the builder', () => window.speechcraft.stats().others === 1);

  // Out of each other's way.
  // By distance, not by time: on a slow page a timed step is a short one.
  await friend.expect('Stepped aside', await friend.walkTo([X + 3.5, Z + 0.5]));
  await friend.aim([X + 0.5, Y, Z - 2.5]);
  await host.say('Building a little tower');
  await take(host, 'Planks');
  let under = [X, Y - 1, Z - 3];
  for (let i = 0; i < 2; i++) under = await putOn(host, under, `Block ${i + 1} is down`);
  const tower = [[X, Y, Z - 3], [X, Y + 1, Z - 3]];
  await friend.need('The friend sees the tower', (tower) => tower.every(([x, y, z]) => window.speechcraft.world.getBlock(x, y, z) === 7), tower, 8000);
  await friend.aim([X + 0.5, Y + 1, Z - 2.5]);
  await friend.picture('the friend sees it');
  await host.aim(top(under));
  await host.picture('built');

  await friend.say('The friend digs a block, then leaves');
  await dig(friend, [X + 1, Y - 1, Z - 2], top([X + 1, Y - 1, Z - 2]));
  await friend.need('What was dug is in the bag', () => [...document.querySelectorAll('#hotbar .slot')].some((s) => s.ariaLabel.startsWith('Dirt')), null, 8000);
  const before = await bag(friend);
  await friend.openMenu();
  await friend.page.click('#home');
  await friend.page.waitForSelector('#worlds button');
  await host.need('The builder is told the friend left', () => window.speechcraft.stats().others === 0, null, 10000);
  await sleep(500);
  await friend.say('Coming back');
  await friend.enter();
  await friend.need('The same bag', (before) => [...document.querySelectorAll('#hotbar .slot')].map((s) => s.ariaLabel).join(', ') === before, before, 8000);
  await friend.need('The tower is still there', (tower) => tower.every(([x, y, z]) => window.speechcraft.world.getBlock(x, y, z) === 7), tower, 8000);
  await host.need('The builder sees the friend again', () => window.speechcraft.stats().others === 1);
  await friend.aim([X + 0.5, Y + 1, Z - 2.5]);
  await friend.picture('back again');

  const theirs = await friend.finish();
  const mine = await host.finish();
  return [{ name: 'Two players, the one who builds', ...mine }, { name: 'Two players, the friend', ...theirs }];
}
