// A small offline synthesiser: every sound in the soundtrack is made here from sines and noise. No samples.
export const RATE = 48_000;
const TAU = Math.PI * 2;

/** Seeded random numbers (mulberry32), so a track always renders the same. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Bb4" to a MIDI number (C4 = 60). */
export function midi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// Struck and plucked sounds: a list of [frequency ratio, level, seconds to fade by 60 dB].
const STRUCK = {
  piano(m, v) {
    const long = 7 * 2 ** (-(m - 60) / 20);
    const out = [];
    for (let n = 1; n <= 9; n++) {
      const ratio = n * Math.sqrt(1 + 0.0004 * n * n);
      const level = n ** -1.35 * Math.exp(-(n - 1) * (0.62 - 0.3 * v));
      out.push([ratio * 1.0004, level * 0.55, long / (1 + 0.35 * (n - 1))], [ratio * 0.9995, level * 0.45, (long * 0.6) / (1 + 0.3 * (n - 1))]);
    }
    return { partials: out, attack: 0.006, knock: 0.05, knockTone: 700, damp: 0.35, gain: 0.5 };
  },
  pluck(m, v) {
    const long = 4.2 * 2 ** (-(m - 60) / 22);
    const out = [];
    for (let n = 1; n <= 12; n++) out.push([n * (1 + 0.00005 * n * n), Math.abs(Math.sin(n * Math.PI * 0.23)) / n * Math.exp(-(n - 1) * (0.3 - 0.14 * v)), long / (1 + 0.22 * (n - 1))]);
    return { partials: out, attack: 0.003, knock: 0.03, knockTone: 1800, damp: 0.5, gain: 0.62 };
  },
  kalimba: (m) => ({ partials: [[1, 1, 2.2 * 2 ** (-(m - 72) / 24)], [2.002, 0.07, 0.9], [5.42, 0.09, 0.28], [8.9, 0.03, 0.12]], attack: 0.003, knock: 0.06, knockTone: 1300, damp: 1.2, gain: 0.55 }),
  marimba: (m) => ({ partials: [[1, 1, 1.3 * 2 ** (-(m - 60) / 20)], [3.93, 0.16, 0.35], [9.4, 0.04, 0.1]], attack: 0.004, knock: 0.05, knockTone: 900, damp: 1.5, gain: 0.6 }),
  musicbox: (m) => ({ partials: [[1, 0.8, 3 * 2 ** (-(m - 76) / 26)], [2.003, 0.22, 1.6], [3.01, 0.1, 0.9], [6.24, 0.05, 0.3]], attack: 0.002, knock: 0.02, knockTone: 3000, damp: 2, gain: 0.42 }),
  glass: () => ({ partials: [[1, 0.75, 6], [1.0025, 0.3, 5], [2.756, 0.13, 2.6], [5.404, 0.04, 1.1]], attack: 0.012, knock: 0, knockTone: 1000, damp: 3, gain: 0.42 }),
};
// Held sounds.
const HELD = {
  ocarina: { harmonics: [1, 0.1, 0.055, 0.015], voices: 1, attack: 0.075, release: 0.22, vibrato: 0.0045, breath: 0.02, gain: 0.34 },
  flute: { harmonics: [1, 0.3, 0.12, 0.05, 0.02], voices: 1, attack: 0.1, release: 0.28, vibrato: 0.0055, breath: 0.03, gain: 0.27 },
  pad: { harmonics: [1, 0.42, 0.2, 0.1, 0.05, 0.03], voices: 3, attack: 1.8, release: 3, vibrato: 0.0012, breath: 0, gain: 0.1 },
  strings: { harmonics: [1, 0.55, 0.36, 0.22, 0.13, 0.08, 0.05], voices: 3, attack: 0.7, release: 1.4, vibrato: 0.002, breath: 0, gain: 0.085 },
  bass: { harmonics: [1, 0.35, 0.1], voices: 1, attack: 0.05, release: 0.5, vibrato: 0, breath: 0, gain: 0.32, fade: 3 },
};

export class Song {
  constructor({ bpm, seed, seconds = 0, reverb = 0.3, room = 3.2, echo = null }) {
    this.beatSeconds = 60 / bpm;
    this.random = seeded(seed);
    this.length = Math.ceil(seconds * RATE);
    this.dry = [new Float32Array(this.length), new Float32Array(this.length)];
    this.sendBus = new Float32Array(this.length);
    this.echoBus = new Float32Array(this.length);
    Object.assign(this, { reverb, room, echo });
    this.pitches = new Set();
    this.lastSound = 0;
  }

  note(inst, beat, m, beats, { vel = 0.6, pan = 0, send = 1, echo = 0 } = {}) {
    this.pitches.add(((m % 12) + 12) % 12);
    const at = Math.max(0, 0.15 + beat * this.beatSeconds + (this.random() - 0.5) * 0.022);
    const v = Math.min(1, vel * (0.92 + this.random() * 0.16));
    this.lastSound = Math.max(this.lastSound, at + beats * this.beatSeconds);
    if (this.length === 0) return; // only measuring
    if (STRUCK[inst]) this.struck(STRUCK[inst](m, v), hz(m), at, beats * this.beatSeconds, v, pan, send, echo);
    else this.held(HELD[inst], hz(m), at, beats * this.beatSeconds, v, pan, send, echo);
  }

  /** Writes notes such as "A4/2 C5/1 _/3 C3+E3+G3/4": pitch, slash, beats ("_" is a rest). Returns the beat it ends on. */
  play(inst, beat, text, opts = {}) {
    const bars = text.split('|').map((bar) => bar.trim().split(/\s+/).reduce((sum, x) => sum + Number(x.split('/')[1]), 0));
    if (bars.some((b, i) => i < bars.length - 1 && Math.abs(b - bars[0]) > 1e-9)) throw new Error(`bars of different lengths (${bars}) at beat ${beat}: ${text}`);
    for (const token of text.trim().split(/\s+/)) {
      if (token === '|') continue;
      const [what, count] = token.split('/');
      const beats = Number(count);
      if (!(beats > 0)) throw new Error(`no length: ${token}`);
      if (what !== '_') for (const n of what.split('+')) this.note(inst, beat, midi(n) + 12 * (opts.octave ?? 0), beats * (opts.hold ?? 1), opts);
      beat += beats;
    }
    return beat;
  }

  /** Plays chord tones in turn: pattern numbers index the chord, null rests. Notes stop at the end of the bar (`until`) so chords don't smear. */
  arp(inst, beat, chord, pattern, step, opts = {}) {
    const notes = chord.split('+').map(midi), ring = (opts.ring ?? 3) * step;
    const until = opts.until ?? (ring <= pattern.length * step ? pattern.length * step : Infinity);
    pattern.forEach((p, i) => {
      if (p === null) return;
      const m = notes[p % notes.length] + 12 * Math.floor(p / notes.length) + 12 * (opts.octave ?? 0);
      this.note(inst, beat + i * step, m, Math.min(ring, until - i * step), { ...opts, vel: (opts.vel ?? 0.5) * (i ? 0.85 : 1) });
    });
  }

  add(i, x, l, r, send, echo) {
    this.dry[0][i] += x * l;
    this.dry[1][i] += x * r;
    this.sendBus[i] += x * send;
    this.echoBus[i] += x * echo;
  }

  struck(s, f, at, held, v, pan, send, echo) {
    const l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
    const start = Math.floor(at * RATE);
    const longest = Math.min(9, Math.max(...s.partials.map((p) => p[2])));
    const end = Math.min(this.length, start + Math.ceil(Math.min(longest, held + s.damp * 1.6) * RATE));
    const n = end - start;
    if (n <= 0) return;
    const out = new Float32Array(n);
    for (const [ratio, level, t60] of s.partials) {
      const w = (TAU * f * ratio) / RATE;
      if (w > 2.4) continue;
      const k = 2 * Math.cos(w), decay = Math.exp(-6.91 / (t60 * RATE));
      let a = 0, b = -Math.sin(w), env = level; // sine by recurrence
      for (let i = 0; i < n; i++) { out[i] += a * env; const c = k * a - b; b = a; a = c; env *= decay; }
    }
    let low = 0;
    const soft = 1 - Math.exp((-TAU * s.knockTone) / RATE);
    const fall = 6.91 / (s.damp * RATE), attack = s.attack * RATE, heldN = held * RATE, tail = 0.02 * RATE;
    for (let i = 0; i < n; i++) {
      let x = out[i];
      if (s.knock && i < 0.04 * RATE) { low += soft * (this.random() * 2 - 1 - low); x += low * s.knock * 4 * Math.exp(-i / (0.007 * RATE)); }
      if (i < attack) x *= 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
      if (i > heldN) x *= Math.exp(-(i - heldN) * fall);
      if (n - i < tail) x *= (n - i) / tail;
      this.add(start + i, x * v * s.gain, l, r, send, echo);
    }
  }

  held(s, f, at, held, v, pan, send, echo) {
    const start = Math.floor(at * RATE);
    const hold = Math.max(held, s.attack) * RATE, attack = s.attack * RATE, release = s.release * RATE;
    const end = Math.min(this.length, start + Math.ceil(hold + release));
    for (let voice = 0; voice < s.voices; voice++) {
      const side = s.voices > 1 ? voice - 1 : 0;
      const p = Math.max(-1, Math.min(1, pan + side * 0.65));
      const l = Math.cos((p + 1) * Math.PI / 4), r = Math.sin((p + 1) * Math.PI / 4);
      const w = (TAU * f * 2 ** ((side * 5 + (this.random() - 0.5) * 2) / 1200)) / RATE;
      let phase = this.random() * TAU, vib = this.random() * TAU, low = 0;
      const vibW = (TAU * (s.voices > 1 ? 0.7 + this.random() * 0.5 : 4.6 + this.random() * 0.5)) / RATE;
      const swell = (TAU * (0.07 + this.random() * 0.06)) / RATE, swellAt = this.random() * TAU;
      const parts = s.harmonics.filter((_, i) => w * (i + 1) < 2.2);
      const softBreath = 1 - Math.exp((-TAU * Math.min(6000, f * 2.5)) / RATE);
      for (let i = 0, n = end - start; i < n; i++) {
        let env = i < attack ? 0.5 - 0.5 * Math.cos((Math.PI * i) / attack) : 1;
        if (i > hold) env *= 0.5 + 0.5 * Math.cos((Math.PI * Math.min(1, (i - hold) / release)));
        if (s.fade) env *= Math.exp(-i / (s.fade * RATE));
        vib += vibW;
        phase += w * (1 + s.vibrato * Math.sin(vib) * Math.min(1, i / (0.6 * RATE)));
        const bright = s.voices > 1 ? 0.75 + 0.25 * Math.sin(swellAt + swell * i) : 0.6 + 0.4 * env;
        let x = 0, tilt = 1;
        for (let h = 0; h < parts.length; h++) { x += parts[h] * tilt * Math.sin(phase * (h + 1)); tilt *= bright; }
        if (s.breath) { low += softBreath * (this.random() * 2 - 1 - low); x += low * s.breath * (1 + 2 * Math.exp(-i / (0.05 * RATE))); }
        this.add(start + i, x * env * v * s.gain, l, r, send, echo);
      }
    }
  }

  /** Mixes in echo and reverb, cuts the silent end and shapes both ends. Returns [left, right]. */
  finish() {
    const { length } = this;
    if (this.echo) {
      const d = Math.round(this.echo.beats * this.beatSeconds * RATE);
      const line = [new Float32Array(d), new Float32Array(d)];
      let fl = 0, fr = 0;
      for (let i = 0, p = 0; i < length; i++, p = p + 1 === d ? 0 : p + 1) {
        const a = line[0][p], b = line[1][p]; // ping-pong, darker each time
        fl += 0.35 * (a - fl); fr += 0.35 * (b - fr);
        line[0][p] = this.echoBus[i] + fr * this.echo.feedback;
        line[1][p] = fl;
        this.dry[0][i] += a * 0.55; this.dry[1][i] += b * 0.55;
        this.sendBus[i] += (a + b) * 0.3;
      }
    }
    // Eight-line feedback delay network.
    const sizes = [1487, 1693, 1951, 2203, 2467, 2741, 3049, 3361].map((x) => Math.round(x * 1.25));
    const lines = sizes.map((n) => new Float32Array(n));
    const gains = sizes.map((n) => 10 ** ((-3 * n) / (this.room * RATE)));
    const at = sizes.map(() => 0), damp = new Float64Array(8), y = new Float64Array(8);
    const pre = Math.round(0.022 * RATE);
    const [L, R] = this.dry;
    let hpL = 0, hpR = 0;
    const hp = 1 - Math.exp((-TAU * 32) / RATE);
    for (let i = 0; i < length; i++) {
      const x = i >= pre ? this.sendBus[i - pre] * 0.35 : 0;
      let sum = 0;
      for (let j = 0; j < 8; j++) { damp[j] += 0.42 * (lines[j][at[j]] - damp[j]); y[j] = damp[j] * gains[j]; sum += y[j]; }
      for (let j = 0; j < 8; j++) { lines[j][at[j]] = x * (j & 1 ? -1 : 1) + y[j] - sum / 4; at[j] = at[j] + 1 === sizes[j] ? 0 : at[j] + 1; }
      const l = L[i] + (y[0] + y[2] - y[4] + y[6]) * this.reverb * 2, r = R[i] + (y[1] - y[3] + y[5] + y[7]) * this.reverb * 2;
      hpL += hp * (l - hpL); hpR += hp * (r - hpR);
      L[i] = l - hpL; R[i] = r - hpR;
    }
    let loudest = 0, end = 0;
    for (let i = 0; i < length; i++) loudest = Math.max(loudest, Math.abs(L[i]), Math.abs(R[i]));
    for (let i = 0; i < length; i++) if (Math.max(Math.abs(L[i]), Math.abs(R[i])) > loudest * 0.004) end = i;
    end = Math.min(length, end + RATE);
    const fadeIn = 0.01 * RATE, fadeOut = 3 * RATE;
    for (let i = 0; i < end; i++) {
      const g = Math.min(1, i / fadeIn) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (end - 1 - i) / fadeOut)));
      L[i] *= g; R[i] *= g;
    }
    return [L.slice(0, end), R.slice(0, end)];
  }
}
