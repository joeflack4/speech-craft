/**
 * The villager test room in the page (docs/villager-room.md): one set of villagers with their name signs, their lines
 * said aloud from where they stand, and a small panel to try things with. Opened by `?villagers` on a server that has the room;
 * in any other game none of it runs.
 */
import * as THREE from 'three';
import {
  CAST_ACCENTS, CAST_KIND, ROOM_SETS, ROOM_SET_IDS, ROOM_TALK_REACH, ROOM_TIMES, catMember, nearestCast, roomMember,
  type CastAccent, type CastId, type CastStyle, type CatId, type CatStyle, type EntityView, type RoomId, type RoomSet, type RoomStyle, type RoomTime, type Vec3,
} from '@speech-craft/shared';
import { registerClientFeature, registerEntityModel, type ClientGame } from '../hooks';
import { makeCat } from '../cats';
import { CellLight } from '../light';
import { play } from '../sounds';
import { makeVillager, type VillagerModel } from '../villager-models';
import './villager-room.css';

interface Info {
  lines: Record<RoomId, Record<CastAccent, string[]>>;
  speech: { ready: boolean; voices: string[] } | null;
  /** Who would see what is typed or said, if it may go to a model. */
  online: string[];
}
const KEEP = 'speech-craft-villager-room';
const saved: { set: RoomSet; accent: CastAccent; speed: number; time: RoomTime; turntable: boolean } = { set: 'cats', accent: 'american', speed: 1, time: 'noon', turntable: false };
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

interface Figure { who: RoomId; style: RoomStyle; mouth: number; bubble?: { text: string; until: number } }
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
  if (figure?.bubble) figure.bubble.until = performance.now() + buffer.duration * 1000 + 1500;
  await ended;
  return buffer.duration;
}

const post = (path: string, body: unknown) => fetch(`/api/villager-room/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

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

const castOf = (game: ClientGame) => [...game.entities.values()].filter((e) => e.kind === CAST_KIND);
const styleName = (style: RoomStyle) => (style === 'real' ? 'Realistic' : style[0]!.toUpperCase() + style.slice(1));

/** Where the visitor appears, reckoned from where somebody stands. */
function home(game: ClientGame): Vec3 | undefined {
  for (const e of castOf(game)) {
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
  const style = styleRow || ROOM_SETS[saved.set].styles[0]!;
  if (styleRow) goTo(game, styleRow);
  for (const { id: who } of ROOM_SETS[saved.set].members) {
    const found = [...figures].find(([id, f]) => f.who === who && f.style === style && game.entities.has(id));
    if (!found) continue;
    const mine = turn + 1;
    await say(game, found[0], lineFor(who));
    // Somebody else was asked meanwhile.
    if (turn !== mine) return;
  }
}

const tellRoom = () => post('set', { set: saved.set, time: saved.time });

/** Changes the set standing there, without a restart, and opens the panel again once they are there. */
async function choose(game: ClientGame, set: RoomSet): Promise<void> {
  saved.set = set;
  keep();
  turn++;
  hush();
  chosen = last = undefined;
  styleRow = '';
  await tellRoom();
  const { members, styles } = ROOM_SETS[set];
  const there = () => castOf(game).filter((e) => members.some((m) => m.id === e.state.who)).length === members.length * styles.length;
  for (let i = 0; i < 100 && !there(); i++) await new Promise((r) => setTimeout(r, 50));
  goTo(game, '');
  show('');
  panel(game);
}

async function talk(game: ClientGame, text: string, online: () => Promise<boolean>): Promise<void> {
  const all = castOf(game);
  const target = nearestCast(all, game.player.pos, ROOM_TALK_REACH) ?? nearestCast(all, game.player.pos);
  const figure = target && figures.get(target.id);
  if (!target || !figure) return;
  const name = roomMember(figure.who)!.as[saved.accent].name;
  game.log(`You to ${name}: ${text}`);
  const mine = ++turn;
  hush();
  figure.bubble = { text: '…', until: performance.now() + 30_000 };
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
  const style = select('Style', [['', saved.set === 'cats' ? 'All, from where you appear' : 'All rows'], ...ROOM_SETS[saved.set].styles.map((s) => [s, styleName(s)] as const)], styleRow, (v) => {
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
    const option = el('option', `${roomMember(f.who)!.as[saved.accent].name} (${f.style})`);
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
    if (down && (button === 0 || button === 2) && entity?.kind === CAST_KIND) sayNext(game, entity.id);
    return true;
  },
  key(game, code, down) {
    if (!info || !down || code !== 'KeyG') return;
    if (document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text') return;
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
  },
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

registerEntityModel(CAST_KIND, (entity) => {
  const who = String(entity.state.who) as RoomId;
  const style = entity.state.style as RoomStyle;
  const member = roomMember(who)!;
  const cat = !!catMember(who);
  const figure: Figure = { who, style, mouth: 0 };
  figures.set(entity.id, figure);
  const object = new THREE.Group();
  // The model turns on this, on the turntable; signs and bubbles stay.
  const stand = new THREE.Group();
  object.add(stand);
  // For the film (playtest/villager-video.mjs): who this is, and how far up the model reaches, ears and all.
  const told = { id: entity.id, who, style, top: 1.7 };
  object.userData.cast = told;
  const light = new CellLight();
  let model: VillagerModel | undefined;
  let gone = false;
  let sign: THREE.Sprite | undefined;
  let signed = '';
  let bubble: THREE.Sprite | undefined;
  let said: Figure['bubble'];
  void (cat ? makeCat(who as CatId, style as CatStyle) : makeVillager(who as CastId, style as CastStyle)).then((made) => {
    if (gone) return made.dispose();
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
  return {
    object,
    update(view, dt, { speed }) {
      light.at(view.pos[0], view.pos[1] + 1, view.pos[2], dt);
      model?.live(dt, { speed, mouth: figure.mouth });
      stand.rotation.y = saved.turntable ? stand.rotation.y + dt * 0.6 : 0;
      // A cat's ears stand above its height, and the words go above them.
      const height = model ? (cat ? told.top : model.height) : 1.7;
      if (sign) sign.visible = !figure.bubble;
      if (signed !== saved.accent) {
        signed = saved.accent;
        drop(object, sign);
        sign = card([member.as[saved.accent].name, `${member.age} · ${style} · ${saved.accent === 'british' ? 'British' : 'American'}`], true);
        sign.position.y = height + 0.2;
        object.add(sign);
      }
      if (figure.bubble && performance.now() > figure.bubble.until) figure.bubble = undefined;
      if (said !== figure.bubble) {
        said = figure.bubble;
        bubble = drop(object, bubble);
        if (said) {
          // In the sign's place, with the name at its head, so that it is in view from close by.
          bubble = card([member.as[saved.accent].name, ...wrap(said.text)], false);
          bubble.position.y = height + 0.15;
          object.add(bubble);
        }
      }
    },
    dispose() {
      gone = true;
      figures.delete(entity.id);
      drop(object, sign);
      drop(object, bubble);
      model?.dispose();
    },
  };
});
