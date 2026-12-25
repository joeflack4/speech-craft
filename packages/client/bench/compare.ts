/** Compares two folders of pictures pixel by pixel: npx tsx packages/client/bench/compare.ts <before> <after> [--diff <folder>] */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** An 8-bit RGB or RGBA picture, as the browser saves them. */
function read(file: string) {
  const png = readFileSync(file);
  let [width, height, channels] = [0, 0, 3];
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + png.readUInt32BE(at));
    if (type === 'IHDR') [width, height, channels] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9] === 6 ? 4 : 3];
    if (type === 'IDAT') data.push(body);
  }
  const raw = inflateSync(Buffer.concat(data));
  const line = width * channels;
  const out = Buffer.alloc(line * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)];
    for (let x = 0; x < line; x++) {
      const a = x >= channels ? out[y * line + x - channels] : 0;
      const b = y ? out[(y - 1) * line + x] : 0;
      const c = y && x >= channels ? out[(y - 1) * line + x - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      out[y * line + x] = raw[y * (line + 1) + 1 + x] + guess;
    }
  }
  return { width, height, channels, data: out };
}

function write(file: string, width: number, height: number, rgb: Buffer): void {
  const chunk = (type: string, body: Buffer) => {
    const all = Buffer.concat([Buffer.alloc(4), Buffer.from(type), body, Buffer.alloc(4)]);
    all.writeUInt32BE(body.length, 0);
    all.writeUInt32BE(crc32(all.subarray(4, -4)), all.length - 4);
    return all;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const rows = Buffer.concat(Array.from({ length: height }, (_, y) => Buffer.concat([Buffer.alloc(1), rgb.subarray(y * width * 3, (y + 1) * width * 3)])));
  writeFileSync(file, Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

const [before, after] = process.argv.slice(2);
const diffs = process.argv.includes('--diff') ? process.argv[process.argv.indexOf('--diff') + 1] : '';
if (diffs) mkdirSync(diffs, { recursive: true });
for (const name of readdirSync(before).filter((f) => f.endsWith('.png'))) {
  const [a, b] = [read(join(before, name)), read(join(after, name))];
  const pixels = a.width * a.height;
  let [any, clear, most] = [0, 0, 0];
  const marked = Buffer.alloc(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    let off = 0;
    for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(a.data[i * a.channels + k] - b.data[i * b.channels + k]));
    if (off) any++;
    if (off > 8) clear++;
    most = Math.max(most, off);
    for (let k = 0; k < 3; k++) marked[i * 3 + k] = off ? [255, off > 8 ? 0 : 160, 255][k] : a.data[i * a.channels + k] >> 1;
  }
  console.log(`${name}: ${(any / pixels * 100).toFixed(3)}% of pixels differ, ${(clear / pixels * 100).toFixed(3)}% by more than 8 of 255, most ${most}`);
  if (diffs && any) write(join(diffs, name), a.width, a.height, marked);
}
