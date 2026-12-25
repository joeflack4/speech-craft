import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chirpMs, fill, hush, loadVoice, micOpen, pickVoice, ranked, saveVoice, sentences, speak, spoken, VOICE_DEFAULTS, type Voice } from '../src/say';

const voice = (name: string, lang = 'en-US', localService = true, standard = false): Voice => ({ voiceURI: name, name, lang, localService, default: standard });
const names = (list: Voice[]) => list.map((v) => v.name);

describe('which voice', () => {
  it('takes English before the computer\'s own, then natural, enhanced, known and ordinary ones, and jokes last', () => {
    const list = [
      voice('Anna', 'de-DE', true, true), voice('Zarvox'), voice('eSpeak English'), voice('Microsoft David'), voice('Microsoft Zira'),
      voice('Lee (Enhanced)', 'en-AU'), voice('Something Natural', 'en-GB'),
    ];
    expect(names(ranked(list, 'de-DE'))).toEqual(['Something Natural', 'Lee (Enhanced)', 'Microsoft Zira', 'Microsoft David', 'eSpeak English', 'Zarvox', 'Anna']);
  });
  it('prefers the player\'s kind of English', () => {
    const list = [voice('Serena', 'en-GB'), voice('Samantha')];
    expect(ranked(list, 'en-GB')[0]!.name).toBe('Serena');
    expect(ranked(list, 'en-US')[0]!.name).toBe('Samantha');
  });
  it('never takes an online one by itself, however good', () => {
    const list = [voice('Aria Online (Natural)', 'en-US', false, true), voice('Microsoft David')];
    expect(pickVoice(list, '')!.name).toBe('Microsoft David');
    expect(pickVoice(list, 'gone')!.name).toBe('Microsoft David');
    expect(pickVoice(list, 'Aria Online (Natural)')!.name).toBe('Aria Online (Natural)');
    expect(pickVoice(list.slice(0, 1), '')).toBeUndefined();
  });
});

describe('what is read out', () => {
  it('has no symbols or faces, and pauses where lines were', () => {
    expect(spoken('Try "build me a house"! 🙂 :)')).toBe('Try build me a house!');
    expect(spoken("Here's what I can do:\n- Build a house\n- Make it night")).toBe("Here's what I can do: Build a house. Make it night");
    expect(spoken('A 3x3 pond — nice & cold…')).toBe('A 3 by 3 pond, nice and cold.');
    expect(spoken('Cool_Kid99 has 12 planks (and 2 sticks).')).toBe('Cool Kid99 has 12 planks and 2 sticks.');
  });
  it('goes a sentence at a time', () => {
    expect(sentences('Hi! I built it. What next?')).toEqual(['Hi!', 'I built it.', 'What next?']);
    expect(sentences('3.5 blocks')).toEqual(['3.5 blocks']);
  });
});

describe('speaking, with a made-up voice', () => {
  let said: { text: string; rate: number; pitch: number }[];
  let cut: number;
  beforeEach(() => {
    vi.useFakeTimers();
    said = [];
    cut = 0;
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
    vi.stubGlobal('speechSynthesis', { getVoices: () => [voice('Zira')], speak: (u: typeof said[number]) => said.push(u), cancel: () => cut++, speaking: false });
    vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
  });
  afterEach(() => { micOpen(false); hush(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('keeps the speed and pitch, with kind ones to start', () => {
    expect(loadVoice()).toEqual(VOICE_DEFAULTS);
    saveVoice({ rate: 0.8 });
    speak('Hi.');
    expect(said[0]).toMatchObject({ rate: 0.8, pitch: VOICE_DEFAULTS.pitch });
  });
  it('stops at once for the player, also what was waiting, and stays quiet into an open microphone', () => {
    speak('Later.', 1, 200);
    micOpen(true);
    vi.advanceTimersByTime(300);
    speak('Over you.');
    expect(said).toEqual([]);
    micOpen(false);
    speak('Now.', 1, 200);
    hush();
    vi.advanceTimersByTime(300);
    expect(said).toEqual([]);
  });
  it('lets "let me think" finish before the answer, and cuts an old answer for a new one', () => {
    fill('One moment!');
    const before = cut;
    speak('Done.');
    expect(cut).toBe(before);
    speak('Newer.');
    expect(cut).toBe(before + 1);
    expect(said.map((u) => u.text)).toEqual(['One moment!', 'Done.', 'Newer.']);
  });
  it('waits for a chirp only if one is heard', () => {
    const on = { sounds: true, soundVolume: 0.5 };
    expect([chirpMs('happy', on), chirpMs('sorry', on), chirpMs('neutral', on), chirpMs('happy', { ...on, sounds: false })]).toEqual([220, 280, 0, 0]);
  });
});
