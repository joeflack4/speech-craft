/** Frames a second, small in a corner, for those who switch it on in the menu. */
import './fps-meter.css';

/** Counts frames, and says how many a second there were each time `every` milliseconds have gone by. */
export class FrameCount {
  private since: number | undefined;
  private frames = 0;
  constructor(private readonly every = 500) {}

  /** Called at each frame. The number to show, or undefined while it stays as it was. */
  add(now: number): number | undefined {
    if (this.since === undefined) { this.since = now; return undefined; }
    this.frames++;
    const passed = now - this.since;
    if (passed < this.every) return undefined;
    const rate = Math.round((this.frames * 1000) / passed);
    this.since = now;
    this.frames = 0;
    return rate;
  }

  restart(): void { this.since = undefined; this.frames = 0; }
}

const box = document.createElement('div');
box.id = 'fps';
box.hidden = true;
box.setAttribute('aria-hidden', 'true');
const count = new FrameCount();

export function showFps(on: boolean): void {
  if (!box.isConnected) document.getElementById('hud')!.append(box);
  box.hidden = !on;
  box.textContent = '– FPS';
  count.restart();
}

/** Called at each frame. */
export function countFrame(now: number): void {
  if (box.hidden) return;
  const rate = count.add(now);
  if (rate !== undefined) box.textContent = `${rate} FPS`;
}
