/**
 * Every sound, as layers of tones and filtered noise. All our own, with no samples. Only soft waves (no saw or square)
 * and noise that is always filtered, so nothing is harsh. See sounds.ts for how they are played.
 */
import { ANIMALS, BLOCKS, BUTTERBUN, CREATURES, DUSTNIP, FLUFFKIN, GLUMCAP, GRUMBLESTONE, MOSSLING, NUZZLET, TUMBLET } from '@speech-craft/shared';

export interface Layer {
  /** A tone's wave, or filtered noise. */
  wave: 'sine' | 'triangle' | 'noise';
  /** Loudness at its peak, 0 to 1. */
  gain: number;
  /** Seconds long, and seconds after the start of the sound. */
  length: number;
  at?: number;
  /** Seconds to reach the peak. */
  attack?: number;
  /** Pitch in hertz, and where it slides to. For noise, the middle of its filter. */
  freq: number;
  to?: number;
  /** Noise only: what kind of filter, and how narrow. */
  filter?: 'lowpass' | 'bandpass' | 'highpass';
  q?: number;
  /** A flutter: times a second, and how deep (0 to 1). */
  flutter?: [number, number];
}
export interface Recipe {
  layers: Layer[];
  /** The least seconds between two of the same name. */
  gap?: number;
  /** How many blocks away it can still be heard. */
  far?: number;
  /** A warning or other news: heard over a crowd, and less quietened by talking. */
  important?: boolean;
  /** How much the pitch changes from one time to the next, as a share. */
  vary?: number;
}

type More = Partial<Layer>;
const tone = (freq: number, length: number, gain: number, more: More = {}): Layer => ({ wave: 'sine', freq, length, gain, ...more });
const soft = (freq: number, length: number, gain: number, more: More = {}): Layer => ({ wave: 'triangle', freq, length, gain, ...more });
const noise = (freq: number, length: number, gain: number, more: More = {}): Layer => ({ wave: 'noise', freq, length, gain, filter: 'bandpass', q: 1, ...more });
const sound = (layers: Layer[], more: Omit<Recipe, 'layers'> = {}): Recipe => ({ layers, ...more });
/** Notes one after another. */
const tune = (notes: number[], step: number, length: number, gain: number, start = 0): Layer[] =>
  notes.map((f, i) => tone(f, length, gain, { at: start + i * step, attack: 0.012 }));

// ---------- blocks ----------

export type Material = 'soil' | 'stone' | 'wood' | 'sand' | 'leaves' | 'glass' | 'wool' | 'metal';

/** One tap on each material. `k` stretches it, and `g` is its loudness. */
const TAPS: Record<Material, (k: number, g: number, at: number) => Layer[]> = {
  soil: (k, g, at) => [noise(420, 0.09 * k, g * 1.5, { at, filter: 'lowpass' }), tone(110, 0.08 * k, g * 0.6, { at, to: 70 })],
  stone: (k, g, at) => [noise(1500, 0.05 * k, g * 1.3, { at, q: 1.6 }), tone(190, 0.07 * k, g * 0.6, { at, to: 120 })],
  wood: (k, g, at) => [soft(240, 0.09 * k, g, { at, to: 170 }), noise(900, 0.035 * k, g * 0.8, { at, q: 3 })],
  sand: (k, g, at) => [noise(1600, 0.11 * k, g * 1.1, { at, q: 0.7, attack: 0.012 })],
  leaves: (k, g, at) => [noise(2200, 0.1 * k, g * 0.9, { at, q: 0.9, attack: 0.02, flutter: [42, 0.8] })],
  glass: (k, g, at) => [tone(1320, 0.14 * k, g * 0.45, { at }), tone(1980, 0.09 * k, g * 0.22, { at }), noise(2800, 0.02 * k, g * 0.5, { at, q: 2 })],
  wool: (k, g, at) => [noise(600, 0.1 * k, g * 1.2, { at, filter: 'lowpass', attack: 0.015 })],
  metal: (k, g, at) => [tone(520, 0.2 * k, g * 0.5, { at }), tone(786, 0.15 * k, g * 0.3, { at }), noise(1800, 0.025 * k, g * 0.6, { at, q: 2 })],
};
export const MATERIALS = Object.keys(TAPS) as Material[];

const blockSounds: Record<string, Recipe> = {};
for (const m of MATERIALS) {
  const tap = TAPS[m];
  blockSounds[`dig_${m}`] = sound(tap(0.8, 0.22, 0), { gap: 0.15, far: 16, vary: 0.12 });
  blockSounds[`break_${m}`] = sound([...tap(1.4, 0.34, 0), ...tap(1, 0.24, 0.05), ...tap(1.2, 0.16, 0.11)], { far: 22, vary: 0.1 });
  blockSounds[`place_${m}`] = sound([...tap(1.1, 0.34, 0), tone(160, 0.07, 0.14, { to: 230 })], { far: 20, vary: 0.08 });
  blockSounds[`step_${m}`] = sound(tap(0.7, 0.09, 0), { gap: 0.18, vary: 0.14 });
}

const WOODEN = /^(log|jungle_log|amber_log|planks|workbench|chest|door|ladder|torch|fence|gate|trapdoor|wood_|wardrobe|chair|bench|table|floor_lamp|shelf|picture|clock)/;
const BY_KEY: [RegExp, Material][] = [
  [/^(grass|dirt|soil|wet_soil|mud|moss_grass|litter)$/, 'soil'], [/^(sand|snow)$/, 'sand'], [/^(leaves|flower|fern|toadstool|reeds|bluebell|tulip)|_leaves$|needles$/, 'leaves'],
  [/^(glass|lamp|lanternstone|diamond_block|seashell)/, 'glass'],
  [/^(wool|bed|rug|curtains)_/, 'wool'], [/^iron_block/, 'metal'], [WOODEN, 'wood'],
];
/** What a block sounds like. Air and water have no material. Anything unlisted is stone. */
export function materialOf(block: number): Material | undefined {
  const def = BLOCKS[block];
  if (!def || def.kind === 'air' || def.kind === 'liquid') return undefined;
  if (def.kind === 'plant' || def.kind === 'crop') return 'leaves';
  return BY_KEY.find(([pattern]) => pattern.test(def.key))?.[1] ?? 'stone';
}

// ---------- creatures ----------

/** Each creature's own voice: how high, how slow, and which wave. All warnings rise twice, so that one pattern means "look out". */
const VOICES: Record<string, { f: number; k: number; make: typeof tone }> = {
  [MOSSLING]: { f: 230, k: 1, make: soft },
  [DUSTNIP]: { f: 720, k: 0.6, make: tone },
  [GLUMCAP]: { f: 390, k: 1.15, make: tone },
  [GRUMBLESTONE]: { f: 120, k: 1.5, make: soft },
};
/** The blow (or throw) itself, after the warning. */
const ATTACKS: Record<string, Layer[]> = {
  [MOSSLING]: [soft(190, 0.14, 0.5, { to: 90 }), noise(800, 0.07, 0.5, { q: 1.5 }), noise(2000, 0.1, 0.08, { at: 0.03, flutter: [40, 0.8] })],
  [DUSTNIP]: [noise(1700, 0.04, 0.3, { q: 3 }), tone(980, 0.06, 0.2, { to: 620 }), noise(1500, 0.04, 0.22, { at: 0.07, q: 3 })],
  [GLUMCAP]: [tone(260, 0.12, 0.34, { to: 620, attack: 0.02 }), noise(600, 0.16, 0.24, { at: 0.05, to: 1500, q: 1.2, attack: 0.03 })],
  [GRUMBLESTONE]: [tone(110, 0.32, 0.45, { to: 55 }), noise(900, 0.09, 0.45, { q: 1.2 }), soft(220, 0.16, 0.3, { to: 90 }), noise(420, 0.25, 0.4, { to: 180, filter: 'lowpass' }), soft(150, 0.1, 0.22, { at: 0.02, to: 80 })],
};
const creatureSounds: Record<string, Recipe> = {};
for (const c of CREATURES) {
  const { f, k, make } = VOICES[c.kind] ?? VOICES[MOSSLING];
  creatureSounds[`${c.kind}_idle`] = sound([make(f, 0.18 * k, 0.13, { to: f * 1.18, attack: 0.04 }), make(f * 1.1, 0.16 * k, 0.1, { at: 0.2 * k, to: f * 0.9, attack: 0.03 })], { gap: 1, far: 18, vary: 0.12 });
  creatureSounds[`${c.kind}_warn`] = sound(
    [0, 0.2].flatMap((at, i) => [make(f * (1.3 + i * 0.3), 0.17, 0.34, { at, to: f * (2 + i * 0.4), attack: 0.015 }), tone(f * (3.9 + i), 0.14, 0.07, { at, to: f * (6 + i) })]),
    { gap: 0.25, far: 32, important: true, vary: 0.03 },
  );
  creatureSounds[`${c.kind}_attack`] = sound(ATTACKS[c.kind] ?? ATTACKS[MOSSLING], { gap: 0.15, far: 26, important: true, vary: 0.1 });
  creatureSounds[`${c.kind}_hurt`] = sound([make(f * 1.8, 0.13 * k, 0.26, { to: f * 1.1 }), noise(f * 4, 0.05, 0.14)], { gap: 0.12, far: 20, vary: 0.1 });
  creatureSounds[`${c.kind}_gone`] = sound([noise(1400, 0.35, 0.2, { to: 500, q: 0.8, attack: 0.03 }), make(f * 1.5, 0.35 * k, 0.16, { to: f * 0.6, attack: 0.02 })], { far: 24, important: true });
}

// ---------- friendly animals ----------

/** Quiet and low in the mix: a soft call, a brighter one when fed, a chime for a gift, a yelp and a soft puff. */
const CALLS: Record<string, Layer[]> = {
  [FLUFFKIN]: [soft(420, 0.3, 0.07, { to: 360, attack: 0.08, flutter: [9, 0.5] })],
  [BUTTERBUN]: [soft(170, 0.34, 0.09, { to: 140, attack: 0.1 }), tone(340, 0.2, 0.03, { at: 0.08, to: 300, attack: 0.06 })],
  [TUMBLET]: [tone(1250, 0.07, 0.05, { to: 1500, attack: 0.012 }), tone(1400, 0.08, 0.045, { at: 0.11, to: 1200, attack: 0.012 })],
  [NUZZLET]: [tone(620, 0.12, 0.06, { to: 830, attack: 0.03 }), tone(780, 0.16, 0.05, { at: 0.13, to: 640, attack: 0.03 })],
};
const animalSounds: Record<string, Recipe> = {};
for (const { kind } of ANIMALS) {
  const call = CALLS[kind];
  const top = call[0].freq;
  animalSounds[`${kind}_idle`] = sound(call, { gap: 2, far: 14, vary: 0.12 });
  animalSounds[`${kind}_happy`] = sound([...call, tone(top * 1.5, 0.14, 0.05, { at: 0.24, to: top * 2, attack: 0.02 })], { gap: 0.5, far: 16, vary: 0.08 });
  animalSounds[`${kind}_give`] = sound([...call, ...tune([784, 1047], 0.09, 0.16, 0.08, 0.3)], { gap: 0.5, far: 16 });
  animalSounds[`${kind}_hurt`] = sound([soft(top * 1.8, 0.14, 0.14, { to: top * 1.1, attack: 0.01 })], { gap: 0.15, far: 18, vary: 0.1 });
  animalSounds[`${kind}_gone`] = sound([noise(1200, 0.3, 0.14, { to: 500, q: 0.8, attack: 0.03 }), soft(top, 0.3, 0.07, { to: top * 0.6, attack: 0.02 })], { far: 20 });
}

// ---------- everything else ----------

const hinge = (from: number, to: number, thud: number): Layer[] => [
  soft(from, 0.16, 0.22, { to, attack: 0.04, flutter: [24, 0.5] }), noise(700, 0.05, 0.24, { at: thud, q: 2 }), tone(150, 0.08, 0.2, { at: thud, to: 100 }),
];

export const RECIPES: Record<string, Recipe> = {
  ...blockSounds,
  ...creatureSounds,
  ...animalSounds,
  jump: sound([noise(700, 0.08, 0.1, { to: 1300, attack: 0.02 }), tone(200, 0.09, 0.07, { to: 320 })], { gap: 0.25 }),
  land: sound([noise(300, 0.11, 0.3, { filter: 'lowpass' }), tone(100, 0.1, 0.18, { to: 60 })], { gap: 0.2 }),
  ladder: sound([soft(330, 0.06, 0.12, { to: 260 }), noise(1100, 0.03, 0.1, { q: 3 })], { gap: 0.15, vary: 0.14 }),
  splash_in: sound([noise(1200, 0.4, 0.3, { to: 350, q: 0.6, attack: 0.02 }), tone(260, 0.18, 0.14, { to: 110 }), tone(500, 0.09, 0.08, { at: 0.12, to: 820 })], { gap: 0.3, far: 20 }),
  splash_out: sound([noise(600, 0.25, 0.18, { to: 1700, q: 0.7, attack: 0.03 }), tone(420, 0.07, 0.07, { at: 0.14, to: 700 })], { gap: 0.3 }),
  swim: sound([noise(550, 0.28, 0.13, { to: 900, q: 0.8, attack: 0.09 }), tone(380, 0.07, 0.05, { at: 0.1, to: 640 })], { gap: 0.4, vary: 0.18 }),
  door_open: sound(hinge(180, 260, 0), { gap: 0.15, far: 20 }),
  door_close: sound(hinge(240, 160, 0.14), { gap: 0.15, far: 20 }),
  gate_open: sound(hinge(300, 420, 0), { gap: 0.15, far: 20 }),
  gate_close: sound(hinge(390, 280, 0.13), { gap: 0.15, far: 20 }),
  trapdoor_open: sound(hinge(140, 210, 0), { gap: 0.15, far: 20 }),
  trapdoor_close: sound(hinge(200, 120, 0.13), { gap: 0.15, far: 20 }),
  chest_open: sound([soft(170, 0.25, 0.14, { to: 300, attack: 0.06, flutter: [18, 0.5] }), ...tune([523, 784], 0.08, 0.18, 0.09, 0.2)], { gap: 0.2 }),
  chest_close: sound([soft(260, 0.14, 0.12, { to: 170, attack: 0.03 }), noise(500, 0.08, 0.28, { at: 0.12, filter: 'lowpass' }), tone(120, 0.1, 0.2, { at: 0.12, to: 80 })], { gap: 0.2 }),
  furnace_open: sound([noise(600, 0.06, 0.2, { q: 3 }), tone(220, 0.12, 0.14, { to: 180 })], { gap: 0.2 }),
  furnace_light: sound([noise(250, 0.45, 0.28, { to: 900, filter: 'lowpass', attack: 0.15 }), noise(2200, 0.3, 0.06, { at: 0.15, flutter: [19, 0.9] })], { gap: 1, far: 14 }),
  pickup: sound([tone(620, 0.09, 0.2, { to: 990, attack: 0.008 })], { gap: 0.09, vary: 0.1 }),
  craft: sound([noise(900, 0.04, 0.2, { q: 3 }), noise(1100, 0.04, 0.18, { at: 0.09, q: 3 }), ...tune([659, 880], 0.07, 0.16, 0.13, 0.17)], { gap: 0.2 }),
  new_recipe: sound(tune([523, 659, 784, 1047], 0.09, 0.3, 0.14), { gap: 1, important: true }),
  eat: sound([0, 0.14, 0.28].map((at) => noise(800, 0.07, 0.24, { at, to: 450, q: 1.5 })), { gap: 0.4, vary: 0.15 }),
  tool_worn: sound([...tune([494, 415], 0.13, 0.16, 0.18), noise(1300, 0.04, 0.12, { q: 4 })], { gap: 1, important: true }),
  tool_broke: sound([noise(1600, 0.14, 0.28, { to: 500, q: 1.2 }), ...tune([440, 330, 247], 0.09, 0.14, 0.17, 0.04)], { gap: 0.5, important: true }),
  swing: sound([noise(500, 0.14, 0.14, { to: 1500, q: 1.4, attack: 0.06 })], { gap: 0.2, vary: 0.14 }),
  hit: sound([noise(700, 0.07, 0.5, { filter: 'lowpass' }), tone(190, 0.11, 0.42, { to: 80 }), noise(1500, 0.03, 0.3, { q: 1.5 })], { gap: 0.1, far: 18, vary: 0.1 }),
  hit_light: sound([noise(1100, 0.04, 0.34, { q: 1.2 }), tone(260, 0.06, 0.24, { to: 160 })], { gap: 0.1, far: 18, vary: 0.12 }),
  hit_heavy: sound([noise(380, 0.14, 0.45, { filter: 'lowpass' }), tone(130, 0.2, 0.45, { to: 52 }), noise(1300, 0.04, 0.3, { q: 2 }), soft(260, 0.08, 0.16, { at: 0.02, to: 120 })], { gap: 0.1, far: 22, vary: 0.08 }),
  arrow_hit: sound([noise(1100, 0.05, 0.36, { q: 2 }), tone(200, 0.11, 0.3, { to: 95 }), tone(1175, 0.09, 0.08, { at: 0.03 })], { gap: 0.1, far: 30, important: true, vary: 0.08 }),
  door_break: sound([noise(1400, 0.06, 0.4, { q: 2 }), soft(230, 0.14, 0.3, { to: 110 }), noise(900, 0.06, 0.36, { at: 0.09, q: 2 }), noise(600, 0.07, 0.34, { at: 0.17, q: 2 }), tone(110, 0.22, 0.28, { at: 0.2, to: 60 })], { gap: 0.3, far: 32, important: true }),
  fence_break: sound([noise(1600, 0.05, 0.36, { q: 2.5 }), soft(360, 0.09, 0.26, { to: 200 }), soft(300, 0.09, 0.22, { at: 0.11, to: 170 }), noise(1000, 0.05, 0.28, { at: 0.11, q: 2.5 })], { gap: 0.3, far: 32, important: true }),
  bow_draw: sound([soft(110, 0.6, 0.1, { to: 200, attack: 0.35, flutter: [30, 0.6] })], { gap: 0.4 }),
  bow_shot: sound([soft(300, 0.12, 0.26, { to: 130 }), noise(900, 0.2, 0.14, { at: 0.02, to: 2400, q: 1.5, attack: 0.04 })], { gap: 0.1, far: 24 }),
  arrow_land: sound([noise(800, 0.04, 0.24, { q: 2.5 }), soft(190, 0.12, 0.18, { to: 150, flutter: [34, 0.8] })], { gap: 0.1, far: 24 }),
  hurt: sound([soft(330, 0.2, 0.46, { to: 190, attack: 0.012 }), noise(500, 0.09, 0.4, { filter: 'lowpass' })], { gap: 0.3, important: true }),
  fainted: sound(tune([523, 415, 349, 262], 0.17, 0.35, 0.18), { gap: 1, important: true, vary: 0 }),
  revive: sound(tune([392, 523, 659, 784], 0.1, 0.28, 0.15), { gap: 1, important: true, vary: 0 }),
  hungry: sound([tone(130, 0.22, 0.2, { to: 90, attack: 0.07, flutter: [13, 0.7] }), tone(110, 0.3, 0.18, { at: 0.28, to: 150, attack: 0.08, flutter: [11, 0.7] })], { gap: 30 }),
  raid_start: sound([0, 0.5].flatMap((at) => [soft(196, 0.42, 0.22, { at, to: 294, attack: 0.1 }), tone(392, 0.42, 0.08, { at, to: 588, attack: 0.1 })]), { gap: 3, important: true, vary: 0 }),
  raid_crack: sound([noise(1500, 0.05, 0.5, { q: 1.5 }), noise(1000, 0.06, 0.5, { at: 0.07, q: 1.5 }), soft(260, 0.08, 0.25, { at: 0.07, to: 160 })], { gap: 0.2, far: 32, important: true, vary: 0.15 }),
  raid_break: sound([noise(700, 0.35, 0.34, { to: 250, filter: 'lowpass' }), ...TAPS.stone(1.2, 0.2, 0.06), ...TAPS.wood(1.2, 0.18, 0.13)], { gap: 0.2, far: 32, important: true }),
  raid_won: sound([...tune([523, 523, 659, 784], 0.13, 0.25, 0.17), ...tune([1047, 784], 0, 0.5, 0.1, 0.52)], { gap: 3, important: true, vary: 0 }),
  raid_over: sound(tune([440, 392, 330], 0.2, 0.4, 0.15), { gap: 3, important: true, vary: 0 }),
  raid_repair: sound([0, 0.1, 0.2].flatMap((at) => TAPS.wood(1, 0.2, at)).concat(tune([659, 988], 0.08, 0.2, 0.11, 0.32)), { gap: 1 }),
  puff: sound([noise(900, 0.18, 0.2, { to: 1600, q: 0.8, attack: 0.04 }), tone(1175, 0.2, 0.06)], { gap: 0.25, far: 18, vary: 0.1 }),
  pinch: sound([noise(1500, 0.03, 0.22, { q: 4 }), soft(280, 0.06, 0.18, { to: 420 }), noise(1700, 0.03, 0.18, { at: 0.07, q: 4 })], { gap: 0.2, far: 18 }),
  dew: sound([tone(1047, 0.25, 0.1, { to: 1100 }), tone(1568, 0.2, 0.06, { at: 0.07 })], { gap: 0.5, far: 10 }),
  pip_think: sound(tune([880, 1109, 988], 0.09, 0.08, 0.08), { gap: 4 }),
  pip_happy: sound([tone(880, 0.08, 0.1, { to: 1175 }), tone(1319, 0.11, 0.09, { at: 0.09, to: 1568 })], { gap: 0.5 }),
  pip_sad: sound([tone(784, 0.11, 0.1, { to: 660 }), tone(587, 0.16, 0.09, { at: 0.11, to: 494 })], { gap: 0.5 }),
  pip_build: sound([tone(1047, 0.06, 0.07, { to: 1397 }), tone(1568, 0.07, 0.05, { at: 0.07 })], { gap: 0.3, far: 30, vary: 0.2 }),
  click: sound([tone(660, 0.035, 0.07, { to: 520 })], { gap: 0.05, vary: 0.04 }),
  amb_wind: sound([noise(350, 3.5, 0.1, { to: 650, q: 1.2, attack: 1.4, flutter: [0.7, 0.4] })], { gap: 8, far: 30, vary: 0.2 }),
  amb_water: sound([noise(900, 1.8, 0.07, { to: 700, q: 1.5, attack: 0.5, flutter: [6, 0.7] }), tone(520, 0.08, 0.04, { at: 0.5, to: 820 }), tone(430, 0.08, 0.04, { at: 1.1, to: 690 })], { gap: 6, far: 14, vary: 0.2 }),
  amb_cricket: sound([0, 0.09, 0.18, 0.55, 0.64, 0.73].map((at) => tone(3200, 0.05, 0.035, { at, attack: 0.012 })), { gap: 5, far: 24, vary: 0.06 }),
  amb_drip: sound([tone(900, 0.09, 0.13, { to: 1500, attack: 0.006 })], { gap: 3, far: 20, vary: 0.25 }),
};

/** Seconds from the start of a sound to its end. */
export const lengthOf = (recipe: Recipe): number => Math.max(...recipe.layers.map((l) => (l.at ?? 0) + l.length));
