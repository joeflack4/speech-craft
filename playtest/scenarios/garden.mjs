// Defense plants: the mod is switched on, plants are put down, and they see off a creature.
import { sleep, startGame } from '../lib/game.mjs';
import { creatureNear, putOn, take } from '../lib/play.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

export const about = 'Switches Defense plants on, plants a Rootknot and two Breezebells, calls a mossling and watches.';

const [X, Y, Z] = SPAWN.map(Math.floor);

/** Picks a block in the panel of all blocks, into the hotbar slot in hand. */
async function choose(game, name) {
  await game.press('KeyE');
  await game.page.waitForSelector('.picker');
  await game.page.locator('.picker button', { hasText: new RegExp(`^${name}$`) }).click();
  await game.page.locator('#panel').getByRole('button', { name: 'Done', exact: true }).click();
  await game.page.waitForSelector('#panel', { state: 'hidden' });
  await game.waitFor(() => !!document.pointerLockElement);
}

export async function run() {
  const game = await startGame({ name: 'garden', world: { time: 0.4, blocks: lawn(7, 11) } });
  await game.say('Defense plants');
  await game.enter();

  await game.say('Menu: switching the mod on');
  await game.openMenu();
  const mod = game.page.locator('#menu label', { hasText: 'Defense plants' }).locator('input');
  await game.unfold(mod);
  await mod.check();
  await game.need('The mod is on', () => window.speechcraft.game.mod('garden'));
  await game.picture('mod on');
  await game.closeMenu();

  await game.say('Planting');
  for (const [name, dx, dz] of [['Breezebell', -2, -3], ['Rootknot', 0, -3], ['Breezebell', 2, -3]]) {
    // The same plant can be put down again after a short wait.
    if (dx === 2) await sleep(5500);
    await choose(game, name);
    await take(game, name);
    await putOn(game, [X + dx, Y - 1, Z + dz], `A ${name} is planted`);
  }
  await game.need('Three plants are there', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind.startsWith('garden_')).length === 3);
  const ahead = [X + 0.5, Y + 0.5, Z - 5.5];
  await game.aim(ahead);
  await game.say('They grow for a few seconds');
  await game.need('The plants are grown', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'garden_breezebell' && e.state.secs >= 6).length === 2, null, 30000);
  await game.picture('grown');

  await game.say('Calling a mossling for them to see off');
  // It turns up where the player is facing.
  await game.aim([X + 0.5, Y + 1.6, Z - 8]);
  await game.openMenu();
  // Pip would fight it too, and then it would not be the plants that are seen to do it.
  const helps = game.page.locator('#pipfights');
  await game.unfold(helps);
  await helps.uncheck();
  await game.menuButton('Call a mossling');
  await game.closeMenu();
  await game.need('A mossling came', () => [...window.speechcraft.game.entities.values()].some((e) => e.kind === 'mossling'));
  const { id, pos } = await creatureNear(game, ['mossling']);
  await game.aim([pos[0], pos[1] + 0.5, pos[2]]);
  await game.need('A puff hit it', (id) => window.__play.got.some((m) => m.type === 'entity_damage' && m.id === id), id, 20000);
  await game.picture('puff');
  await game.need('The plants saw it off', (id) => window.__play.got.some((m) => m.type === 'entity_remove' && m.died && m.ids.includes(id)), id, 40000);
  await game.expect('The player did not have to strike', !(await game.state()).sent.attack);
  await sleep(500);
  await game.picture('gone');
  return [{ name: 'Defense plants', ...(await game.finish()) }];
}
