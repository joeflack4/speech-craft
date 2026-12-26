import type { DetailChoice } from './detail';
import type { MusicFrequency } from './music-scheduler';
import type { VoiceMode } from './voice';

export interface Settings {
  /** From before there were characters: the first one is called this. */
  name: string;
  renderDistance: number;
  /** The player has moved that slider, so Low detail leaves it as it is. */
  distancePicked: boolean;
  detail: DetailChoice;
  /** Less movement: nothing sways or drifts. Begins as the computer's reduced motion preference has it. */
  calm: boolean;
  sensitivity: number;
  /** 0 to 1: how much can be seen where there is no light. */
  brightness: number;
  avatar: boolean;
  /** How Pip looks: the lantern robot, or a player-shaped friend. */
  pipLook: 'lantern' | 'friend';
  pipFights: boolean;
  /** Other players' Pips are drawn. */
  otherPips: boolean;
  helperVoice: boolean;
  /** 0 to 1. */
  voiceVolume: number;
  /** Sound effects. */
  sounds: boolean;
  /** 0 to 1. */
  soundVolume: number;
  voiceMode: VoiceMode;
  /** The microphone picked in the menu, or '' for the computer's usual one. */
  microphone: string;
  showTrace: boolean;
  /** Frames a second, in a corner. */
  showFps: boolean;
  /** Pip's lantern flickers near rare ore. */
  lantern: boolean;
  music: boolean;
  /** 0 to 1. */
  musicVolume: number;
  musicFrequency: MusicFrequency;
  /** The title track picked last, or '' for any. */
  titleTrack: string;
  /** The world picked on the title screen. */
  world: string;
}

const KEY = 'speech-craft-settings';
const DEFAULTS: Settings = {
  name: '', renderDistance: 6, distancePicked: false, detail: 'auto', calm: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, sensitivity: 1, brightness: 0.25, avatar: true, pipLook: 'lantern', pipFights: true, otherPips: true, helperVoice: true, voiceVolume: 1, sounds: true, soundVolume: 0.7, voiceMode: 'auto', microphone: '', showTrace: false, showFps: false, lantern: true,
  music: true, musicVolume: 0.7, musicFrequency: 'normal', titleTrack: '', world: 'main',
};

export function loadSettings(): Settings {
  try {
    const saved: Partial<Settings> = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // Saved before the slider remembered being moved.
    const distancePicked = saved.distancePicked ?? (saved.renderDistance ?? DEFAULTS.renderDistance) !== DEFAULTS.renderDistance;
    return { ...DEFAULTS, ...saved, distancePicked };
  } catch { return { ...DEFAULTS }; }
}

export const saveSettings = (s: Settings): void => localStorage.setItem(KEY, JSON.stringify(s));
