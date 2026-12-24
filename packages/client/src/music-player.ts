/** Plays one music file at a time with fades. Volume changes glide, so nothing clicks or jumps. */
const FADE_OUT = 1.2;
const DUCK_TO = 0.15;
const STEP_MS = 40;

export class MusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private level = 1;
  private ducked = false;
  private glide = 1;
  private timer = 0;
  private readonly leaving = new Map<HTMLAudioElement, number>();
  /** True while the browser is holding the sound back until the player clicks or presses a key. */
  blocked = false;

  constructor(private readonly onEnd: () => void, private readonly onChange: () => void) {}

  set volume(v: number) { this.level = Math.max(0, Math.min(1, v)); this.apply(); }
  set duck(on: boolean) { if (on !== this.ducked) { this.ducked = on; this.run(); } }

  play(track: string): void {
    this.stop(0.5);
    const audio = new Audio(`${import.meta.env.BASE_URL}music/${track}.ogg`);
    this.audio = audio;
    const over = () => { if (this.audio === audio) { this.audio = null; this.blocked = false; this.onEnd(); } };
    audio.onended = over;
    audio.onerror = () => { console.warn(`music: could not play ${track}`); over(); };
    this.apply();
    this.attempt();
  }

  /** Starts the waiting track. Call again from a click or key press if the browser refused. */
  attempt(): void {
    const audio = this.audio;
    if (!audio || !audio.paused) return;
    audio.play().then(
      () => { if (this.audio === audio) { this.blocked = false; this.onChange(); } },
      (err: DOMException) => { if (this.audio === audio && err.name === 'NotAllowedError') { this.blocked = true; this.onChange(); } },
    );
  }

  stop(seconds = FADE_OUT): void {
    const audio = this.audio;
    if (!audio) return;
    this.audio = null;
    this.blocked = false;
    audio.onended = audio.onerror = null;
    if (audio.paused) { discard(audio); return; }
    this.leaving.set(audio, (audio.volume * STEP_MS) / (seconds * 1000));
    this.run();
  }

  private apply(): void {
    // Squared, because ears hear loudness on a curve: half way on the slider then sounds about half as loud.
    if (this.audio) this.audio.volume = this.level * this.level * this.glide;
  }

  private run(): void {
    this.timer ||= window.setInterval(() => this.step(), STEP_MS);
  }

  private step(): void {
    const goal = this.ducked ? DUCK_TO : 1;
    // Down quickly so the first word is clear, back up slowly.
    this.glide = this.ducked ? Math.max(goal, this.glide - 0.17) : Math.min(goal, this.glide + 0.025);
    this.apply();
    for (const [audio, drop] of this.leaving) {
      const next = audio.volume - drop;
      if (next > 0 && !audio.ended) audio.volume = next;
      else { discard(audio); this.leaving.delete(audio); }
    }
    if (this.glide === goal && !this.leaving.size) { clearInterval(this.timer); this.timer = 0; }
  }
}

function discard(audio: HTMLAudioElement): void {
  audio.pause();
  audio.removeAttribute('src'); // lets go of the download
  audio.load();
}
