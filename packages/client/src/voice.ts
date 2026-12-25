/** Push-to-talk (browser speech recognition, else record and send to local whisper) and spoken replies. */
export type VoiceMode = 'auto' | 'browser' | 'local';

export interface VoiceEvents {
  listening(active: boolean): void;
  interim(text: string): void;
  final(text: string): void;
  problem(message: string): void;
}

const Recognition: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
const isElectron = /electron/i.test(navigator.userAgent); // exposes the API but has no speech service behind it

export class VoiceInput {
  mode: VoiceMode = 'auto';
  private browserBroken = false;
  private recognition: any = null;
  private recorder: MediaRecorder | null = null;
  private session = 0;
  active = false;

  constructor(private events: VoiceEvents) {}

  private get useBrowser(): boolean {
    if (this.mode === 'local') return false;
    if (this.mode === 'browser') return !!Recognition;
    return !!Recognition && !isElectron && !this.browserBroken;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.session++;
    this.events.listening(true);
    if (this.useBrowser) this.startBrowser();
    else void this.startRecorder(this.session);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.events.listening(false);
    this.recognition?.stop();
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
        this.browserBroken = true;
        this.events.problem("The browser's speech service isn't working. Hold V again to use the local one.");
      } else if (e.error === 'not-allowed') this.events.problem('Please allow the microphone so I can hear you.');
    };
    r.onend = () => {
      if (this.recognition === r) this.recognition = null;
      this.active = false;
      this.events.listening(false);
      const text = (finalText || lastInterim).trim();
      if (text) this.events.final(text);
    };
    r.start();
  }

  private async startRecorder(session: number): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.active = false;
      this.events.listening(false);
      this.events.problem("I can't use the microphone. Check that it's plugged in and allowed.");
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
        const res = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': type }, body: new Blob(chunks, { type }) });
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

let waiting = 0;
/** `volume` is 0 to 1; `after` is milliseconds to wait, for a chirp to finish first. */
export function speak(text: string, volume = 1, after = 0): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  clearTimeout(waiting);
  const u = new SpeechSynthesisUtterance(text);
  u.pitch = 1.35;
  u.rate = 1.05;
  u.volume = volume;
  if (after) waiting = window.setTimeout(() => speechSynthesis.speak(u), after);
  else speechSynthesis.speak(u);
}
