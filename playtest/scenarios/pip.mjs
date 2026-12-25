// Talking to Pip, with the offline rules only: build, "it", undo, a preview said no and yes to, and a thing not to be done.
import { sleep, startGame } from '../lib/game.mjs';
import { SPAWN, lawn } from '../lib/world.mjs';

export const about = 'Types to Pip: build a house, make it bigger, undo, "no" and "yes" to a preview, and things that can not be done.';

const [X, Y, Z] = SPAWN.map(Math.floor);

/** How many blocks stand on the lawn, once no more are appearing. */
async function built(game) {
  const tally = () => game.page.evaluate(([X, Y, Z]) => {
    let n = 0;
    for (let x = X - 14; x <= X + 14; x++) for (let z = Z - 26; z <= Z; z++) for (let y = Y; y < Y + 20; y++) if (window.speechcraft.world.getBlock(x, y, z)) n++;
    return n;
  }, [X, Y, Z]);
  let last = -1;
  for (let i = 0; i < 20; i++) {
    const now = await tally();
    if (now === last) return now;
    last = now;
    await sleep(400);
  }
  return last;
}
const said = (answer) => `"${answer.reply}"`;

export async function run() {
  const game = await startGame({ name: 'pip', world: { time: 0.4, blocks: lawn(14, 26) } });
  await game.say('Talking to Pip');
  await game.enter();
  const spot = [X + 0.5, Y, Z - 10.5];
  await game.aim(spot);
  const bare = await built(game);

  const nothing = await game.ask('undo');
  await game.expect('Undo with nothing to undo is turned down', !nothing.results.some((r) => r.ok) && /nothing|undo/i.test(nothing.reply), said(nothing));

  const house = await game.ask('build me a house here');
  const first = await built(game);
  await game.expect('Pip built a house', house.results.some((r) => r.ok) && first > bare + 40, `${first - bare} blocks, ${said(house)}`);
  await game.picture('house');

  const bigger = await game.ask('make it bigger');
  const second = await built(game);
  await game.expect('"It" meant the house', bigger.results.some((r) => r.ok) && second > first, `${second - bare} blocks, ${said(bigger)}`);
  await game.picture('bigger');

  await game.ask('undo');
  await game.expect('Undo put the smaller house back', await built(game) === first);
  await game.ask('undo');
  await game.expect('Undo again took the house away', await built(game) === bare);

  await game.say('Menu: ask before big builds');
  await game.openMenu();
  const ask = game.page.locator('#menu label', { hasText: 'Ask before big builds' }).locator('input');
  await game.unfold(ask);
  await ask.check();
  await game.closeMenu();
  await game.aim(spot);

  const offer = await game.ask('build me a tower here');
  await game.need('A preview asks first', () => document.getElementById('preview')?.offsetParent);
  await game.expect('Nothing is built yet', await built(game) === bare, said(offer));
  await game.picture('preview');
  const no = await game.ask('no');
  await game.need('The preview went away', () => !document.getElementById('preview')?.offsetParent);
  await game.expect('"No" builds nothing', await built(game) === bare, said(no));

  await game.ask('build me a tower here');
  await game.need('A preview asks again', () => document.getElementById('preview')?.offsetParent);
  await game.say('Pressing Y');
  await game.press('KeyY');
  await game.need('"Yes" builds it', ([X, Y, Z]) => !document.getElementById('preview')?.offsetParent && [...Array(21).keys()].some((i) => window.speechcraft.world.getBlock(X - 10 + i, Y + 4, Z - 11)), [X, Y, Z], 10000);
  const tower = await built(game);
  await game.expect('The tower stands', tower > bare + 20, `${tower - bare} blocks`);
  await game.picture('tower');

  const moon = await game.ask('make me a cup of tea');
  await game.expect('What can not be done changes nothing', !moon.results.some((r) => r.ok) && await built(game) === tower, said(moon));
  await game.picture('cannot');
  return [{ name: 'Talking to Pip', ...(await game.finish()) }];
}
