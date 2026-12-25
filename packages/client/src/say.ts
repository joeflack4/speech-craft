/**
 * How Pip speaks: which voice, how fast and high, and what of a reply is read out. A voice that is not on this computer
 * sends the words to its maker, so one is only used if the player picked it from the list.
 */
export interface VoicePrefs {
  /** The `voiceURI` picked in the list, or '' for the best one on this computer. */
  voice: string;
  rate: number;
  pitch: number;
}

/** A little high and not rushed. */
export const VOICE_DEFAULTS: VoicePrefs = { voice: '', rate: 1, pitch: 1.15 };
const KEY = 'speech-craft-voice';

export function loadVoice(): VoicePrefs {
  try { return { ...VOICE_DEFAULTS, ...JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') }; } catch { return { ...VOICE_DEFAULTS }; }
}

export function saveVoice(patch: Partial<VoicePrefs>): void {
  globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...loadVoice(), ...patch }));
}

export type Voice = Pick<SpeechSynthesisVoice, 'voiceURI' | 'name' | 'lang' | 'localService' | 'default'>;

/** Pleasant ones that systems come with, best first. */
const KIND = ['Samantha', 'Ava', 'Allison', 'Susan', 'Zoe', 'Serena', 'Karen', 'Moira', 'Tessa', 'Daniel', 'Zira', 'Aria', 'Jenny', 'Hazel', 'Mark', 'Google US English'];
/** macOS's joke and old voices. */
const ODD = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;

const named = (v: Voice) => KIND.findIndex((name) => new RegExp(`\\b${name}\\b`).test(v.name));
function quality(v: Voice): number {
  if (/espeak|speech-dispatcher/i.test(v.name)) return 1;
  if (ODD.test(v.name)) return 0;
  if (/natural|neural/i.test(v.name)) return 5;
  if (/enhanced|premium|\bsiri\b/i.test(v.name)) return 4;
  return named(v) >= 0 ? 3 : 2;
}

/** Best first. English before all, as Pip's words are English; then how good it sounds, then the player's own kind of English. */
export function ranked<V extends Voice>(voices: readonly V[], language = 'en-US'): V[] {
  const region = language.toLowerCase();
  const marks = (v: V) => {
    const lang = v.lang.replace('_', '-').toLowerCase();
    const at = named(v);
    return [Number(/^en\b/.test(lang)), quality(v), Number(lang === region), Number(lang === 'en-us'), at < 0 ? -KIND.length : -at, Number(v.default)];
  };
  return [...voices].sort((a, b) => {
    const [x, y] = [marks(a), marks(b)];
    const i = x.findIndex((mark, n) => mark !== y[n]);
    return i < 0 ? a.name.localeCompare(b.name) : y[i]! - x[i]!;
  });
}

/** The one the player picked, or the best of those on this computer. Never an online one by itself. */
export function pickVoice<V extends Voice>(voices: readonly V[], wanted: string, language?: string): V | undefined {
  return voices.find((v) => v.voiceURI === wanted) ?? ranked(voices.filter((v) => v.localService), language)[0];
}

/** A reply as it should be read: no symbols or faces, and lines and dashes as pauses. */
export function spoken(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/’/g, "'")
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1 by ')
    .replace(/&/g, ' and ')
    .replace(/\s*\n\s*[-•*]?\s*/g, '. ')
    .replace(/\s+[-–—]+\s+|\s*[—;]\s*/g, ', ')
    .replace(/…|\.{3,}/g, '.')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}*_#~`^|<>{}[\]()"“”\\=]+|:-?[)(DP]/gu, ' ')
    .replace(/\s+([,.!?:])/g, '$1')
    .replace(/([,.!?:])(?:\s*[.,:])+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One at a time, so that there is a breath between them. Some voices also stop halfway through a long text. */
export const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter((s) => /[\p{L}\p{N}]/u.test(s));

const synth = (): SpeechSynthesis | undefined => globalThis.speechSynthesis;
export const voices = (): SpeechSynthesisVoice[] => synth()?.getVoices() ?? [];
voices(); // They load after the first time of asking.

let waiting: ReturnType<typeof setTimeout> | undefined;
let listening = false;
/** "Let me think" is being said: the answer waits its turn after it. */
let filling = false;

/** Stops at once, also what was about to start. */
export function hush(): void {
  clearTimeout(waiting);
  filling = false;
  synth()?.cancel();
}

/** Nothing is said over the player, or into their microphone. */
export function micOpen(open: boolean): void {
  listening = open;
  if (open) hush();
}

/** `volume` is 0 to 1; `after` is milliseconds to wait, for a chirp to finish first. */
export function speak(text: string, volume = 1, after = 0): void {
  const { voice: wanted, rate, pitch } = loadVoice();
  const voice = pickVoice(voices(), wanted, globalThis.navigator?.language);
  if (!voice || listening) return;
  if (!filling) hush();
  clearTimeout(waiting);
  filling = false;
  const say = () => {
    for (const part of sentences(spoken(text))) synth()!.speak(Object.assign(new SpeechSynthesisUtterance(part), { voice, lang: voice.lang, rate, pitch, volume }));
  };
  if (after) waiting = setTimeout(say, after);
  else say();
}

/** A few words while a long answer is on its way. */
export function fill(text: string, volume = 1): void {
  if (synth()?.speaking) return;
  speak(text, volume);
  filling = true;
}

/** How long Pip's chirp for this mood takes (sound-recipes.ts), so that the words come after it. */
export function chirpMs(emote: string, sound: { sounds: boolean; soundVolume: number }): number {
  if (!sound.sounds || !sound.soundVolume) return 0;
  return emote === 'happy' || emote === 'excited' ? 220 : emote === 'sorry' || emote === 'confused' ? 280 : 0;
}
