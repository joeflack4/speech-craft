// A longer stretch of play: walk, jump, break, place, fly, open and close the bag, the menu and the chat box.
// After each step the camera must still turn every way. That is how a "sometimes" bug is hunted: by checking the
// same thing after everything a player does.
import { run as how, sleep, startGame } from '../lib/game.mjs';
import { bounds, places } from '../lib/places.mjs';

export const about = 'Plays for a while (walk, jump, break, place, fly, bag, menu, chat) and checks the camera after each step.';

export async function run({ only }) {
  const { oldCapture, real } = how;
  // Window places are of a real screen; a quiet run has none.
  const place = real ? places()[only?.[0] ?? 'inside'] : { label: 'Quiet run' };
  const name = real ? `session-${only?.[0] ?? 'inside'}-${oldCapture ? 'old' : 'new'}` : 'session';
  const game = await startGame({ name, window: real ? bounds(place) : undefined, fullscreen: !!place.fullscreen, world: { time: 0.4 } });
  await game.say(`Play session\n${place.label}`);
  await game.enter();
  await game.checkLook('At the start');

  await game.say('Walking, turning and jumping');
  await game.hold('KeyW', 1500);
  await game.look(400, 0);
  await game.hold('KeyA', 700);
  await game.press('Space');
  await game.hold('KeyW', 900);
  await game.hold('KeyD', 600);
  const walked = await game.state();
  await game.checkLook('After walking and jumping');

  // Survival worlds have other rules: a block takes a while to dig, the bag starts empty, and there is no flying.
  const survival = (await game.mode()) === 'survival';

  await game.say(survival ? 'Digging blocks under the crosshair (survival: hold the button)' : 'Breaking blocks under the crosshair');
  await game.look(0, 330);
  const before = await game.acted();
  for (let i = 0; i < (survival ? 2 : 4); i++) { await game.button('left', survival ? 3500 : 60); await game.look(i % 2 ? 60 : -60, 0); }
  const broken = (await game.acted()) - before;
  await game.expect(survival ? 'Digging reached the server' : 'Breaking blocks changed the world', broken >= (survival ? 1 : 2), `${broken} messages`);
  await game.checkLook('After breaking blocks');

  await game.say('Placing blocks');
  await game.look(0, 330);
  const beforePlace = await game.acted();
  await game.press(survival ? 'Digit1' : 'Digit2');
  for (let i = 0; i < 4; i++) { await game.button('right'); await game.look(i % 2 ? 80 : -80, -20); }
  const placed = (await game.acted()) - beforePlace;
  // In survival there may be nothing in the bag to place, so that is only noted.
  if (survival) await game.say(`Placing in survival: ${placed} messages`);
  else await game.expect('Placing blocks changed the world', placed >= 1, `${placed} blocks`);
  await game.checkLook('After placing blocks');

  await game.say('Opening the blocks panel, moving the cursor into a corner, closing it');
  const view = await game.state();
  await game.press('Tab');
  await sleep(400);
  await game.input.move(500, 300);
  await game.press('Tab');
  await sleep(500);
  const back = await game.state();
  const jump = Math.hypot(back.yaw - view.yaw, back.pitch - view.pitch);
  await game.input.move(4, 0); // the first movement after the mouse is captured again
  await sleep(150);
  const moved = await game.state();
  const kick = Math.hypot(moved.yaw - view.yaw, moved.pitch - view.pitch);
  await game.expect('The view stays put when the panel closes', jump < 0.05 && kick < 0.1, `turned ${(kick * 57.3).toFixed(0)} degrees`);
  await game.checkLook('After the blocks panel');

  await game.say('Opening the blocks panel and closing it with Esc');
  await game.press('Tab');
  await sleep(400);
  await game.esc();
  await sleep(900);
  const afterEsc = await game.page.evaluate(() => ({ menu: !document.getElementById('menu').hidden, captured: !!document.pointerLockElement }));
  await game.expect('Esc closes the panel without opening the menu', !afterEsc.menu && afterEsc.captured, afterEsc.menu ? 'the menu opened' : afterEsc.captured ? '' : 'mouse not captured');
  if (afterEsc.menu) { await game.press('KeyP'); await sleep(400); }

  await game.say('Esc opens the menu, Esc closes it');
  await game.esc();
  await sleep(700);
  await game.input.move(-400, 250);
  await game.esc();
  await sleep(1500);
  const afterMenu = await game.page.evaluate(() => ({ menu: !document.getElementById('menu').hidden, captured: !!document.pointerLockElement }));
  await game.expect('Esc closes the menu and it stays closed', !afterMenu.menu && afterMenu.captured, afterMenu.menu ? 'the menu opened again' : afterMenu.captured ? '' : 'mouse not captured');
  if (afterMenu.menu) { await game.press('KeyP'); await sleep(400); }
  await game.checkLook('After the menu');

  await game.say('Typing in the chat box');
  await game.press('KeyT');
  await sleep(300);
  await game.page.keyboard.type('/say hello from the play test');
  await game.press('Enter');
  await sleep(600);
  if (!(await game.state()).captured) { await game.button('left'); await sleep(400); }
  await game.checkLook('After chatting');

  if (survival) {
    await game.say('Walking on and jumping (no flying in survival)');
    await game.hold('KeyW', 1200);
    await game.press('Space');
    await game.hold('KeyD', 600);
    await game.checkLook('After more walking');
  } else {
    await game.say('Flying up and looking around');
    await game.press('KeyF');
    await game.hold('Space', 1200);
    await game.hold('KeyW', 800);
    const up = await game.state();
    await game.expect('Flying lifted the player', up.pos[1] > walked.pos[1] + 2, `${(up.pos[1] - walked.pos[1]).toFixed(1)} blocks up`);
    await game.checkLook('While flying');
  }

  return [{ name: real ? `Play session, ${place.label.toLowerCase()}` : 'Play session', ...(await game.finish()) }];
}
