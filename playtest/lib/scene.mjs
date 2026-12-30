// The three places where the game's drawing is measured: what is there, and how a page is brought to each. Shared by
// e2e/draw-cost.test.ts (what is counted) and playtest/frames.mjs (how long frames take).
//
// The world stands still: the server says who and what is about only once, and here that is thrown away and replaced by
// fixed creatures, villagers and another player, so that every run draws the same.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeWorld } from './world.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The blocks used here, by their numbers (packages/shared/src/blocks.ts). */
const B = { air: 0, grass: 1, stone: 3, log: 6, planks: 7, leaves: 8, glass: 9, brick: 11, lamp: 13, wool: 14, flower: 20, torch: 21, workbench: 50, furnace: 51, chest: 53, door: 100, doorTop: 104, woodStairs: 120, stoneStairs: 128, slab: 136, fence: 140, chair: 189, table: 195, floorLamp: 196, shelf: 197, clock: 199 };

/** The south-west corner of the built-up square, high over wild land far from the start. */
const TOWN = [600, 54, 600];

/** A square of small houses close together, full of the shapes and furniture that cost the most to draw. */
function town() {
  const [ox, y, oz] = TOWN;
  const blocks = [];
  const put = (x, up, z, id) => blocks.push([ox + x, y + up, oz + z, id]);
  for (let x = 0; x < 36; x++) for (let z = 0; z < 36; z++) put(x, 0, z, (x % 7 === 6 || z % 7 === 6) ? B.stone : B.grass);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const [x0, z0] = [i * 7, j * 7];
      const wall = [B.planks, B.brick, B.stone, B.log][(i + j) % 4];
      for (let a = 0; a < 5; a++) {
        for (let b = 0; b < 5; b++) {
          const edge = a === 0 || a === 4 || b === 0 || b === 4;
          if (edge) for (let up = 1; up <= 3; up++) put(x0 + a, up, z0 + b, up === 2 && (a === 2 || b === 2) ? B.glass : wall);
          // Roofs of stairs and slabs, open in the middle so that the inside shows.
          if (edge) put(x0 + a, 4, z0 + b, (i + j) % 2 ? B.woodStairs + (b === 0 ? 2 : b === 4 ? 0 : a === 0 ? 1 : 3) : B.slab);
        }
      }
      put(x0 + 2, 1, z0 + 4, B.door);
      put(x0 + 2, 2, z0 + 4, B.doorTop);
      [B.chair, B.table, B.chest, B.shelf, B.floorLamp, B.workbench, B.furnace, B.clock].slice((i * 3 + j) % 4, (i * 3 + j) % 4 + 4)
        .forEach((id, k) => put(x0 + 1 + (k % 2) * 2, 1, z0 + 1 + Math.floor(k / 2) * 2, id));
      put(x0 + 2, 5, z0, B.lamp);
      put(x0, 5, z0, B.torch);
      put(x0 + 4, 5, z0 + 4, B.torch);
      put(x0 + 5, 1, z0 + 2, B.fence);
      put(x0 + 5, 1, z0 + 3, B.fence);
      put(x0 + 5, 1, z0 + 4, B.flower);
      put(x0 + 5, 1, z0 + 1, B.wool + ((i * 5 + j) % 6));
      put(x0 + 2, 1, z0 + 5, B.stoneStairs);
      put(x0 + 4, 1, z0 + 5, B.leaves);
    }
  }
  return blocks;
}

let made = 0;
/** One entity as the server would tell of it. */
const one = (kind, pos, yaw = 0, state = {}, faction = 'friendly') => ({ id: `scene-${++made}`, kind, pos, vel: [0, 0, 0], yaw, hp: 8, maxHp: 8, faction, state });
const ANIMALS = ['fluffkin', 'butterbun', 'tumblet', 'nuzzlet'];
const animals = (spots) => spots.map(([x, y, z], i) => one(ANIMALS[i % 4], [x, y, z], i * 1.3, ANIMALS[i % 4] === 'nuzzlet' ? {} : { ready: true }));

/** Where the player stands (flying, so that nothing moves) and which way they look. yaw 0 is north (-z). */
export const PLACES = [
  {
    id: 'meadow', what: 'open meadow with trees and a few animals',
    pos: [30.5, 44, -20.5], yaw: 0, pitch: -0.3,
    entities: animals([[27.5, 37, -30.5], [33.5, 37, -31.5], [31.5, 37, -34.5], [25.5, 37, -36.5]]),
    players: [],
  },
  {
    id: 'village', what: 'the village of Dimpledale with five villagers and eight animals',
    pos: [-45.5, 46, 156.5], yaw: 0, pitch: -0.45,
    entities: [
      ...[[-52, 133], [-40, 133], [-46, 137], [-51, 137], [-41, 129]].map(([x, z], i) => one('villager', [x + 0.5, 35, z + 0.5], Math.PI + i * 0.5, { name: `Neighbour ${i + 1}`, look: i, voice: i % 4 })),
      ...animals([[-48.5, 35, 140.5], [-43.5, 35, 140.5], [-55.5, 35, 133.5], [-37.5, 35, 133.5], [-48.5, 35, 130.5], [-44.5, 35, 127.5], [-45.5, 35, 143.5], [-50.5, 35, 143.5]]),
    ],
    players: [],
  },
  {
    id: 'town', what: 'a square of 25 small houses with eight creatures and another player',
    pos: [TOWN[0] + 17.5, TOWN[1] + 15, TOWN[2] + 45.5], yaw: 0, pitch: -0.5,
    entities: ['mossling', 'dustnip', 'glumcap', 'grumblestone', 'mossling', 'dustnip', 'glumcap', 'grumblestone']
      .map((kind, i) => one(kind, [TOWN[0] + 6.5 + (i % 4) * 7, TOWN[1] + 1, TOWN[2] + (i < 4 ? 34.5 : 27.5)], Math.PI, {}, 'hostile')),
    players: [{ id: 'scene-player', name: 'Robin', pos: [TOWN[0] + 17.5, TOWN[1] + 1, TOWN[2] + 34.5], yaw: Math.PI, pitch: 0 }],
  },
];

/** Writes the world into `saves`: the fixed seed, noon, clear weather, peaceful, and the town. */
export const writeScene = (saves) => writeWorld(saves, { time: 0.5, settings: { mode: 'creative', peaceful: true }, blocks: town() });

/** How many chunks are drawn all around at this view distance (packages/client/src/chunks.ts). */
export function chunksWithin(r) {
  let n = 0;
  for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) if (x * x + z * z <= r * r + r) n++;
  return n;
}

/** Nothing may take the real mouse or speak. Run before the page's own scripts, and again before Play. */
const STUBS = 'HTMLCanvasElement.prototype.requestPointerLock = () => Promise.resolve(); if (window.speechSynthesis) speechSynthesis.speak = () => {};';

/**
 * Run before the page's scripts: keeps what moves by itself from the game, and lets us say what is about instead. The time
 * of day is held at noon, or the sun and the moon would move in and out of view.
 */
function hold() {
  const own = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage');
  const moving = /^(entity_|player_|edits$|teleport$|time$|world_event$)/;
  Object.defineProperty(WebSocket.prototype, 'onmessage', {
    configurable: true,
    get: own.get,
    set(heard) {
      if (!heard) return own.set.call(this, heard);
      const tell = (msg) => heard.call(this, { data: JSON.stringify(msg) });
      window.__scene = { tell };
      clearInterval(window.__noon);
      window.__noon = setInterval(() => tell({ type: 'time', time: 0.5 }), 100);
      own.set.call(this, (e) => {
        const msg = JSON.parse(e.data);
        if (moving.test(msg.type)) return;
        if (msg.type === 'welcome') Object.assign(msg, { entities: [], players: [], events: [] });
        tell(msg);
      });
    },
  });
}

/**
 * Opens the game on `url` in a context of its own with the given settings, and presses Play. Call `browser.newContext`
 * through here only: the stubs are put in place for it.
 */
export async function openScene(browser, url, { viewport, detail, distance, calm = true }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript({ content: STUBS });
  await context.addInitScript({ content: fs.readFileSync(path.join(here, 'no-capture.js'), 'utf8') });
  await context.addInitScript(hold);
  await context.addInitScript((settings) => localStorage.setItem('speech-craft-settings', JSON.stringify(settings)),
    // Pip's lantern flickers by the clock near rare ore.
    { detail, renderDistance: distance, distancePicked: true, calm, music: false, sounds: false, helperVoice: false });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  await page.goto(url);
  await page.evaluate(STUBS);
  if (!(await page.evaluate(() => window.__noCapture))) throw new Error('the stubs are not in place');
  await page.locator('#worlds button').first().waitFor();
  await page.click('#play');
  await page.waitForFunction(() => window.speechcraft?.connection === 'in' && window.speechcraft.stats().chunks > 0, null, { timeout: 90_000 });
  return { context, page, errors };
}

/** Takes the player to a place, puts there what belongs there and takes away what was at the place before. */
export async function goTo(page, place) {
  await page.evaluate(({ pos, yaw, pitch, entities, players }) => {
    const { tell } = window.__scene;
    const before = window.__scene.here;
    if (before) {
      tell({ type: 'entity_remove', ids: before.entities, died: false });
      for (const id of before.players) tell({ type: 'player_leave', id });
    }
    Object.assign(window.speechcraft.player, { pos: [...pos], vel: [0, 0, 0], yaw, pitch, flying: true });
    tell({ type: 'entity_spawn', entities });
    for (const player of players) tell({ type: 'player_join', player });
    window.__scene.here = { entities: entities.map((e) => e.id), players: players.map((p) => p.id) };
  }, place);
}

/**
 * Waits until every chunk is drawn and the counts have held for `still` frames, and returns them. A slow computer passes
 * too, as it waits for frames and not for time.
 */
export async function drawn(page, distance, { still = 15, timeout = 120_000 } = {}) {
  return page.evaluate(({ chunks, still, timeout }) => new Promise((done, fail) => {
    const until = performance.now() + timeout;
    let last = '';
    let same = 0;
    const step = () => {
      const s = window.speechcraft.stats();
      const counts = { chunks: s.chunks, draws: s.draws, triangles: s.triangles, geometries: s.geometries, textures: s.textures };
      // A few from the place before may still be held at a far view distance.
      const all = s.pending === 0 && s.chunks >= chunks;
      same = all && JSON.stringify(counts) === last ? same + 1 : 0;
      last = JSON.stringify(counts);
      if (same >= still) done(counts);
      else if (performance.now() > until) fail(new Error(`The view never settled: ${JSON.stringify(s)}, expected ${chunks} chunks`));
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { chunks: chunksWithin(distance), still, timeout });
}
