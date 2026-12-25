// Loaded before the game's server: its clocks and timers follow the film's, once film.hold() has been called.
// Until then everything runs at its usual pace.
const { performance } = require('node:perf_hooks');
const real = { now: performance.now.bind(performance), date: Date.now, setTimeout, setInterval, clearTimeout, clearInterval };
const jobs = new Map();
let held = false;
let t = 0;
let dateAt = 0;
let next = 1;
const now = () => (held ? t : real.now());
performance.now = now;
Date.now = () => (held ? Math.floor(dateAt + t) : real.date());

class Timer {
  constructor(run, ms, args, every) { Object.assign(this, { run, args, every, ms: Math.max(1, ms || 0), id: next++ }); this.due = now() + this.ms; jobs.set(this.id, this); }
  ref() { return this; } unref() { return this; } hasRef() { return true; }
  refresh() { this.due = now() + this.ms; jobs.set(this.id, this); return this; }
  close() { jobs.delete(this.id); return this; }
  [Symbol.toPrimitive]() { return this.id; }
}
const clear = (x) => { if (x instanceof Timer) jobs.delete(x.id); else if (typeof x === 'number') jobs.delete(x); else real.clearTimeout(x); };
globalThis.setTimeout = (run, ms, ...args) => new Timer(run, ms, args, false);
globalThis.setInterval = (run, ms, ...args) => new Timer(run, ms, args, true);
globalThis.clearTimeout = globalThis.clearInterval = clear;

function runUntil(end) {
  for (;;) {
    let first;
    for (const j of jobs.values()) if (j.due <= end && (!first || j.due < first.due || (j.due === first.due && j.id < first.id))) first = j;
    if (!first) break;
    if (held) t = Math.max(t, first.due);
    if (first.every) first.due = held ? first.due + first.ms : Math.max(first.due + first.ms, real.now()); else jobs.delete(first.id);
    first.run(...first.args);
  }
}
real.setInterval(() => { if (!held) runUntil(real.now()); }, 2);

globalThis.film = {
  hold() { if (held) return; t = real.now(); dateAt = real.date() - t; held = true; },
  /** Lets `ms` go by. Promises that came due are given their turn. */
  async advance(ms) {
    const end = t + ms;
    while (t < end) { const step = Math.min(end, t + 5); runUntil(step); t = step; await new Promise((r) => setImmediate(r)); }
    await new Promise((r) => setImmediate(r));
  },
  now,
};
