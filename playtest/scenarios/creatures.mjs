// Creatures: one is called from the menu and fought off, it costs hearts, and then the day ends: one comes by itself,
// and the night form and a leader's pack are looked at.
import { startGame } from '../lib/game.mjs';
import { CREATURES, creatureNear, fight } from '../lib/play.mjs';

export const about = 'Calls a mossling, lets it hit, fights it off, then at night sees one come by itself, the night form and a pack with its leader.';

export async function run() {
  // Late in the day: night falls 27 seconds from now, and the first to come by itself soon after.
  const game = await startGame({
    name: 'creatures',
    world: { time: 0.755, settings: { mode: 'survival', peaceful: false }, players: { Builder: { bag: [['stone_sword', 1]] } } },
  });
  await game.say('Creatures');
  await game.enter();
  await game.expect('No creature is about yet', !(await creatureNear(game, CREATURES)));

  await game.say('Calling a mossling: menu, Developer, Call a mossling');
  await game.openMenu();
  // Pip would help to fight it off, and by itself can leave a single swing to finish it on a slow computer.
  const helps = game.page.locator('#pipfights');
  await game.unfold(helps);
  await helps.uncheck();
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
  await game.need('Night fell', () => window.speechcraft.game.dayTime > 0.8, null, 60000);
  await game.need('A creature came by itself', (kinds) => [...window.speechcraft.game.entities.values()].some((e) => kinds.includes(e.kind)), CREATURES, 45000);
  const visitor = await creatureNear(game, CREATURES);
  await game.aim([visitor.pos[0], visitor.pos[1] + 0.6, visitor.pos[2]]);
  await game.picture('night visitor');

  await game.say('By night they take another form: red eyes and teeth');
  await call(game, 'Send them all away', 0);
  await call(game, 'Call a mossling', 1);
  await game.expect('It has the night form', (await seen(game)).every((e) => e.night));
  await lookAtNearest(game);
  await game.picture('night form');

  await game.say('A pack of seven, with its leader');
  await call(game, 'Send them all away', 0);
  await call(game, 'Call a mossling pack', 7);
  const pack = await seen(game);
  const leader = pack.filter((e) => e.leader);
  await game.expect('One of the seven is a bigger leader', leader.length === 1 && leader[0].size === 1.5 && leader[0].maxHp === 42, `${pack.length} of them`);
  await lookAtNearest(game);
  await game.picture('leader and pack');
  return [{ name: 'Creatures: called, hearts, a fight, the end of the day', ...(await game.finish()) }];
}

/** What the game shows of the creatures about. */
const seen = (game) => game.page.evaluate((kinds) => [...window.speechcraft.game.entities.values()].filter((e) => kinds.includes(e.kind))
  .map((e) => ({ night: e.state.night === true, leader: e.state.leader === true, size: e.state.size ?? 1, maxHp: e.maxHp })), CREATURES);

/** Presses a Developer button and waits until that many creatures are about. */
async function call(game, button, count) {
  await game.openMenu();
  await game.menuButton(button);
  await game.closeMenu();
  await game.need(`${button}: ${count} about`, ([kinds, n]) => [...window.speechcraft.game.entities.values()].filter((e) => kinds.includes(e.kind)).length === n, [CREATURES, count], 8000);
}

async function lookAtNearest(game) {
  const { pos } = await creatureNear(game, CREATURES);
  await game.aim([pos[0], pos[1] + 0.6, pos[2]]);
}
