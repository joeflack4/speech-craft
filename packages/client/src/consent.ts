/** What a grown-up has agreed to in this browser, and what follows from it. Nothing leaves the page without a yes here. */
import type { VoiceMode } from './voice';

export interface Agreed {
  /** The online helper, and who the notice said would get the words. Somebody new on that list means asking again. */
  helper?: { yes: boolean; to: string };
  /** The browser's own speech recognition. */
  speech?: boolean;
}

export function readAgreed(raw: string | null): Agreed {
  try {
    const { helper, speech } = JSON.parse(raw ?? '{}') as Agreed;
    return {
      ...(typeof helper?.yes === 'boolean' && typeof helper.to === 'string' ? { helper } : {}),
      ...(typeof speech === 'boolean' ? { speech } : {}),
    };
  } catch { return {}; }
}

export const listOf = (online: string[]) => online.join('; ');

/** May what is said to Pip go to a model? */
export function onlineHelper({ helper }: Agreed, online: string[]): 'yes' | 'no' | 'ask' {
  if (!online.length) return 'no';
  if (helper?.to !== listOf(online)) return helper?.yes === false ? 'no' : 'ask';
  return helper.yes ? 'yes' : 'no';
}

export interface VoiceState {
  mode: VoiceMode;
  /** The switch in "For parents". */
  on: boolean;
  /** Whisper is set up. */
  local: boolean;
  /** This browser has a speech service that works. */
  browser: boolean;
  agreed: Agreed;
}

/** This computer first. The browser's service sends the sound away, so it needs a yes. */
export function pickVoice({ mode, on, local, browser, agreed }: VoiceState): 'off' | 'local' | 'browser' | 'ask' | 'none' {
  if (!on) return 'off';
  if (local && (mode !== 'browser' || !browser || agreed.speech === false)) return 'local';
  if (mode === 'local' || !browser || agreed.speech === false) return 'none';
  return agreed.speech ? 'browser' : 'ask';
}
