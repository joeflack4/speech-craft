import type { MusicFrequency } from './music-scheduler';
import type { VoiceMode } from './voice';

export interface Settings {
  name: string;
  renderDistance: number;
  sensitivity: number;
  /** 0 to 1: how much can be seen where there is no light. */
  brightness: number;
  avatar: boolean;
  /** How Pip looks: the lantern robot, or a player-shaped friend. */
  pipLook: 'lantern' | 'friend';
  pipFights: boolean;
  helperVoice: boolean;
  /** 0 to 1. */
  voiceVolume: number;
  /** Sound effects. */
  sounds: boolean;
  /** 0 to 1. */
  soundVolume: number;
  voiceMode: VoiceMode;
  showTrace: boolean;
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
  name: '', renderDistance: 6, sensitivity: 1, brightness: 0.25, avatar: true, pipLook: 'lantern', pipFights: true, helperVoice: true, voiceVolume: 1, sounds: true, soundVolume: 0.7, voiceMode: 'auto', showTrace: false, lantern: true,
  music: true, musicVolume: 0.7, musicFrequency: 'normal', titleTrack: '', world: 'main',
};

export function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}

export const saveSettings = (s: Settings): void => localStorage.setItem(KEY, JSON.stringify(s));
