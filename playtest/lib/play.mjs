// Small things a player does that several scenarios need.
import { sleep } from './game.mjs';

export const AIR = 0;
export const blockAt = (game, cell) => game.page.evaluate(([x, y, z]) => window.speechcraft.world.getBlock(x, y, z), cell);
export const middle = ([x, y, z]) => [x + 0.5, y + 0.5, z + 0.5];
/** A little under the top of a block, so that the crosshair is on its upper face. */
export const top = ([x, y, z]) => [x + 0.5, y + 0.98, z + 0.5];

/**
 * A block of flat, clear ground `far` blocks or so away, with `more` as clear beyond it, for putting something down.
 * Looks all round, nearest first.
 */
export async function flatSpot(game, { far = 3, more = 0 } = {}) {
  const spot = await game.page.evaluate(([far, more]) => {
    const { world, player } = window.speechcraft;
    const [px, py, pz] = player.pos.map(Math.floor);
    const get = (x, y, z) => world.getBlock(x, y, z);
    const flat = (x, z) => get(x, py - 1, z) && !get(x, py, z) && !get(x, py + 1, z);
    for (let turn = 0; turn < 16; turn++) {
      const angle = player.yaw + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 8);
      const [dx, dz] = [-Math.sin(angle), -Math.cos(angle)];
      const cells = Array.from({ length: far + more }, (_, i) => [Math.floor(player.pos[0] + dx * (i + 1)), Math.floor(player.pos[2] + dz * (i + 1))]);
      if (cells.every(([x, z]) => flat(x, z))) return [...cells[far - 1].slice(0, 1), py - 1, cells[far - 1][1]];
    }
    return null;
  }, [far, more]);
  if (!spot) throw new Error('No flat ground round the player');
  return spot;
}

/** Puts down what is in hand on top of the ground block, and waits for it to stand there. */
export async function putOn(game, ground, what) {
  const cell = [ground[0], ground[1] + 1, ground[2]];
  await game.aim(top(ground));
  await game.button('right');
  await game.need(what, ([x, y, z]) => window.speechcraft.world.getBlock(x, y, z) !== 0, cell, 8000);
  return cell;
}

/** Picks the hotbar slot that holds the thing with this name. */
export async function take(game, name) {
  const slot = await game.waitFor((name) => {
    const at = [...document.querySelectorAll('#hotbar .slot')].findIndex((s) => s.ariaLabel === name || s.ariaLabel.startsWith(`${name},`));
    return at < 0 ? null : at + 1;
  }, name, 8000);
  await game.press(`Digit${slot}`);
  await sleep(120);
}

/** What the bag window or the hotbar says there is of something, by the name shown. */
export const hotbar = (game) => game.page.evaluate(() => [...document.querySelectorAll('#hotbar .slot')].map((s) => s.ariaLabel));

/**
 * Holds the left button on a block until it is gone. A busy server may find the dig too short and put the block back:
 * then, as a player would, digs it again.
 */
export async function dig(game, cell, at = middle(cell)) {
  for (let again = 0; again < 3; again++) {
    await game.aim(at);
    await game.page.mouse.down();
    try {
      await game.waitFor(([x, y, z]) => window.speechcraft.world.getBlock(x, y, z) === 0, cell, 20000);
    } finally {
      await game.page.mouse.up();
    }
    await sleep(600);
    if (!await blockAt(game, cell)) return;
    await game.say('The server put the block back: digging it again');
  }
  throw new Error('The block would not stay dug');
}

/** Clicks a recipe in the open bag or workbench. Shift makes as many as there is stuff for. */
export async function craft(game, id, all = false) {
  const button = game.page.locator(`#bag [data-recipe="${id}"]`);
  // A click scrolls there itself, and tries again if the book is drawn anew meanwhile.
  await button.click({ modifiers: all ? ['Shift'] : [] });
  await sleep(350);
}

/** The nearest hostile creature, or one of a kind, as the game shows it: { id, pos, hp } or null. */
export const creatureNear = (game, kinds) => game.page.evaluate((kinds) => {
  const { player, game: g } = window.speechcraft;
  const far = (e) => Math.hypot(e.pos[0] - player.pos[0], e.pos[2] - player.pos[2]);
  const [found] = [...g.entities.values()].filter((e) => kinds.includes(e.kind)).sort((a, b) => far(a) - far(b));
  return found ? { id: found.id, kind: found.kind, pos: [...found.pos], hp: found.hp, far: far(found) } : null;
}, kinds);

export const CREATURES = ['mossling', 'dustnip', 'grumblestone', 'glumcap'];
const HEIGHTS = { mossling: 1.1, dustnip: 0.6, grumblestone: 1.6, glumcap: 1.3 };

/**
 * Goes at the nearest creature and hits it until it is gone. Returns how many blows it took. `round`, if given, is
 * told where the creature is and its id, to go round what is in the way first. That way is not counted in `timeout`.
 */
export async function fight(game, { timeout = 30000, round } = {}) {
  const first = await creatureNear(game, CREATURES);
  if (!first) return 0;
  let until = Date.now() + timeout;
  let blows = 0;
  while (Date.now() < until) {
    const found = await game.page.evaluate((id) => {
      const { player, game: g } = window.speechcraft;
      const e = g.entities.get(id);
      return e && { pos: [...e.pos], kind: e.kind, far: Math.hypot(e.pos[0] - player.pos[0], e.pos[2] - player.pos[2]) };
    }, first.id);
    if (!found) return blows;
    const at = [found.pos[0], found.pos[1] + HEIGHTS[found.kind] / 2, found.pos[2]];
    const walking = Date.now();
    await round?.(found.pos, first.id);
    until += Date.now() - walking;
    if (found.far > 2.8) await game.walkTo([at[0], at[2]], { near: 2.5, timeout: 700 });
    await game.aim(at);
    if (found.far <= 3.5) {
      await game.button('left');
      blows++;
      // A swing needs a moment to be a full one.
      await sleep(450);
    } else await sleep(100);
  }
  throw new Error('The creature was still there');
}
