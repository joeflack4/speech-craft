// The villager test room (docs/villager-room.md), played quietly: it is entered, each person in each style is walked up
// to and clicked, and a picture is taken of each. Not among the scenarios of `npm run playtest`: it is a developer's room.
//   npm run build && node playtest/villager-room.mjs
//   VILLAGER_TTS_URL=http://127.0.0.1:<port>   with a speech service already running, its voices are fetched too
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, startGame } from './lib/game.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tts = process.env.VILLAGER_TTS_URL;
const game = await startGame({
  name: 'villager-room',
  query: '/?villagers',
  env: { VILLAGER_ROOM: '1', AGENT: 'stub', VILLAGER_LINES: path.join(root, 'packages', 'server', 'villager-lines.json'), VILLAGER_PEOPLE: path.join(root, 'packages', 'client', 'villagers-dev'), ...(tts ? { VILLAGER_TTS_URL: tts } : {}) },
});
const cast = () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').map((e) => ({ id: e.id, who: e.state.who, style: e.state.style, pos: e.pos }));
const spoken = [];
game.page.on('response', (r) => { if (r.url().includes('/api/villager-room/speak')) spoken.push(r.status()); });
let failed = false;
try {
  await game.page.waitForFunction(() => window.speechcraft?.player && window.speechcraft.stats().chunks > 0 && window.speechcraft.stats().pending === 0, null, { timeout: 60000 });
  await game.waitFor(() => window.speechcraft.player.onGround);
  await game.page.mouse.click(640, 360);
  await game.input.clicked();
  await game.need('All twelve are there', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').length === 12);
  await sleep(1500);
  await game.picture('from where you appear');
  const all = await game.page.evaluate(cast);
  const start = (await game.state()).pos;
  for (const style of ['chibi', 'real']) {
    for (const one of all.filter((e) => e.style === style).sort((a, b) => a.pos[0] - b.pos[0])) {
      const [x, y, z] = one.pos;
      await game.walkTo([x, z + 2.9], { near: 0.3 });
      await game.aim([x, y + 1, z]);
      const asked = spoken.length;
      // A line made before is answered at once, so the wait starts before the click.
      const answer = game.page.waitForResponse((r) => r.url().includes('/speak'), { timeout: 60000 }).catch(() => null);
      await game.button('left');
      const words = await answer;
      // With a voice to play, the mouth moves with it: the first shape of somebody's face opens.
      if (words?.status() === 200) {
        await game.need(`${one.who}, ${style}: the mouth follows the voice`, () => {
          let open = 0;
          window.speechcraft.game.scene.traverse((o) => { open = Math.max(open, o.morphTargetInfluences?.[0] ?? 0); });
          return open > 0.15;
        });
        await game.picture(`${style} ${one.who} speaking`);
      }
      await sleep(900);
      await game.expect(`${one.who}, ${style}: clicked and answered`, spoken.length > asked, words ? `speech ${words.status()}` : '');
      await game.picture(`${style} ${one.who}`);
    }
  }
  await game.walkTo([start[0], start[2]], { near: 0.6 });
  await game.type('Hello, what are you up to today?');
  await game.need('A typed question is answered', () => document.getElementById('log').textContent.includes('(written line)'));
  await sleep(1200);
  await game.picture('after typing');
  await game.press('KeyG');
  await game.need('G opens the panel', () => !!document.querySelector('.villager-panel'));
  await game.page.selectOption('.villager-panel select[aria-label="Accent"]', 'british');
  await game.page.fill('.villager-panel input[type="text"]', 'Say egg, map and gate, please.');
  await game.picture('panel british');
  await game.page.click('.villager-panel button:has-text("Say this")');
  await sleep(2000);
  await game.page.click('.villager-panel button:has-text("Close")');
  await sleep(1000);
  await game.picture('british signs');
  await game.press('KeyG');
  await game.page.click('.villager-panel button:has-text("Reload")');
  await game.need('Reload comes back into the room, still British', () => window.speechcraft?.player && document.querySelector('.villager-corner')?.textContent.includes('British') && window.speechcraft.game.entities.size >= 12, undefined, 60000);
} catch (err) {
  failed = true;
  console.error(err.message);
  await game.picture('gave up');
}
const result = await game.finish();
console.log(`${!failed && result.passed ? 'PASS' : 'FAIL'}  villager-room (${result.seconds} s)  ${result.out}`);
console.log(`speech answers: ${spoken.join(' ')}`);
process.exit(!failed && result.passed ? 0 : 1);
