/**
 * Moving at the same speed however often the screen is drawn (issue 115). Keys are kept with the times they went down
 * and came up, and each frame's stretch of time is cut into short steps that each know what was held. No browser here.
 */

/** The longest step of movement, in seconds. A frame of a game at 60 a second or more is one step. */
export const STEP = 1 / 60;
/** The most time one frame makes up, in ms: after a longer pause the player doesn't leap. */
export const CATCH_UP = 250;

export interface Step {
  /** Seconds. */
  dt: number;
  keys: ReadonlySet<string>;
}

interface Change { at: number; code: string; down: boolean }

export class Keys {
  /** Held as of the last step handed out. */
  private readonly held = new Set<string>();
  /** Held once every change in the queue has happened. */
  private readonly latest = new Set<string>();
  private queue: Change[] = [];

  /** `at` is the event's time in ms, on the clock of the frames. */
  down(code: string, at: number): void {
    if (this.latest.has(code)) return;
    this.latest.add(code);
    this.queue.push({ at, code, down: true });
  }

  up(code: string, at: number): void {
    if (this.latest.delete(code)) this.queue.push({ at, code, down: false });
  }

  /** Everything comes up, as when a menu opens or the window is left. What was held until then still counts. */
  releaseAll(at: number): void {
    for (const code of [...this.latest]) this.up(code, at);
  }

  /** Forgets everything, as if no key had been touched. */
  clear(): void {
    this.queue = [];
    this.held.clear();
    this.latest.clear();
  }

  /**
   * The steps of the frame that runs from `from` to `to` (ms). A change of keys takes effect at the step boundary
   * nearest to when it happened, so one late in the frame may wait for the next. Whatever was pressed is held for at
   * least one step: the quickest tap counts.
   */
  steps(from: number, to: number): Step[] {
    const start = Math.max(Math.min(from, to), to - CATCH_UP);
    const seconds = (to - start) / 1000;
    if (seconds <= 0) return [];
    // A tenth over is let by, so that the unevenness of a 60 a second screen doesn't cut frames in two.
    const count = Math.max(1, Math.ceil(seconds / STEP - 0.1));
    const dt = seconds / count;
    const steps: Step[] = [];
    for (let i = 0; i < count; i++) {
      this.change(start + (i + 0.5) * dt * 1000);
      steps.push({ dt, keys: new Set(this.held) });
    }
    return steps;
  }

  /** Makes the changes that happened up to `time`, but never lets a key up in the step that put it down. */
  private change(time: number): void {
    const pressed = new Set<string>();
    /** Keys with a change that has to wait: their further changes wait behind it. */
    const waiting = new Set<string>();
    this.queue = this.queue.filter(({ at, code, down }) => {
      if (waiting.has(code) || at > time || (!down && pressed.has(code))) {
        waiting.add(code);
        return true;
      }
      if (down) {
        pressed.add(code);
        this.held.add(code);
      } else this.held.delete(code);
      return false;
    });
  }
}

/** Faster than this downwards is a fall of over three blocks, which may hurt. */
const HARD_LANDING = 12;

interface Walker {
  update(dt: number, keys: ReadonlySet<string>): void;
  readonly onGround: boolean;
  readonly vel: readonly number[];
}

/**
 * Moves the player through a frame's steps. A hard landing ends the frame there: the server works falls out from where
 * it is told the player is, and must hear of them on the ground before they can jump again.
 */
export function walk(player: Walker, steps: readonly Step[]): void {
  for (const { dt, keys } of steps) {
    const falling = !player.onGround && player.vel[1] < -HARD_LANDING;
    player.update(dt, keys);
    if (falling && player.onGround) return;
  }
}
