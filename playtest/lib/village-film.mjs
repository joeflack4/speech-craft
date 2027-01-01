// The cat village's film (playtest/villager-video.mjs --set village): a little of each one's day, the flute and the
// dancing, a talk, and the night. Each shot skips the village on until somebody is at it, then watches from a fixed place.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tune = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages', 'client', 'src', 'features', 'villager-tune.json'), 'utf8'));

/** Places are in blocks from where the visitor appears: east, up and south. `tall`: how much of the height is shown. */
const SHOTS = {
  overview: { from: [0, 3.4, 3.5], to: [-1, 0.6, -13] },
  jetty: { until: ['cat-boy', 'fish'], from: [4.5, 2.4, -12.5], watch: 'cat-boy', tall: 3.6, seconds: 7, says: 'Tuck fishes off the jetty, with Pella beside him' },
  carry: { until: ['cat-woman', 'carry'], from: [-2.5, 2.6, -6], watch: 'cat-woman', tall: 4, seconds: 8, says: 'Sorrel carries a basket from the store to the fire' },
  sweep: { until: ['cat-woman', 'sweep'], from: [-2.5, 2.1, -7], watch: 'cat-woman', tall: 3.2, seconds: 5, says: 'then sweeps the path' },
  hunt: { until: ['cat-boy', 'stalk'], from: [1.2, 2.3, 0.6], watch: 'cat-boy', tall: 3.6, seconds: 10, says: 'Tuck is after a butterfly again' },
  dry: { until: ['cat-man', 'stand'], from: [2.5, 2.2, -11], watch: 'cat-man', tall: 3.2, seconds: 5, says: 'Corin mends at the drying rack' },
  nap: { until: ['cat-man', 'nap'], from: [-3.6, 2.2, -1.6], watch: 'cat-man', tall: 3, seconds: 5, says: 'and naps on the sunny rock' },
  flute: { until: ['cat-woman', 'flute'], from: [3.5, 3, -7], to: [-1, 0.7, -13], tall: 5.5, seconds: 16, says: 'Every few minutes: the flute at the fire, and everybody dances', music: true },
};

/** The flute's tune as the game plays it, near enough: a soft wavering tone for each note. */
function writeTune(file) {
  const rate = 48000;
  const samples = new Float32Array(Math.ceil(tune.lasts * rate));
  for (const [at, length, freq] of tune.notes) {
    for (let i = 0; i < length * rate && at * rate + i < samples.length; i++) {
      const t = i / rate;
      const swell = t < 0.07 ? t / 0.07 : Math.max(0.001, 0.005 ** ((t - 0.07) / (length - 0.07)));
      const waver = 0.91 + 0.09 * Math.sin(2 * Math.PI * 5.5 * t);
      samples[Math.floor(at * rate) + i] += swell * (waver * 0.22 * Math.sin(2 * Math.PI * freq * t) + 0.025 * Math.asin(Math.sin(4 * Math.PI * freq * t)) * (2 / Math.PI));
    }
  }
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVEfmt ', 8);
  for (const [at, value, bytes] of [[16, 16, 4], [20, 1, 2], [22, 1, 2], [24, rate, 4], [28, rate * 2, 4], [32, 2, 2], [34, 16, 2]]) data[bytes === 4 ? 'writeUInt32LE' : 'writeUInt16LE'](value, at);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v * 1.6)) * 32767), 44 + i * 2));
  fs.writeFileSync(file, data);
}

export async function filmVillage({ page, spans, record, out, accent, speech, forget }) {
  const home = await page.evaluate(() => [...window.speechcraft.player.pos]);
  const at = ([x, y, z]) => [home[0] + x, home[1] + y, home[2] + z];
  const ask = (body) => page.evaluate((body) => fetch('/api/villager-room/set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), body);
  const words = (text) => page.evaluate((text) => { document.getElementById('vv').innerHTML = text ? `<div>${text}</div>` : ''; }, text);
  const flute = path.join(out, 'flute.wav');
  writeTune(flute);

  /** Sets the camera for a shot. The visitor, who isn't seen, stands under it: near enough to be heard, and to hear. */
  const aim = async (shot) => {
    const to = shot.to ? at(shot.to) : await page.evaluate((who) => { const e = [...window.speechcraft.game.entities.values()].find((e) => e.state.who === who); return [e.pos[0], e.pos[1] + 0.8, e.pos[2]]; }, shot.watch);
    await page.evaluate(([from, to, shot, home]) => {
      const p = window.speechcraft.player;
      p.pos = [from[0], home[1], from[2]];
      p.vel = [0, 0, 0];
      p.yaw = Math.atan2(from[0] - to[0], from[2] - to[2]);
      window.__film = { signs: true, from, to, tall: shot.tall, watch: shot.watch, angle: 0, distance: 1, above: 0 };
    }, [at(shot.from), to, shot, home]);
    await sleep(1200);
  };
  const ready = async (shot) => {
    if (shot.until) {
      const [who, pose] = shot.until;
      await ask({ until: { who, pose } });
      await page.waitForFunction(([who, pose]) => [...window.speechcraft.game.entities.values()].some((e) => e.state.who === who && e.state.pose === pose), [who, pose], { timeout: 30000 });
    }
    await words(shot.says ?? '');
    await aim(shot);
  };
  const film = async (name, seconds, more) => {
    const from = Date.now() / 1000;
    await sleep(seconds * 1000);
    spans.push({ from, to: from + seconds, name, ...more });
    console.log(accent, name, seconds, 's');
  };

  await record(true);
  await ready({ ...SHOTS.overview, says: 'The cat village' });
  await film('overview', 5);
  for (const name of ['jetty', 'carry', 'sweep', 'hunt', 'dry', 'nap']) {
    await ready(SHOTS[name]);
    await film(name, SHOTS[name].seconds);
  }
  // Further back, so that what he says stands whole over his head.
  await aim({ from: [-3, 2.4, -0.4], to: [-7, 2, -4], tall: 4.8 });
  await talk({ page, spans, out, accent, speech, forget, words, film });
  await ready(SHOTS.flute);
  // The tune begins in the page as the flute is raised, and again every so often while it is played.
  const from = Date.now() / 1000;
  const sounds = [];
  for (let t = 0; t < SHOTS.flute.seconds - 3; t += tune.lasts) sounds.push({ file: flute, at: from + t + 0.1 });
  await film('flute', SHOTS.flute.seconds, { sounds });
  await ask({ time: 'night' });
  await ready({ ...SHOTS.overview, says: 'and at night, by the lanterns' });
  await sleep(1500);
  await film('night', 5);
  await record(false);
}

/** Corin is asked something on his rock: he wakes, thinks, answers, and in a while goes back to what he was at. */
async function talk({ page, spans, out, accent, speech, forget, words, film }) {
  const real = process.env.VILLAGER_FILM_TALK ? JSON.parse(fs.readFileSync(process.env.VILLAGER_FILM_TALK, 'utf8')) : null;
  const question = real?.question ?? 'Sorry to wake you. What are you making these days?';
  // The real answer was made earlier, so that filming asks no model; the room does everything else as it always does.
  if (real) await page.route('**/api/villager-room/answer', (route) => route.fulfill({ json: { text: real.reply, from: 'model' } }));
  await words(`You: ${question}`);
  const from = Date.now() / 1000;
  await sleep(1800);
  const before = await page.evaluate(() => window.__played.length);
  forget();
  // The film hides what is on the screen; the box must still take the words.
  await page.addStyleTag({ content: '#chatform, #chatform *, #chatinput, #hud #chatinput { visibility: visible !important; opacity: 0 !important }' });
  await page.keyboard.press('KeyT');
  await page.waitForFunction(() => document.activeElement?.id === 'chatinput');
  await page.keyboard.type(question);
  await page.keyboard.press('Enter');
  const started = Date.now();
  while (!speech()) { if (Date.now() - started > 60000) throw new Error('no voice for the answer'); await sleep(20); }
  const line = await speech();
  const lasts = (line.length - 44) / line.readUInt32LE(28);
  const played = await (await page.waitForFunction(([n, s]) => window.__played.slice(n).find((p) => Math.abs(p.lasts - s) < 0.1), [before, lasts], { timeout: 30000 })).jsonValue();
  const file = path.join(out, `${accent}-talk.wav`);
  fs.writeFileSync(file, line);
  await words(real ? 'Corin answers (a real answer from the model, recorded before filming)' : 'Corin answers');
  await sleep((played.lasts + 1) * 1000);
  // The thinking and the making of the voice are cut short in the film: from the question, then from the answer.
  spans.push({ from, to: from + 3.5, name: 'question' });
  spans.push({ from: played.at - 0.5, to: played.at + played.lasts + 1, name: 'answer', sounds: [{ file, at: played.at }] });
  console.log(accent, 'talk', played.lasts.toFixed(1), 's');
  await words('and after 8 quiet seconds goes back to his nap');
  await film('after', 9);
}
