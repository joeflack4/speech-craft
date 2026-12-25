/** A recording as 16 kHz mono WAV, which whisper reads without ffmpeg. */
export const RATE = 16000;

export function encodeWav(channels: Float32Array[]): ArrayBuffer {
  const length = channels[0]?.length ?? 0;
  const file = new DataView(new ArrayBuffer(44 + length * 2));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) file.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); file.setUint32(4, 36 + length * 2, true); text(8, 'WAVEfmt ');
  file.setUint32(16, 16, true); file.setUint16(20, 1, true); file.setUint16(22, 1, true);
  file.setUint32(24, RATE, true); file.setUint32(28, RATE * 2, true); file.setUint16(32, 2, true); file.setUint16(34, 16, true);
  text(36, 'data'); file.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    const mixed = channels.reduce((sum, c) => sum + c[i]!, 0) / channels.length;
    file.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, mixed)) * 32767), true);
  }
  return file.buffer;
}
