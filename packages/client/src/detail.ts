/**
 * How much is drawn. Low is for weak computers: fewer dots, no edge smoothing (from the next start) and, unless the player
 * has picked how far to see, less far. Automatic turns to Low when frames stay slow. High adds what costs much, such as
 * real sun shadows. Nothing that matters in play goes.
 * No DOM.
 */
import type { Level } from './look';

export type DetailChoice = 'auto' | 'high' | 'normal' | 'low';
export const DETAIL_CHOICES: { id: DetailChoice; label: string }[] = [{ id: 'auto', label: 'Automatic' }, { id: 'high', label: 'High' }, { id: 'normal', label: 'Normal' }, { id: 'low', label: 'Low' }];

/** Automatic never goes up to High by itself. `slow` is true once it has found the computer slow. */
export const levelOf = (choice: DetailChoice, slow: boolean): Level =>
  (choice === 'auto' ? (slow ? 'low' : 'normal') : choice);

/** How far Low draws, in chunks, for a player who has not picked. */
export const LOW_DISTANCE = 4;

export const viewDistance = (low: boolean, chosen: number, picked: boolean): number => (low && !picked ? Math.min(chosen, LOW_DISTANCE) : chosen);
/** Screen dots drawn for each dot of the page. */
export const pixelRatio = (level: Level, device: number): number => (level === 'low' ? Math.min(device, 1) * 0.75 : Math.min(device, level === 'high' ? 2 : 1.5));

/** A frame this long is under about 22 a second. A screen held to 30 a second is not slow. */
const SLOW_MS = 45;
/** How many seconds in a row must be slow. */
const SLOW_SECONDS = 8;
/** A gap this long is a pause (a hidden tab, say), not a frame. */
const PAUSE_MS = 2000;

/** Watches the frames for Automatic. */
export class SlowWatch {
  private last?: number;
  private time = 0;
  private frames = 0;
  private slow = 0;
  private done = false;

  /** `now` is in milliseconds. `counts` is false while something else makes frames slow. True once, when it is time. */
  frame(now: number, counts: boolean): boolean {
    const ms = this.last === undefined ? 0 : now - this.last;
    this.last = now;
    if (this.done) return false;
    if (!counts || ms > PAUSE_MS) { this.time = this.frames = this.slow = 0; return false; }
    this.time += ms;
    this.frames++;
    if (this.time < 1000) return false;
    this.slow = this.time / this.frames > SLOW_MS ? this.slow + 1 : 0;
    this.time = this.frames = 0;
    return (this.done = this.slow >= SLOW_SECONDS);
  }
}
