/** Joins the music scheduler and player to the title screen, the menu and the saved settings. */
import { MusicPlayer } from './music-player';
import { MusicScheduler, type MusicFrequency } from './music-scheduler';
import { GAME_TRACKS, TITLE_TRACKS, trackName } from './music-tracks';
import { saveSettings, type Settings } from './settings';

/** speechSynthesis can get stuck saying it is speaking; after this long, stop believing it. */
const LONGEST_SPEECH = 60;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const seconds = () => performance.now() / 1000;

export class Music {
  private listening = false;
  private speechSince = 0;
  private readonly player: MusicPlayer;
  private readonly scheduler: MusicScheduler;

  constructor(private readonly settings: Settings) {
    this.player = new MusicPlayer(() => {
      if (this.override && this.settings.music) this.playOverride();
      else this.scheduler.ended(seconds());
      this.draw();
    }, () => this.draw());
    this.scheduler = new MusicScheduler({
      tracks: { title: TITLE_TRACKS.map((t) => t.id), game: GAME_TRACKS.map((t) => t.id) },
      start: (track) => { this.player.play(track); this.draw(); },
      stop: () => this.player.stop(),
    });
    this.player.volume = settings.musicVolume;
    this.scheduler.setOn(settings.music, seconds());
    this.scheduler.setFrequency(settings.musicFrequency, seconds());
    this.bind();

    // Browsers keep sound off until the first click or key press.
    for (const type of ['click', 'keydown']) addEventListener(type, () => { if (this.player.blocked) this.player.attempt(); });
    setInterval(() => { if (!this.override) this.scheduler.tick(seconds()); this.updateDuck(); }, 200);
    this.scheduler.enter('title', seconds(), this.titleTrack());
    this.draw();
  }

  /** Fades the title music out and starts the long, random waits of the game. */
  enterGame(): void {
    this.scheduler.enter('game', seconds());
    this.draw();
  }

  leaveGame(): void {
    this.scheduler.enter('title', seconds(), this.titleTrack());
    this.draw();
  }

  /** Tracks that features want instead of the usual music. The newest one plays, in a loop. */
  private readonly overrides = new Map<string, string>();
  private overrideStarted = 0;
  private get override(): string | undefined { return [...this.overrides.values()].pop(); }

  setOverride(id: string, track: string | null): void {
    const before = this.override;
    this.overrides.delete(id);
    if (track) this.overrides.set(id, track);
    if (this.override === before) return;
    // Stops whatever plays now, and starts a fresh wait for when the override is over.
    this.scheduler.stop(seconds());
    this.player.stop();
    if (this.override && this.settings.music) this.playOverride();
    this.draw();
  }

  private playOverride(): void {
    // A missing file "ends" at once; don't try again many times a second.
    const wait = Math.max(0, 2 - (seconds() - this.overrideStarted));
    this.overrideStarted = seconds() + wait;
    const track = this.override!;
    if (!wait) this.player.play(track);
    else setTimeout(() => { if (this.override === track && this.settings.music) this.player.play(track); }, wait * 1000);
  }

  /** Music drops while the player talks, so the microphone hears them clearly. */
  setListening(on: boolean): void {
    this.listening = on;
    this.updateDuck();
  }

  private updateDuck(): void {
    const speaking = 'speechSynthesis' in window && speechSynthesis.speaking;
    if (!speaking) this.speechSince = seconds();
    this.player.duck = this.listening || (speaking && seconds() - this.speechSince < LONGEST_SPEECH);
  }

  /** The one chosen last time, else any. */
  private titleTrack(): string {
    const saved = TITLE_TRACKS.find((t) => t.id === this.settings.titleTrack);
    return (saved ?? TITLE_TRACKS[Math.floor(Math.random() * TITLE_TRACKS.length)]).id;
  }

  private setOn(on: boolean): void {
    this.settings.music = on;
    saveSettings(this.settings);
    this.scheduler.setOn(on, seconds());
    if (this.override) { if (on) this.playOverride(); else this.player.stop(); }
    this.draw();
  }

  private playNow(track: string): void {
    if (!this.settings.music) this.setOn(true);
    if (this.override) return;
    this.scheduler.play(track, seconds());
  }

  private bind(): void {
    const { settings } = this;
    $('titlenext').onclick = () => {
      const now = TITLE_TRACKS.findIndex((t) => t.id === (this.shownTitle ?? settings.titleTrack));
      settings.titleTrack = TITLE_TRACKS[(now + 1) % TITLE_TRACKS.length].id;
      saveSettings(settings);
      this.playNow(settings.titleTrack);
    };
    $('titlemute').onclick = () => {
      this.setOn(!settings.music);
      if (settings.music) this.scheduler.play(this.titleTrack(), seconds());
    };

    const on = $<HTMLInputElement>('music'), volume = $<HTMLInputElement>('musicvolume'), often = $<HTMLSelectElement>('musicfrequency');
    volume.value = String(Math.round(settings.musicVolume * 100));
    often.value = settings.musicFrequency;
    on.onchange = () => this.setOn(on.checked);
    volume.oninput = () => { this.player.volume = settings.musicVolume = Number(volume.value) / 100; saveSettings(settings); this.draw(); };
    often.onchange = () => {
      settings.musicFrequency = often.value as MusicFrequency;
      saveSettings(settings);
      this.scheduler.setFrequency(settings.musicFrequency, seconds());
    };
    $('musictracks').replaceChildren(...GAME_TRACKS.map(({ id, name }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.track = id;
      button.dataset.name = name;
      button.onclick = () => {
        if (this.scheduler.playing === id) this.scheduler.stop(seconds());
        else this.playNow(id);
        this.draw();
      };
      return button;
    }));
  }

  /** Last title track shown, so "next" goes on from it even in the gap between tracks. */
  private shownTitle: string | null = null;

  private draw(): void {
    const { settings } = this;
    const playing = this.scheduler.playing;
    if (playing && TITLE_TRACKS.some((t) => t.id === playing)) this.shownTitle = playing;
    $('titletrack').textContent = !settings.music ? 'Music is off'
      : !this.shownTitle ? '♪' : `♪ ${trackName(this.shownTitle)}${this.player.blocked ? ' (click anywhere to start)' : ''}`;
    $('titlemute').textContent = settings.music ? 'Mute' : 'Unmute';

    $<HTMLInputElement>('music').checked = settings.music;
    $('musicvolumeout').textContent = `${Math.round(settings.musicVolume * 100)}%`;
    $('musicnow').textContent = !settings.music ? 'Music is off.' : playing ? `Playing: ${trackName(playing)}` : 'Quiet for now. A tune will drift in later, or pick one:';
    for (const button of $('musictracks').querySelectorAll('button')) {
      const active = button.dataset.track === playing;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
      button.textContent = `${active ? '■' : '▶'} ${button.dataset.name}`;
    }
  }
}
