// The map and what is out there: asks Pip for a camp, walks to it, finds it on the map, then rows a boat.
import { sleep, startGame } from '../lib/game.mjs';
import { creatureNear } from '../lib/play.mjs';
import { SPAWN } from '../lib/world.mjs';

export const about = 'Asks after a camp, walks there, sees it on the map, puts a boat on the water, rows and gets out.';

/** The little camp by the start, and a lake to the east of it. */
const CAMP = [20.5, -53.5];
const LAKE = [43, 32, -55];

const list = (game) => game.page.locator('.mapbox li').allTextContents();
async function openMap(game) {
  await game.press('KeyM');
  await game.page.waitForSelector('.mapbox');
}
async function closeMap(game) {
  await game.press('KeyM');
  await game.page.waitForSelector('.mapbox', { state: 'hidden' });
  await game.waitFor(() => !!document.pointerLockElement);
}

export async function run() {
  const game = await startGame({ name: 'map', world: { time: 0.4 } });
  await game.say('The map, a place to find and a boat');
  await game.enter();

  await openMap(game);
  await game.expect('The map starts with where you started, and no camp', (await list(game)).join().includes('Where you started') && !(await list(game)).join().includes('camp'), (await list(game)).join('; '));
  await game.picture('map at the start');
  await closeMap(game);

  const found = await game.ask('is there a camp near here?');
  await game.expect('Pip says where a camp is', /camp to the \w/.test(found.reply), `"${found.reply}"`);

  await game.say('Walking to the camp');
  const there = await game.walkTo(CAMP, { near: 6, timeout: 25000 });
  await game.expect('Walked to the camp', there);
  await game.need('The camp was found', () => window.__play.got.some((m) => m.name === 'map:place'), null, 8000);
  await openMap(game);
  await game.expect('The camp is on the map', (await list(game)).some((l) => /camp/i.test(l)), (await list(game)).join('; '));
  await game.picture('camp on the map');
  await closeMap(game);

  await game.say('Going to the lake');
  await game.press('KeyF');
  await game.hold('Space', 900);
  await game.walkTo([LAKE[0] - 4.5, LAKE[2] + 0.5], { near: 1 });
  await game.press('KeyF');
  await game.waitFor(() => window.speechcraft.player.onGround || window.speechcraft.player.vel[1] === 0);
  await sleep(600);
  await game.say('Putting a boat on the water (B)');
  await game.aim([LAKE[0] - 0.5, LAKE[1] + 0.8, LAKE[2] + 0.5]);
  await game.press('KeyB');
  await game.need('A boat is on the water', () => [...window.speechcraft.game.entities.values()].some((e) => e.kind === 'boat'), null, 8000);
  const boat = await creatureNear(game, ['boat']);
  await game.aim([boat.pos[0], boat.pos[1] + 0.2, boat.pos[2]]);
  await game.picture('boat');
  await game.say('Getting in and rowing');
  await game.button('right');
  await game.need('Sitting in the boat', () => !!window.speechcraft.player.rest, null, 8000);
  const from = (await game.state()).pos;
  await game.aim([from[0] + 8, from[1] + 0.5, from[2]]);
  await game.hold('KeyW', 1500);
  const to = (await game.state()).pos;
  const rowed = Math.hypot(to[0] - from[0], to[2] - from[2]);
  await game.expect('The boat moved', rowed > 3, `${rowed.toFixed(1)} blocks`);
  await game.picture('rowing');
  await game.hold('ShiftLeft', 100);
  await game.need('Out of the boat', () => !window.speechcraft.player.rest, null, 8000);
  return [{ name: 'Map, a place to find and a boat', ...(await game.finish()) }];
}
