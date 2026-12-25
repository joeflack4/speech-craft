// Creatures: one is called from the menu and fought off, it costs hearts, and then the day ends and one comes by itself.
import { startGame } from '../lib/game.mjs';
import { CREATURES, creatureNear, fight } from '../lib/play.mjs';

export const about = 'Calls a mossling, lets it hit, fights it off, and waits for night to bring another by itself.';

export async function run() {
  // Late in the day: creatures begin to come by themselves about half a minute from now.
  const game = await startGame({
    name: 'creatures',
    world: { time: 0.755, settings: { mode: 'survival', peaceful: false }, players: { Builder: { bag: [['stone_sword', 1]] } } },
  });
  await game.say('Creatures');
  await game.enter();
  await game.expect('No creature is about while it is day', !(await creatureNear(game, CREATURES)));

  await game.say('Calling a mossling: menu, Developer, Call a mossling');
  await game.openMenu();
  await game.menuButton('Call a mossling');
  await game.picture('menu');
  await game.closeMenu();
  await game.need('A mossling came', () => [...window.speechcraft.game.entities.values()].some((e) => e.kind === 'mossling'));
  const { pos } = await creatureNear(game, ['mossling']);
  await game.aim([pos[0], pos[1] + 0.6, pos[2]]);
  await game.picture('mossling');

  await game.say('Standing still to let it hit');
  await game.need('A heart was lost', () => window.speechcraft.game.me.vitals.hp < window.speechcraft.game.me.vitals.maxHp, null, 20000);
  await game.picture('hurt');
  const hp = await game.page.evaluate(() => window.speechcraft.game.me.vitals.hp);
  await game.expect('The hearts show it', /\d/.test(await game.page.getAttribute('#hearts', 'aria-label')), `${hp} half hearts left`);

  await game.say('Fighting back with a stone sword');
  const blows = await fight(game);
  await game.need('The mossling is gone', () => ![...window.speechcraft.game.entities.values()].some((e) => e.kind === 'mossling'), null, 5000);
  await game.expect('It was beaten by blows', blows >= 2, `${blows} swings`);
  await game.picture('won');

  await game.say('The day ends, and a creature comes by itself');
  await game.need('Night fell', () => window.speechcraft.game.dayTime > 0.8, null, 45000);
  await game.picture('night');
  await game.need('A creature came with the night', (kinds) => [...window.speechcraft.game.entities.values()].some((e) => kinds.includes(e.kind)), CREATURES, 25000);
  const visitor = await creatureNear(game, CREATURES);
  await game.aim([visitor.pos[0], visitor.pos[1] + 0.6, visitor.pos[2]]);
  await game.picture('night visitor');
  return [{ name: 'Creatures: called, hearts, a fight, the end of the day', ...(await game.finish()) }];
}
