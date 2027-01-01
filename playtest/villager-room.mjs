// The villager test room (docs/villager-room.md), played quietly: it is entered, everybody in each set and style is
// walked up to and clicked, and pictures are taken. Not among the scenarios of `npm run playtest`: a developer's room.
//   npm run build && node playtest/villager-room.mjs [cats people]
//   VILLAGER_TTS_URL=http://127.0.0.1:<port>   with a speech service already running, its voices are fetched too
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, startGame } from './lib/game.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tts = process.env.VILLAGER_TTS_URL;
const sets = process.argv.slice(2).length ? process.argv.slice(2) : ['cats', 'people'];
const game = await startGame({
  name: 'villager-room',
  query: '/?villagers',
  env: { VILLAGER_ROOM: '1', AGENT: 'stub', VILLAGER_LINES: path.join(root, 'packages', 'server', 'villager-lines.json'), VILLAGER_PEOPLE: path.join(root, 'packages', 'client', 'villagers-dev'), ...(tts ? { VILLAGER_TTS_URL: tts } : {}) },
});
const cast = () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').map((e) => ({ id: e.id, who: e.state.who, style: e.state.style, pos: e.pos }));
const spoken = [];
game.page.on('response', (r) => { if (r.url().includes('/api/villager-room/speak')) spoken.push(r.status()); });

const panel = async () => { await game.press('KeyG'); await game.need('G opens the panel', () => !!document.querySelector('.villager-panel')); };
const pick = (name, value) => game.page.selectOption(`.villager-panel select[aria-label="${name}"]`, value);
const close = async () => { await game.page.click('.villager-panel button:has-text("Close")'); await sleep(400); };
const count = (n) => game.need(`${n} stand there`, (n) => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').length === n, n);

/** Walks to `stand` blocks in front of somebody, clicks, and hears them out. */
async function visit(one, front, what, mouth) {
  const [x, y, z] = one.pos;
  await game.walkTo([x + front[0] * 2.6, z + front[1] * 2.6], { near: 0.3 });
  await game.aim([x, y + 1, z]);
  const asked = spoken.length;
  // A line made before is answered at once, so the wait starts before the click.
  const answer = game.page.waitForResponse((r) => r.url().includes('/speak'), { timeout: 60000 }).catch(() => null);
  await game.button('left');
  const words = await answer;
  // With a voice to play, the mouth moves with it: the first shape of somebody's face opens.
  if (mouth && words?.status() === 200) {
    await game.need(`${what}: the mouth follows the voice`, () => {
      let open = 0;
      window.speechcraft.game.scene.traverse((o) => { open = Math.max(open, o.morphTargetInfluences?.[0] ?? 0); });
      return open > 0.15;
    });
  }
  await sleep(700);
  await game.expect(`${what}: clicked and answered`, spoken.length > asked, words ? `speech ${words.status()}` : '');
  await game.picture(what);
}

const typed = async (set) => {
  const before = await game.page.evaluate(() => document.getElementById('log').textContent.split('(written line)').length);
  await game.type('Hello, what are you up to today?');
  await game.need(`${set}: a typed question is answered`, (n) => document.getElementById('log').textContent.split('(written line)').length > n, before);
  await sleep(1000);
  await game.picture(`${set} after typing`);
};

let failed = false;
try {
  await game.page.waitForFunction(() => window.speechcraft?.player && window.speechcraft.stats().chunks > 0 && window.speechcraft.stats().pending === 0, null, { timeout: 60000 });
  await game.waitFor(() => window.speechcraft.player.onGround);
  await game.page.mouse.click(640, 360);
  await game.input.clicked();
  const start = (await game.state()).pos;

  if (sets.includes('cats')) {
    await game.need('Cat people are shown the first time', () => document.querySelector('.villager-corner')?.textContent.includes('Cat people') && [...window.speechcraft.game.entities.values()].some((e) => e.state.who === 'cat-man'));
    const all = await game.page.evaluate(cast);
    const styles = [...new Set(all.map((e) => e.style))];
    await count(styles.length * 4);
    await sleep(1500);
    await game.picture('cats from where you appear');
    for (const [side, x] of [['left', -9], ['right', 9]]) {
      await game.aim([start[0] + x, start[1] + 1.6, start[2] - 7]);
      await sleep(500);
      await game.picture(`cats turned ${side}`);
    }
    for (const style of styles) {
      await panel();
      await pick('Style', style);
      await close();
      await sleep(900);
      await game.picture(`cats stage ${style}`);
      const there = all.filter((e) => e.style === style);
      const [cx, cz] = [0, 2].map((i) => there.reduce((s, e) => s + e.pos[i], 0) / there.length - start[i]);
      const front = [-cx / Math.hypot(cx, cz), -cz / Math.hypot(cx, cz)];
      for (const one of there) await visit(one, front, `cats ${style} ${one.who}`, false);
    }
    await panel();
    await pick('Style', '');
    await close();
    await typed('cats');
    for (const time of ['evening', 'night', 'noon']) {
      await panel();
      await pick('Time of day', time);
      await close();
      await sleep(2500);
      await game.picture(`cats ${time}`);
    }
    await panel();
    await game.page.check('.villager-panel input[aria-label="Turntable"]');
    await game.picture('cats panel');
    await pick('Style', styles[styles.length >> 1]);
    await close();
    await sleep(1200);
    await game.picture('cats turntable');
    await panel();
    await game.page.uncheck('.villager-panel input[aria-label="Turntable"]');
    await pick('Style', styles[0]);
    await game.page.click('.villager-panel button:has-text("Play all")');
    const from = spoken.length;
    await sleep(tts ? 25000 : 13000);
    await game.expect('cats: play all goes from one to the next', spoken.length >= from + 3, `${spoken.length - from} lines`);
  }

  if (sets.includes('people')) {
    await panel();
    await pick('Set', 'people');
    await count(12);
    await game.need('People, without a restart', () => document.querySelector('.villager-corner')?.textContent.includes('People') && !!document.querySelector('.villager-panel'));
    await close();
    await sleep(1500);
    await game.picture('people from where you appear');
    const all = await game.page.evaluate(cast);
    for (const style of ['chibi', 'real']) {
      for (const one of all.filter((e) => e.style === style).sort((a, b) => a.pos[0] - b.pos[0])) await visit(one, [0, 1], `people ${style} ${one.who}`, true);
    }
    await game.walkTo([start[0], start[2]], { near: 0.6 });
    await typed('people');
    await panel();
    await pick('Time of day', 'night');
    await close();
    await sleep(2500);
    await game.picture('people night');
    await panel();
    await pick('Time of day', 'noon');
    await pick('Accent', 'british');
    await game.page.fill('.villager-panel input[type="text"]', 'Say egg, map and gate, please.');
    await game.picture('panel british');
    await game.page.click('.villager-panel button:has-text("Say this")');
    await sleep(2000);
    await close();
    await sleep(600);
    await game.picture('british signs');
    await panel();
    await game.page.click('.villager-panel button:has-text("Reload")');
    await game.need('Reload comes back to the people, still British', () => window.speechcraft?.player && document.querySelector('.villager-corner')?.textContent.includes('People') && document.querySelector('.villager-corner')?.textContent.includes('British') && window.speechcraft.game.entities.size >= 12, undefined, 60000);
  }
} catch (err) {
  failed = true;
  console.error(err.message);
  await game.picture('gave up');
}
const result = await game.finish();
console.log(`${!failed && result.passed ? 'PASS' : 'FAIL'}  villager-room (${result.seconds} s)  ${result.out}`);
console.log(`speech answers: ${spoken.join(' ')}`);
process.exit(!failed && result.passed ? 0 : 1);
