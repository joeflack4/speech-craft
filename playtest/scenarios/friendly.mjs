// Two players in survival, each with a browser of their own: one strikes the other, then friendly fire is switched off.
import { sleep, startGame } from '../lib/game.mjs';
import { take } from '../lib/play.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

/** A real run has only one game in view. */
export const only = 'quiet';
export const about = 'Friendly fire: one player hits another and their hearts go down, then the switch goes off and nothing happens.';

const [X, Y, Z] = SPAWN.map(Math.floor);
const SWITCH = 'Friendly fire: players can hurt each other';
const hp = (game) => game.page.evaluate(() => window.speechcraft.game.me.vitals.hp);

export async function run() {
  const host = await startGame({
    name: 'friendly',
    world: {
      time: 0.4, blocks: lawn(7, 9), settings: { mode: 'survival', peaceful: true },
      // Not hungry enough to heal meanwhile.
      players: { Builder: { bag: [['diamond_sword', 1]] }, Friend: { bag: [['apple', 2]], hunger: 5 } },
    },
  });
  await host.say('Friendly fire: the one with the sword');
  await host.enter();
  const friend = await host.join('Friend');
  await friend.say('Friendly fire: the friend');
  await friend.rename('Friend');
  await friend.enter();
  await host.need('The host sees the friend', () => window.speechcraft.stats().others === 1);

  await friend.walkTo([X + 0.5, Z - 1.5], { near: 0.3 });
  await friend.aim([X + 0.5, Y + 1.4, Z + 0.5]);
  await take(host, 'Diamond sword');
  await host.aim([X + 0.5, Y + 1.1, Z - 1.5]);
  // Past the safety of just having come in.
  await sleep(3500);
  await host.picture('before the blow');
  await friend.picture('full hearts');

  await host.button('left');
  await friend.need('The blow takes four hearts', () => window.speechcraft.game.me.vitals.hp === 12, null, 8000);
  await friend.picture('hearts down');
  // Knocked back: look again.
  await sleep(1200);
  await host.aim(await friend.page.evaluate(() => { const [x, y, z] = window.speechcraft.player.pos; return [x, y + 1.1, z]; }));
  await host.picture('after the blow');

  await host.openMenu();
  await host.unfold(host.page.getByLabel(SWITCH));
  await host.page.getByLabel(SWITCH).scrollIntoViewIfNeeded();
  await host.page.getByRole('button', { name: 'About friendly fire' }).click();
  await host.picture('the switch and what it says');
  await host.page.keyboard.press('Escape');
  await host.page.getByLabel(SWITCH).click();
  await host.need('The switch is off', () => window.speechcraft.game.settings.features['friendly-fire']?.on === false);
  await host.closeMenu();
  await friend.need('The friend is told in chat', () => document.body.textContent.includes('Friendly fire is off'), null, 8000);
  const before = await hp(friend);
  await host.say('Friendly fire is off: swinging at the friend again');
  for (let i = 0; i < 3; i++) { await host.button('left'); await sleep(800); }
  await friend.expect('Nothing happens with the switch off', await hp(friend) === before, `${await hp(friend)} of ${before}`);
  await friend.picture('nothing happens');

  await host.openMenu();
  await host.page.getByLabel(SWITCH).click();
  await host.closeMenu();
  await friend.need('The friend is told it is on again', () => document.body.textContent.includes('Friendly fire is on'), null, 8000);
  for (let i = 0; i < 4 && await hp(friend) > 0; i++) {
    // Each blow knocks them further off: after them.
    const [x, y, z] = await friend.page.evaluate(() => window.speechcraft.player.pos);
    await host.walkTo([x, z], { near: 2.5, timeout: 5000 });
    // The quiet run's pointer wanders, and may have clicked another slot of the hotbar.
    await take(host, 'Diamond sword');
    await host.aim([x, y + 1.1, z]);
    await host.button('left');
    await sleep(1000);
  }
  await friend.need('The last hearts go, and it says who did it', () => document.querySelector('#deathcause')?.textContent === "Ended by Builder's blow.", null, 8000);
  await friend.picture('out of hearts');
  await host.picture('the host is told');

  const theirs = await friend.finish();
  const mine = await host.finish();
  return [{ name: 'Friendly fire, the one who strikes', ...mine }, { name: 'Friendly fire, the friend', ...theirs }];
}
