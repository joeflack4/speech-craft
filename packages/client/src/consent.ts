/** What a grown-up has agreed to in this browser, and what follows from it. Nothing leaves the page without a yes here. */
import { listOf, readAnswer, type HelperAnswer } from '@speech-craft/shared';
import type { VoiceMode } from './voice';

export { listOf };

export interface Agreed {
  /** The online helper, and who the notice said would get the words. Somebody new on that list means asking again. */
  helper?: HelperAnswer;
  /** The browser's own speech recognition. */
  speech?: boolean;
}

export function readAgreed(raw: string | null): Agreed {
  try {
    const { helper, speech } = JSON.parse(raw ?? '{}') as Agreed;
    return {
      ...(readAnswer(helper) ? { helper } : {}),
      ...(typeof speech === 'boolean' ? { speech } : {}),
    };
  } catch { return {}; }
}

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

/** Whether the server has yet to hear the answer given in this page. A no that didn't reach it is sent again. */
export const owed = (mine?: HelperAnswer, kept?: HelperAnswer): boolean => !!mine && (mine.to !== kept?.to || (kept.yes && !mine.yes));

/** How long the sum of "For parents" waits after the first, second, third and every later wrong answer, in seconds. */
const WAITS = [2, 5, 10, 30];

/** One for every place the sum is asked, so that closing and opening again doesn't skip the wait. */
export class SumGate {
  private wrongs = 0;
  private until = 0;
  /** Milliseconds still to wait. */
  left(now = Date.now()): number { return Math.max(0, this.until - now); }
  wrong(now = Date.now()): void { this.until = now + WAITS[Math.min(this.wrongs++, WAITS.length - 1)]! * 1000; }
  right(): void { this.wrongs = 0; }
}
