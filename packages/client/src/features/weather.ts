/**
 * Weather on screen and in the ears: rain or snow round you, clouds, a greyer sky and soft thunder. The server says
 * what the weather is; where it falls, and as what, is worked out here column by column, so nothing falls under a roof.
 */
import * as THREE from 'three';
import { B, HEIGHT, fallsAt, hash, keepsRainOut, type Weather } from '@speech-craft/shared';
import { registerClientFeature, registerMenuSection, type ClientGame } from '../hooks';
import { look } from '../look';
import { note, para, settingControls, toggleControl, withInfo } from '../menu';
import { skyWeather } from '../sky';
import { play, registerSound } from '../sounds';

/** Drops and flakes reach this far each way, and fall through this many blocks, from a little over your head. */
const REACH = 18;
const FALL = 24;
const OVER = 14;
const DROPS = 1800;
const FLAKES = 1100;
/** Seconds to come or go. */
const CHANGE = 9;

const FLASHES = 'speech-craft-flashes';
/** Off unless somebody asks for them, and never more than one a second (here, one in three). */
const flashesOn = () => localStorage.getItem(FLASHES) === 'on';

/** On low detail there is less than half as much to draw. Set `low` where the game decides its detail. */
export const weatherDetail = { low: false };

// ---------- what each column gets ----------

interface Column { floor: number; falls: 'rain' | 'snow' | null; until: number }
const columns = new Map<number, Column>();

function column(game: ClientGame, x: number, z: number, now: number): Column {
  const key = x * 0x200000 + z;
  let c = columns.get(key);
  if (!c || c.until < now) {
    let y = HEIGHT - 1;
    while (y > 0 && !keepsRainOut(game.world.getBlock(x, y, z))) y--;
    const falls = c ? c.falls : fallsAt(game.world.seed, game.world.gen, x, z);
    // Spread out, so that they are not all looked at again in one frame.
    columns.set(key, (c = { floor: y + 1, falls, until: now + 0.8 + Math.random() * 0.8 }));
    if (columns.size > 5000) columns.clear();
  }
  return c;
}

// ---------- drawing ----------

function flakeMap(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const soft = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
  soft.addColorStop(0, '#fff');
  soft.addColorStop(0.55, '#fff');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

/** Round, soft clouds that join at the edges. */
function cloudMap(): THREE.Texture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 56; i++) {
    const [x, y, r] = [hash(81, i) * S, hash(82, i) * S, 16 + hash(83, i) * 26];
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        const puff = ctx.createRadialGradient(x + dx, y + dy, r * 0.45, x + dx, y + dy, r);
        puff.addColorStop(0, `rgba(255,255,255,${0.35 + hash(84, i) * 0.3})`);
        puff.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = puff;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  return map;
}

const moving = (count: number) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  return geometry;
};

function makeScene() {
  const rain = new THREE.LineSegments(moving(DROPS * 2), new THREE.LineBasicMaterial({ color: 0xbcd4f2, transparent: true, depthWrite: false }));
  const snow = new THREE.Points(moving(FLAKES), new THREE.PointsMaterial({ map: flakeMap(), size: 0.16, transparent: true, depthWrite: false }));
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(384, 384), new THREE.MeshBasicMaterial({ map: cloudMap(), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  clouds.rotation.x = Math.PI / 2;
  for (const o of [rain, snow, clouds]) { o.frustumCulled = false; o.visible = false; }
  return { rain, snow, clouds };
}
let scene: ReturnType<typeof makeScene> | undefined;

/** A value kept within REACH of the middle, so that what falls stays put in the world as you walk through it. */
const near = (at: number, middle: number) => middle + ((((at - middle + REACH) % (REACH * 2)) + REACH * 2) % (REACH * 2)) - REACH;

function fill(game: ClientGame, object: THREE.LineSegments | THREE.Points, kind: 'rain' | 'snow', count: number, now: number): number {
  const [px, py, pz] = game.player.eye;
  const position = object.geometry.getAttribute('position') as THREE.BufferAttribute;
  const out = position.array as Float32Array;
  const lines = kind === 'rain';
  const speed = lines ? 22 : 2.4;
  const top = py + OVER;
  let n = 0;
  for (let i = 0; i < count; i++) {
    let x = near(hash(101, i) * REACH * 2, px);
    let z = near(hash(102, i) * REACH * 2, pz);
    const down = (now * speed * (0.85 + hash(103, i) * 0.3) + hash(104, i) * FALL) % FALL;
    const y = top - down;
    if (!lines) {
      x += Math.sin(now * 0.9 + i) * 0.5;
      z += Math.cos(now * 0.7 + i * 2) * 0.5;
    }
    const c = column(game, Math.floor(x), Math.floor(z), now);
    if (c.falls !== kind || y < c.floor) continue;
    out[n++] = x; out[n++] = y; out[n++] = z;
    if (lines) { out[n++] = x + 0.04; out[n++] = Math.min(y + 0.95, top); out[n++] = z; }
  }
  position.needsUpdate = true;
  object.geometry.setDrawRange(0, n / 3);
  return n / (lines ? 6 : 3);
}

// ---------- sound ----------

/** A hush of rain, with a fainter patter. */
registerSound('amb_rain', { layers: [
  { wave: 'noise', freq: 1900, q: 0.5, gain: 0.09, length: 2.2, attack: 1.1 },
  { wave: 'noise', freq: 4200, q: 1.2, gain: 0.035, length: 2.2, attack: 1.2, flutter: [17, 0.8] },
], gap: 0.7, vary: 0.1 });
registerSound('amb_rain_in', { layers: [
  { wave: 'noise', freq: 480, filter: 'lowpass', gain: 0.11, length: 2.2, attack: 1.1 },
  { wave: 'noise', freq: 900, q: 2, gain: 0.03, length: 2.2, attack: 1.2, flutter: [11, 0.9] },
], gap: 0.7, vary: 0.1 });
/** Far off: a low roll that swells and dies, with no crack. */
registerSound('amb_thunder', { layers: [
  { wave: 'noise', freq: 190, to: 70, filter: 'lowpass', gain: 0.4, length: 3.2, attack: 0.7, flutter: [5, 0.5] },
  { wave: 'sine', freq: 62, to: 40, gain: 0.16, length: 2.6, attack: 0.6 },
  { wave: 'noise', freq: 130, to: 80, filter: 'lowpass', gain: 0.22, length: 2.2, at: 1.3, attack: 0.5 },
], gap: 6, important: true, vary: 0.12 });

// ---------- the weather ----------

let kind: Weather = 'clear';
/** How much of it there is, and how much is storm, each 0 to 1. */
let level = 0;
let storm = 0;
let enteredAt = 0;
let soundAt = 0;
let thunderAt = 0;
let flashAt = -9;
/** How far the sky turns grey where you are: hardly at all in the desert. */
let grey = 1;

const STORM_CLOUD = new THREE.Color(0x767d96);

const toward = (value: number, goal: number, step: number) => value + Math.max(-step, Math.min(step, goal - value));

function frame(game: ClientGame, dt: number): void {
  if (!scene) return;
  const now = performance.now() / 1000;
  level = toward(level, kind === 'clear' ? 0 : 1, dt / CHANGE);
  storm = toward(storm, kind === 'storm' ? 1 : 0, dt / CHANGE);
  if (thunderAt && now >= thunderAt) { thunderAt = 0; play('amb_thunder'); }
  // Up in a fifth of a second and away slowly.
  const since = now - flashAt;
  skyWeather.flash = since < 0.2 ? Math.max(0, since / 0.2) : Math.max(0, 1 - (since - 0.2) / 0.8);
  const { rain, snow, clouds } = scene;
  rain.visible = snow.visible = level > 0.005;
  // Above Low the sky has clouds of its own, which thicken with the weather.
  clouds.visible = rain.visible && look.level === 'low';
  skyWeather.wet = level;
  skyWeather.storm = storm;
  if (!rain.visible) { skyWeather.gloom = 0; return; }

  const [px, py, pz] = game.player.eye;
  const here = column(game, Math.floor(px), Math.floor(pz), now);
  grey = toward(grey, here.falls === 'rain' ? 1 : here.falls === 'snow' ? 0.7 : 0.25, dt / 3);
  skyWeather.gloom = level * grey * (0.82 + 0.18 * storm);
  // Night and day, roughly, for what is not lit by the sun.
  const day = THREE.MathUtils.clamp(Math.sin((game.dayTime - 0.25) * Math.PI * 2) * 3 + 0.4, 0.14, 1);

  const share = level * (0.7 + 0.3 * storm) * (weatherDetail.low ? 0.4 : 1);
  fill(game, rain, 'rain', Math.round(DROPS * share), now);
  fill(game, snow, 'snow', Math.round(FLAKES * share), now);
  (rain.material as THREE.LineBasicMaterial).opacity = 0.72 * level;
  (rain.material as THREE.LineBasicMaterial).color.setHex(0xc4dbf7).multiplyScalar(0.35 + 0.65 * day);
  (snow.material as THREE.PointsMaterial).opacity = 0.95 * level;
  (snow.material as THREE.PointsMaterial).color.setScalar(0.45 + 0.55 * day);

  clouds.position.set(px, HEIGHT + 8, pz);
  const material = clouds.material as THREE.MeshBasicMaterial;
  // The picture stays with the world and drifts slowly over it.
  material.map!.offset.set((px + now * 1.3) / 96, -pz / 96);
  material.opacity = level * (0.45 + 0.55 * grey);
  material.color.setHex(0xd5dbe8).lerp(STORM_CLOUD, storm).multiplyScalar(day);

  if (now < soundAt || level < 0.05) return;
  soundAt = now + 1;
  if (game.world.getBlock(Math.floor(px), Math.floor(py), Math.floor(pz)) === B.water) return;
  // Rain is heard from the columns round you; snow makes no sound.
  let wet = 0;
  let open = 0;
  for (let dx = -6; dx <= 6; dx += 3) {
    for (let dz = -6; dz <= 6; dz += 3) {
      const c = column(game, Math.floor(px) + dx, Math.floor(pz) + dz, now);
      if (c.falls !== 'rain' || c.floor > py + 8) continue;
      wet++;
      if (c.floor <= py) open++;
    }
  }
  const under = here.floor > py;
  if (wet) play(under ? 'amb_rain_in' : 'amb_rain', { volume: level * (0.75 + 0.25 * storm) * (under ? Math.max(0.45, open / 25) : 1) });
}

registerClientFeature({
  id: 'weather',
  entered(game) {
    if (!scene) {
      scene = makeScene();
      game.scene.add(scene.rain, scene.snow, scene.clouds);
    }
    columns.clear();
    kind = 'clear';
    level = storm = thunderAt = skyWeather.gloom = skyWeather.flash = skyWeather.wet = skyWeather.storm = 0;
    enteredAt = performance.now() / 1000;
  },
  message(game, msg) {
    if (msg.type !== 'feature') return;
    const now = performance.now() / 1000;
    if (msg.name === 'weather:now') {
      kind = (msg.data as { kind: Weather }).kind;
      // Coming in on weather already going: it is simply there.
      if (now - enteredAt < 2) {
        level = kind === 'clear' ? 0 : 1;
        storm = kind === 'storm' ? 1 : 0;
      }
    } else if (msg.name === 'weather:thunder') {
      if (flashesOn() && now - flashAt > 3) flashAt = now;
      thunderAt = now + 0.8 + Math.random() * 1.5;
    }
  },
  frame,
});

registerMenuSection({
  id: 'weather', title: 'Weather', order: 30,
  render(root, game) {
    root.append(
      withInfo(settingControls(game, 'weather')[0], 'weather', () => [
        para('Most of the time the sky is **clear**. Now and then it **rains**, or **snows** where it is cold, and once in a while there is a **storm** with soft thunder.'),
        para('Rain waters your crops. Nothing is ever hurt or broken. You can also tell Pip "make it rain" or "stop the rain". This switch is for everyone in the world.'),
      ]),
      toggleControl('Lightning flashes', flashesOn(), (on) => localStorage.setItem(FLASHES, on ? 'on' : 'off')),
      note('A soft brightening of the sky in a storm. Only on your screen.'),
    );
  },
});
