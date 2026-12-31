// Hunting: a butterbun is called, chased and beaten, its steak is picked up, cooked in a furnace and eaten.
import { sleep, startGame } from '../lib/game.mjs';
import { creatureNear, putOn, take } from '../lib/play.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

export const about = 'Hunts a butterbun, cooks its steak in a furnace and eats it.';

const [X, Y, Z] = SPAWN.map(Math.floor);
/**
 * The grass, with a fence of planks two high. The land beyond is lower: an animal that ran off the edge left its steak at
 * the foot of it, out of reach.
 */
const [SIDE, AHEAD, BEHIND] = [12, 18, 8];
const PLANKS = 7;
const field = lawn(SIDE, AHEAD, BEHIND).map(([x, y, z, id]) => {
  const edge = Math.abs(x - X) === SIDE || z === Z - AHEAD || z === Z + BEHIND;
  return [x, y, z, edge && (y === Y || y === Y + 1) ? PLANKS : id];
});
const meats = () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'dropped_item' && e.state.item === 'butter_steak');

export async function run() {
  // The other meats are in the bag from the start, so that their pictures can be seen side by side.
  const others = ['puff_chop', 'tumblet_drumstick', 'nuzzlet_cutlet'];
  const bag = [['stone_sword', 1], ['furnace', 1], ['coal', 2], null, null, null, null, null, null,
    ...others.map((id) => [id, 2]), null, null, null, null, null, null, ...others.map((id) => [`cooked_${id}`, 2])];
  const world = { time: 0.4, blocks: field, settings: { mode: 'survival', peaceful: true }, players: { Builder: { bag: bag.map((s) => s ?? [null, 0]), hunger: 6 } } };
  const game = await startGame({ name: 'hunting', world });
  await game.say('Hunting');
  await game.enter();

  await game.say('Calling a butterbun');
  await game.aim([X + 0.5, Y + 1, Z - 6]);
  await game.openMenu();
  await game.menuButton('Call a butterbun');
  await game.closeMenu();
  await game.need('A butterbun came', () => [...window.speechcraft.game.entities.values()].some((e) => e.kind === 'butterbun'));
  const { id, pos } = await creatureNear(game, ['butterbun']);
  await take(game, 'Stone sword');
  await game.aim([pos[0], pos[1] + 0.4, pos[2]]);
  await game.picture('before');

  await game.say('Hitting it until it is gone');
  const look = () => game.page.evaluate((id) => {
    const { game: g, player } = window.speechcraft;
    const e = g.entities.get(id);
    return e && { pos: [...e.pos], hp: e.hp, far: Math.hypot(e.pos[0] - player.pos[0], e.pos[2] - player.pos[2]) };
  }, id);
  let blows = 0;
  let ran = 0;
  for (const until = Date.now() + 40000; Date.now() < until;) {
    const found = await look();
    if (!found) break;
    if (found.far > 2.8) await game.walkTo([found.pos[0], found.pos[2]], { near: 2.3, timeout: 700 });
    const now = await look();
    if (!now) break;
    await game.aim([now.pos[0], now.pos[1] + 0.4, now.pos[2]]);
    if (now.far > 3.5) continue;
    await game.button('left');
    blows++;
    if (blows === 1) {
      await game.need('It winces', (id) => window.__play.got.some((m) => m.type === 'wince' && m.id === id), id, 4000);
      await game.picture('flinch');
      await sleep(900);
      const then = await look();
      ran = then?.far ?? 0;
      if (then) await game.aim([then.pos[0], then.pos[1] + 0.4, then.pos[2]]);
      await game.picture('running away');
    } else await sleep(500);
  }
  await game.picture('puff');
  await game.expect('It ran off after the first blow', ran > 3, `${ran.toFixed(1)} blocks`);
  await game.need('It is gone, with a puff', (id) => window.__play.got.some((m) => m.type === 'entity_remove' && m.died && m.ids.includes(id)), id);

  await game.say('Picking up the steak');
  const lying = await game.page.evaluate(`(${meats})().map((e) => [...e.pos])`);
  if (lying.length) {
    await game.aim([lying[0][0], lying[0][1] + 0.2, lying[0][2]]);
    await game.picture('steak on the ground');
    await game.walkTo([lying[0][0], lying[0][2]], { near: 0.3 });
  }
  await game.need('Raw butter steak is in the bag', () => [...document.querySelectorAll('#hotbar .slot')].some((s) => (s.getAttribute('aria-label') ?? '').includes('Raw butter steak')));

  await game.say('Putting a furnace down');
  // Somewhere with room, back by the start.
  await game.walkTo([SPAWN[0], SPAWN[2]], { near: 1 });
  const stand = (await game.state()).eye.map(Math.floor);
  const ground = [stand[0], Y - 1, stand[2] - 2];
  await take(game, 'Furnace');
  const stove = await putOn(game, ground, 'The furnace stands on the ground');
  await game.aim([stove[0] + 0.5, stove[1] + 0.5, stove[2] + 0.9]);
  await game.button('right');
  await game.need('The furnace is open', () => document.querySelector('#panel h2, .box.furnace h2')?.textContent === 'Furnace');
  const slot = (title) => game.page.locator(`.box.furnace [data-area="bag"] button[aria-label^="${title}"]`);
  await slot('Coal').click({ modifiers: ['Shift'] });
  await slot('Raw butter steak').click({ modifiers: ['Shift'] });
  await game.picture('cooking');
  await game.say('Waiting for it to cook');
  const ready = game.page.locator('.box.furnace [aria-label="Ready"] button[aria-label^="Cooked butter steak"]');
  await ready.waitFor({ timeout: 40000 });
  await sleep(500);
  await ready.click({ modifiers: ['Shift'] });
  await sleep(500);
  await game.picture('meat in the bag');
  await game.press('Tab');
  await game.page.waitForSelector('.box.furnace', { state: 'hidden' });

  await game.say('Eating it');
  await take(game, 'Cooked butter steak');
  const { eye } = await game.state();
  await game.aim([eye[0] + 3, eye[1] + 3, eye[2]]);
  const before = await game.page.evaluate(() => window.speechcraft.game.me.vitals.hunger);
  await game.button('right');
  // By whole points, which is when the server tells: between them the tummy empties a little unseen, so the number
  // from before can be up to a point too high for a sum with the fraction.
  await game.need('Cooked meat filled the tummy', (before) => Math.ceil(window.speechcraft.game.me.vitals.hunger) >= Math.ceil(before) + 10, before)
    .catch(async (err) => {
      // What there was to see, for a run on the build server.
      console.log('  ', JSON.stringify(await game.page.evaluate((before) => {
        const g = window.speechcraft.game;
        return { before, now: g.me.vitals.hunger, inHand: document.querySelectorAll('#hotbar .slot')[g.selectedSlot]?.ariaLabel, mouse: !!document.pointerLockElement, panel: g.panelOpen, menu: g.menuOpen, hint: document.getElementById('hint').textContent };
      }, before)));
      throw err;
    });
  await game.picture('eaten');
  return [{ name: 'Hunting: a butterbun, cooked and eaten', ...(await game.finish()) }];
}
