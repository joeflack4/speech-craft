/** Small deterministic hash / value noise. No dependencies, same result on client and server. */
export function hash(seed: number, x: number, y = 0, z = 0): number {
  let h = (seed | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ (y | 0), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ (z | 0), 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Value noise in [0, 1]. */
export function noise2(seed: number, x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const tz = smooth(z - zi);
  return lerp(
    lerp(hash(seed, xi, zi), hash(seed, xi + 1, zi), tx),
    lerp(hash(seed, xi, zi + 1), hash(seed, xi + 1, zi + 1), tx),
    tz,
  );
}

/** Value noise in [0, 1]. */
export function noise3(seed: number, x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const tz = smooth(z - zi);
  const low = lerp(
    lerp(hash(seed, xi, yi, zi), hash(seed, xi + 1, yi, zi), tx),
    lerp(hash(seed, xi, yi, zi + 1), hash(seed, xi + 1, yi, zi + 1), tx),
    tz,
  );
  const high = lerp(
    lerp(hash(seed, xi, yi + 1, zi), hash(seed, xi + 1, yi + 1, zi), tx),
    lerp(hash(seed, xi, yi + 1, zi + 1), hash(seed, xi + 1, yi + 1, zi + 1), tx),
    tz,
  );
  return lerp(low, high, ty);
}

export function fbm2(seed: number, x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 1;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(seed + i * 101, x * 2 ** i, z * 2 ** i) * amp;
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}
