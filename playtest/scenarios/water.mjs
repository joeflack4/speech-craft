// Getting out of water: falls into a pool, swims to the bank with Space, and again holding only Space against it.
import { sleep, startGame } from '../lib/game.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

export const about = 'Into a pool three deep, out onto a bank one block above the water, walking and holding only Space.';

const [X, Y, Z] = SPAWN.map(Math.floor);
const STONE = 3;
const WATER = 10;
/** The pool: three wide, four long, three of water with its top a block under the grass. */
const pool = () => {
  const blocks = [];
  for (let x = X - 2; x <= X + 2; x++) {
    for (let z = Z - 7; z <= Z - 2; z++) {
      for (let y = Y - 5; y <= Y - 2; y++) {
        const inside = Math.abs(x - X) <= 1 && z >= Z - 6 && z <= Z - 3 && y >= Y - 4;
        blocks.push([x, y, z, inside ? WATER : STONE]);
      }
      if (Math.abs(x - X) <= 1 && z >= Z - 6 && z <= Z - 3) blocks.push([x, Y - 1, z, 0]);
    }
  }
  return blocks;
};
const dry = (game, what) => game.need(what, ([y]) => window.speechcraft.player.onGround && window.speechcraft.player.pos[1] > y - 0.1, [Y], 6000);
const swimming = (game) => game.need('In the water', ([y]) => window.speechcraft.player.pos[1] < y - 1, [Y], 6000);

export async function run() {
  const game = await startGame({ name: 'water', world: { time: 0.4, blocks: [...lawn(6, 11), ...pool()] } });
  await game.say('Getting out of water');
  await game.enter();

  await game.walkTo([X + 0.5, Z - 3.5], { near: 0.5 });
  await swimming(game);
  await sleep(1200);
  await game.aim([X + 0.5, Y - 1, Z - 9]);
  await game.picture('in the pool');
  await game.say('Swimming at the bank with W and Space');
  await game.page.keyboard.down('KeyW');
  await game.page.keyboard.down('Space');
  await game.need('Climbed out on the far bank', ([z, y]) => window.speechcraft.player.pos[2] < z && window.speechcraft.player.pos[1] > y - 0.1, [Z - 6, Y], 4000);
  await game.page.keyboard.up('Space');
  await game.page.keyboard.up('KeyW');
  await dry(game, 'Standing on the shore');
  await game.picture('out on the far bank');

  await game.say('Back in, then only Space against the bank');
  await game.walkTo([X + 0.5, Z - 5.2], { near: 0.5 });
  await swimming(game);
  // Swims into the bank and is stopped by it: short steps to an exact spot are not to be had on a slow page.
  await game.aim([X + 0.5, Y - 1, Z - 9]);
  const where = () => game.page.evaluate(() => `${window.speechcraft.player.pos.map((v) => v.toFixed(2))}, ${window.speechcraft.stats().fps} fps`);
  await game.hold('KeyW', 1500);
  await game.need('Against the bank', ([z]) => window.speechcraft.player.pos[2] < z, [Z - 5.6], 6000);
  await sleep(600);
  console.log('  against the bank at', await where());
  await game.picture('against the bank');
  // Held until they are over the bank, then let go: with Space still down they jump again as soon as they land, and a
  // page that draws slowly may never show them on the ground.
  await game.page.keyboard.down('Space');
  await game.need('Holding only Space got them out', ([z, y]) => window.speechcraft.player.pos[2] < z && window.speechcraft.player.pos[1] > y - 0.1, [Z - 6, Y], 6000)
    .catch(async (err) => { console.log('  still at', await where()); throw err; });
  await game.page.keyboard.up('Space');
  await dry(game, 'Standing on the shore again');
  await game.picture('out with space');
  return [{ name: 'Getting out of water', ...(await game.finish()) }];
}
