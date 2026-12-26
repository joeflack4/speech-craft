// The menus: a new world, the pause menu with Esc, the parents' part, and deleting a world and bringing it back.
import { sleep, startGame } from '../lib/game.mjs';

export const about = 'Makes a world, uses the menu and the parents\' switches, then deletes the world and brings it back.';

const worlds = (game) => game.page.locator('#worlds button b').allTextContents();

/** Answers the sum that keeps small children out, and presses its button. */
async function grownUp(game, scope, button) {
  const form = game.page.locator(`${scope} form.sum`, { hasText: button });
  const [a, b] = (await form.locator('label span').textContent()).match(/\d+/g).map(Number);
  await form.locator('input').pressSequentially(String(a * b));
  await form.getByRole('button', { name: button, exact: true }).click();
}

export async function run() {
  const game = await startGame({ name: 'menu', world: { time: 0.4 } });
  const { page } = game;
  await game.say('A new world');
  await page.click('#newworld');
  await page.fill('#newname', 'Practice');
  await page.click('#newcreate');
  await game.need('The new world is listed and picked', () => document.querySelector('#worlds button.on b')?.textContent === 'Practice');
  await game.picture('new world');
  await game.enter();

  await game.say('Esc opens the menu, Esc closes it');
  await game.esc();
  await game.need('Esc opened the menu', () => !document.getElementById('menu').hidden);
  await game.picture('menu');
  await game.esc();
  await game.need('Esc closed the menu and the mouse is back', () => document.getElementById('menu').hidden && !!document.pointerLockElement);
  await sleep(800);
  await game.expect('The menu stayed closed', await page.isHidden('#menu'));

  await game.say('The FPS meter, off until switched on');
  const meter = () => page.evaluate(() => { const box = document.getElementById('fps'); return box.hidden ? 'off' : box.textContent; });
  await game.expect('No FPS meter to begin with', (await meter()) === 'off');
  await game.openMenu();
  const fpsBox = page.locator('#menu label', { hasText: 'Show frames per second' }).locator('input');
  await game.unfold(fpsBox);
  await fpsBox.check();
  await game.closeMenu();
  await game.need('The FPS meter counts', () => /^[1-9]\d* FPS$/.test(document.getElementById('fps').textContent));
  await game.picture('fps meter');
  await game.openMenu();
  await game.unfold(fpsBox);
  await fpsBox.uncheck();
  await game.closeMenu();
  await game.expect('And goes again', (await meter()) === 'off');

  await game.say('For parents: switching chat between players off');
  await game.openMenu();
  const open = page.locator('#menu fieldset, #menu details', { hasText: 'For parents' }).locator('button', { hasText: /^Open$/ });
  await game.unfold(open.first());
  await open.first().click();
  await page.waitForSelector('#forparents:not([hidden])');
  await game.picture('locked');
  await grownUp(game, '#forparents', 'Show the switches');
  await page.locator('#switch-chat').uncheck();
  await game.picture('switches');
  await page.locator('#forparents').getByRole('button', { name: 'Done', exact: true }).click();
  await page.waitForSelector('#forparents', { state: 'hidden' });
  if (await page.isVisible('#menu')) await game.closeMenu();
  else if (!(await game.state()).captured) await game.button('left');
  const from = await game.heard();
  await game.type('/say can anybody hear me');
  const told = await game.need('The game says that chat is off', (from) => window.__play.got.slice(from).find((m) => m.type === 'chat' && m.role === 'system'), from, 8000);
  await game.expect('The words did not go out', !(await page.evaluate((from) => window.__play.got.slice(from).some((m) => m.type === 'chat' && m.role === 'user'), from)), `"${told.text}"`);
  await game.picture('chat off');

  await game.say('Home screen, then deleting the world');
  await game.openMenu();
  await page.click('#home');
  await page.waitForSelector('#worlds button');
  await game.say('Deleting "Practice"');
  await page.locator('#worldtools').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForSelector('#worlddialog:not([hidden])');
  await game.picture('delete');
  await grownUp(game, '#worlddialog', 'Delete this world');
  await game.need('The world has left the list', () => ![...document.querySelectorAll('#worlds button b')].some((b) => b.textContent === 'Practice'));

  await game.say('Bringing it back');
  await page.locator('#worldtools').getByRole('button', { name: 'Deleted worlds', exact: true }).click();
  await page.locator('#worlddialog .deletedworld', { hasText: 'Practice' }).getByRole('button', { name: 'Bring back', exact: true }).click();
  await game.need('The world is back in the list', () => [...document.querySelectorAll('#worlds button b')].some((b) => b.textContent === 'Practice'));
  await game.expect('Both worlds are there', (await worlds(game)).length === 2, (await worlds(game)).join(', '));
  await game.picture('back');
  await page.locator('#worlds button', { hasText: 'Practice' }).click();
  await game.enter();
  await game.expect('The world that came back opens', !!(await game.state()).pos);
  return [{ name: 'Menus, parents and deleted worlds', ...(await game.finish()) }];
}
