import * as THREE from 'three';
import {
  B, BLOCKS, DAY_SECONDS, PROTOCOL, REACH, World, canOpen, defaultSettings, facingFromYaw, featureSettings, friendlyFire, modOn, placement, raycast, writeLook,
  type ClientMessage, type Edit, type PlayerInfo, type PlayerView, type Safety, type Vec3,
} from '@speech-craft/shared';
import { Avatar } from './avatar';
import { Blobs, type Caster } from './blobs';
import { Characters } from './characters';
import { Chunks } from './chunks';
import { Creator, characterButton } from './creator';
import { DETAIL_CHOICES, SlowWatch, levelOf, pixelRatio, viewDistance } from './detail';
import { makeRenderer } from './draws';
import { Entities } from './entities';
import './features';
import { weatherDetail } from './features/weather';
import { countFrame, showFps } from './fps-meter';
import { openVillagerRoom, roomView } from './features/villager-room';
import { bindFullscreen } from './fullscreen';
import { setPipOptions } from './features/pip';
import { openTutorial, tutorialLabel } from './features/tutorial';
import { Friends } from './friends';
import { setLabel } from './label';
import { eventHandlers, features, messageHandlers, type Aim, type ClientFeature, type ClientGame, type HotbarSlot } from './hooks';
import { look as scenery, move } from './look';
import { choiceControl, drawMenuSections, note, para, toggleControl, withInfo } from './menu';
import { setBrightness } from './light';
import { Music } from './music';
import { Net, type Handlers, type NetSocket } from './net';
import { netSign } from './net-sign';
import { Outline } from './outline';
import { capture, LookFilter } from './pointer';
import { Player } from './player';
import { Remotes, people } from './remote';
import { askAgain, me, newServer, whoAmI } from './me';
import { ForParents } from './parents';
import { tabSession } from './session';
import { loadSettings, saveSettings } from './settings';
import { Sky } from './sky';
import { Keys, walk } from './steps';
import { initSounds, setListening } from './sounds';
import { Title } from './title';
import { renderTrace } from './trace';
import { blockIcon, makeAtlas } from './textures';
import { TOUCH_HINT, TOUCH_PLACEHOLDER, onTouch } from './touch';
import { VitalsHud } from './vitals';
import { VoiceInput } from './voice';
import { barWidth, voiceSetup } from './voice-setup';
import { chirpMs, hush, speak } from './say';
import './style.css';

const HELPER = 'Pip';
const CONTROLS: [string, string][] = [
  ['W A S D', 'Walk'], ['Mouse', 'Look'], ['Space', 'Jump / swim'], ['Shift', 'Run (down when flying)'],
  ['F', 'Fly (or tap Space twice)'], ['Left click', 'Break'], ['Right click', 'Place or open'], ['1-9, wheel', 'Pick a block'],
  ['Tab or E', 'Bag, or all blocks'], ['Q', 'Drop one (Ctrl+Q: all)'],
  ['M', 'Map'], ['B', 'Boat on water (creative)'], ['R', 'Plant tray (Defense plants)'], ['T or Enter', 'Type to Pip'], ['Hold V', 'Talk to Pip'], ['H', 'Show / hide Pip'], ['F4', 'How Pip decided'], ['F11', 'Full screen'], ['Esc or P', 'Menu'],
];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const settings = loadSettings();
const characters = new Characters(localStorage, settings.name);
const atlas = makeAtlas();

for (const el of document.querySelectorAll('.controls')) {
  el.innerHTML = CONTROLS.map(([k, what]) => `<kbd>${k}</kbd><span>${what}</span>`).join('');
}

const canvas = $<HTMLCanvasElement>('game');
// Edge smoothing can only be chosen at the start.
const renderer = makeRenderer({ canvas, antialias: settings.detail !== 'low', powerPreference: 'high-performance' });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, 1, 0.08, 800);
camera.rotation.order = 'YXZ';
/** Automatic has found this computer slow. Kept until the page is left. */
let slowed = false;
const lowDetail = () => levelOf(settings.detail, slowed) === 'low';
scenery.calm = settings.calm;
const slowWatch = new SlowWatch();
/** True once the first view is all there, so loading isn't taken for slowness. */
let viewed = false;
const resize = () => {
  scenery.level = levelOf(settings.detail, slowed);
  weatherDetail.low = lowDetail();
  renderer.setPixelRatio(pixelRatio(scenery.level, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

const sky = new Sky(scene);
const remotes = new Remotes(scene);
const avatar = new Avatar(scene);
const entities = new Entities(scene);
const highlight = new Outline(scene);
const blobs = new Blobs(scene);
sky.shadows(renderer, scene, scenery.level === 'high');

let world: World;
let player: Player;
let chunks: Chunks;
let myId = '';
let joined = false;
let dayTime = 0.35;
let worldSettings = defaultSettings();
let worldId = '';
let host = false;

const send = (msg: ClientMessage) => net.send(msg);

// ---------- HUD ----------
const hotbar: number[] = [B.grass, B.dirt, B.stone, B.planks, B.log, B.glass, B.brick, B.lamp, B.wool_red];
let selected = 0;

/** A feature's own hotbar, such as survival's bag, or null for the creative blocks. */
function ownHotbar(): HotbarSlot[] | null {
  if (joined) for (const f of features) { const own = f.hotbar?.(clientGame); if (own) return own; }
  return null;
}
const heldBlock = () => { const own = ownHotbar(); return own ? own[selected].block : hotbar[selected]; };

function drawHotbar(): void {
  const own = ownHotbar();
  $('hotbar').replaceChildren(...hotbar.map((block, i) => {
    const slot = document.createElement('button');
    slot.className = `slot${i === selected ? ' selected' : ''}`;
    const called = own ? own[i].name : BLOCKS[block].name;
    slot.setAttribute('aria-label', called);
    const label = own ? own[i].label : { name: called, lines: [] };
    if (label) setLabel(slot, () => label);
    const number = document.createElement('span');
    number.textContent = String(i + 1);
    slot.append(...(own ? own[i].contents : [blockIcon(atlas, block)]), number);
    slot.onclick = () => select(i);
    return slot;
  }));
}

function select(i: number): void {
  selected = (i + hotbar.length) % hotbar.length;
  drawHotbar();
  flashHint(ownHotbar()?.[selected].name ?? BLOCKS[hotbar[selected]].name);
}

let hintUntil = 0;
function flashHint(text: string, seconds = 2): void {
  $('hint').textContent = text;
  hintUntil = performance.now() + seconds * 1000;
}

function addLog(role: 'user' | 'agent' | 'system', from: string, text: string): void {
  const line = document.createElement('div');
  line.className = role;
  if (role !== 'system') {
    const who = document.createElement('b');
    who.textContent = `${from}: `;
    line.append(who);
  }
  line.append(text); // text nodes only, never HTML
  $('log').append(line);
  while ($('log').children.length > 12) $('log').firstChild!.remove();
  setTimeout(() => line.classList.add('old'), 14_000);
}

let bubbleUntil = 0;
function showBubble(text: string): void {
  $('bubble').textContent = text;
  bubbleUntil = performance.now() + 3000 + text.length * 55;
}

// ---------- talking ----------
const chatInput = $<HTMLInputElement>('chatinput');

function currentView(): PlayerView {
  const hit = raycast(world, player.eye, player.direction, 60);
  return { pos: player.pos, yaw: player.yaw, pitch: player.pitch, hit };
}

let asked = { text: '', at: 0 };
/** True once the helper has turned to what was meant, so later progress doesn't turn it away. */
let looking = false;

function toggleTrace(): void {
  settings.showTrace = !settings.showTrace;
  $('trace').hidden = !settings.showTrace;
  $<HTMLInputElement>('showtrace').checked = settings.showTrace;
  saveSettings(settings);
}

async function submit(text: string): Promise<void> {
  const clean = text.trim();
  if (!clean || !joined) return;
  if (net.state !== 'in') return addLog('system', '', 'Still coming back. Try that again in a moment.');
  if (clean.startsWith('/')) {
    const say = /^\/say\s+(.+)/i.exec(clean);
    if (say) send({ type: 'chat', text: say[1].slice(0, 300) });
    else addLog('system', '', 'Type to talk to Pip, or "/say hello" to talk to other players. Press Esc for help.');
    return;
  }
  // A feature may take the words for itself.
  if (each((f) => f.said?.(clientGame, clean.slice(0, 300), () => parents.mayGoOnline()))) return;
  hush();
  asked = { text: clean.slice(0, 300), at: performance.now() };
  const request = { type: 'agent_request' as const, text: asked.text, view: currentView() };
  send({ ...request, online: await parents.mayGoOnline() });
}

const music = new Music(settings);
initSounds(settings);
const vitals = new VitalsHud(() => send({ type: 'respawn' }));
const title = new Title(settings, (code) => enter(code), () => characters.current.name);
const friends = new Friends((id) => send({ type: 'remove', id }));
/** The other players here, by id. */
const others = new Map<string, PlayerInfo>();
const parents = new ForParents({ opened: () => { keys.releaseAll(performance.now()); release(); }, left: () => { if (playing()) lock(); } });
$('parentsopen').onclick = () => parents.open();
const voice: VoiceInput = new VoiceInput({
  listening(active, how) {
    music.setListening(active);
    setListening(active);
    $('mic').classList.toggle('on', active);
    $('listening').hidden = !active;
    $('listeningto').textContent = how === 'browser' ? "The sound goes to your browser's maker" : me.owner && !me.hosted ? 'The sound stays on this computer' : 'The sound goes to the computer that runs the game';
    avatar.setMood(active ? 'listening' : 'idle');
  },
  interim(text) { chatInput.value = text; },
  final(text) { chatInput.value = ''; void submit(text); },
  problem(message) { chatInput.value = ''; addLog('system', '', message); },
  asking() { release(); flashHint('Choose "Allow", so that Pip can hear you'); },
  level(now) { $('miclevel').style.width = barWidth(now); },
}, () => parents.voice(settings.voiceMode, (message) => addLog('system', '', message), () => {
  // The notice has just closed and the mouse is on its way back to the game: the browser asks after that.
  setTimeout(async () => { if (await voice.prepare()) addLog('system', '', 'Ready! Hold V (or Talk) and speak.'); }, 250);
}), () => settings.microphone);
voiceSetup(settings, (tell, ready) => parents.voice(settings.voiceMode, tell, ready));

$('mic').addEventListener('pointerdown', (e) => { e.preventDefault(); voice.start(); });
for (const type of ['pointerup', 'pointerleave', 'pointercancel']) $('mic').addEventListener(type, () => voice.stop());

// ---------- input state ----------
const keys = new Keys();
let lastSpace = 0;
const menuOpen = () => !$('menu').hidden;
const chatOpen = () => document.activeElement === chatInput;
const panelOpen = () => !$('panel').hidden;
const dead = () => vitals.vitals.dead;
const playing = () => joined && !menuOpen() && $('start').hidden && !chatOpen() && !panelOpen() && !dead() && !parents.isOpen;

const look = new LookFilter();

function lock(): void {
  // Refused in some embedded browsers; keyboard controls still work there.
  capture(canvas, (mode) => look.start(mode));
}

/** True when we let go of the mouse ourselves, so that is not taken as "open the menu". */
let releasing = false;

function release(): void {
  releasing = true;
  // An iPhone's browser has no capture to let go of.
  document.exitPointerLock?.();
}

function openChat(): void {
  keys.releaseAll(performance.now());
  release();
  $('chat').classList.add('open');
  chatInput.focus();
}

function closeChat(relock = true): void {
  chatInput.blur();
  $('chat').classList.remove('open');
  if (relock) lock();
}

chatInput.addEventListener('focus', () => $('chat').classList.add('open'));
chatInput.addEventListener('blur', () => $('chat').classList.remove('open'));
$('chatform').addEventListener('submit', (e) => {
  e.preventDefault();
  void submit(chatInput.value);
  chatInput.value = '';
  closeChat(!parents.isOpen);
});

/**
 * Set when Esc closed something. The browser lets go of the mouse again when Esc comes up, which used to open
 * the menu straight away, so the mouse is captured once the key is up instead.
 */
let captureOnEscUp = false;
/** When that Esc came up. Losing the mouse right after it is the same key press, not a new wish for the menu. */
let escUpAt = -Infinity;

function setMenu(open: boolean, byEsc = false): void {
  keys.releaseAll(performance.now());
  $('menu').hidden = !open;
  if (open) release();
  else if (byEsc) captureOnEscUp = true;
  else if (!panelOpen()) lock();
}

/** What a parent switched off, and who hears what is said to Pip. */
function hold(safety: Safety): void {
  parents.hold(safety);
  chatInput.placeholder = onTouch() ? TOUCH_PLACEHOLDER : `Press T and ask Pip…${safety.chat ? ' (/say to chat with players)' : ''}`;
}

// ---------- features ----------
let panelClosed: (() => void) | undefined;
const clientGame: ClientGame = {
  get me() { return { id: myId, vitals: vitals.vitals, look: characters.look }; },
  get player() { return player; },
  get world() { return world; },
  scene,
  batch: entities.batch,
  get settings() { return worldSettings; },
  get entities() { return entities.views; },
  get heldBlock() { return heldBlock(); },
  get selectedSlot() { return selected; },
  redrawHotbar: drawHotbar,
  get dayTime() { return dayTime; },
  get frameSpan() { return frameSpan; },
  blockIcon: (block) => blockIcon(atlas, block),
  holdBlock: (block) => { hotbar[selected] = block; drawHotbar(); flashHint(BLOCKS[block].name); },
  selectSlot: (slot) => select(slot),
  get panelOpen() { return panelOpen(); },
  get menuOpen() { return menuOpen(); },
  closeMenu: () => { if (menuOpen()) setMenu(false); },
  get host() { return host; },
  get worldId() { return friendCode ? 'friend' : online ? `online:${worldId}` : worldId; },
  mod: (id) => modOn(worldSettings, id),
  options: (feature) => featureSettings(worldSettings, feature),
  send,
  tell: (name, data) => send({ type: 'feature', name, data }),
  changeSettings: (patch) => send({ type: 'settings', patch }),
  edit: (edit) => localEdit(...edit),
  hint: flashHint,
  log: (text) => addLog('system', '', text),
  lantern(strength) {
    const shown = settings.lantern && settings.avatar;
    avatar.flicker = shown ? strength : 0;
    return shown;
  },
  tint: (id, colour, pulse) => vitals.tint(id, colour, pulse),
  music: (id, track) => music.setOverride(id, track),
  openPanel(content, onClose) {
    if (panelOpen()) clientGame.closePanel();
    keys.releaseAll(performance.now());
    $('panel').firstElementChild!.replaceChildren(content);
    $('panel').hidden = false;
    panelClosed = onClose;
    release();
  },
  closePanel(byEsc = false) {
    if (!panelOpen()) return;
    $('panel').hidden = true;
    const closed = panelClosed;
    panelClosed = undefined;
    closed?.();
    if (byEsc) captureOnEscUp = true;
    else if (!dead() && !menuOpen()) lock();
  },
};

/** Runs a hook of every feature. True if any of them returned true. A failing one doesn't stop the game. */
const complained = new Set<string>();
function each(run: (feature: ClientFeature) => boolean | void): boolean {
  let taken = false;
  for (const feature of features) {
    try { if (run(feature) === true) taken = true; } catch (err) {
      if (!complained.has(feature.id)) { complained.add(feature.id); console.error(`feature ${feature.id} failed:`, err); }
    }
  }
  return taken;
}

function aim(button: number): Aim {
  const picked = entities.pick(player.eye, player.direction, REACH);
  // Only a blow is meant for another player: a right click goes past them.
  const other = button === 0 && friendlyFire(worldSettings) ? remotes.pick(player.eye, player.direction, picked?.distance ?? REACH) : null;
  const block = raycast(world, player.eye, player.direction, 6, false);
  // Whether the player or entity is in front of the block.
  const near = other ?? picked;
  const wall = near && raycast(world, player.eye, player.direction, Math.max(0, near.distance - 0.01), false);
  if (other && !wall) return { entity: null, block: null, player: other.id };
  return { entity: picked && !wall ? picked.entity : null, block };
}

/** The world events going on, to be stopped before the world is taken afresh. */
const going = new Map<string, Record<string, unknown>>();

function worldEvent(name: string, active: boolean, payload: Record<string, unknown>, elapsed: number): void {
  if (active) going.set(name, payload); else going.delete(name);
  for (const handler of eventHandlers.get(name) ?? []) {
    try { if (active) handler.start?.(clientGame, payload, elapsed); else handler.stop?.(clientGame, payload); } catch (err) { console.error(`event ${name} failed:`, err); }
  }
}

function toggleAvatar(): void {
  settings.avatar = !settings.avatar;
  avatar.visible = settings.avatar;
  $<HTMLInputElement>('avatar').checked = settings.avatar;
  setPipOptions(settings, avatar);
  saveSettings(settings);
  flashHint(settings.avatar ? 'Pip is here' : 'Pip is hiding (still listening to chat)');
}

function toggleFly(): void {
  // Even a moment of flying would be a jump in the air.
  if (worldSettings.mode !== 'creative') return;
  player.flying = !player.flying;
  player.vel[1] = 0;
  flashHint(player.flying ? 'Flying: Space up, Shift down' : 'Walking');
}

/** Tab opens and closes the bag or the blocks, as E does. */
const codeOf = (e: KeyboardEvent): string => (e.code === 'Tab' ? 'KeyE' : e.code === 'KeyQ' && e.ctrlKey ? 'Ctrl+KeyQ' : e.code);

addEventListener('keydown', (e) => {
  if (!joined || !$('start').hidden || dead()) return;
  if (panelOpen()) { if (e.key === 'Escape') { e.preventDefault(); clientGame.closePanel(true); } else if (!e.repeat && each((f) => f.key?.(clientGame, codeOf(e), true, e.timeStamp))) e.preventDefault(); return; }
  if (chatOpen()) { if (e.key === 'Escape') { closeChat(false); captureOnEscUp = true; } return; }
  if (menuOpen()) { if (e.key === 'Escape' || e.code === 'KeyP') setMenu(false, e.key === 'Escape'); return; }
  // Ctrl+Q is the game's: it throws down a whole stack.
  if ((e.ctrlKey && e.code !== 'KeyQ') || e.metaKey || e.altKey) return;
  if (e.code === 'KeyT' || e.code === 'Enter') { e.preventDefault(); openChat(); return; }
  if (e.code === 'Slash') { e.preventDefault(); openChat(); chatInput.value = '/'; return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { setMenu(true); return; }
  if (e.code === 'F4' || e.code === 'F3') { e.preventDefault(); toggleTrace(); return; }
  if (e.repeat) return;
  if (each((f) => f.key?.(clientGame, codeOf(e), true, e.timeStamp))) { e.preventDefault(); return; }
  if (e.code === 'KeyV') voice.start();
  if (e.code === 'KeyH') toggleAvatar();
  if (e.code === 'KeyF') toggleFly();
  if (/^Digit[1-9]$/.test(e.code)) select(Number(e.code.slice(5)) - 1);
  if (e.code === 'Space') {
    e.preventDefault();
    // By when the keys went down, not by when a slow page got to them.
    if (e.timeStamp - lastSpace < 280) toggleFly();
    lastSpace = e.timeStamp;
  }
  keys.down(e.code, e.timeStamp);
});
addEventListener('keyup', (e) => {
  keys.up(e.code, e.timeStamp);
  if (e.key === 'Escape' && captureOnEscUp) {
    captureOnEscUp = false;
    // A moment later: the browser may still be dealing with this same Esc, and would let go of the mouse again.
    escUpAt = performance.now();
    setTimeout(() => { if (playing() && document.pointerLockElement !== canvas) lock(); }, 90);
  }
  if (e.code === 'KeyV') voice.stop();
  if (playing()) each((f) => f.key?.(clientGame, codeOf(e), false, e.timeStamp));
});
addEventListener('blur', () => { keys.releaseAll(performance.now()); voice.stop(); });

addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  const k = 0.0023 * settings.sensitivity;
  const [dx, dy] = look.take(e.movementX, e.movementY, innerWidth, innerHeight);
  player.yaw -= dx * k;
  player.pitch = Math.max(-1.55, Math.min(1.55, player.pitch - dy * k));
});

function localEdit(x: number, y: number, z: number, block: number): void {
  // It would never reach the server, and be gone again on coming back.
  if (net.state !== 'in') return flashHint('Coming back…');
  each((f) => f.editing?.(clientGame, [x, y, z, block]));
  chunks.apply([[x, y, z, block]]);
  send({ type: 'edit', x, y, z, block });
  each((f) => f.edited?.(clientGame, [x, y, z, block]));
}

canvas.addEventListener('mousedown', (e) => {
  if (!playing()) { if (chatOpen()) closeChat(); return; }
  if (document.pointerLockElement !== canvas) { lock(); return; }
  const target = aim(e.button);
  if (each((f) => f.mouse?.(clientGame, e.button, true, target))) return;
  if (target.player) return clientGame.tell('friendly-fire:hit', { id: target.player });
  if (target.entity) {
    if (e.button === 0) send({ type: 'attack', id: target.entity.id });
    else if (e.button === 2) send({ type: 'interact', id: target.entity.id });
    return;
  }
  const hit = target.block;
  if (!hit) return;
  if (e.button === 0) {
    if (hit.block[1] > 1) localEdit(...hit.block, B.air);
  } else if (e.button === 2) {
    // Doors, gates and trapdoors are opened by the server, so that everyone sees it.
    if (canOpen(world.getBlock(...hit.block))) return send({ type: 'interact', block: hit.block });
    const edits = placement((x, y, z) => world.getBlock(x, y, z), hotbar[selected], facingFromYaw(player.yaw), hit);
    if (typeof edits === 'string') { if (edits) flashHint(edits); return; }
    // Only the first is sent: the server adds the top of a door.
    if (!player.blockedBy(edits)) localEdit(...edits[0]);
  }
});
addEventListener('mouseup', (e) => { if (playing()) { const target = aim(e.button); each((f) => f.mouse?.(clientGame, e.button, false, target)); } });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('wheel', (e) => { if (playing()) select(selected + Math.sign(e.deltaY)); }, { passive: true });
let hadLock = false;
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  // Esc releases the mouse; treat that as "open the menu" unless we released it for chat.
  // The flag matters because this event can arrive before the chat box has taken focus.
  if (locked) releasing = false;
  else if (hadLock && !releasing && playing() && performance.now() - escUpAt > 400) setMenu(true);
  hadLock = locked;
});

// ---------- menu ----------
function bindMenu(): void {
  const distance = $<HTMLInputElement>('distance');
  const sensitivity = $<HTMLInputElement>('sensitivity');
  const avatarBox = $<HTMLInputElement>('avatar');
  const voiceBox = $<HTMLInputElement>('helpervoice');
  const brightness = $<HTMLInputElement>('brightness');
  const mode = $<HTMLSelectElement>('voicemode');
  distance.value = String(settings.renderDistance);
  $('distanceout').textContent = distance.value;
  sensitivity.value = String(settings.sensitivity);
  brightness.value = String(Math.round(settings.brightness * 100));
  setBrightness(settings.brightness);
  brightness.oninput = () => { settings.brightness = Number(brightness.value) / 100; setBrightness(settings.brightness); saveSettings(settings); };
  avatarBox.checked = avatar.visible = settings.avatar;
  voiceBox.checked = settings.helperVoice;
  const lanternBox = $<HTMLInputElement>('lantern');
  lanternBox.checked = settings.lantern;
  lanternBox.onchange = () => { settings.lantern = lanternBox.checked; saveSettings(settings); };
  const voiceVolume = $<HTMLInputElement>('voicevolume');
  const showVoiceVolume = () => { $('voicevolumeout').textContent = `${voiceVolume.value}%`; };
  voiceVolume.value = String(Math.round(settings.voiceVolume * 100));
  showVoiceVolume();
  voiceVolume.oninput = () => { settings.voiceVolume = Number(voiceVolume.value) / 100; showVoiceVolume(); saveSettings(settings); };
  mode.value = settings.voiceMode;
  distance.oninput = () => {
    settings.renderDistance = Number(distance.value);
    settings.distancePicked = true;
    $('distanceout').textContent = distance.value;
    applyDistance();
    saveSettings(settings);
  };
  $('detailrow').replaceChildren(withInfo(choiceControl('Detail', settings.detail, DETAIL_CHOICES, (id) => {
    settings.detail = id as typeof settings.detail;
    saveSettings(settings);
    applyDetail();
  }), 'Detail', () => [
    para('**High** adds real shadows from the sun, for a computer that has strength to spare.'),
    para('**Low** helps a slow computer: the picture is a bit softer, and you see less far unless you have chosen how far.'),
    para('**Automatic** turns to Low by itself if the game stays slow, and tells you.'),
    para('Creatures, plants, light and warnings are always there. Edges stop being smoothed the next time the game starts in Low.'),
  ]), toggleControl('Less movement', settings.calm, (on) => {
    settings.calm = scenery.calm = on;
    saveSettings(settings);
  }), note('Stops leaves and flowers swaying, and clouds and water drifting.'), toggleControl('Show frames per second (FPS)', settings.showFps, (on) => {
    settings.showFps = on;
    showFps(on);
    saveSettings(settings);
  }));
  showFps(settings.showFps);
  sensitivity.oninput = () => { settings.sensitivity = Number(sensitivity.value); saveSettings(settings); };
  avatarBox.onchange = () => toggleAvatar();
  const otherPips = $<HTMLInputElement>('otherpips');
  otherPips.checked = settings.otherPips;
  otherPips.onchange = () => { settings.otherPips = otherPips.checked; setPipOptions(settings, avatar); saveSettings(settings); };
  const look = $<HTMLSelectElement>('piplook');
  const fights = $<HTMLInputElement>('pipfights');
  look.value = settings.pipLook;
  fights.checked = settings.pipFights;
  look.onchange = () => { settings.pipLook = look.value as typeof settings.pipLook; setPipOptions(settings, avatar); saveSettings(settings); };
  fights.onchange = () => { settings.pipFights = fights.checked; setPipOptions(settings, avatar); saveSettings(settings); };
  setPipOptions(settings, avatar);
  voiceBox.onchange = () => { settings.helperVoice = voiceBox.checked; if (!voiceBox.checked) hush(); saveSettings(settings); };
  mode.onchange = () => { settings.voiceMode = mode.value as typeof settings.voiceMode; saveSettings(settings); };
  $<HTMLInputElement>('showtrace').checked = settings.showTrace;
  $('trace').hidden = !settings.showTrace;
  $('trace').replaceChildren('Ask Pip something to see how it decides.');
  $('showtrace').onchange = () => toggleTrace();
  bindFullscreen($<HTMLInputElement>('fullscreen'));
  $('resume').onclick = () => setMenu(false);
  // Only shown on a touch screen, which has no Esc key.
  $('touchmenu').onclick = () => setMenu(true);
  // The server saves the world when its last player leaves.
  $('home').onclick = () => void net.leave().then(() => location.reload());
  // A web page can't close its own tab, so only the desktop app has this one.
  $('exit').hidden = !navigator.userAgent.includes('Electron/');
  $('exit').onclick = () => window.close();
}

function applyDistance(): void {
  // The developer's villager room asks for a short view in its village; anywhere else the limit is none.
  const distance = Math.min(roomView.limit, viewDistance(lowDetail(), settings.renderDistance, settings.distancePicked));
  sky.setDistance(distance);
  if (chunks) chunks.distance = distance;
}

function applyDetail(): void {
  resize();
  applyDistance();
  chunks?.dress();
  sky.shadows(renderer, scene, scenery.level === 'high');
}

function watchSpeed(now: number): void {
  viewed ||= !!chunks && chunks.loaded > 0 && chunks.pending === 0;
  if (!slowWatch.frame(now, settings.detail === 'auto' && viewed && document.visibilityState === 'visible')) return;
  slowed = true;
  applyDetail();
  addLog('system', '', 'The game was slow, so I turned the detail down. You can change Detail in the menu (Esc).');
}

// ---------- network ----------
// Big builds appear over about a second; later edits wait their turn so order is kept.
const editQueue: Edit[][] = [];
let nextSlice = 0;

function queueEdits(edits: Edit[], animate: boolean): void {
  // A tab behind another, or a covered window, draws no frames, so nothing would move the player. Fall now.
  if (performance.now() - last > 1000) {
    chunks.apply([...editQueue.splice(0).flat(), ...edits]);
    if (dead()) return;
    player.settle();
    send({ type: 'state', pos: player.pos as Vec3, yaw: player.yaw, pitch: player.pitch });
    return;
  }
  if (animate && edits.length > 60) {
    const sorted = [...edits].sort((a, b) => a[1] - b[1]);
    const size = Math.ceil(sorted.length / 12);
    if (!editQueue.length) nextSlice = 0;
    for (let i = 0; i < sorted.length; i += size) editQueue.push(sorted.slice(i, i + size));
  } else if (editQueue.length) editQueue.push(edits);
  else chunks.apply(edits);
}

/** Takes out what the server is about to tell us afresh. */
function clearWorld(): void {
  for (const [name, payload] of [...going]) worldEvent(name, false, payload, 0);
  for (const id of others.keys()) remotes.remove(id);
  others.clear();
  for (const id of [...entities.views.keys()]) entities.remove(id, false);
  editQueue.length = 0;
  $('thinking').hidden = true;
}

const handlers: Handlers = {
  welcome(msg) {
    // Coming back: we were already in this world.
    const before = joined ? player : null;
    if (before) clearWorld();
    myId = msg.id;
    dayTime = msg.time;
    world = new World(msg.seed, msg.gen);
    world.apply(msg.edits);
    player = new Player(world);
    player.pos = [...msg.spawn];
    if (before) {
      // The same player carries on where they are; a new one starts at the spawn, looking the same way.
      if (msg.resumed) Object.assign(player, { pos: before.pos, vel: before.vel, flying: before.flying });
      Object.assign(player, { yaw: before.yaw, pitch: before.pitch });
      chunks.reset(world, msg.seed, msg.edits);
    } else chunks = new Chunks(scene, world, atlas, msg.seed, msg.edits);
    applyDistance();
    msg.players.forEach((p) => { remotes.add(p); others.set(p.id, p); });
    friends.entered(msg.world, friendCode ? 'friend' : online ? 'online' : '', msg.host);
    friends.showPlayers([...others.values()]);
    joined = true;
    worldSettings = msg.settings;
    worldId = msg.world;
    host = msg.host;
    hold(msg.safety);
    msg.entities.forEach((entity) => entities.add(entity));
    vitals.set(msg.vitals, true);
    if (before && !msg.vitals.dead) vitals.showDeath(null);
    drawMenuSections($('menu'), clientGame);
    // A resumed player's features keep what they know.
    if (before && msg.resumed) each((f) => f.settingsChanged?.(clientGame));
    else each((f) => f.entered?.(clientGame));
    for (const e of msg.events) worldEvent(e.name, true, e.payload, e.elapsed);
    drawHotbar();
    if (before) return addLog('system', '', 'Back in the world.');
    // The developer's villager room has no Pip to greet anybody.
    if (inVillagerRoom) return;
    flashHint(onTouch() ? TOUCH_HINT : 'Point somewhere, press T and say "build me a house here"', 8);
    addLog('agent', HELPER, `Hi ${msg.name}! I'm ${HELPER}. ${onTouch() ? 'Ask' : 'Point somewhere and ask'} me to build something.`);
  },
  player_join(msg) { remotes.add(msg.player); others.set(msg.player.id, msg.player); friends.showPlayers([...others.values()]); },
  player_leave(msg) { remotes.remove(msg.id); others.delete(msg.id); friends.showPlayers([...others.values()]); },
  character({ id, name, look }) {
    // Your own is drawn from your characters: this is only for the others.
    const other = others.get(id);
    if (!other) return;
    others.set(id, { ...other, name, look });
    remotes.change(id, name, look);
    friends.showPlayers([...others.values()]);
  },
  player_state(msg) { remotes.move(msg.id, msg); },
  edits(msg) { queueEdits(msg.edits, msg.source === 'agent'); },
  chat(msg) { addLog(msg.role, msg.from, msg.text); },
  time(msg) { dayTime = msg.time; },
  safety(msg) { hold(msg.safety); },
  entity_spawn(msg) { msg.entities.forEach((entity) => entities.add(entity)); },
  entity_update(msg) { msg.changes.forEach((change) => entities.change(change)); },
  entity_remove(msg) { msg.ids.forEach((id) => entities.remove(id, msg.died)); },
  entity_damage(msg) { entities.hit(msg.id, msg.hp); },
  vitals(msg) { vitals.set(msg.vitals); each((f) => f.vitalsChanged?.(clientGame)); },
  player_damage(msg) {
    if (msg.id !== myId) {
      remotes.hurt(msg.id);
      return;
    }
    vitals.flashHurt();
    if (msg.push) player.push(msg.push);
  },
  player_death(msg) {
    if (msg.id !== myId) { remotes.out(msg.id, true); addLog('system', '', `${msg.name} ran out of hearts (${msg.cause}).`); return; }
    keys.clear();
    closeChat(false);
    clientGame.closePanel();
    $('menu').hidden = true;
    vitals.showDeath(msg.cause);
    release();
    each((f) => f.died?.(clientGame, msg.cause));
  },
  player_respawn(msg) {
    if (msg.id !== myId) return remotes.out(msg.id, false);
    vitals.showDeath(null);
    lock();
    each((f) => f.respawned?.(clientGame));
  },
  settings(msg) {
    worldSettings = msg.settings;
    // Nothing of a mod that is now off stays in the creative hotbar.
    hotbar.forEach((b, i) => { const mod = BLOCKS[b].mod; if (mod && !modOn(worldSettings, mod)) hotbar[i] = B.grass; });
    drawHotbar();
    drawMenuSections($('menu'), clientGame);
    each((f) => f.settingsChanged?.(clientGame));
  },
  world_event(msg) { worldEvent(msg.name, msg.active, msg.payload, msg.elapsed); },
  feature(msg) { try { messageHandlers.get(msg.name)?.(clientGame, msg.data); } catch (err) { console.error(`message ${msg.name} failed:`, err); } },
  teleport(msg) { player.pos = [...msg.pos]; player.vel = [0, 0, 0]; },
  give(msg) { hotbar[selected] = msg.block; drawHotbar(); },
  // The server is from another version than this page.
  reload() {
    net.stop();
    location.reload();
  },
  removed() {
    net.stop();
    sessionStorage.setItem(GOODBYE, 'Thank you for playing! The host has ended your visit this time. What you built is still there.');
    location.reload();
  },
  error(msg) {
    if (joined) addLog('system', '', msg.message);
  },
  agent_event(msg) {
    const mine = msg.requesterId === myId;
    if (msg.stage === 'thinking') {
      if (!mine) return;
      $('thinking').hidden = false;
      $('thinking').textContent = `${HELPER} is thinking…`;
      if (looking) return;
      avatar.setMood('thinking', 60);
      const hit = raycast(world, player.eye, player.direction, 60);
      avatar.lookAtThing(hit?.block ?? null, 30);
      return;
    }
    if (msg.stage === 'focus') {
      if (!mine) return;
      looking = true;
      avatar.setMood('neutral', 30);
      avatar.lookAtThing(msg.focusPosition, 30);
      return;
    }
    addLog('agent', HELPER, msg.reply);
    if (!mine) return;
    looking = false;
    each((f) => f.pipDid?.(clientGame, msg.results));
    $('thinking').hidden = true;
    avatar.setMood(msg.emote === 'neutral' ? 'idle' : msg.emote, 4);
    // Fly over only when something changed; for plain chat, stay by the player and face them.
    avatar.lookAtThing(msg.results.length ? (msg.focusPosition ?? null) : null, 4);
    showBubble(msg.reply);
    // A moment later than Pip's chirp, so they don't talk over each other.
    if (settings.helperVoice) speak(msg.reply, settings.voiceVolume, chirpMs(msg.emote, settings));
    renderTrace($('trace'), { text: asked.text, reply: msg.reply, results: msg.results, trace: msg.trace, ms: performance.now() - asked.at });
  },
};

/** The code we joined a friend with, or '' in our own world. */
let friendCode = '';
/** In a world of the web version, through the app's own server. */
let online = false;
/** A world to open other than the one picked in the list: the tutorial's. */
let wantedWorld = '';
/** Kept over the reload that goes back to the title screen. */
const GOODBYE = 'speech-craft-goodbye';

const net = new Net({
  open: (url) => new WebSocket(url) as unknown as NetSocket,
  handlers,
  before: (msg) => { if (joined) each((f) => f.message?.(clientGame, msg)); },
  // A friend's game, and a server from before this, are left to the reload below.
  comesBack: () => !friendCode && (online || newServer),
  lost() {
    clientGame.closePanel();
    addLog('system', '', 'Lost the connection to the world. Coming back…');
  },
  failed(tries) {
    // A server that restarted may want the invite code again, which only the title screen asks for.
    if (tries >= 2) void askAgain().then(({ needsCode }) => {
      if (!needsCode || net.state !== 'back') return;
      net.stop();
      sessionStorage.setItem(GOODBYE, 'Type the invite code again to come back.');
      location.reload();
    });
  },
  closed({ wasIn, refusal }) {
    if (friendCode && joined && !refusal) {
      sessionStorage.setItem(GOODBYE, "Your friend's game has closed.");
      location.reload();
      return;
    }
    const why = refusal || (friendCode ? "Couldn't join your friend's game." : online ? "The online game can't be reached just now. Try again in a little while." : '');
    // Turned away after playing: the reason is shown on a fresh title screen.
    if (why && wasIn) {
      sessionStorage.setItem(GOODBYE, why);
      location.reload();
      return;
    }
    if (why) {
      release();
      music.leaveGame();
      $('start').hidden = false;
      title.problem(why);
      return;
    }
    joined = false;
    addLog('system', '', 'Lost the connection to the world. Trying again…');
    // A reload gets a clean copy of the world once the server is back.
    const retry = async () => {
      try { if ((await fetch('/api/health')).ok) return location.reload(); } catch { /* still down */ }
      setTimeout(retry, 2000);
    };
    setTimeout(retry, 2000);
  },
});

/** Who the server is told we are. */
const myself = () => ({ name: characters.current.name, look: writeLook(characters.look) });

function connect(): void {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${friendCode ? `/join?code=${encodeURIComponent(friendCode)}` : online ? '/online' : '/ws'}`;
  net.connect(url, () => ({ type: 'hello', ...myself(), session: tabSession(friendCode ? 'friend' : online ? 'online' : 'here'), world: wantedWorld || title.world, v: PROTOCOL }));
}

/** Leaves the title screen for the picked world, or for a friend's, or for an online one. */
function enter(code = '', worldToOpen = '', far = false): void {
  friendCode = code;
  online = far;
  wantedWorld = worldToOpen;
  $('start').hidden = true;
  title.problem('');
  music.enterGame();
  connect();
  lock();
}
$('play').addEventListener('click', () => void title.ready().then((ready) => { if (ready) enter('', title.world, title.online); }));
$('tutorialstart').textContent = tutorialLabel();
$('tutorialstart').onclick = async () => {
  const button = $<HTMLButtonElement>('tutorialstart');
  button.disabled = true;
  try { enter('', await openTutorial()); } catch (err) { console.error(err); title.problem("The tutorial couldn't be opened. Try again."); } finally { button.disabled = false; }
};
title.problem(sessionStorage.getItem(GOODBYE) ?? '');
sessionStorage.removeItem(GOODBYE);

bindMenu();
// The developer's villager room goes straight in, with Pip out of the way and no music over the voices.
let inVillagerRoom = false;
roomView.changed = applyDistance;
void openVillagerRoom().then((open) => {
  if (!open) return;
  inVillagerRoom = true;
  settings.avatar = false;
  settings.music = false;
  avatar.visible = false;
  enter('', 'main');
});
const creator = new Creator(characters);
const showMe = ['character', 'menucharacter'].map((id) => characterButton($(id), characters, creator));
characters.changed = () => {
  for (const show of showMe) show();
  if (joined) send({ type: 'character', ...myself() });
};
drawHotbar();
void whoAmI();
// No ping on the computer that runs the game, or through a friend's game, where it would measure nothing.
netSign(net, () => ({ measure: !friendCode, ping: online || !me.owner || me.hosted, online }));

// ---------- loop ----------
let last = performance.now();
let sinceState = 0;
let fps = 60;
let worstFrame = 0;
/** The stretch of time the frame being drawn covers, for what is steered. */
let frameSpan: [number, number] = [0, 0];

function shadowCasters(): Caster[] {
  const casters: Caster[] = dead() ? [] : [[...player.pos, 0.42]];
  if (avatar.visible) casters.push([avatar.root.position.x, avatar.root.position.y, avatar.root.position.z, avatar.look === 'friend' ? 0.4 : 0.32]);
  return remotes.casters(entities.casters(casters));
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  const elapsed = (now - last) / 1000;
  // For what only moves on screen. What the player steers takes the whole stretch, in short steps (steps.ts).
  const dt = Math.min(0.05, Math.max(0, elapsed));
  frameSpan = [last, now];
  last = now;
  // Keys don't steer while something else has them.
  if (!playing()) keys.releaseAll(frameSpan[0]);
  const steps = keys.steps(...frameSpan);
  if (elapsed > 0) fps += (1 / elapsed - fps) * 0.05;
  worstFrame = Math.max(worstFrame, elapsed * 1000);
  if (!player) { renderer.render(scene, camera); return; }
  watchSpeed(now);
  countFrame(now);

  // Catch up if frames are slow (for example a background tab), so builds never crawl.
  if (editQueue.length && now >= nextSlice) {
    const due = Math.max(1, Math.floor((now - nextSlice) / 80));
    chunks.apply(editQueue.splice(0, nextSlice ? due : 1).flat());
    nextSlice = now + 80;
  }
  if (!dead()) walk(player, steps);
  camera.position.set(...player.eye);
  camera.rotation.set(player.pitch, player.yaw, 0);
  chunks.update(player.pos[0], player.pos[2]);
  move(dt);
  // By the clock, not by `dt`: a page that draws slowly or was in the background would fall behind the server's day.
  dayTime = (dayTime + Math.max(0, elapsed) / DAY_SECONDS) % 1;
  sky.under = !chunks.lightAt(...(camera.position.toArray().map(Math.floor) as Vec3))[0];
  sky.update(dayTime, camera.position);
  remotes.update(dt);
  entities.update(dt);
  vitals.update(worldSettings.mode);
  each((f) => f.frame?.(clientGame, dt));
  avatar.update(dt, camera.position, player.yaw, world, player.pos);

  const hit = raycast(world, player.eye, player.direction, 6, false);
  highlight.show(world, hit?.block);

  // By the clock, so that a slow page tells the server as often as it can.
  sinceState += Math.max(0, elapsed);
  if (sinceState > 0.1 && joined) {
    sinceState = 0;
    send({ type: 'state', pos: player.pos as Vec3, yaw: player.yaw, pitch: player.pitch });
  }

  if (now > hintUntil) $('hint').textContent = onTouch() ? TOUCH_HINT : document.pointerLockElement === canvas ? `Tab: ${worldSettings.mode === 'survival' ? 'bag' : 'blocks'}   T: ask Pip   V: talk   Esc: menu` : 'Click the world to look around';

  const bubble = $('bubble');
  bubble.hidden = now > bubbleUntil || !settings.avatar;
  if (!bubble.hidden) {
    const p = avatar.headPosition.project(camera);
    const behind = p.z > 1;
    const x = behind ? innerWidth - 180 : ((p.x + 1) / 2) * innerWidth;
    const y = behind ? innerHeight / 2 : ((1 - p.y) / 2) * innerHeight;
    bubble.style.left = `${Math.max(170, Math.min(innerWidth - 170, x))}px`;
    bubble.style.top = `${Math.max(150, Math.min(innerHeight - 170, y))}px`;
  }
  entities.draw(camera);
  if (lowDetail()) blobs.hide();
  else blobs.draw(world, shadowCasters());
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

/** Handy in the browser console when debugging. */
(window as any).speechcraft = {
  get player() { return player; },
  get world() { return world; },
  get game() { return clientGame; },
  /** For tests: our own Pip, to see what it has on. */
  get pip() { return avatar; },
  submit,
  /** For tests: the connection's state, and where the other players are drawn. */
  get connection() { return net.state; },
  get me() { return myId; },
  get others() { return [...people].map(([id, { name, group }]) => ({ id, name, pos: group.position.toArray() })); },
  lightAt: (x: number, y: number, z: number) => chunks?.lightAt(x, y, z),
  stats: () => ({ fps: Math.round(fps), worstFrameMs: Math.round(worstFrame), chunks: chunks?.loaded, pending: chunks?.pending, others: remotes.count, draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  resetWorst: () => { worstFrame = 0; },
};
