/** Push-to-talk (recorded for whisper on this computer, or the browser's speech service after a yes) and spoken replies. */
import { encodeWav, RATE } from './wav';

export type VoiceMode = 'auto' | 'browser' | 'local';

export interface VoiceEvents {
  /** True from before the microphone opens until it is closed. */
  listening(active: boolean, how: 'local' | 'browser'): void;
  interim(text: string): void;
  final(text: string): void;
  problem(message: string): void;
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

  /** `pick` says how to listen, or null if we may not or can't. It tells the player why. */
  constructor(private events: VoiceEvents, private pick: () => 'local' | 'browser' | null) {}

  start(): void {
    if (this.active || this.recognition) return;
    const how = this.pick();
    if (!how) return;
    this.active = true;
    this.session++;
    this.events.listening(true, how);
    if (how === 'browser') this.startBrowser();
    else void this.startRecorder(this.session);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    // The browser says when it has stopped, and the sign stays until then.
    if (this.recognition) { this.recognition.stop(); return; }
    this.events.listening(false, 'local');
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  private startBrowser(): void {
    const r = new Recognition();
    this.recognition = r;
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    let finalText = '';
    let lastInterim = '';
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
        this.events.problem("The browser's speech service isn't working. You can type to me instead!");
      } else if (e.error === 'not-allowed') this.events.problem('Please allow the microphone so I can hear you.');
    };
    r.onend = () => {
      if (this.recognition === r) this.recognition = null;
      this.active = false;
      this.events.listening(false, 'browser');
      const text = (finalText || lastInterim).trim();
      if (text) this.events.final(text);
    };
    r.start();
  }

  private async startRecorder(session: number): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (session !== this.session) return;
      this.active = false;
      this.events.listening(false, 'local');
      this.events.problem(noMicrophone((err as Error).name));
      return;
    }
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (!this.active || session !== this.session) { release(); return; } // released before the mic was ready
    const recorder = new MediaRecorder(stream);
    this.recorder = recorder;
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = async () => {
      release();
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
        else this.events.problem("I didn't catch that.");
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

/** What to say when the microphone couldn't be opened, by the name of the browser's error. */
export function noMicrophone(error: string): string {
  if (error === 'NotFoundError') return "I can't find a microphone. Ask a grown-up to plug one in. You can type to me instead!";
  if (error === 'NotAllowedError') return "I'm not allowed to use the microphone. A grown-up can allow it in the computer's privacy settings. You can type to me instead!";
  return "I can't use the microphone right now. Another program may be using it. You can type to me instead!";
}

const voices = () => ('speechSynthesis' in window ? speechSynthesis.getVoices() : []);
voices(); // They load after the first time of asking.

let waiting = 0;
/**
 * Only with a voice of this computer: the others send the text to the browser's maker.
 * `volume` is 0 to 1; `after` is milliseconds to wait, for a chirp to finish first.
 */
export function speak(text: string, volume = 1, after = 0): void {
  const own = voices().filter((v) => v.localService);
  const language = navigator.language.slice(0, 2);
  const voice = own.find((v) => v.default) ?? own.find((v) => v.lang.startsWith(language)) ?? own[0];
  if (!voice) return;
  speechSynthesis.cancel();
  clearTimeout(waiting);
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.pitch = 1.35;
  u.rate = 1.05;
  u.volume = volume;
  if (after) waiting = window.setTimeout(() => speechSynthesis.speak(u), after);
  else speechSynthesis.speak(u);
}
