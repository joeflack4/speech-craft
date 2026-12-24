import type { VoiceMode } from './voice';

export interface Settings {
  name: string;
  renderDistance: number;
  sensitivity: number;
  avatar: boolean;
  helperVoice: boolean;
  voiceMode: VoiceMode;
  showTrace: boolean;
}

const KEY = 'speech-craft-settings';
const DEFAULTS: Settings = { name: '', renderDistance: 6, sensitivity: 1, avatar: true, helperVoice: true, voiceMode: 'auto', showTrace: false };

export function loadSettings(): Settings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULTS }; }
}

export const saveSettings = (s: Settings): void => localStorage.setItem(KEY, JSON.stringify(s));
