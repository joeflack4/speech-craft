// The first day in survival: wood from a tree, a workbench, a pickaxe, something to eat, and a night in bed.
import { sleep, startGame } from '../lib/game.mjs';
import { craft, dig, flatSpot, hotbar, middle, putOn, take } from '../lib/play.mjs';

export const about = 'Survival: digs a tree, makes a workbench, a pickaxe and a bed, eats, and sleeps until morning.';

const LOG = 6;

/** The nearest trunk with three logs or more: its lowest log. */
const nearestTree = (game) => game.page.evaluate((LOG) => {
  const { world, player } = window.speechcraft;
  const [px, py, pz] = player.pos.map(Math.floor);
  let best = null;
  for (let x = px - 24; x <= px + 24; x++) {
    for (let z = pz - 24; z <= pz + 24; z++) {
      for (let y = py - 6; y <= py + 6; y++) {
        if (world.getBlock(x, y, z) !== LOG || world.getBlock(x, y - 1, z) === LOG) continue;
        if (world.getBlock(x, y + 1, z) !== LOG || world.getBlock(x, y + 2, z) !== LOG) continue;
        const far = Math.hypot(x + 0.5 - player.pos[0], z + 0.5 - player.pos[2]);
        if (!best || far < best.far) best = { cell: [x, y, z], far };
      }
    }
  }
  return best?.cell;
}, LOG);

export async function run() {
  // Evening is coming, so that bedtime is half a minute away. The wool and the apples are what there is to start with.
  const game = await startGame({
    name: 'survival',
    world: { time: 0.68, settings: { mode: 'survival', peaceful: true }, players: { Builder: { bag: [['apple', 3], ['wool_white', 3]], hunger: 12 } } },
  });
  await game.say('Survival: the first day');
  await game.enter();

  const tree = await nearestTree(game);
  await game.expect('There is a tree near the start', !!tree);
  await game.say('Walking to the tree');
  await game.walkTo([tree[0] + 0.5, tree[2] + 0.5], { near: 2 });
  await game.say('Digging three logs');
  for (let up = 0; up < 3; up++) await dig(game, [tree[0], tree[1] + up, tree[2]]);
  await game.need('Three logs are in the bag', () => [...document.querySelectorAll('#hotbar .slot')].some((s) => /log, 3$/i.test(s.ariaLabel)));
  await game.picture('three logs');

  await game.say('Making planks, a workbench and sticks in the bag');
  await game.press('Tab');
  await game.page.waitForSelector('#bag');
  await craft(game, 'survival:planks', true);
  await craft(game, 'stations:workbench');
  await craft(game, 'survival:stick');
  await game.picture('bag');
  await game.press('Tab');
  await game.page.waitForSelector('#bag', { state: 'hidden' });
  await game.need('A workbench is in the bag', () => [...document.querySelectorAll('#hotbar .slot')].some((s) => s.ariaLabel === 'Workbench'));

  await game.say('Putting the workbench down and opening it');
  await take(game, 'Workbench');
  const bench = await putOn(game, await flatSpot(game, { far: 2 }), 'The workbench stands on the ground');
  await game.aim(middle(bench));
  await game.button('right');
  await game.need('The workbench is open', () => document.querySelector('#bag h2')?.textContent === 'Workbench');
  await craft(game, 'survival:wooden_pickaxe');
  await craft(game, 'furniture:bed_white');
  await game.picture('workbench');
  await game.press('Tab');
  await game.page.waitForSelector('#bag', { state: 'hidden' });
  const has = await hotbar(game);
  await game.expect('A wooden pickaxe and a bed were made', has.includes('Wooden pickaxe') && has.some((s) => /bed/i.test(s)), has.filter((s) => s !== 'Empty').join(', '));

  await game.say('Eating an apple');
  await take(game, 'Apple');
  // Up at the sky: a right click on the workbench would open it.
  const { eye } = await game.state();
  await game.aim([eye[0] + 3, eye[1] + 3, eye[2]]);
  const before = await game.page.evaluate(() => window.speechcraft.game.me.vitals.hunger);
  await game.button('right');
  await game.need('Eating filled the tummy', (before) => window.speechcraft.game.me.vitals.hunger > before + 2, before);

  await game.say('Putting the bed down');
  await take(game, 'White Bed');
  const ground = await flatSpot(game, { far: 2, more: 2 });
  const bed = await putOn(game, ground, 'The bed stands on the ground');
  await game.say('Waiting for the evening');
  await game.need('It is bedtime', () => window.speechcraft.game.dayTime >= 0.725, null, 45000);
  await game.picture('evening');
  await game.say('Going to bed');
  await game.aim([bed[0] + 0.5, bed[1] + 0.4, bed[2] + 0.5]);
  await game.button('right');
  await game.need('Lying in bed', () => !!window.speechcraft.player.rest, null, 8000);
  await sleep(1000);
  await game.picture('in bed');
  await game.need('It is morning and the player is up', () => window.speechcraft.game.dayTime < 0.5 && !window.speechcraft.player.rest, null, 20000);
  await sleep(800);
  return [{ name: 'Survival: tree, workbench, pickaxe, eating, sleeping', ...(await game.finish()) }];
}
