/** The one kind of WAV the page sends and whisper reads here: 16 kHz, mono, 16 bits. */
const MOST = 30 * 16000 * 2;

/** The samples of such a file, at most 30 seconds, or null for anything else. */
export function soundOf(file: Buffer): Buffer | null {
  if (file.length < 12 || file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WAVE') return null;
  let ours = false;
  for (let at = 12; at + 8 <= file.length;) {
    const name = file.toString('latin1', at, at + 4);
    const size = file.readUInt32LE(at + 4);
    const body = file.subarray(at + 8, at + 8 + size);
    if (name === 'fmt ' && body.length >= 16) {
      ours = body.readUInt16LE(0) === 1 && body.readUInt16LE(2) === 1 && body.readUInt32LE(4) === 16000 && body.readUInt16LE(14) === 16;
    }
    if (name === 'data') return ours ? body.subarray(0, Math.min(body.length, MOST) & ~1) : null;
    at += 8 + size + (size & 1);
  }
  return null;
}

/** A file of our own around the samples, so the program never reads a header from somebody else. */
export function wavOf(sound: Buffer): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF');
  head.writeUInt32LE(36 + sound.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(16000, 24);
  head.writeUInt32LE(32000, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(sound.length, 40);
  return Buffer.concat([head, sound]);
}

export function peak(sound: Buffer): number {
  let top = 0;
  for (let i = 0; i + 1 < sound.length; i += 2) top = Math.max(top, Math.abs(sound.readInt16LE(i)));
  return top;
}
