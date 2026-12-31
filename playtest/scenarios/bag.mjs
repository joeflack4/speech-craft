// The bag and a chest worked with the mouse as in Minecraft, the item label, and the seed pictures.
import { sleep, startGame } from '../lib/game.mjs';
import { middle } from '../lib/play.mjs';
import { lawn } from '../lib/world.mjs';

export const about = 'Bag and chest: take, share, gather, swap, throw down, close with something in hand, and the item label.';
export const only = 'quiet';

const CHEST = [30, 37, -32];
const SEEDS = ['goldtuft_seeds', 'moonroot_seeds', 'twirlbean_seeds', 'puffgourd_seeds'];

export async function run() {
  const game = await startGame({
    name: 'bag',
    world: {
      time: 0.4, settings: { mode: 'survival', peaceful: true }, blocks: [...lawn(6, 8), [...CHEST, 53]],
      players: { Builder: { bag: [...SEEDS.map((id) => [id, 5]), ['dirt', 40], ['iron_pickaxe', 1], ['apple', 9], ['iron_helmet', 1], ['stick', 12], ['dirt', 10]], hunger: 12 } } },
  });
  const { page } = game;
  const slot = (area, index) => page.locator(`#panel [data-area="${area}"] [data-index="${index}"]`);
  const has = (area, index) => slot(area, index).getAttribute('aria-label');
  const until = (what, area, index, label) => game.need(what, ([a, i, l]) => document.querySelector(`#panel [data-area="${a}"] [data-index="${i}"]`)?.getAttribute('aria-label') === l, [area, index, label], 8000);
  // The window is drawn afresh as news comes, so a slot may be between two drawings.
  const box = async (area, index) => { for (;;) { const b = await slot(area, index).boundingBox(); if (b) return b; await sleep(50); } };
  const centre = async (area, index) => { const b = await box(area, index); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const hover = async (area, index) => page.mouse.move(...await centre(area, index));
  const click = async (area, index, button = 'left') => { await hover(area, index); await page.mouse.down({ button }); await page.mouse.up({ button }); await sleep(350); };
  const drag = async (list, button = 'left') => {
    await hover('bag', list[0]);
    await page.mouse.down({ button });
    for (const i of list.slice(1)) await hover('bag', i);
    await page.mouse.up({ button });
    await sleep(350);
  };
  /** Waits until the pointer carries something and a slot shows what is left there. */
  const carries = (what, label, index, left) => game.need(what, ([l, i, s]) => document.querySelector('#carried:not([hidden])')?.getAttribute('aria-label') === l
    && document.querySelector(`#panel [data-area="bag"] [data-index="${i}"]`)?.getAttribute('aria-label') === s, [label, index, left], 8000);

  await game.say('The bag');
  await game.enter();
  await game.press('KeyE');
  await page.waitForSelector('#bag');
  await game.picture('bag open');

  await game.say('The label comes at once');
  await hover('bag', 5);
  const wait = await page.evaluate(() => new Promise((done) => {
    const from = performance.now();
    const look = () => (document.querySelector('#itemlabel:not([hidden])') ? done(performance.now() - from) : requestAnimationFrame(look));
    look();
  }));
  await game.expect('The label is there within 50 ms', wait < 50, `${Math.round(wait)} ms`);
  await game.picture('label pickaxe');
  await hover('bag', 6);
  await game.picture('label apple');
  await page.locator('#bag [data-recipe]').first().hover();
  await game.picture('label recipe');

  await game.say('Take, share, gather');
  await click('bag', 4);
  await carries('The whole stack follows the pointer', 'Carrying Dirt', 4, 'Empty');
  await drag([18, 19, 20, 21]);
  await until('A left drag shares it evenly', 'bag', 21, 'Dirt, 10');
  await click('bag', 18, 'right');
  await carries('A right click takes half', 'Carrying Dirt', 18, 'Dirt, 5');
  await drag([27, 28, 29], 'right');
  await until('A right drag puts one in each', 'bag', 29, 'Dirt');
  await game.picture('carrying');
  await click('bag', 22);
  await hover('bag', 19);
  // Sent together: waiting for each answer on a busy computer makes it two slow clicks, which is not a double one.
  await Promise.all([page.mouse.down(), page.mouse.up(), page.mouse.down(), page.mouse.up()]);
  await until('A double click gathers them all', 'bag', 21, 'Empty');
  await click('bag', 4);

  await game.say('Number keys, Q and Shift');
  await hover('bag', 4);
  await game.press('Digit7');
  await until('A number key swaps with the hotbar', 'bag', 4, 'Apple, 9');
  await game.press('KeyQ');
  await until('Q drops one', 'bag', 4, 'Apple, 8');
  await slot('bag', 7).click({ modifiers: ['Shift'] });
  await game.need('Shift click puts the helmet on', () => /helmet/i.test(document.querySelector('#panel [data-area="armor"] [data-index="0"]')?.getAttribute('aria-label') ?? ''));
  await game.press('KeyE');
  await page.waitForSelector('#panel', { state: 'hidden' });
  await game.expect('E closes the bag', true);

  await game.say('The chest');
  await game.aim(middle(CHEST));
  await game.button('right');
  await page.waitForSelector('#panel .box.chest');
  for (const i of [0, 1, 2, 3]) await slot('bag', i).click({ modifiers: ['Shift'] });
  await until('Shift click sends across', 'box', 3, 'Puffgourd seeds, 5');
  await hover('box', 2);
  await game.picture('chest with seeds');
  // The seeds, large, beside their size in a slot.
  await page.evaluate(() => {
    const sheet = document.createElement('div');
    sheet.id = 'sheet';
    sheet.style.cssText = 'position:fixed;left:40px;top:420px;z-index:99;display:flex;gap:28px;padding:24px;background:#26304f;align-items:end';
    for (let i = 0; i < 4; i++) {
      for (const size of [160, 36]) {
        const copy = document.createElement('canvas');
        copy.width = copy.height = 16;
        copy.getContext('2d').drawImage(document.querySelector(`#panel [data-area="box"] [data-index="${i}"] canvas`), 0, 0);
        copy.style.cssText = `width:${size}px;height:${size}px;image-rendering:pixelated`;
        sheet.append(copy);
      }
    }
    document.body.append(sheet);
  });
  await game.picture('seeds large');
  await page.evaluate(() => document.querySelector('#sheet').remove());
  await click('bag', 5);
  await page.mouse.move(20, 300);
  await page.mouse.down(); await page.mouse.up();
  await game.need('A click outside throws it down', () => document.querySelector('#carried').hidden && window.speechcraft.game.entities.size > 0);
  await click('bag', 6);
  await game.esc();
  await page.waitForSelector('#panel', { state: 'hidden' });
  await game.need('Esc closes, and what was in hand is back', () => [...document.querySelectorAll('#hotbar .slot')].some((s) => s.ariaLabel?.startsWith('Dirt')));

  await game.say('Closing just as something changes');
  // The mouse comes back a moment after Esc, and a click before then only asks for it.
  await game.waitFor(() => !!document.pointerLockElement);
  await game.aim(middle(CHEST));
  await game.button('right');
  await page.waitForSelector('#panel .box.chest');
  await hover('box', 1);
  // All sent together: the server's news of the click is still on its way when Esc closes the window.
  await Promise.all([page.mouse.down(), page.mouse.up(), page.keyboard.press('Escape')]);
  await sleep(1500);
  const after = await page.evaluate(() => ({ shut: document.getElementById('panel').hidden, captured: !!document.pointerLockElement }));
  await game.expect('The window stays closed, and the mouse is back', after.shut && after.captured, after.shut ? (after.captured ? '' : 'mouse not captured') : 'the window came back');
  await game.picture('closed while changing');

  await game.say('A small window');
  await page.setViewportSize({ width: 820, height: 560 });
  await game.waitFor(() => !!document.pointerLockElement);
  await game.aim(middle(CHEST));
  await game.button('right');
  await page.waitForSelector('#panel .box.chest');
  await hover('box', 1);
  await game.picture('small chest');
  await game.press('KeyE');
  await page.waitForSelector('#panel', { state: 'hidden' });
  await game.press('KeyE');
  await page.waitForSelector('#bag');
  await hover('bag', 5);
  await game.picture('small bag');
  await hover('bag', 8);
  await game.picture('small bag label');

  await game.press('KeyE');
  await page.waitForSelector('#panel', { state: 'hidden' });
  return [{ name: 'Bag and chest controls', ...(await game.finish()) }];
}
