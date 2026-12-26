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

/** Follows one until close, then looks at it. */
async function walkUp(game, id) {
  const where = () => game.page.evaluate((id) => window.speechcraft.game.entities.get(id).pos, id);
  for (let i = 0; i < 3; i++) {
    const at = await where();
    await game.walkTo([at[0], at[2]], { near: 2.6, timeout: 15000 });
  }
  await sleep(600);
  const at = await where();
  await game.aim([at[0], at[1] + 1, at[2]]);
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
  await walkUp(day, first.id);
  await day.picture('a villager');
  // They stroll about, so the first try may miss.
  for (let i = 0; i < 4 && !(await day.page.evaluate(() => window.__play.got.some((m) => m.name === 'villagers:say'))); i++) {
    if (i) await walkUp(day, first.id);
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
  const here = (await day.state()).pos;
  const others = (await day.page.evaluate(() => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'villager')));
  const second = others.sort((a, b) => Math.hypot(a.pos[0] - here[0], a.pos[2] - here[2]) - Math.hypot(b.pos[0] - here[0], b.pos[2] - here[2]))[1];
  await walkUp(day, second.id);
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
