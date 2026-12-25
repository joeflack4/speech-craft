import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { B, BLOCK_LIST, CREATURES, CROPS, SHAPE_FAMILIES, grows } from '@speech-craft/shared';
import { MATERIALS, RECIPES, lengthOf, materialOf } from '../src/sound-recipes';
import { MAX_IMPORTANT, MAX_VOICES, Voices, hearing, level } from '../src/sounds';
import { loadSettings, saveSettings } from '../src/settings';

const source = (file: string) => readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), 'utf8');

describe('the table of sounds', () => {
  it('has digging, breaking, placing and steps for every kind of block', () => {
    for (const block of BLOCK_LIST) {
      if (block.kind === 'air' || block.kind === 'liquid') { expect(materialOf(block.id)).toBeUndefined(); continue; }
      const material = materialOf(block.id)!;
      expect(MATERIALS).toContain(material);
      for (const kind of ['dig', 'break', 'place', 'step']) expect(RECIPES).toHaveProperty(`${kind}_${material}`);
    }
    expect([B.grass, B.stone, B.planks, B.sand, B.leaves, B.glass, B.wool_red, B.iron_block, B.door, B.stone_stairs].map(materialOf))
      .toEqual(['soil', 'stone', 'wood', 'sand', 'leaves', 'glass', 'wool', 'metal', 'wood', 'stone']);
  });

  it('has a voice for every creature, and opening and shutting for what opens', () => {
    for (const { kind } of CREATURES) for (const what of ['idle', 'warn', 'attack', 'hurt', 'gone']) expect(RECIPES).toHaveProperty(`${kind}_${what}`);
    for (const { kind } of CREATURES) expect(RECIPES[`${kind}_warn`]).toMatchObject({ important: true, far: 32 });
    for (const [family, { opens }] of Object.entries(SHAPE_FAMILIES)) {
      if (opens === 2) for (const what of ['open', 'close']) expect(RECIPES).toHaveProperty(`${family}_${what}`);
    }
  });

  it('has every name that the game asks for', () => {
    const code = source('features/sounds.ts') + source('sounds.ts');
    const named = [...code.matchAll(/\bplay\(([^;{]*)/g)].flatMap(([, args]) => [...args.matchAll(/'([a-z]+(?:_[a-z]+)*)'/g)].map((m) => m[1]))
      // What is compared with, rather than played.
      .filter((n) => !['chest', 'furnace', 'workbench', 'won', 'bow', 'arrow', 'door', 'gate', 'trapdoor', 'fence'].includes(n));
    expect(named.length).toBeGreaterThan(30);
    for (const name of named) expect(RECIPES, name).toHaveProperty(name);
  });

  it('keeps every sound short, gentle and soft-edged', () => {
    for (const [name, recipe] of Object.entries(RECIPES)) {
      expect(lengthOf(recipe), name).toBeLessThanOrEqual(name.startsWith('amb_') ? 4 : 1.2);
      for (const l of recipe.layers) {
        expect(l.gain, name).toBeLessThanOrEqual(0.55);
        expect(['sine', 'triangle', 'noise']).toContain(l.wave);
        expect(Math.max(l.freq, l.to ?? 0), name).toBeLessThanOrEqual(8000);
        expect(Math.min(l.freq, l.to ?? l.freq), name).toBeGreaterThan(0);
      }
    }
  });
});

describe('limits', () => {
  it('stops sounds stacking in one moment', () => {
    const voices = new Voices();
    expect(voices.take('a', 0, 1)).toBe(true);
    expect(voices.take('a', 0.01, 1)).toBe(false);
    expect(voices.take('b', 0.01, 1)).toBe(true);
    expect(voices.take('a', 0.1, 1)).toBe(true);
    expect(voices.take('slow', 1, 1, 30)).toBe(true);
    expect(voices.take('slow', 20, 1, 30)).toBe(false);
  });

  it('caps how many play at once, with room kept for warnings', () => {
    const voices = new Voices();
    for (let i = 0; i < MAX_VOICES; i++) expect(voices.take(`s${i}`, 0, 1)).toBe(true);
    expect(voices.take('more', 0.5, 1)).toBe(false);
    for (let i = MAX_VOICES; i < MAX_IMPORTANT; i++) expect(voices.take(`w${i}`, 0.5, 1, 0, true)).toBe(true);
    expect(voices.take('warn', 0.5, 1, 0, true)).toBe(false);
    expect(voices.take('later', 2, 1)).toBe(true);
  });
});

describe('where a sound is', () => {
  it('fades with distance, to nothing at its reach', () => {
    const gains = [0, 2, 6, 12, 18, 30].map((d) => hearing([0, 0, 0], 0, [0, 0, -d], 18).gain);
    expect(gains.slice(0, 2)).toEqual([1, 1]);
    expect(gains).toEqual([...gains].sort((a, b) => b - a));
    expect(gains.slice(-2)).toEqual([0, 0]);
  });

  it('comes from its side, and says if it is behind', () => {
    // Yaw 0 faces -z, so +x is to the right.
    expect(hearing([0, 0, 0], 0, [8, 0, 0], 20).pan).toBeGreaterThan(0.5);
    expect(hearing([0, 0, 0], 0, [-8, 0, 0], 20).pan).toBeLessThan(-0.5);
    expect(hearing([0, 0, 0], Math.PI, [8, 0, 0], 20).pan).toBeLessThan(-0.5);
    expect(hearing([0, 0, 0], 0, [0, 0, 8], 20).behind).toBe(true);
    expect(hearing([0, 0, 0], 0, [0, 0, -8], 20).behind).toBe(false);
    expect(hearing([0, 0, 0], 0, [0, -1.6, 0], 20).pan).toBe(0);
  });
});

describe('volume and mute', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is off when muted, and grows on a curve', () => {
    expect(level({ sounds: false, soundVolume: 1 })).toBe(0);
    expect(level({ sounds: true, soundVolume: 0 })).toBe(0);
    expect(level({ sounds: true, soundVolume: 0.5 })).toBe(0.25);
    expect(level({ sounds: true, soundVolume: 7 })).toBe(1);
  });

  it('is kept with the settings, and Pip\'s own volume reaches the speech', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
    expect(loadSettings()).toMatchObject({ sounds: true, soundVolume: 0.7, voiceVolume: 1 });
    saveSettings({ ...loadSettings(), sounds: false, soundVolume: 0.3, voiceVolume: 0.4 });
    expect(loadSettings()).toMatchObject({ sounds: false, soundVolume: 0.3, voiceVolume: 0.4 });

    const spoken: { volume: number }[] = [];
    vi.stubGlobal('window', { speechSynthesis: { getVoices: () => [] }, setTimeout });
    vi.stubGlobal('navigator', { userAgent: 'test', language: 'en' });
    vi.stubGlobal('speechSynthesis', { cancel() {}, getVoices: () => [{ voiceURI: 'z', name: 'Zira', localService: true, default: true, lang: 'en' }], speak: (u: { volume: number }) => spoken.push(u) });
    vi.stubGlobal('SpeechSynthesisUtterance', class { volume = 1; });
    const { speak } = await import('../src/say');
    speak('hello', loadSettings().voiceVolume);
    expect(spoken[0].volume).toBe(0.4);
  });
});

describe('the farm', () => {
  it('sounds like earth and leaves, and grows in silence', () => {
    expect([materialOf(B.soil), materialOf(B.wet_soil), materialOf(CROPS[0].stages[3]), materialOf(B.sapling)]).toEqual(['soil', 'soil', 'leaves', 'leaves']);
    const [a, b] = CROPS[0].stages;
    expect([grows(a, b), grows(B.soil, B.wet_soil), grows(B.wet_soil, B.dirt)]).toEqual([true, true, true]);
    expect([grows(B.grass, B.soil), grows(B.air, a), grows(a, B.air), grows(B.soil, B.air)]).toEqual([false, false, false, false]);
  });
});
