// The map and what is out there: asks Pip for a camp, walks to it, finds it on the map, then rows a boat.
import { run as options, sleep, startGame } from '../lib/game.mjs';
import { creatureNear } from '../lib/play.mjs';
import { SPAWN } from '../lib/world.mjs';

export const about = 'Asks after a camp, walks there, sees it on the map, rows a boat. Then in survival makes a map, marks it, and looks over a huge explored land.';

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
  await game.page.waitForSelector('.mapbox', { state: 'detached' }).catch(() => game.page.waitForSelector('.mapbox', { state: 'hidden' }));
  await game.waitFor(() => !!document.pointerLockElement);
}

export async function run() {
  return [...await outAndAbout(), ...await ownMap()];
}

async function outAndAbout() {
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
  // A boat does 6 blocks a second however slowly the page draws. Half of what that makes is asked, for a slow computer.
  await game.hold('KeyW', 1500);
  await sleep(300);
  const to = (await game.state()).pos;
  const rowed = Math.hypot(to[0] - from[0], to[2] - from[2]);
  await game.expect('The boat moved', rowed > 4, `${rowed.toFixed(1)} blocks`);
  await game.picture('rowing');
  await game.hold('ShiftLeft', 100);
  await game.need('Out of the boat', () => !window.speechcraft.player.rest, null, 8000);
  return [{ name: 'Map, a place to find and a boat', ...(await game.finish()) }];
}

/** Everything within `radius` chunks of the start explored, as a world saved after very much walking. */
function explored(radius) {
  const land = {};
  for (let cx = -radius; cx <= radius; cx++) {
    for (let cz = -radius; cz <= radius; cz++) {
      if (Math.hypot(cx, cz) > radius) continue;
      const rows = (land[`${Math.floor(cx / 32)},${Math.floor(cz / 32)}`] ??= new Array(32).fill(0));
      const z = ((cz % 32) + 32) % 32;
      rows[z] = (rows[z] | (1 << (((cx % 32) + 32) % 32))) >>> 0;
    }
  }
  const far = { id: 'm1', x: 3600, z: -2400, label: 'Far hills', colour: 5, icon: 'gem' };
  return { players: { '@builder': { land, order: Object.keys(land), found: [], markers: [far], next: 2, used: 1 } }, turn: 1 };
}

const stats = (game) => game.page.evaluate(() => window.speechcraftMap());
const shown = (game, selector) => game.page.locator(selector).isVisible();
/** Waits until the open map has nothing left to paint, and says how long that took: it is the slowest thing here. */
async function painted(game, what, timeout = 90000) {
  const began = Date.now();
  await game.waitFor(() => window.speechcraftMap()?.waiting === 0, null, timeout);
  console.log(`  Map painted (${what}) in ${((Date.now() - began) / 1000).toFixed(1)} s, ${await game.page.evaluate(() => window.speechcraft.stats().fps)} frames a second`);
}
const press = (game, label) => game.page.click(`.mapbar button[aria-label="${label}"]`);

/** Frame times and drawing times while the map is dragged about and zoomed. */
async function measure(game) {
  await game.page.evaluate(() => {
    const log = (window.__frames = { gaps: [], costs: [] });
    let last = performance.now();
    const step = (now) => { const s = window.speechcraftMap(); if (!s) return; log.gaps.push(now - last); log.costs.push(s.cost); last = now; requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  const { width, height } = game.page.viewportSize();
  await game.page.mouse.move(width / 2, height / 2);
  await game.page.mouse.down();
  for (let i = 0; i < 40; i++) await game.page.mouse.move(width / 2 + i * 6, height / 2 + i * 3);
  await game.page.mouse.up();
  for (let i = 0; i < 6; i++) { await game.page.mouse.wheel(0, i < 3 ? -120 : 120); await sleep(80); }
  return game.page.evaluate(() => {
    const { gaps, costs } = window.__frames;
    const at = (list, share) => Number([...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)].toFixed(1));
    return { frames: gaps.length, gap: at(gaps, 0.5), slowGap: at(gaps, 0.95), draw: at(costs, 0.5), slowDraw: at(costs, 0.95) };
  });
}

async function ownMap() {
  const world = { time: 0.4, settings: { mode: 'survival', peaceful: true }, players: { Builder: { bag: [['planks', 4], ['stick', 2]] } }, map: explored(250) };
  const game = await startGame({ name: 'map-own', world });
  await game.say('A map of your own, in survival');
  await game.enter();

  await game.expect('No minimap without a map', !(await shown(game, '#minimap')));
  await game.press('KeyM');
  await game.expect('M says how to make a map', /need a map.*planks/i.test(await game.page.textContent('#hint')), await game.page.textContent('#hint'));
  await game.expect('The compass is still there', await shown(game, '#compass'));
  await game.press('KeyE');
  await game.page.click('button[data-recipe="map:map"]');
  await game.need('The minimap appears once a map is in the bag', () => !document.getElementById('minimap').hidden);
  await game.press('KeyE');
  await game.waitFor(() => !!document.pointerLockElement);
  await sleep(1500);
  await game.picture('minimap');

  await openMap(game);
  await painted(game, 'first open');
  await game.picture('full map');
  const { width, height } = game.page.viewportSize();
  await game.page.mouse.click(width / 2 + 90, height / 2 - 60);
  await game.page.waitForSelector('.mapform');
  // The label takes the keys a moment after the form comes. Before that an M closes the map.
  await game.waitFor(() => document.activeElement?.closest('.mapform'));
  await game.page.keyboard.type('My mine');
  await game.page.click('.mappicks button[aria-label="pick"]');
  await game.picture('new marker');
  await game.page.keyboard.press('Enter');
  await game.need('The marker is saved, and typing m did not close the map', () => [...document.querySelectorAll('.mapbox li')].some((l) => l.textContent.includes('My mine')));
  await painted(game, 'after a marker');
  await game.picture('marker on the map');

  await game.say('Zooming out over 8000 blocks of explored land each way');
  const began = Date.now();
  await press(game, 'Show everything');
  await painted(game, 'everything');
  const first = (Date.now() - began) / 1000;
  await game.picture('everything explored');
  const far = await measure(game);
  // Without a graphics card the frames are slow whatever the map does: then only its own drawing is judged.
  await game.expect('Stays smooth zoomed out', far.slowDraw < 16 && (options.software || far.slowGap < 100), `first painting ${first.toFixed(1)} s; drawing ${far.draw} ms (95th ${far.slowDraw}), frames ${far.gap} ms (95th ${far.slowGap}), ${far.frames} frames`);
  await painted(game, 'after measuring');
  const before = await stats(game);
  await closeMap(game);
  await openMap(game);
  const after = await stats(game);
  await game.expect('Zoom and place are kept when closed', Math.abs(after.scale - before.scale) < 1e-6 && Math.abs(after.x - before.x) < 1, `${before.scale.toFixed(4)} and ${after.scale.toFixed(4)}`);
  await closeMap(game);

  await game.page.reload();
  await game.enter();
  await openMap(game);
  const again = await stats(game);
  await game.expect('And after a reload, with the marker', Math.abs(again.scale - before.scale) < 1e-6 && (await list(game)).join().includes('My mine'), `${again.scale.toFixed(4)}`);
  await press(game, 'Back to you');
  await painted(game, 'back to you');

  await game.page.setViewportSize({ width: 420, height: 640 });
  await sleep(500);
  await painted(game, 'small window');
  await game.picture('small window map');
  await closeMap(game);
  await sleep(1500);
  await game.picture('small window minimap');
  await game.page.setViewportSize({ width: 1920, height: 1080 });
  await sleep(1500);
  await game.picture('large window minimap');
  await openMap(game);
  await press(game, 'Show everything');
  await painted(game, 'large window, everything');
  const large = await measure(game);
  await game.expect('Smooth in a large window too', large.slowDraw < 25, `drawing ${large.draw} ms (95th ${large.slowDraw}), frames ${large.gap} ms (95th ${large.slowGap})`);
  await painted(game, 'large window, after measuring');
  await game.picture('large window everything');
  await game.page.click('.mapbox aside input[type=checkbox]');
  await closeMap(game);
  const { eye } = await game.state();
  await game.aim([eye[0] + 10, eye[1], eye[2]]);
  await sleep(800);
  await game.picture('minimap turning with you');
  return [{ name: 'A map of your own, markers and a huge land', ...(await game.finish()) }];
}
