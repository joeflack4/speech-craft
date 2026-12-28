/** The microphone: opening the one that was picked, how loud it is, and saying plainly why it can't be used. */

/** Quieter than this at its loudest, and there was nothing but the hum of a microphone, or not even that. */
export const SILENT = 0.012;

export interface Mic {
  stream: MediaStream;
  track: MediaStreamTrack;
  /** What the computer calls it. */
  name: string;
  /** The loudest it has been so far, 0 to 1. */
  peak(): number;
  close(): void;
}

/** 'prompt' means that the browser is about to ask. Browsers that won't say count as 'granted'. */
export async function micPermission(): Promise<PermissionState> {
  try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state; } catch { return 'granted'; }
}

/** Opens it, by the `id` from the list or the computer's usual one. `level` is told how loud it is, 0 to 1. */
export async function openMic(id: string, level: (now: number) => void = () => {}): Promise<Mic> {
  // There is none on a page without https.
  if (!navigator.mediaDevices) throw Object.assign(new Error('No microphone here'), { name: 'InsecureError' });
  const usual = () => navigator.mediaDevices.getUserMedia({ audio: true });
  // The picked one may have been unplugged since.
  const stream = await (id ? navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id } } }).catch((err: Error) => {
    if (err.name === 'NotAllowedError') throw err;
    return usual();
  }) : usual());
  const track = stream.getAudioTracks()[0]!;
  const context = new AudioContext();
  const ear = context.createAnalyser();
  ear.fftSize = 2048;
  context.createMediaStreamSource(stream).connect(ear);
  const wave = new Float32Array(ear.fftSize);
  let peak = 0;
  const timer = setInterval(() => {
    ear.getFloatTimeDomainData(wave);
    let now = 0;
    for (const v of wave) now = Math.max(now, Math.abs(v));
    peak = Math.max(peak, now);
    level(now);
  }, 40);
  return {
    stream, track, name: track.label || 'the microphone', peak: () => peak,
    close() {
      clearInterval(timer);
      level(0);
      for (const t of stream.getTracks()) t.stop();
      void context.close().catch(() => {});
    },
  };
}

/** The microphones there are. They only have names once the browser has allowed one. */
export async function microphones(): Promise<{ id: string; label: string }[]> {
  const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
  return all.filter((d) => d.kind === 'audioinput' && d.label && !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, label: d.label }));
}

/** What to say when it couldn't be opened, by the name of the browser's error. */
export function noMicrophone(error: string, app = false): string {
  if (error === 'NotFoundError') return "I can't find a microphone. Plug one in and try again. You can type to me instead!";
  if (error === 'InsecureError') return 'Browsers only allow the microphone on a secure (https) page. You can type to me instead!';
  if (error === 'NotAllowedError') {
    return app
      ? "I'm not allowed to use the microphone. Allow it in the computer's privacy settings. You can type to me instead!"
      : 'The browser is blocking the microphone here. Click the icon to the left of the web address, allow the microphone, and try again. If it is allowed there, look in the computer\'s own privacy settings.';
  }
  return "I can't use the microphone right now. Another program may be using it. You can type to me instead!";
}

/** Why no words came, when nothing else went wrong. */
export function noWords(peak: number, name: string, edge = false): string {
  if (peak < SILENT) return `I heard nothing from "${name}". Is it muted? You can pick another microphone in the menu (Esc), under "Voice and microphone".`;
  if (edge) return "I heard you, but Edge's speech service sent back no words. Chrome does this better. You can type to me instead!";
  return "I heard you, but didn't catch the words. Hold the key until you have finished, and try again.";
}
