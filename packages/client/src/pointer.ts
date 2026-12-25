/**
 * Capturing the mouse for looking around.
 *
 * A browser can capture the mouse in two ways. The plain way hides the cursor and keeps moving it back to the
 * middle of the window, working out each movement from where the cursor went. That breaks when the cursor has no
 * room: with the window partly off the screen the cursor stops at the screen's edge and looking that way stops
 * too, and when the cursor crosses onto a screen with another scaling the jump between the two is reported as
 * movement. The raw way reads the mouse itself, so the cursor's place no longer matters. We ask for raw and fall
 * back to plain where raw is not offered.
 */

export type CaptureMode = 'raw' | 'plain';

export interface Capturable {
  requestPointerLock(options?: { unadjustedMovement?: boolean }): Promise<void> | void;
}

/** Remembered once raw has been refused, so later captures don't ask twice. */
let rawRefused = false;

/** For tests. */
export function resetCapture(): void { rawRefused = false; }

/**
 * Captures the mouse on `el`. Tells `captured` which way worked; says nothing when the browser refuses both
 * (some embedded browsers do, and the keyboard still works there).
 */
export function capture(el: Capturable, captured: (mode: CaptureMode) => void): void {
  const plain = (): void => {
    try { void Promise.resolve(el.requestPointerLock()).then(() => captured('plain'), () => {}); } catch { /* refused */ }
  };
  if (rawRefused) return plain();
  let asked: Promise<void> | void;
  try { asked = el.requestPointerLock({ unadjustedMovement: true }); } catch { rawRefused = true; return plain(); }
  // An old browser returns nothing and ignores the option: that is a plain capture.
  if (!asked || typeof asked.then !== 'function') return captured('plain');
  asked.then(() => captured('raw'), (err: unknown) => {
    // "Not supported" means raw is not offered here. Anything else (no click yet, the player pressed Esc)
    // would refuse a plain capture just the same.
    if ((err as { name?: string } | null)?.name !== 'NotSupportedError') return;
    rawRefused = true;
    plain();
  });
}

/** One event moving more than this share of the window is the cursor being put back, not the hand. */
const JUMP_SHARE = 0.3;

/**
 * Filters mouse movement while captured. Raw movement is passed through. Plain movement loses the two things
 * that are not the player's hand: the first movement after capture (the cursor being moved to the middle), and
 * single jumps too large to be real.
 */
export class LookFilter {
  private mode: CaptureMode = 'plain';
  private first = false;

  /** Call when the mouse is captured. */
  start(mode: CaptureMode): void {
    this.mode = mode;
    this.first = mode === 'plain';
  }

  /** The movement to use, in pixels. `width` and `height` are the window's. */
  take(dx: number, dy: number, width: number, height: number): [number, number] {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return [0, 0];
    if (this.mode === 'raw') return [dx, dy];
    if (this.first) {
      this.first = false;
      return [0, 0];
    }
    if (Math.abs(dx) > width * JUMP_SHARE || Math.abs(dy) > height * JUMP_SHARE) return [0, 0];
    return [dx, dy];
  }
}
