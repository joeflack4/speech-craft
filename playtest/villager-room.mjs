// The villager test room (docs/villager-room.md), played quietly: it is entered, everybody in each set and style is
// walked up to and clicked, and pictures are taken. Not among the scenarios of `npm run playtest`: a developer's room.
//   npm run build && node playtest/villager-room.mjs [village cats people]
//   VILLAGER_TTS_URL=http://127.0.0.1:<port>   with a speech service already running, its voices are fetched too
//   VILLAGE_STYLE=paper                        the style the village is looked at in
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, startGame } from './lib/game.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tts = process.env.VILLAGER_TTS_URL;
const drawn = process.env.VILLAGE_STYLE;
const sets = process.argv.slice(2).length ? process.argv.slice(2) : ['village', 'cats', 'people'];
const game = await startGame({
  name: 'villager-room',
  query: '/?villagers',
  env: { VILLAGER_ROOM: '1', AGENT: 'stub', VILLAGER_PERSONALITIES: path.join(root, 'packages', 'server', 'villager-personalities'), VILLAGER_LINES: path.join(root, 'packages', 'server', 'villager-lines.json'), VILLAGER_PEOPLE: path.join(root, 'packages', 'client', 'villagers-dev'), ...(tts ? { VILLAGER_TTS_URL: tts } : {}) },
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

const folk = () => game.page.evaluate(() => Object.fromEntries([...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cat-folk').map((e) => [e.state.who, { pos: e.pos, pose: e.state.pose, style: e.state.style }])));
const ask = (body) => game.page.evaluate((body) => fetch('/api/villager-room/set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), body);
/** Puts the visitor at a place, in blocks from where they appear, looking at another. */
const look = async (start, [x, z], [tx, ty, tz]) => {
  await game.page.evaluate(([x, y, z, tx, ty, tz]) => {
    const p = window.speechcraft.player;
    p.pos = [x, y, z];
    p.vel = [0, 0, 0];
    p.yaw = Math.atan2(x - tx, z - tz);
    p.pitch = Math.atan2(ty - (y + 1.62), Math.hypot(tx - x, tz - z));
  }, [start[0] + x, start[1], start[2] + z, start[0] + tx, start[1] + ty, start[2] + tz]);
  await sleep(700);
};

/** What it costs to draw from where one stands. The figures are the full ones; a headset (200,000 at most) gets the light ones. */
const cost = async (what) => {
  const { draws, triangles } = await game.page.evaluate(() => window.speechcraft.stats());
  await game.expect(`${what}: ${draws} draw calls, ${triangles} triangles`, draws <= 90 && triangles <= 260_000);
};

/** A place from four sides. */
async function around(start, what, [x, z], far, up) {
  for (const [side, dx, dz] of [['south', 0, 1], ['east', 1, 0], ['north', 0, -1], ['west', -1, 0]]) {
    await look(start, [x + dx * far, z + dz * far], [x, up, z]);
    await game.picture(`village ${what} from the ${side}`);
  }
}

async function village(start) {
  await sleep(2000);
  await game.picture('village from where you appear');
  await cost('village from where you appear');
  for (const [side, x] of [['left', -10], ['right', 10]]) {
    await look(start, [0, 0], [x, 1.2, -9]);
    await game.picture(`village turned ${side}`);
    await cost(`village turned ${side}`);
  }
  await look(start, [1, -20], [-1, 0.8, -6]);
  await game.picture('village looking back from the north');
  await cost('village looking back');
  await look(start, [-1, -6], [8, 0.5, -17]);
  await game.picture('village the jetty');
  await cost('village at the jetty');

  // Somebody is spoken to: a click while she sweeps, and she stops.
  await ask({ until: { who: 'cat-woman', pose: 'sweep' } });
  await sleep(700);
  const one = (await folk())['cat-woman'];
  const [x, y, z] = one.pos.map((v, i) => v - start[i]);
  await look(start, [x, z + 2.4], [x, 1.1, z]);
  const asked = spoken.length;
  await game.button('left');
  await sleep(1500);
  const stopped = (await folk())['cat-woman'];
  await sleep(2000);
  const later = (await folk())['cat-woman'];
  await game.expect('village: clicked, she stops and answers', spoken.length > asked && later.pose === 'stand' && Math.hypot(later.pos[0] - stopped.pos[0], later.pos[2] - stopped.pos[2]) < 0.05, later.pose);
  await game.picture('village spoken to');
  await typed('village');

  for (const [who, pose, from, to] of [['cat-man', 'nap', [-4, -2], [-7, 0.6, -4]], ['cat-boy', 'pounce', [3, 0], [3, 0.6, -4]], ['cat-woman', 'flute', [-1, -6], [-1, 0.9, -13]]]) {
    await look(start, from, to);
    await ask({ until: { who, pose } });
    await game.need(`village: ${who} comes to ${pose}`, ([who, pose]) => [...window.speechcraft.game.entities.values()].some((e) => e.state.who === who && e.state.pose === pose), [who, pose]);
    await sleep(pose === 'flute' ? 5000 : 200);
    await game.picture(`village ${pose}`);
  }
  await game.need('village: the others come to dance', () => [...window.speechcraft.game.entities.values()].filter((e) => e.state.pose === 'dance').length === 3, undefined, 30000);
  await game.picture('village dancing');
  await cost('village, everybody at the fire');
  await around(start, 'the dance', [-1, -13], 4.5, 1);
  await ask({ until: { who: 'cat-man', pose: 'nap' } });
  await sleep(1500);
  await around(start, 'the nap', [-7, -4], 3, 0.8);
  await ask({ until: { who: 'cat-boy', pose: 'fish' } });
  await sleep(1500);
  await around(start, 'the jetty', [7.5, -16.5], 3.5, 0.6);
  for (const time of ['evening', 'night']) {
    await panel();
    await pick('Time of day', time);
    await close();
    await look(start, [0, 0], [-1, 1, -13]);
    await sleep(2000);
    await game.picture(`village ${time}`);
  }
  await panel();
  await pick('Time of day', 'noon');
  await pick('Style', drawn === 'paint' ? 'semi' : 'paint');
  await game.picture('village panel');
  await close();
  await game.need('village: the style changes for all four', (style) => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cat-folk' && e.state.style === style).length === 4, drawn === 'paint' ? 'semi' : 'paint');
  await look(start, [0, 0], [-1, 1, -13]);
}

let failed = false;
try {
  // At Low detail, as a weak computer or a headset would be: the costs are measured so.
  await game.page.evaluate((style) => {
    localStorage.setItem('speech-craft-settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('speech-craft-settings') ?? '{}'), detail: 'low' }));
    if (style) localStorage.setItem('speech-craft-villager-room', JSON.stringify({ style }));
  }, drawn ?? null);
  await game.page.reload();
  await game.page.waitForFunction(() => window.speechcraft?.player && window.speechcraft.stats().chunks > 0 && window.speechcraft.stats().pending === 0, null, { timeout: 60000 });
  await game.waitFor(() => window.speechcraft.player.onGround);
  await game.page.mouse.click(640, 360);
  await game.input.clicked();
  const start = (await game.state()).pos;

  await game.need('The cat village is shown the first time', () => document.querySelector('.villager-corner')?.textContent.includes('Cat village') && [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cat-folk').length === 4);
  if (sets.includes('village')) await village(start);

  if (sets.includes('cats')) {
    await panel();
    await pick('Set', 'cats');
    await game.need('Cat people stand in their courtyard', () => [...window.speechcraft.game.entities.values()].filter((e) => e.kind === 'cast').length >= 4);
    await close();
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
