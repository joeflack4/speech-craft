/**
 * Decides which track plays and when. Knows nothing about audio: it is told the time and when a track ends,
 * and says what to start and stop. Times are in seconds.
 *
 * The waits are the ones Minecraft: Java Edition uses (see docs/music.md): long, random silences between tracks.
 */
export type MusicFrequency = 'normal' | 'often' | 'constant';
export type MusicPlace = 'title' | 'game';

/** Shortest and longest silence between two tracks. */
export const GAPS: Record<MusicFrequency | 'title', readonly [number, number]> = {
  title: [1, 30],
  normal: [600, 1200],
  often: [600, 600],
  constant: [5, 5],
};

export interface SchedulerOptions {
  tracks: Record<MusicPlace, readonly string[]>;
  start(track: string): void;
  stop(): void;
  random?: () => number;
}

export class MusicScheduler {
  private place: MusicPlace | null = null;
  private now = 0;
  /** When the next track is due; only used while nothing plays. */
  private due = Infinity;
  private last: string | null = null;
  private on = true;
  private rate: MusicFrequency = 'normal';
  private readonly random: () => number;
  playing: string | null = null;

  constructor(private readonly options: SchedulerOptions) {
    this.random = options.random ?? Math.random;
  }

  private gap(): number {
    const [min, max] = GAPS[this.place === 'title' ? 'title' : this.rate];
    return min + this.random() * (max - min);
  }

  private wait(): void {
    this.due = this.on && this.place ? this.now + this.gap() : Infinity;
  }

  private silence(): void {
    if (this.playing) this.options.stop();
    this.playing = null;
  }

  private begin(track: string): void {
    this.playing = this.last = track;
    this.options.start(track);
  }

  /** Moves to the title screen or into the game. A first track starts at once; otherwise there is a wait. */
  enter(place: MusicPlace, now: number, first?: string): void {
    this.now = now;
    this.silence();
    this.place = place;
    if (first && this.on) this.begin(first);
    else this.wait();
  }

  /** Call regularly. Starts a track when one is due. */
  tick(now: number): void {
    this.now = now;
    if (this.playing || !this.place || now < this.due) return;
    const all = this.options.tracks[this.place];
    const fresh = all.filter((t) => t !== this.last);
    const pool = fresh.length ? fresh : all;
    if (pool.length) this.begin(pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))]);
  }

  /** The current track reached its end, or could not be played. */
  ended(now: number): void {
    this.now = now;
    this.playing = null;
    this.wait();
  }

  /** Plays a chosen track now. The usual waits carry on after it. */
  play(track: string, now: number): void {
    this.now = now;
    this.begin(track);
  }

  stop(now: number): void {
    this.now = now;
    this.silence();
    this.wait();
  }

  setOn(on: boolean, now: number): void {
    if (on === this.on) return;
    this.on = on;
    this.stop(now);
  }

  /** A new frequency can bring the next track nearer but never pushes it further away. */
  setFrequency(rate: MusicFrequency, now: number): void {
    if (rate === this.rate) return;
    this.rate = rate;
    this.now = now;
    if (this.place === 'game' && !this.playing && this.on) this.due = Math.min(this.due, now + this.gap());
  }
}
