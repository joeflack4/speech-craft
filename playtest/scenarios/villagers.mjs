// Villagers: a village is flown to, they are about, one is used and answers with a voice and words, and at night they
// are at home.
import { sleep, startGame } from '../lib/game.mjs';
import { creatureNear } from '../lib/play.mjs';

export const about = 'Flies to a village, speaks with a villager, and finds them at their doors at night.';

/** The nearest village to the start in the scenarios' land (seed 1337): its middle and ground. */
const VILLAGE = [-46, 34, 133];
const [VX, VY, VZ] = VILLAGE;

const folk = () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'villager');

/** Up, over to the south of the village, and down again. */
async function goThere(game, back = 14) {
  await game.press('KeyF');
  await game.hold('Space', 2200);
  await game.walkTo([VX + 0.5, VZ + back], { near: 2, timeout: 90000 });
  await game.press('KeyF');
  await game.waitFor(() => window.speechcraft.player.onGround);
}

/**
 * The villager with the shortest way there on foot, round the houses, the well and the gardens, and where to walk
 * next: { id, far, there, to }, or null if there is no way to any. `skip` is the id of one to leave out.
 */
const wayToOne = (game, skip) => game.page.evaluate(([skip, middle]) => {
  const { player: { pos }, world, game: g } = window.speechcraft;
  const y = Math.floor(pos[1] + 0.2);
  // Room to stand and ground below. The well in the middle is no way through.
  const open = (x, y, z) => { const b = world.getBlock(x, y, z); return !b || b === 20 || (b >= 82 && b <= 99) || (b >= 210 && b <= 215); }; // Flowers and crops.
  const free = (x, z) => open(x, y, z) && open(x, y + 1, z) && !!world.getBlock(x, y - 1, z) && Math.hypot(x - middle[0], z - middle[1]) > 3;
  const folk = [...g.entities.values()].filter((e) => e.kind === 'villager' && e.id !== skip && Math.abs(e.pos[1] - pos[1]) < 1.5);
  // Among crops the click would hit a plant: they are spoken to from bare ground, with nothing in between.
  const bare = (x, z, e) => [0, 0.25, 0.5, 0.75, 1].every((t) => [0, 1].every((up) => !world.getBlock(Math.floor(x + (e.pos[0] - x) * t), y + up, Math.floor(z + (e.pos[2] - z) * t))));
  // Ring by ring over the free cells, until one is right beside somebody.
  const start = [Math.floor(pos[0]), Math.floor(pos[2])];
  const from = new Map([[start.join(), null]]);
  const queue = [start];
  let end, one;
  for (let i = 0; i < queue.length && i < 6000; i++) {
    const [x, z] = queue[i];
    one = folk.find((e) => Math.hypot(e.pos[0] - x - 0.5, e.pos[2] - z - 0.5) < 2 && bare(x + 0.5, z + 0.5, e));
    if (one) { end = queue[i]; break; }
    for (const next of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      if (from.has(next.join()) || !free(...next)) continue;
      from.set(next.join(), queue[i]);
      queue.push(next);
    }
  }
  if (!one) return null;
  const way = [];
  for (let at = end; at; at = from.get(at.join())) way.unshift(at);
  // As far along it as can be walked straight, with room for a player's shoulders.
  const straight = ([x, z]) => {
    const [dx, dz] = [x + 0.5 - pos[0], z + 0.5 - pos[2]];
    const d = Math.hypot(dx, dz) || 1;
    for (let t = 0; t < d; t += 0.2) for (const side of [-0.4, 0.4]) if (!free(Math.floor(pos[0] + (dx * t - dz * side) / d), Math.floor(pos[2] + (dz * t + dx * side) / d))) return false;
    return true;
  };
  let i = way.length - 1;
  while (i > 1 && !straight(way[i])) i--;
  const to = way[Math.max(i, 0)];
  return { id: one.id, far: Math.hypot(one.pos[0] - pos[0], one.pos[2] - pos[2]), there: way.length < 3 && bare(pos[0], pos[2], one), to: [to[0] + 0.5, to[1] + 0.5] };
}, [skip, [VX, VZ]]);

/** Walks up to one, looks at it, and says which it was. They stroll about, so the way is looked for anew at each turn. */
async function goUpTo(game, skip) {
  const until = Date.now() + 90000;
  for (let i = 0, none = 0; Date.now() < until;) {
    const way = await wayToOne(game, skip);
    // Down in a tree, on a roof, in the well or behind a fence: off again, to another part of the street.
    const lost = Math.abs((await game.state()).pos[1] - VY - 1) > 0.9;
    if (lost || (!way && ++none > 6)) { none = 0; await goThere(game, [10, 7, 13][i++ % 3]); continue; }
    if (!way) { await sleep(500); continue; }
    if (!way.there || way.far > 2.6) { await game.walkTo(way.to, { near: 0.5, timeout: 4000 }); continue; }
    const [x, y, z] = await game.page.evaluate((id) => [...window.speechcraft.game.entities.get(id).pos], way.id);
    await game.aim([x, y + 1, z]);
    return way.id;
  }
  throw new Error('No villager was reached in 90 s.');
}

export async function run() {
  const day = await startGame({ name: 'villagers', world: { time: 0.4, settings: { mode: 'creative', peaceful: true } } });
  await day.say('Villagers');
  await day.enter();
  await day.say('Flying to a village');
  await goThere(day);
  await day.need('Villagers are there', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'villager').length >= 3, null, 30000);
  await day.aim([VX + 0.5, VY + 2, VZ]);
  await sleep(1500);
  await day.picture('village by day');

  await day.say('Walking up to one, and using it');
  const first = await creatureNear(day, ['villager']);
  const me = (await day.state()).pos;
  const d = Math.hypot(first.pos[0] - me[0], first.pos[2] - me[2]);
  let met = await goUpTo(day);
  await day.picture('a villager');
  // They stroll about, so the first try may miss.
  for (let i = 0; i < 4 && !(await day.page.evaluate(() => window.__play.got.some((m) => m.name === 'villagers:say'))); i++) {
    if (i) met = await goUpTo(day);
    await day.button('right');
    await sleep(700);
  }
  await day.need('It answered', () => window.__play.got.some((m) => m.name === 'villagers:say'), null, 8000);
  await day.expect('With its voice', await day.page.evaluate(() => window.sounds.asked.some((s) => s.name.startsWith('villager_voice_'))), `${d.toFixed(0)} blocks away at first`);
  await sleep(500);
  const after = await creatureNear(day, ['villager']);
  await day.aim([after.pos[0], after.pos[1] + 1.6, after.pos[2]]);
  await day.picture('speaking');

  await day.say('Another one');
  await goUpTo(day, met);
  await day.picture('another villager');
  const results = [{ name: 'Villagers by day', ...(await day.finish()) }];

  const night = await startGame({ name: 'villagers-night', world: { time: 0.99, settings: { mode: 'creative', peaceful: true } } });
  await night.say('Night');
  await night.enter();
  await goThere(night, 3);
  await night.need('Villagers are there at night', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'villager').length >= 3, null, 30000);
  // Those who were out walk home first.
  const spots = () => night.page.evaluate(() => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'villager').map((e) => [...e.pos]));
  for (let i = 0, last = await spots(); i < 20; i++) {
    await sleep(2000);
    const now = await spots();
    if (now.length === last.length && now.every((p, j) => Math.hypot(p[0] - last[j][0], p[2] - last[j][2]) < 0.1)) break;
    last = now;
  }
  const at = await night.page.evaluate(folk);
  await night.aim([VX - 9, VY + 2, VZ - 4]);
  await night.picture('a house by night');
  await night.aim([VX + 9, VY + 2, VZ - 4]);
  await night.picture('another by night');
  await sleep(3000);
  const later = await night.page.evaluate(folk);
  const moved = Math.max(...later.map((e) => Math.hypot(e.pos[0] - at.find((a) => a.id === e.id).pos[0], e.pos[2] - at.find((a) => a.id === e.id).pos[2])));
  await night.expect('They stand still at home', moved < 0.5, `${moved.toFixed(1)} blocks`);
  results.push({ name: 'Villagers by night', ...(await night.finish()) });
  return results;
}
