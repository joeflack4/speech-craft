// A pretend microphone, speech service and voice, for the browser tests. It runs after playtest/lib/no-capture.js, which
// has already shut the real ones off. Nothing here can hear or be heard, and nothing is sent anywhere.
(() => {
  const voice = (window.__voice = {
    asked: 0, open: 0, started: 0, spoken: [],
    /** What the pretend speech service makes of the next recording. */
    says: '',
    /** Set to the name of a browser error to make the next try fail: the microphone's, or the speech service's. */
    micFails: '', serviceFails: '',
  });
  // On the prototypes, as in no-capture.js: WebKit can forget what is put on navigator.mediaDevices itself.
  // A made-up tone, in a stream that is wired to no device.
  MediaDevices.prototype.getUserMedia = async () => {
    voice.asked++;
    if (voice.micFails) throw Object.assign(new Error('pretend'), { name: voice.micFails });
    const context = new AudioContext();
    const tone = context.createOscillator();
    const out = context.createMediaStreamDestination();
    tone.connect(out);
    tone.start();
    voice.open++;
    for (const track of out.stream.getTracks()) {
      const stop = track.stop.bind(track);
      track.stop = () => { stop(); voice.open--; void context.close(); };
    }
    return out.stream;
  };
  MediaDevices.prototype.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'pretend', label: 'Pretend microphone' }];
  Permissions.prototype.query = async () => ({ state: 'granted' });

  window.SpeechRecognition = class {
    start() { voice.started++; }
    stop() {
      setTimeout(() => {
        if (voice.serviceFails) this.onerror({ error: voice.serviceFails });
        else if (voice.says) this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: voice.says }], { isFinal: true })] });
        this.onend();
      }, 0);
    }
  };

  const computer = [{ voiceURI: 'pretend', name: 'Pretend', lang: 'en-US', localService: true, default: true }];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { speak(line) { voice.spoken.push(line.text); }, cancel() {}, pause() {}, resume() {}, getVoices: () => computer, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false },
  });
})();
