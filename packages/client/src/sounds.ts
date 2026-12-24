/**
 * Plays the sounds of sound-recipes.ts with Web Audio. Any feature can use `play`, and add its own with `registerSound`.
 * Sounds with a place get quieter with distance and come from that side. There is a cap on how many play at once, a
 * limiter at the end, and silence until the first click or key press, as browsers require.
 */
import type { Vec3 } from '@speech-craft/shared';
import { lengthOf, RECIPES, type Layer, type Recipe } from './sound-recipes';
import { saveSettings, type Settings } from './settings';

export const MAX_VOICES = 14;
/** Room kept above that for warnings. */
export const MAX_IMPORTANT = 20;
const DEFAULT_GAP = 0.06;
const DEFAULT_FAR = 18;
/** speechSynthesis can get stuck saying it is speaking; after this long, stop believing it. */
const LONGEST_SPEECH = 60;

/** Which sounds are going, so that they are not too many or stacked in the same moment. */
export class Voices {
  private ends: number[] = [];
  private readonly last = new Map<string, number>();

  take(name: string, now: number, seconds: number, gap = DEFAULT_GAP, important = false): boolean {
    this.ends = this.ends.filter((end) => end > now);
    if (now - (this.last.get(name) ?? -Infinity) < gap || this.ends.length >= (important ? MAX_IMPORTANT : MAX_VOICES)) return false;
    this.last.set(name, now);
    this.ends.push(now + seconds);
    return true;
  }
}

/** How a sound at `at` reaches someone at `from` looking along `yaw`: loudness, side (-1 left) and whether it is behind. */
export function hearing(from: Vec3, yaw: number, at: Vec3, far: number): { gain: number; pan: number; behind: boolean } {
  const [dx, dy, dz] = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
  const distance = Math.hypot(dx, dy, dz);
  const near = Math.max(0, Math.min(1, 1 - (distance - 2) / (far - 2)));
  const flat = Math.hypot(dx, dz);
  if (flat < 0.5) return { gain: near * near, pan: 0, behind: false };
  const right = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / flat;
  const ahead = (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / flat;
  return { gain: near * near, pan: right * 0.85 * Math.min(1, flat / 3), behind: ahead < -0.3 };
}

/** The volume of everything. Squared, because ears hear loudness on a curve. */
export const level = (s: Pick<Settings, 'sounds' | 'soundVolume'>): number => (s.sounds ? Math.max(0, Math.min(1, s.soundVolume)) ** 2 : 0);

const recipes = new Map<string, Recipe>(Object.entries(RECIPES));
export function registerSound(name: string, recipe: Recipe): void {
  if (recipes.has(name)) throw new Error(`Sound "${name}" is registered twice`);
  recipes.set(name, recipe);
}
export const soundNames = (): string[] => [...recipes.keys()];
export const soundRecipe = (name: string): Recipe | undefined => recipes.get(name);

// ---------- making the noise ----------

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noises.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < data.length; i++) data[i] = ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
    noises.set(ctx, buffer);
  }
  return buffer;
}

function layer(ctx: BaseAudioContext, out: AudioNode, l: Layer, start: number, pitch: number, loud: number): void {
  const from = start + (l.at ?? 0);
  const to = from + l.length;
  const attack = Math.min(l.attack ?? 0.005, l.length * 0.6);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, from);
  envelope.gain.linearRampToValueAtTime(l.gain * loud, from + attack);
  envelope.gain.exponentialRampToValueAtTime(0.001, to);
  envelope.gain.linearRampToValueAtTime(0, to + 0.005);
  envelope.connect(out);
  let source: AudioScheduledSourceNode;
  let frequency: AudioParam;
  let into: AudioNode = envelope;
  if (l.flutter) {
    const [rate, depth] = l.flutter;
    const shake = ctx.createGain();
    shake.gain.value = 1 - depth / 2;
    const wobble = ctx.createOscillator();
    const amount = ctx.createGain();
    wobble.frequency.value = rate;
    amount.gain.value = depth / 2;
    wobble.connect(amount).connect(shake.gain);
    wobble.start(from);
    wobble.stop(to + 0.01);
    shake.connect(envelope);
    into = shake;
  }
  if (l.wave === 'noise') {
    const buffer = ctx.createBufferSource();
    buffer.buffer = noiseBuffer(ctx);
    buffer.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = l.filter ?? 'bandpass';
    filter.Q.value = l.q ?? 1;
    buffer.connect(filter).connect(into);
    buffer.start(from, Math.random() * 1.5);
    source = buffer;
    frequency = filter.frequency;
  } else {
    const wave = ctx.createOscillator();
    wave.type = l.wave;
    wave.connect(into);
    wave.start(from);
    source = wave;
    frequency = wave.frequency;
  }
  frequency.setValueAtTime(l.freq * pitch, from);
  if (l.to) frequency.exponentialRampToValueAtTime(l.to * pitch, to);
  source.stop(to + 0.01);
}

/** Nothing gets past this loud or sudden. */
function limiter(ctx: BaseAudioContext): AudioNode {
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -12;
  squash.knee.value = 6;
  squash.ratio.value = 16;
  squash.attack.value = 0.002;
  squash.release.value = 0.2;
  // The compressor adds gain of its own (about 1.9 times here); this takes most of it back.
  const trim = ctx.createGain();
  trim.gain.value = 0.75;
  squash.connect(trim).connect(ctx.destination);
  return squash;
}

/** One sound at full volume, made as fast as possible without being heard. For checking. */
export async function renderSound(name: string, rate = 44100): Promise<Float32Array> {
  const recipe = recipes.get(name)!;
  // Half a second of quiet first: a compressor that has only just started holds the first sound back.
  const lead = 0.5;
  const ctx = new OfflineAudioContext(1, Math.ceil((lead + lengthOf(recipe) + 0.1) * rate), rate);
  const out = limiter(ctx);
  for (const l of recipe.layers) layer(ctx, out, l, lead, 1, 1);
  return (await ctx.startRendering()).getChannelData(0).slice(Math.round(lead * rate));
}

// ---------- playing ----------

interface Out { ctx: AudioContext; master: GainNode; bus: GainNode; news: GainNode; echo: GainNode }
let out: Out | null = null;
let settings: Settings | null = null;
const voices = new Voices();
const ears = { pos: [0, 0, 0] as Vec3, yaw: 0, cave: false };
let listening = false;
let speechSince = 0;
/** The last sounds asked for, heard or not. Handy when checking. */
export const asked: { name: string; at?: Vec3; volume: number }[] = [];

function open(): Out {
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const gain = (value: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  const master = gain(level(settings!), limiter(ctx));
  const bus = gain(1, master), news = gain(1, master);
  // The cave's echo: a short delay that comes round a few times, duller each time.
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.14;
  const dull = ctx.createBiquadFilter();
  dull.frequency.value = 1800;
  delay.connect(dull);
  dull.connect(gain(0.34, delay));
  dull.connect(bus);
  return { ctx, master, bus, news, echo: gain(1, delay) };
}

/** Quieter while Pip speaks or the microphone is on. */
function update(): void {
  if (!out || !settings) return;
  const now = performance.now() / 1000;
  const speaking = 'speechSynthesis' in window && speechSynthesis.speaking;
  if (!speaking) speechSince = now;
  const quiet = listening || (speaking && now - speechSince < LONGEST_SPEECH);
  const t = out.ctx.currentTime;
  out.master.gain.setTargetAtTime(level(settings), t, 0.05);
  out.bus.gain.setTargetAtTime(quiet ? 0.2 : 1, t, quiet ? 0.04 : 0.3);
  out.news.gain.setTargetAtTime(quiet ? 0.55 : 1, t, quiet ? 0.04 : 0.3);
}

export function play(name: string, { at, volume = 1 }: { at?: Vec3; volume?: number } = {}): void {
  const recipe = recipes.get(name);
  if (!recipe) { console.warn(`no sound called ${name}`); return; }
  asked.push({ name, at, volume });
  if (asked.length > 300) asked.shift();
  if (!out || !settings || !level(settings) || document.hidden || out.ctx.state !== 'running') return;
  const { ctx } = out;
  const heard = at ? hearing(ears.pos, ears.yaw, at, recipe.far ?? DEFAULT_FAR) : { gain: 1, pan: 0, behind: false };
  const loud = heard.gain * volume * (0.85 + Math.random() * 0.3);
  if (loud < 0.02 || !voices.take(name, ctx.currentTime, lengthOf(recipe), recipe.gap, recipe.important)) return;
  const pan = ctx.createStereoPanner();
  pan.pan.value = heard.pan;
  let end: AudioNode = pan;
  if (heard.behind) {
    // Duller from behind, which helps to tell it from in front.
    const dull = ctx.createBiquadFilter();
    dull.frequency.value = 2200;
    end = pan.connect(dull);
  }
  end.connect(recipe.important ? out.news : out.bus);
  if (ears.cave && name !== 'click') {
    const send = ctx.createGain();
    send.gain.value = 0.3;
    end.connect(send).connect(out.echo);
  }
  const vary = recipe.vary ?? 0.06;
  const pitch = 1 + (Math.random() * 2 - 1) * vary;
  for (const l of recipe.layers) layer(ctx, pan, l, ctx.currentTime + 0.01, pitch, loud);
}

export function setEars(pos: Vec3, yaw: number, cave: boolean): void {
  ears.pos = [...pos];
  ears.yaw = yaw;
  ears.cave = cave;
}
export function setListening(on: boolean): void {
  listening = on;
  update();
}

/** Call once, with the settings the menu saves. */
export function initSounds(saved: Settings): void {
  settings = saved;
  const wake = () => {
    out ??= open();
    if (out.ctx.state === 'suspended' && !document.hidden) void out.ctx.resume();
  };
  for (const type of ['pointerdown', 'keydown', 'click']) addEventListener(type, wake, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void out?.ctx.suspend(); else if (out) void out.ctx.resume(); });
  setInterval(update, 100);
  // Buttons and switches in the menus, very softly.
  addEventListener('click', (e) => {
    if ((e.target as Element).closest?.('#menu, #start, #panel, #death') && (e.target as Element).closest('button, input[type=checkbox]')) play('click');
  });

  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const on = $<HTMLInputElement>('sounds'), volume = $<HTMLInputElement>('soundvolume');
  const show = () => { $('soundvolumeout').textContent = `${volume.value}%`; };
  on.checked = saved.sounds;
  volume.value = String(Math.round(saved.soundVolume * 100));
  show();
  on.onchange = () => { saved.sounds = on.checked; saveSettings(saved); update(); };
  volume.oninput = () => { saved.soundVolume = Number(volume.value) / 100; show(); saveSettings(saved); update(); };
  // So that the slider can be judged by ear.
  volume.onchange = () => play('pickup');
}
