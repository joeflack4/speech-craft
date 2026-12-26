// An enemy raid on a wall: the raiders break some of it, the player chases them all off and repairs it.
import { sleep, startGame } from '../lib/game.mjs';
import { CREATURES, creatureNear, fight } from '../lib/play.mjs';
import { SPAWN } from '../lib/world.mjs';

export const about = 'Starts a raid from the menu, lets raiders break a wall, beats them and repairs the wall.';

const PLANKS = 7;
const [X, Y, Z] = SPAWN.map(Math.floor);
/** Two high and seven long, a few steps in front of where the player starts. */
const WALL = [-3, -2, -1, 0, 1, 2, 3].flatMap((dx) => [-1, 0].map((dy) => [X + dx, Y + dy, Z - 4, PLANKS]));

const standing = (game) => game.page.evaluate((wall) => wall.filter(([x, y, z, b]) => window.speechcraft.world.getBlock(x, y, z) === b).length, WALL);
const raiders = (game) => creatureNear(game, CREATURES);
const lastNews = (name) => window.__play.got.filter((m) => m.type === 'feature' && m.name === name).at(-1)?.data;

/** Which side of the wall: 1 is where the player starts. */
const side = (z) => (z > Z - 3.5 ? 1 : -1);

/**
 * Goes round the nearer end of the wall, if it is between the player and there. Raiders come through the hole they made:
 * with `id`, it ends as soon as that creature is on the player's side.
 */
async function round(game, [x, , z], id) {
  const { pos } = await game.state();
  if (side(pos[2]) === side(z)) return;
  const end = x < X + 0.5 ? X - 5.5 : X + 6.5;
  const done = id && `(() => {
    const { game, player } = window.speechcraft;
    const e = game.entities.get(${JSON.stringify(id)});
    return !e || (e.pos[2] > ${Z - 3.5}) === (player.pos[2] > ${Z - 3.5});
  })()`;
  // Straight back from the wall first, so as not to walk along it.
  for (const spot of [[pos[0], Z - 3.5 + 2 * side(pos[2])], [end, Z - 3.5 + 2 * side(pos[2])], [end, Z - 3.5 + 2 * side(z)]]) {
    await game.walkTo(spot, { near: 0.6, timeout: 6000, done });
  }
}

export async function run() {
  const game = await startGame({
    name: 'raid',
    world: {
      time: 0.4, blocks: WALL,
      settings: { mode: 'survival', peaceful: true, features: { raid: { raiders: 3, waves: 1, seconds: 300, toughness: 4, hunt: false } } },
      players: { Builder: { bag: [['diamond_sword', 1]] } },
    },
  });
  await game.say('Enemy raid: a wall to defend');
  await game.enter();
  await game.aim([X + 0.5, Y, Z - 3.5]);
  await game.expect('The wall stands', await standing(game) === WALL.length);
  await game.picture('wall');

  await game.openMenu();
  await game.menuButton('Turn Peaceful off and start enemy raid');
  await game.need('The raid began', () => document.getElementById('raidbanner')?.hidden === false);
  await game.page.waitForSelector('#menu', { state: 'hidden' });
  await game.picture('warning');

  await game.say('Watching the raiders come');
  await game.need('Raiders came', (kinds) => [...window.speechcraft.game.entities.values()].some((e) => kinds.includes(e.kind)), CREATURES, 20000);
  await game.need('They broke something', () => window.__play.got.some((m) => m.name === 'raid:status' && m.data.broken > 0), null, 40000);
  await game.aim([X + 0.5, Y, Z - 3.5]);
  await game.picture('broken');
  const left = await standing(game);
  await game.expect('The wall has a hole', left < WALL.length, `${WALL.length - left} blocks gone`);

  await game.say('Defending: chasing them off');
  for (let i = 0; i < 6 && !(await game.page.evaluate(lastNews, 'raid:result')); i++) {
    if (await raiders(game)) await fight(game, { timeout: 30000, round: (at, id) => round(game, at, id) });
    else await sleep(1000);
  }
  await game.need('The raid was won', () => window.__play.got.some((m) => m.name === 'raid:result' && m.data.outcome === 'won'), null, 10000);

  await game.page.waitForSelector('#panel:not([hidden])');
  await game.picture('result');
  await game.page.locator('#panel').getByRole('button', { name: 'OK', exact: true }).click();
  await game.waitFor(() => !!document.pointerLockElement);

  // The fight may have led into the gap or past the wall, and nothing is put back where somebody stands.
  await game.say('Back to the start, then repairing');
  await round(game, SPAWN);
  await game.walkTo([SPAWN[0], SPAWN[2]], { near: 0.8, timeout: 8000 });
  await game.openMenu();
  await game.menuButton('Repair everything');
  await game.closeMenu();
  await game.need('The wall is whole again', (wall) => wall.every(([x, y, z, b]) => window.speechcraft.world.getBlock(x, y, z) === b), WALL, 8000);
  await game.aim([X + 0.5, Y, Z - 3.5]);
  await game.picture('repaired');
  return [{ name: 'Raid: defence and repair', ...(await game.finish()) }];
}
