// Talking to Pip, with the offline rules only: build, "it", undo, a preview said no and yes to, and a thing not to be done.
import { sleep, startGame } from '../lib/game.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

export const about = 'Types to Pip: build a house, make it bigger, undo, "no" and "yes" to a preview, and things that can not be done.';

const [X, Y, Z] = SPAWN.map(Math.floor);

/** How many blocks round where Pip builds differ from how it was at the first look, once no more are changing. */
async function changed(game) {
  const tally = () => game.page.evaluate(([X, Y, Z]) => {
    const now = [];
    for (let x = X - 32; x <= X + 32; x++) for (let z = Z - 56; z <= Z + 4; z++) for (let y = Y - 3; y < Y + 20; y++) now.push(window.speechcraft.world.getBlock(x, y, z));
    window.__first ??= now;
    return now.filter((b, i) => b !== window.__first[i]).length;
  }, [X, Y, Z]);
  // A big build appears part by part after Pip has answered: wait until no more of it has come for a while.
  // Two counts alike, as a page that is busy may not have heard of the next part yet.
  for (let before = -1; ;) {
    await sleep(900);
    await game.waitFor(() => performance.now() - window.__play.edited > 1500);
    const now = await tally();
    if (now === before) return now;
    before = now;
  }
}
const said = (answer) => `"${answer.reply}"`;

export async function run() {
  const game = await startGame({ name: 'pip', world: { time: 0.4, blocks: lawn(14, 26) } });
  await game.say('Talking to Pip');
  await game.enter();
  const spot = [X + 0.5, Y, Z - 10.5];
  await game.aim(spot);
  await changed(game);

  const nothing = await game.ask('undo');
  await game.expect('Undo with nothing to undo is turned down', !nothing.results.some((r) => r.ok) && /nothing|undo/i.test(nothing.reply), said(nothing));

  const house = await game.ask('build me a house here');
  const first = await changed(game);
  await game.expect('Pip built a house', house.results.some((r) => r.ok) && first > 40, `${first} blocks, ${said(house)}`);
  await game.picture('house');

  const bigger = await game.ask('make it bigger');
  const second = await changed(game);
  await game.expect('"It" meant the house', bigger.results.some((r) => r.ok) && second > first, `${second} blocks, ${said(bigger)}`);
  await game.picture('bigger');

  await game.ask('undo');
  const back = await changed(game);
  await game.expect('Undo put the smaller house back', back === first, `${back} blocks, ${first} before`);
  await game.ask('undo');
  const none = await changed(game);
  await game.expect('Undo again took the house away', none === 0, `${none} blocks`);

  await game.say('Menu: ask before big builds');
  await game.openMenu();
  const ask = game.page.locator('#menu label', { hasText: 'Ask before big builds' }).locator('input');
  await game.unfold(ask);
  await ask.check();
  await game.closeMenu();
  await game.aim(spot);

  const offer = await game.ask('make a camp here');
  await game.need('A preview asks first', () => document.getElementById('preview')?.checkVisibility());
  await game.expect('Nothing is built yet', await changed(game) === 0, said(offer));
  await game.picture('preview');
  const no = await game.ask('no');
  await game.need('The preview went away', () => !document.getElementById('preview')?.checkVisibility());
  await game.expect('"No" builds nothing', await changed(game) === 0, said(no));

  await game.ask('make a camp here');
  await game.need('A preview asks again', () => document.getElementById('preview')?.checkVisibility());
  await game.say('Pressing Y');
  const from = await game.heard();
  await game.press('KeyY');
  const yes = await game.need('Pip answers the yes', (from) => window.__play.got.slice(from).find((m) => m.type === 'agent_event' && m.stage === 'result'), from, 10000);
  await game.need('"Yes" sends the preview away', () => !document.getElementById('preview')?.checkVisibility(), null, 10000);
  const camp = await changed(game);
  await game.expect('The camp stands', camp > 40, `${camp} blocks, ${said(yes)}`);
  await game.picture('camp');

  const moon = await game.ask('make me a cup of tea');
  await game.expect('What can not be done changes nothing', !moon.results.some((r) => r.ok) && await changed(game) === camp, said(moon));
  await game.picture('cannot');
  return [{ name: 'Talking to Pip', ...(await game.finish()) }];
}
