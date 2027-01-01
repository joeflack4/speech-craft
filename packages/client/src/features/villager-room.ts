/**
 * The villager test room in the page (docs/villager-room.md): the cat village or a set of villagers, with their name
 * signs, their lines said aloud from where they are, and a small panel to try things with. Whatever it tells is shown in
 * the world too, over somebody's head, so that it would work in a headset. Opened by `?villagers` on a server that has the room;
 * in any other game none of it runs.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BASKET_KIND, BUTTERFLY_KIND, CAST_ACCENTS, CAT_STYLES, CAST_KIND, FOLK_KIND, VILLAGE_STYLE, isTalker, ROOM_SETS, ROOM_SET_IDS, ROOM_TALK_REACH, ROOM_TIMES, catMember, nearestCast, roomMember,
  type CastAccent, type CastId, type CastStyle, type CatHold, type CatId, type CatPose, type CatStyle, type EntityView, type RoomId, type RoomSet, type RoomStyle, type RoomTime, type Vec3,
} from '@speech-craft/shared';
import { registerClientFeature, registerEntityModel, type ClientGame } from '../hooks';
import { makeCat } from '../cats';
import { CellLight } from '../light';
import { play, registerSound } from '../sounds';
import { makeVillager, type VillagerModel } from '../villager-models';
import './villager-room.css';

interface Info {
  lines: Record<RoomId, Record<CastAccent, string[]>>;
  speech: { ready: boolean; voices: string[] } | null;
  /** Who would see what is typed or said, if it may go to a model. */
  online: string[];
}
const KEEP = 'speech-craft-villager-room';
const saved: { set: RoomSet; accent: CastAccent; speed: number; time: RoomTime; turntable: boolean; style: CatStyle } = { set: 'village', accent: 'american', speed: 1, time: 'noon', turntable: false, style: VILLAGE_STYLE };
/** How far the village is drawn, in chunks: it lies in a hollow, and there is little to see past its banks. */
const VILLAGE_VIEW = 2;
export const roomView = { limit: Infinity, changed: (): void => {} };
const limitView = () => { roomView.limit = saved.set === 'village' ? VILLAGE_VIEW : Infinity; roomView.changed(); };
/** The style chosen in the panel: the one to go to, and to hear all of. '' is where you appear. */
let styleRow: RoomStyle | '' = '';

/** Set while the room is open. */
let info: Info | null = null;
let chosen: string | undefined;
let last: { id: string; text: string } | undefined;
/** Counts up with each line asked for, so that a late one isn't played over a newer one. */
let turn = 0;
let status = '';
const nextLine = new Map<RoomId, number>();

interface Figure { who: RoomId; style: RoomStyle; walks: boolean; mouth: number; bubble?: { text: string; until: number } }
const figures = new Map<string, Figure>();

// ---------- sound ----------

let audio: { ctx: AudioContext; ear: AnalyserNode; wave: Float32Array<ArrayBuffer> } | undefined;
let playing: { id: string; source: AudioBufferSourceNode; panner: PannerNode; done(): void } | undefined;

function sound() {
  if (!audio) {
    const ctx = new AudioContext();
    const ear = ctx.createAnalyser();
    ear.fftSize = 1024;
    audio = { ctx, ear, wave: new Float32Array(ear.fftSize) };
  }
  if (audio.ctx.state === 'suspended') void audio.ctx.resume();
  return audio;
}
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { if (info) sound(); }, true);

function hush(): void {
  const was = playing;
  playing = undefined;
  if (!was) return;
  was.source.onended = null;
  was.source.stop();
  was.done();
}

const head = (e: EntityView): Vec3 => [e.pos[0], e.pos[1] + 1.4, e.pos[2]];

/** Plays a line from where they stand; done when it ends. */
async function voice(entity: EntityView, wav: ArrayBuffer, mine: number): Promise<number> {
  const { ctx, ear } = sound();
  const buffer = await ctx.decodeAudioData(wav);
  if (mine !== turn) return 0;
  hush();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 3, rolloffFactor: 0.8, maxDistance: 40 });
  const [x, y, z] = head(entity);
  panner.positionX.value = x;
  panner.positionY.value = y;
  panner.positionZ.value = z;
  source.connect(ear);
  source.connect(panner).connect(ctx.destination);
  const ended = new Promise<void>((done) => {
    playing = { id: entity.id, source, panner, done };
    source.onended = () => { if (playing?.source === source) playing = undefined; done(); };
  });
  source.start();
  const figure = figures.get(entity.id);
  if (figure) engage(figure, buffer.duration);
  if (figure?.bubble) figure.bubble.until = performance.now() + buffer.duration * 1000 + 1500;
  await ended;
  // The quiet they wait for begins now.
  if (figure && mine === turn) engage(figure);
  return buffer.duration;
}

const post = (path: string, body: unknown) => fetch(`/api/villager-room/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Somebody who walks about is told that they are spoken to, and stops; `lasts` is how long there is still to hear. */
function engage(figure: Figure, lasts = 0): void {
  if (figure.walks) void post('engage', { who: figure.who, lasts }).catch(() => {});
}

/** One of them says a line: the words in a bubble, and aloud in their voice, or a babble if that can't be had. */
export async function say(game: ClientGame, id: string, text: string): Promise<void> {
  const entity = game.entities.get(id);
  const figure = figures.get(id);
  if (!entity || !figure) return;
  const mine = ++turn;
  hush();
  for (const other of figures.values()) other.bubble = undefined;
  chosen = id;
  last = { id, text };
  figure.bubble = { text, until: performance.now() + 120_000 };
  // Making a voice can take a while.
  engage(figure, 20);
  const member = roomMember(figure.who)!;
  show(`${member.as[saved.accent].name}: making the voice…`);
  let problem = '';
  try {
    const answer = await post('speak', { who: figure.who, accent: saved.accent, text, speed: saved.speed });
    if (answer.ok) {
      const wav = await answer.arrayBuffer();
      if (mine !== turn) return;
      show('');
      await voice(entity, wav, mine);
      return;
    }
    problem = (await answer.json().catch(() => ({}))).message ?? 'The voice could not be made.';
  } catch {
    problem = 'The voice could not be played.';
  }
  if (mine !== turn) return;
  show(`${member.as[saved.accent].name}: ${problem}`);
  const index = ROOM_SETS[catMember(figure.who) ? 'cats' : 'people'].members.indexOf(member);
  play(`villager_voice_${index}_${mine % 4}`, { at: head(entity) });
  const lasts = 2000 + text.length * 50;
  figure.bubble.until = performance.now() + lasts;
  await new Promise((r) => setTimeout(r, Math.min(lasts, 3000)));
}

function lineFor(who: RoomId): string {
  const list = info!.lines[who][saved.accent];
  const n = nextLine.get(who) ?? 0;
  nextLine.set(who, n + 1);
  return list[n % list.length]!;
}

const sayNext = (game: ClientGame, id: string) => { const f = figures.get(id); if (f) void say(game, id, lineFor(f.who)); };

const castOf = (game: ClientGame) => [...game.entities.values()].filter((e) => isTalker(e.kind));
const styleName = (style: RoomStyle) => (style === 'real' ? 'Realistic' : style[0]!.toUpperCase() + style.slice(1));

/** Where the visitor appears, reckoned from where somebody stands. */
function home(game: ClientGame): Vec3 | undefined {
  for (const e of castOf(game)) {
    // Those who walk about say where that was.
    if (e.kind === FOLK_KIND) { if (saved.set === 'village') return String(e.state.home).split(' ').map(Number) as Vec3; continue; }
    const spot = ROOM_SETS[saved.set].spots.find((s) => s.id === e.state.who && s.style === e.state.style);
    if (spot) return [e.pos[0] - spot.dx, e.pos[1] - spot.dy, e.pos[2] - spot.dz];
  }
  return undefined;
}

/** The middle of a style's own stage or row, from where the visitor appears. */
function middle(style: RoomStyle): Vec3 {
  const spots = ROOM_SETS[saved.set].spots.filter((s) => s.style === style);
  const mean = (of: (s: (typeof spots)[number]) => number) => spots.reduce((sum, s) => sum + of(s), 0) / spots.length;
  return [mean((s) => s.dx), mean((s) => s.dy), mean((s) => s.dz)];
}

/** Brings the visitor in front of a style's stage, or back to where they appear. The rows of people stay in view from there. */
function goTo(game: ClientGame, style: RoomStyle | ''): void {
  const from = home(game);
  if (!from) return;
  const { player } = game;
  let [x, , z] = from;
  let yaw = 0;
  if (style && saved.set === 'cats') {
    const [cx, , cz] = middle(style);
    const far = Math.hypot(cx, cz);
    const [ux, uz] = [cx / far, cz / far];
    [x, z] = [from[0] + cx - ux * 4.4, from[2] + cz - uz * 4.4];
    yaw = Math.atan2(-ux, -uz);
  }
  player.pos = [x, from[1], z];
  player.vel = [0, 0, 0];
  player.yaw = yaw;
  player.pitch = -0.08;
}

/** Each of the set once, in the chosen style (the first, if none is), one after another. */
async function playAll(game: ClientGame): Promise<void> {
  const village = saved.set === 'village';
  const style = village ? saved.style : styleRow || ROOM_SETS[saved.set].styles[0]!;
  if (styleRow && !village) goTo(game, styleRow);
  for (const { id: who } of ROOM_SETS[saved.set].members) {
    const found = [...figures].find(([id, f]) => f.who === who && f.style === style && game.entities.has(id));
    if (!found) continue;
    const mine = turn + 1;
    await say(game, found[0], lineFor(who));
    // Somebody else was asked meanwhile.
    if (turn !== mine) return;
  }
}

const tellRoom = () => post('set', { set: saved.set, time: saved.time, style: saved.style });

/** Changes the set standing there, without a restart, and opens the panel again once they are there. */
async function choose(game: ClientGame, set: RoomSet): Promise<void> {
  saved.set = set;
  keep();
  turn++;
  hush();
  chosen = last = undefined;
  styleRow = '';
  limitView();
  await tellRoom();
  const { members, spots } = ROOM_SETS[set];
  const many = set === 'village' ? members.length : spots.length;
  const there = () => castOf(game).filter((e) => (e.kind === FOLK_KIND) === (set === 'village') && members.some((m) => m.id === e.state.who)).length === many;
  for (let i = 0; i < 100 && !there(); i++) await new Promise((r) => setTimeout(r, 50));
  goTo(game, '');
  show('');
  panel(game);
}

const nearestTalker = (game: ClientGame, all = castOf(game)) => nearestCast(all, game.player.pos, ROOM_TALK_REACH) ?? nearestCast(all, game.player.pos);

/** Held down to speak: the nearest stops at once and shows that they are listening. */
function listen(game: ClientGame): void {
  const target = nearestTalker(game);
  const figure = target && figures.get(target.id);
  if (!figure) return;
  turn++;
  hush();
  for (const other of figures.values()) other.bubble = undefined;
  figure.bubble = { text: 'Listening…', until: performance.now() + 20_000 };
  engage(figure, 15);
}

async function talk(game: ClientGame, text: string, online: () => Promise<boolean>): Promise<void> {
  const all = castOf(game);
  const target = nearestTalker(game, all);
  const figure = target && figures.get(target.id);
  if (!target || !figure) return;
  const name = roomMember(figure.who)!.as[saved.accent].name;
  game.log(`You to ${name}: ${text}`);
  const mine = ++turn;
  hush();
  figure.bubble = { text: 'Thinking…', until: performance.now() + 30_000 };
  engage(figure, 20);
  try {
    const may = info!.online.length ? await online() : false;
    const answer = await post('answer', { who: figure.who, accent: saved.accent, text, online: may });
    const body = await answer.json() as { text?: string; from?: string; message?: string };
    if (mine !== turn) return;
    if (!answer.ok || !body.text) throw new Error(body.message ?? 'No answer.');
    game.log(`${name}: ${body.text}${body.from === 'written' ? ' (written line)' : ''}`);
    await say(game, target.id, body.text);
  } catch (err) {
    figure.bubble = undefined;
    game.log(`${name}: ${(err as Error).message}`);
  }
}

// ---------- the corner note and the panel ----------

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  made.textContent = text;
  made.className = className;
  return made;
};

let corner: HTMLElement | undefined;
function show(text: string): void {
  status = text;
  const voices = !info?.speech ? 'no speech service' : info.speech.voices.length ? 'voices on' : 'voice not here yet';
  if (corner) corner.textContent = `Villager room · ${ROOM_SETS[saved.set].label} · G: panel · ${saved.accent === 'british' ? 'British' : 'American'} · ${voices}${status ? ` · ${status}` : ''}`;
  const line = document.getElementById('vr-status');
  if (line) line.textContent = status;
}

const keep = () => localStorage.setItem(KEEP, JSON.stringify(saved));

function panel(game: ClientGame): void {
  const all = castOf(game);
  chosen = (chosen && game.entities.has(chosen) ? chosen : undefined) ?? nearestCast(all, game.player.pos)?.id;
  const root = el('div', '', 'villager-panel');
  const row = (...parts: Node[]) => { const r = el('div', '', 'vr-row'); r.append(...parts); root.append(r); };
  const button = (label: string, run: () => void) => { const b = el('button', label); b.type = 'button'; b.onclick = run; return b; };

  /** A list to choose from, and what choosing does. */
  const select = (name: string, options: readonly (readonly [string, string])[], value: string, changed: (value: string) => void) => {
    const list = el('select');
    list.setAttribute('aria-label', name);
    for (const [v, label] of options) { const o = el('option', label); o.value = v; list.append(o); }
    list.value = value;
    list.onchange = () => changed(list.value);
    return list;
  };

  const set = select('Set', ROOM_SET_IDS.map((s) => [s, ROOM_SETS[s].label] as const), saved.set, (v) => void choose(game, v as RoomSet));
  const village = saved.set === 'village';
  const own = ROOM_SETS[saved.set].styles.map((s) => [s, styleName(s)] as const);
  const style = select('Style', village ? own : [['', saved.set === 'cats' ? 'All, from where you appear' : 'All rows'] as const, ...own], village ? saved.style : styleRow, (v) => {
    // In the village it is the style they are all in; elsewhere, which stage or row to see.
    if (village) { saved.style = v as CatStyle; keep(); void tellRoom(); return; }
    styleRow = v as RoomStyle | '';
    goTo(game, styleRow);
    chosen = styleRow ? [...figures].find(([id, f]) => f.style === styleRow && game.entities.has(id))?.[0] : undefined;
    panel(game);
  });
  const time = select('Time of day', Object.keys(ROOM_TIMES).map((t) => [t, styleName(t as RoomStyle)] as const), saved.time, (v) => { saved.time = v as RoomTime; keep(); void tellRoom(); });
  const turntable = el('input');
  turntable.type = 'checkbox';
  turntable.checked = saved.turntable;
  turntable.setAttribute('aria-label', 'Turntable');
  turntable.onchange = () => { saved.turntable = turntable.checked; keep(); };

  const who = el('select');
  who.setAttribute('aria-label', 'Villager');
  for (const e of all) {
    const f = figures.get(e.id)!;
    const option = el('option', village ? roomMember(f.who)!.as[saved.accent].name : `${roomMember(f.who)!.as[saved.accent].name} (${f.style})`);
    option.value = e.id;
    who.append(option);
  }
  who.value = chosen ?? '';
  who.onchange = () => { chosen = who.value; };

  const accent = el('select');
  accent.setAttribute('aria-label', 'Accent');
  for (const a of CAST_ACCENTS) { const o = el('option', a === 'british' ? 'British' : 'American'); o.value = a; accent.append(o); }
  accent.value = saved.accent;
  accent.onchange = () => { saved.accent = accent.value as CastAccent; keep(); show(''); panel(game); };

  const speed = el('input');
  speed.type = 'range';
  speed.min = '0.7';
  speed.max = '1.4';
  speed.step = '0.05';
  speed.value = String(saved.speed);
  speed.setAttribute('aria-label', 'Speed');
  const shown = el('span', `${saved.speed.toFixed(2)}×`);
  speed.oninput = () => { saved.speed = Number(speed.value); shown.textContent = `${saved.speed.toFixed(2)}×`; keep(); };

  const words = el('input');
  words.type = 'text';
  words.maxLength = 300;
  words.placeholder = 'Say this…';
  words.setAttribute('aria-label', 'Say this');
  const sayThis = () => { if (words.value.trim() && who.value) void say(game, who.value, words.value.trim()); };
  // The keys typed here are words, not the game's.
  words.onkeydown = (e) => { if (e.key === 'Escape') return; e.stopPropagation(); if (e.key === 'Enter') sayThis(); };

  root.append(el('h2', 'Villager room'));
  row(el('label', 'Set'), set);
  row(el('label', 'Style'), style);
  row(el('label', 'Villager'), who);
  row(el('label', 'Accent'), accent);
  row(el('label', 'Speed'), speed, shown);
  row(el('label', 'Time of day'), time, el('label', 'Turntable'), turntable);
  row(words, button('Say this', sayThis));
  row(button('Next line', () => sayNext(game, who.value)), button('Replay', () => { if (last) void say(game, last.id, last.text); }), button('Play all', () => { game.closePanel(); void playAll(game); }));
  row(button('Reload voices and models', () => location.reload()), button('Close (Esc)', () => game.closePanel()));
  const note = el('p', status, 'vr-status');
  note.id = 'vr-status';
  root.append(note);
  game.openPanel(root);
}

/** Called once by main.ts: true if this page is to go straight into the room. */
export async function openVillagerRoom(): Promise<boolean> {
  if (!new URLSearchParams(location.search).has('villagers')) return false;
  try { Object.assign(saved, JSON.parse(localStorage.getItem(KEEP) ?? '{}')); } catch { /* as it was */ }
  if (!ROOM_SET_IDS.includes(saved.set)) saved.set = ROOM_SET_IDS[0]!;
  if (!CAT_STYLES.includes(saved.style)) saved.style = VILLAGE_STYLE;
  if (!Object.hasOwn(ROOM_TIMES, saved.time)) saved.time = 'noon';
  if (!CAST_ACCENTS.includes(saved.accent)) saved.accent = 'american';
  if (!(saved.speed >= 0.7 && saved.speed <= 1.4)) saved.speed = 1;
  try {
    await tellRoom();
    const answer = await fetch(`/api/villager-room?accent=${saved.accent}`);
    if (!answer.ok || !answer.headers.get('content-type')?.includes('json')) return false;
    info = await answer.json() as Info;
  } catch {
    return false;
  }
  limitView();
  document.body.classList.add('villager-room');
  corner = el('div', '', 'villager-corner');
  document.body.append(corner);
  show('');
  // The speech service may still be starting.
  setInterval(() => {
    if (info?.speech?.voices.length) return;
    void fetch(`/api/villager-room?accent=${saved.accent}`).then((r) => r.json()).then((now: Info) => { info = now; show(status); }).catch(() => {});
  }, 5000);
  return true;
}

registerClientFeature({
  id: 'villager-room',
  entered(game) {
    if (!info) return;
    const input = document.getElementById('chatinput') as HTMLInputElement;
    input.placeholder = 'Press T and talk to whoever is nearest…';
    game.hint('Click somebody to hear them. T or hold V to talk. G for the panel.', 10);
  },
  mouse(game, button, down, { entity }) {
    if (!info) return;
    // Nothing is built or broken in here.
    if (down && (button === 0 || button === 2) && entity && isTalker(entity.kind)) sayNext(game, entity.id);
    return true;
  },
  key(game, code, down) {
    if (!info || !down || (code !== 'KeyG' && code !== 'KeyV')) return;
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text') return;
    // The microphone is the game's own; this only shows that somebody listens.
    if (code === 'KeyV') { listen(game); return; }
    panel(game);
    return true;
  },
  said(game, text, online) {
    if (!info) return;
    void talk(game, text, online);
    return true;
  },
  frame(game) {
    if (!info) return;
    stageSigns(game);
    music(game);
    if (!audio) return;
    const { listener } = audio.ctx;
    const { eye, direction } = game.player;
    [listener.positionX.value, listener.positionY.value, listener.positionZ.value] = eye;
    [listener.forwardX.value, listener.forwardY.value, listener.forwardZ.value] = direction;
    let mouth = 0;
    if (playing) {
      audio.ear.getFloatTimeDomainData(audio.wave);
      let sum = 0;
      for (const v of audio.wave) sum += v * v;
      mouth = Math.min(1, Math.sqrt(sum / audio.wave.length) * 5);
    }
    for (const [id, figure] of figures) figure.mouth = playing?.id === id ? mouth : 0;
    // The voice goes where its speaker goes.
    const speaker = playing && game.entities.get(playing.id);
    if (speaker) [playing!.panner.positionX.value, playing!.panner.positionY.value, playing!.panner.positionZ.value] = head(speaker);
  },
});

// ---------- the flute, the baskets and the butterfly ----------

/** A short tune of our own for the flute: when each note begins and how long it is, in seconds, and its pitch. */
const TUNE: readonly (readonly [number, number, number])[] = [
  [0, 0.5, 587], [0.55, 0.3, 659], [0.9, 0.9, 880], [1.85, 0.4, 740], [2.3, 0.4, 659], [2.75, 1.1, 587],
  [4.1, 0.3, 440], [4.45, 0.3, 587], [4.8, 0.6, 740], [5.45, 0.6, 988], [6.1, 0.35, 880], [6.5, 1.2, 740],
  [7.9, 0.35, 659], [8.3, 0.35, 740], [8.7, 0.45, 659], [9.2, 1.4, 587],
];
/** How long before it begins again. */
const TUNE_LASTS = 11;
registerSound('villager_flute', {
  layers: TUNE.flatMap(([at, length, freq]) => [
    { wave: 'sine' as const, freq, length, at, gain: 0.22, attack: 0.07, flutter: [5.5, 0.18] as [number, number] },
    { wave: 'triangle' as const, freq: freq * 2, length: length * 0.8, at, gain: 0.025, attack: 0.07 },
  ]),
  gap: 5, far: 40, vary: 0,
});
let nextTune = 0;
function music(game: ClientGame): void {
  const player = [...game.entities.values()].find((e) => e.kind === FOLK_KIND && e.state.pose === 'flute');
  if (!player) { nextTune = 0; return; }
  if (performance.now() < nextTune) return;
  nextTune = performance.now() + TUNE_LASTS * 1000;
  play('villager_flute', { at: head(player) });
}

const lambert = (colour: number) => new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide });

/** A round basket with a handle, in one piece. */
registerEntityModel(BASKET_KIND, () => {
  const tub = new THREE.CylinderGeometry(0.23, 0.17, 0.26, 10, 1, true).translate(0, 0.14, 0);
  const handle = new THREE.TorusGeometry(0.2, 0.022, 5, 12, Math.PI).translate(0, 0.26, 0);
  const floor = new THREE.CircleGeometry(0.17, 10).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  const geometry = mergeGeometries([tub, handle, floor])!;
  for (const part of [tub, handle, floor]) part.dispose();
  const object = new THREE.Group();
  object.add(new THREE.Mesh(geometry, lambert(0xb98a4e)));
  // Held, it is the model of whoever holds it that shows it.
  return { object, update: (view) => { object.visible = !view.state.held; } };
});

/** Two wings that beat. */
registerEntityModel(BUTTERFLY_KIND, () => {
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.03, -0.14, 0, -0.08, -0.1, 0, 0.08, 0, 0, -0.03, 0.14, 0, -0.08, 0.1, 0, 0.08], 3));
  wings.computeVertexNormals();
  const mesh = new THREE.Mesh(wings, lambert(0xf2a23a));
  const object = new THREE.Group();
  object.add(mesh);
  return { object, update: (_view, _dt, { time }) => { mesh.scale.x = 0.25 + 0.75 * Math.abs(Math.sin(time * 11)); } };
});

// ---------- how they look ----------

/** A sign over each stage of the cat people, naming its style. */
const stages = new Map<RoomStyle, THREE.Sprite>();
function stageSigns(game: ClientGame): void {
  if (saved.set !== 'cats') {
    for (const sprite of stages.values()) drop(game.scene, sprite);
    stages.clear();
    return;
  }
  if (stages.size) return;
  const from = home(game);
  if (!from) return;
  for (const style of ROOM_SETS.cats.styles) {
    const [x, , z] = middle(style);
    const sprite = card([styleName(style)], true);
    sprite.scale.multiplyScalar(2);
    sprite.position.set(from[0] + x, from[1] + 2.9, from[2] + z);
    game.scene.add(sprite);
    stages.set(style, sprite);
  }
}

/** A card of words that always faces the visitor. */
function card(rows: readonly string[], heading: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (i: number) => `${i === 0 ? 'bold 34px' : heading ? '24px' : '30px'} system-ui, sans-serif`;
  const wide = Math.max(...rows.map((r, i) => { ctx.font = font(i); return ctx.measureText(r).width; }));
  canvas.width = Math.ceil(wide) + 32;
  canvas.height = 40 * rows.length + 14;
  ctx.fillStyle = heading ? 'rgba(42, 36, 48, 0.82)' : 'rgba(255, 250, 238, 0.96)';
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, 16);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  rows.forEach((row, i) => {
    ctx.font = font(i);
    ctx.fillStyle = heading ? '#fff6e4' : i === 0 ? '#8a4a2f' : '#2a2430';
    ctx.fillText(row, canvas.width / 2, 28 + i * 40);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(canvas.width * 0.0036, canvas.height * 0.0036, 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 10;
  return sprite;
}

const wrap = (text: string, most = 30): string[] => text.split(' ').reduce<string[]>((rows, word) => {
  if (rows.length && `${rows.at(-1)} ${word}`.length <= most) rows[rows.length - 1] += ` ${word}`;
  else rows.push(word);
  return rows;
}, []);

function drop(object: THREE.Object3D, sprite: THREE.Sprite | undefined): undefined {
  if (!sprite) return;
  object.remove(sprite);
  sprite.material.map?.dispose();
  sprite.material.dispose();
}

function villager(entity: EntityView) {
  const who = String(entity.state.who) as RoomId;
  const walks = entity.kind === FOLK_KIND;
  const member = roomMember(who)!;
  const cat = !!catMember(who);
  const figure: Figure = { who, style: entity.state.style as RoomStyle, walks, mouth: 0 };
  figures.set(entity.id, figure);
  const object = new THREE.Group();
  // The model turns on this, on the turntable; signs and bubbles stay.
  const stand = new THREE.Group();
  object.add(stand);
  // For the film (playtest/villager-video.mjs): who this is, and how far up the model reaches, ears and all.
  const told = { id: entity.id, who, style: figure.style, top: 1.7 };
  object.userData.cast = told;
  const light = new CellLight();
  let model: VillagerModel | undefined;
  let gone = false;
  let sign: THREE.Sprite | undefined;
  let signed = '';
  let bubble: THREE.Sprite | undefined;
  let said: Figure['bubble'];
  let posed = '';
  let since = 0;
  let loading = 0;

  /** Brings the model of a style, in place of the one there is. */
  const dress = (style: RoomStyle) => {
    const mine = ++loading;
    figure.style = told.style = style;
    void (cat ? makeCat(who as CatId, style as CatStyle) : makeVillager(who as CastId, style as CastStyle)).then((made) => {
      if (gone || mine !== loading) return made.dispose();
      if (model) { stand.remove(model.object); model.dispose(); }
      model = made;
      made.object.updateMatrixWorld(true);
      const reach = new THREE.Box3().setFromObject(made.object).max.y;
      // A stray part far above isn't the figure.
      told.top = Number.isFinite(reach) ? Math.min(Math.max(reach, made.height), made.height * 1.4 + 0.2) : made.height;
      // It came after the entity did, so it is given the light of its spot here.
      light.on(made.object);
      stand.add(made.object);
      signed = '';
      said = undefined;
    }).catch((err) => console.error(`no model for ${who} ${style}:`, err));
  };
  dress(figure.style);

  return {
    object,
    update(view: EntityView, dt: number, { speed }: { speed: number }) {
      light.at(view.pos[0], view.pos[1] + 1, view.pos[2], dt);
      if (view.state.style !== figure.style) dress(view.state.style as RoomStyle);
      const pose = view.state.pose as CatPose | undefined;
      if (pose !== posed) { posed = pose ?? ''; since = 0; } else since += dt;
      model?.live(dt, { speed, mouth: figure.mouth, ...(pose ? { pose, since, holds: (view.state.holds || undefined) as CatHold | undefined } : {}) });
      stand.rotation.y = saved.turntable && !walks ? stand.rotation.y + dt * 0.6 : 0;
      // A cat's ears stand above its height, and the words go above them.
      const height = model ? (cat ? told.top : model.height) : 1.7;
      if (sign) sign.visible = !figure.bubble;
      if (signed !== saved.accent) {
        signed = saved.accent;
        drop(object, sign);
        const name = member.as[saved.accent].name;
        // In the village, just the name.
        sign = card(walks ? [name] : [name, `${member.age} · ${figure.style} · ${saved.accent === 'british' ? 'British' : 'American'}`], true);
        object.add(sign);
      }
      sign!.position.y = height + 0.2;
      if (figure.bubble && performance.now() > figure.bubble.until) figure.bubble = undefined;
      if (said !== figure.bubble) {
        said = figure.bubble;
        bubble = drop(object, bubble);
        if (said) {
          // In the sign's place, with the name at its head, so that it is in view from close by.
          bubble = card([member.as[saved.accent].name, ...wrap(said.text)], false);
          object.add(bubble);
        }
      }
      if (bubble) bubble.position.y = height + 0.15;
    },
    dispose() {
      gone = true;
      figures.delete(entity.id);
      drop(object, sign);
      drop(object, bubble);
      model?.dispose();
    },
  };
}
registerEntityModel(CAST_KIND, villager);
registerEntityModel(FOLK_KIND, villager);
