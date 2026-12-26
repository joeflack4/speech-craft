/** Push-to-talk (recorded for whisper on this computer, or the browser's speech service after a yes). Spoken replies are in say.ts. */
import { micPermission, noMicrophone, noWords, openMic, type Mic } from './mic';
import { micOpen } from './say';
import { encodeWav, RATE } from './wav';

export type VoiceMode = 'auto' | 'browser' | 'local';

export interface VoiceEvents {
  /** True from before the microphone opens until it is closed. */
  listening(active: boolean, how: 'local' | 'browser'): void;
  interim(text: string): void;
  final(text: string): void;
  problem(message: string): void;
  /** The browser is about to ask whether the page may use the microphone: the mouse has to be free. */
  asking?(): void;
  /** How loud it is, 0 to 1, many times a second. */
  level?(now: number): void;
}

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
const isElectron = /electron/i.test(navigator.userAgent); // exposes the API but has no speech service behind it

let browserBroken = false;
export const hasBrowserSpeech = () => !!Recognition && !isElectron && !browserBroken;

export class VoiceInput {
  private recognition: any = null;
  private recorder: MediaRecorder | null = null;
  private session = 0;
  active = false;
  private events: VoiceEvents;

  /**
   * `pick` says how to listen, or null if we may not or can't. It tells the player why. `device` is the microphone that
   * was picked in the menu, or '' for the usual one.
   */
  constructor(events: VoiceEvents, private pick: () => 'local' | 'browser' | null, private device: () => string = () => '') {
    // Pip stops as soon as the player starts to talk.
    this.events = { ...events, listening: (active, how) => { micOpen(active); events.listening(active, how); } };
  }

  start(): void {
    if (this.active || this.recognition) return;
    const how = this.pick();
    if (!how) return;
    this.active = true;
    this.events.listening(true, how);
    void this.listen(++this.session, how);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    // The browser says when it has stopped, and the sign stays until then.
    if (this.recognition) { this.recognition.stop(); return; }
    this.events.listening(false, 'local');
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  /** Has the browser ask for the microphone now, while the mouse is free, so that it is ready for the first word. */
  async prepare(): Promise<boolean> {
    try {
      if (await micPermission() === 'prompt') this.events.asking?.();
      (await openMic(this.device())).close();
      return true;
    } catch (err) {
      this.events.problem(noMicrophone((err as Error).name, isElectron));
      return false;
    }
  }

  private async listen(session: number, how: 'local' | 'browser'): Promise<void> {
    let mic: Mic;
    let asked = false;
    try {
      asked = await micPermission() === 'prompt';
      if (asked) this.events.asking?.();
      mic = await openMic(this.device(), (now) => { if (session === this.session) this.events.level?.(now); });
    } catch (err) {
      if (session !== this.session) return;
      if (this.active) this.events.listening(false, how);
      this.active = false;
      this.events.problem(noMicrophone((err as Error).name, isElectron));
      return;
    }
    if (!this.active || session !== this.session) {
      mic.close(); // released before the mic was ready
      if (asked && session === this.session) this.events.problem('The microphone is on now. Hold V (or Talk) and speak.');
      return;
    }
    if (how === 'browser') this.startBrowser(mic);
    else this.startRecorder(mic);
  }

  private startBrowser(mic: Mic): void {
    const r = new Recognition();
    this.recognition = r;
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    let finalText = '';
    let lastInterim = '';
    let told = false;
    const problem = (message: string) => { told = true; this.events.problem(message); };
    r.onresult = (e: any) => {
      lastInterim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else lastInterim += e.results[i][0].transcript;
      }
      this.events.interim((finalText + lastInterim).trim());
    };
    r.onerror = (e: any) => {
      if (['network', 'service-not-allowed', 'language-not-supported'].includes(e.error)) {
        browserBroken = true;
        problem("The browser's speech service isn't working. Chrome does this best. You can type to me instead!");
      } else if (e.error === 'not-allowed') problem(noMicrophone('NotAllowedError'));
      else if (e.error === 'audio-capture') problem(noMicrophone('NotReadableError'));
    };
    r.onend = () => {
      if (this.recognition === r) this.recognition = null;
      this.active = false;
      const peak = mic.peak();
      mic.close();
      this.events.listening(false, 'browser');
      const text = (finalText || lastInterim).trim();
      if (text) this.events.final(text);
      else if (!told) problem(noWords(peak, mic.name, /Edg\//.test(navigator.userAgent)));
    };
    // From the microphone we opened. By itself the service takes the computer's usual one, which may be a silent one.
    // Browsers that don't know about this leave the track out.
    try { r.start(mic.track); } catch { r.start(); }
  }

  private startRecorder(mic: Mic): void {
    const recorder = new MediaRecorder(mic.stream);
    this.recorder = recorder;
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      const peak = mic.peak();
      mic.close();
      const type = recorder.mimeType.split(';')[0] || 'audio/webm';
      this.events.interim('(working out what you said…)');
      try {
        let sound = new Blob(chunks, { type });
        // As recorded, if it can't be turned into WAV here: the server then needs ffmpeg.
        sound = await toWav(sound).catch(() => sound);
        const res = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': sound.type }, body: sound });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) this.events.problem(res.status === 501 ? "Voice isn't set up on this computer yet. You can type to me instead!" : body.message ?? 'Voice did not work.');
        else if (body.text) this.events.final(body.text);
        else this.events.problem(noWords(peak, mic.name));
      } catch {
        this.events.problem('Voice did not work. You can type to me instead!');
      }
      this.events.interim('');
    };
    recorder.start();
    setTimeout(() => { if (this.recorder === recorder && recorder.state === 'recording') this.stop(); }, 20_000);
  }
}

/** A recording as 16 kHz mono WAV, which whisper reads without ffmpeg. Decoding for a 16 kHz context also resamples. */
async function toWav(recording: Blob): Promise<Blob> {
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recording.arrayBuffer());
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  return new Blob([encodeWav(channels)], { type: 'audio/wav' });
}
