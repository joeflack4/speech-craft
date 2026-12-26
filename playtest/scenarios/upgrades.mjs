// Upgraded tools: in the bag, in your hand and another's, digging with one, and the Developer button that drops them.
import { startGame } from '../lib/game.mjs';
import { dig, take, top } from '../lib/play.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

/** A real run has only one game in view. */
export const only = 'quiet';
export const about = 'Upgraded tools in the bag and in hand, seen by a second player, digging, and the Developer drop button.';

const [X, Y, Z] = SPAWN.map(Math.floor);
const BAG = [
  ['iron_sword_plus4', 1], ['iron_pickaxe_plus3', 1], ['stone_axe_plus2', 1], ['wooden_shovel_plus1', 1], ['iron_sword', 1],
  ['wooden_hoe_plus4', 1], ['stone_sword_plus3', 1],
];

export async function run() {
  const host = await startGame({
    name: 'upgrades',
    world: { time: 0.4, blocks: lawn(7, 9), settings: { mode: 'survival', peaceful: true }, players: { Builder: { bag: BAG } } },
  });
  await host.say('Upgraded tools');
  await host.enter();
  const friend = await host.join('Friend');
  await friend.rename('Friend');
  await friend.enter();
  await host.need('The builder sees the friend', () => window.speechcraft.stats().others === 1);

  // Out of each other's way: they start on one spot.
  // By distance, not by time: on a slow page a timed step is a short one, and the blow meant for the ground hits them.
  await friend.expect('Stepped aside', await friend.walkTo([X + 3.5, Z + 0.5]));

  await take(host, 'Iron sword +4');
  await host.picture('sword in hand');
  await host.press('Tab');
  await host.page.waitForSelector('#bag');
  await host.picture('bag');
  await host.press('Tab');

  await friend.say('The friend looks');
  const at = await host.page.evaluate(() => window.speechcraft.game.player.pos);
  await friend.aim([at[0], at[1] + 1, at[2]]);
  await friend.picture('the friend sees the sword');

  await host.say('Digging with the shovel +1');
  await take(host, 'Wooden shovel +1');
  await dig(host, [X, Y - 1, Z - 3], top([X, Y - 1, Z - 3]));
  await host.expect('The block is gone', true);
  await host.picture('shovel');

  await host.say('Developer: drop upgraded tools');
  await host.openMenu();
  await host.menuButton('Drop upgraded tools');
  await host.closeMenu();
  await host.need('Four tools lie there', () => [...window.speechcraft.game.entities.values()].filter((e) => /_plus\d/.test(e.state?.item ?? '')).length === 4, null, 8000);
  await host.aim([X + 0.5, Y, Z - 2.5]);
  await host.picture('dropped');

  const theirs = await friend.finish();
  const mine = await host.finish();
  return [{ name: 'Upgraded tools', ...mine }, { name: 'Upgraded tools, the friend', ...theirs }];
}
