/** What the paper people wear and are made of below the chin, each piece drawn from any side. */
import { INK, Pen, RAD, Tube, band, clamp, dim, lerp, mix, oval, trace, type Form, type P, type Path } from './paper-pen';
import type { HandSet } from './paper-body';

type At = number | ((angle: number) => number);
type Patch = Parameters<Tube['patch']>[0];

/** Cloth round a tube. */
export function cloth(p: Pen, t: Tube, where: Patch, colour: string, form: Form = {}, inside?: () => void): void {
  for (const ring of t.patch(where)) p.form(ring, colour, form, inside);
}
export function line(p: Pen, t: Tube, path: Path, w: number, how: Parameters<Pen['ink']>[2] = {}, more = 0.2): void {
  for (const run of t.runs(path, more)) p.ink(run, w, how);
}
/** A strap over the surface. */
export function strap(p: Pen, t: Tube, path: Path, wide: number, colour: string, form: Form = {}, more = 0.6): void {
  for (const run of t.runs(path, more)) p.form(band(run, wide), colour, { line: 0.32, ...form });
}
/** Folds: dark wedges with a stroke along one side, from `low` up to `high`, where they run out. */
export function folds(p: Pen, t: Tube, colour: string, list: readonly (readonly [angle: number, low: number, high: number, wide?: number, lean?: number])[], more = 0.1): void {
  for (const [a, low, high, wide = 7, lean = 0] of list) {
    if (t.facing(a) < 0.08) continue;
    const ring: P[] = [];
    for (let i = 0; i <= 8; i++) { const k = i / 8; ring.push(t.at(a + lean * k, lerp(low, high, k), more)); }
    const edge = [...ring];
    for (let i = 8; i >= 0; i--) { const k = i / 8; ring.push(t.at(a + lean * k + wide * (1 - k) ** 1.3, lerp(low, high, k), more)); }
    p.fill(ring, dim(colour, 0.85));
    p.ink(edge, 0.3, { from: 0.8, to: 0, ink: mix(dim(colour), INK, 0.55) });
  }
}

export interface Trim { ground: string; edge: string; mark: string; /** Degrees between marks, and which marks. */ step: number; kind: 'ripple' | 'leaf' | 'rungs' }
/** One mark of a pattern in a box from -1 to 1, put down by `at`. */
function mark(p: Pen, trim: Trim, at: (u: number, v: number) => P): void {
  const put = (list: readonly P[]) => list.map(([u, v]) => at(u, v));
  if (trim.kind === 'ripple') {
    // Water over a reed: a wave with a bud in each hollow.
    p.fill(put([[-1, -0.55], [-0.5, 0.25], [0, 0.6], [0.5, 0.25], [1, -0.55], [1, -0.15], [0.5, 0.65], [0, 1], [-0.5, 0.65], [-1, -0.15]]), trim.mark);
    p.fill(put([[0, -0.85], [0.3, -0.35], [0, 0.2], [-0.3, -0.35]]), trim.edge);
  } else if (trim.kind === 'leaf') {
    p.fill(put([[-0.75, -0.7], [-0.5, 0.2], [0.1, 0.75], [0.7, 0.8], [0.45, 0], [-0.1, -0.6]]), trim.mark);
    p.fill(put([[0.45, -0.75], [0.7, -0.45], [0.95, -0.75], [0.7, -1]]), trim.edge);
  } else {
    p.fill(put([[-0.5, -0.8], [-0.1, -0.8], [-0.1, 0.8], [-0.5, 0.8]]), trim.mark);
    p.fill(put([[0.3, -0.25], [0.7, -0.25], [0.7, 0.25], [0.3, 0.25]]), trim.edge);
  }
}
/** A patterned border round a hem. */
export function border(p: Pen, t: Tube, low: At, wide: number, trim: Trim, { lo, hi, more = 0.25, line: edge = 0.3 }: { lo?: number; hi?: number; more?: number; line?: number } = {}): void {
  const at = (a: number) => (typeof low === 'number' ? low : low(a));
  const top = (a: number) => at(a) + wide;
  for (const ring of t.patch({ top, bottom: low, lo, hi, more })) p.form(ring, trim.ground, { line: edge, shade: 1.1 }, () => {
    for (let a = -360; a < 360; a += trim.step) {
      if (t.facing(a) < 0.05 || a < t.view - 100 || a > t.view + 100) continue;
      mark(p, trim, (u, v) => t.at(a + (u * trim.step) / 2, at(a) + wide * (0.5 + v * 0.27), more));
    }
    for (const k of [0.1, 0.9]) p.fill(band(Array.from({ length: 30 }, (_, i): P => { const a = t.view - 95 + (190 * i) / 29; return t.at(a, at(a) + wide * k, more); }), wide * 0.09), trim.edge);
  });
}
/** The same border along an edge that runs up and down: angle by height. */
export function edging(p: Pen, t: Tube, path: Path, wide: number, trim: Trim, more = 0.5): void {
  const line = trace(path);
  const heights = line.map(([, h]) => h);
  // At the edge of what is seen it goes out of sight with the cloth it is on.
  const [seen] = t.patch({ top: Math.max(...heights) + 2, bottom: Math.min(...heights) - 3, more });
  p.within(seen, () => { for (const run of t.runs(line, more)) {
    if (run.length < 3) continue;
    const ring = band(run, wide);
    p.form(ring, trim.ground, { line: 0.3, shade: 0.5 }, () => {
      let gone = 0;
      const step = wide * 1.15;
      for (let i = 1; i < run.length; i++) {
        const [a, b] = [run[i - 1], run[i]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        gone += l;
        if (gone < step) continue;
        gone -= step;
        const [dx, dy] = [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)];
        mark(p, trim, (u, v) => [b[0] + dx * u * step * 0.5 - dy * v * wide * 0.3, b[1] + dy * u * step * 0.5 + dx * v * wide * 0.3]);
      }
      const n = run.length;
      const off = (k: number): P[] => run.map(([x, y], i) => { const [a, b] = [run[Math.max(0, i - 1)], run[Math.min(n - 1, i + 1)]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - ((b[1] - a[1]) / l) * k, y + ((b[0] - a[0]) / l) * k]; });
      for (const k of [-0.4, 0.4]) p.fill(band(off(k * wide), wide * 0.09), trim.edge);
    });
  } });
}

/** A collar or belt plaited from reeds. */
export function reeds(p: Pen, t: Tube, low: At, high: At, colour: string, more = 1, rows = 2): void {
  const [l, h] = [low, high].map((v) => (a: number) => (typeof v === 'number' ? v : v(a)));
  cloth(p, t, { top: high, bottom: low, more }, colour, { line: 0.42, shade: 1, dark: dim(colour, 0.9) }, () => {
    const dark = mix(dim(colour), INK, 0.3);
    for (let r = 0; r < rows; r++) for (let a = Math.ceil((t.view - 100) / 11) * 11; a < t.view + 100; a += 11) {
      const y = (k: number) => lerp(l(a), h(a), (r + k) / rows);
      const way = r % 2 ? 7 : -7;
      p.ink([t.at(a - way, y(0.02), more), t.at(a, y(0.5), more), t.at(a + way, y(0.98), more)], 0.28, { ink: dark, from: 0.5, to: 0.5 });
      p.ink([t.at(a - way + 4, y(0.1), more), t.at(a + 4, y(0.5), more)], 0.22, { ink: mix(colour, '#fff4cc', 0.55) });
    }
    for (let r = 1; r < rows; r++) line(p, t, Array.from({ length: 40 }, (_, i): P => { const a = t.view - 98 + i * 5; return [a, lerp(l(a), h(a), r / rows)]; }), 0.25, { ink: dark, from: 1, to: 1 }, more);
  });
}

/** A turned wooden toggle with a painted ring, through a loop of cord. */
export function toggle(p: Pen, at: P, squeeze: number, paint: string, wide = 4.2, turn = 0): void {
  p.at(at[0], at[1], turn, clamp(squeeze, 0.3, 1), 1, () => {
    const r = wide / 2;
    p.ink([[-r * 1.5, 0.9], [0, 0.1], [r * 1.5, 0.9]], 0.45, { ink: '#e9d5a4', from: 0.8, to: 0.8 });
    p.ink([[-r * 1.5, -0.9], [0, -0.1], [r * 1.5, -0.9]], 0.45, { ink: '#c9ad74', from: 0.8, to: 0.8 });
    p.form(`${-r} 0, ${-r * 0.8} 0.95, 0 1.15, ${r * 0.8} 0.95, ${r} 0, ${r * 0.8} -0.95, 0 -1.15, ${-r * 0.8} -0.95`, '#b27b45', { line: 0.28, shade: 0.45 }, () => {
      p.fill([[-r * 0.3, -2], [r * 0.3, -2], [r * 0.3, 2], [-r * 0.3, 2]], paint);
      p.fill([[-r, 0.35], [r, 0.35], [r, 0.7], [-r, 0.7]], '#ffffff', 0.25);
    });
  });
}

/** A coil of climbing rope, tied in the middle. */
export function coil(p: Pen, x: number, y: number, rx: number, ry: number, colour: string, tie: string): void {
  p.at(x, y, 0, 1, 1, () => {
    for (const [k, d] of [[1, 0], [0.82, 0.5], [0.64, 1]] as const) {
      const ring = oval(d * 0.4, -d * 0.4, rx * k, ry * k, 4, 44);
      const thick = 1.7;
      p.form([...ring, ring[0], ...oval(d * 0.4, -d * 0.4, Math.max(0.5, rx * k - thick), ry * k - thick, 4, 44).reverse(), oval(d * 0.4, -d * 0.4, Math.max(0.5, rx * k - thick), ry * k - thick, 4, 44)[0]], colour, { line: 0.28, shade: 0.5 }, () => {
        for (let i = 0; i < 44; i += 2) { const [a, b] = ring[i]; p.ink([[a, b], [a * 0.86 + 0.6, b * 0.86 - 0.6]], 0.2, { ink: dim(colour), from: 0.7, to: 0.7 }); }
      });
    }
    p.form(`${-rx * 0.5} ${ry * 1.08}!, ${rx * 0.5} ${ry * 1.08}!, ${rx * 0.42} ${ry * 0.42}!, ${-rx * 0.42} ${ry * 0.42}!`, tie, { line: 0.3, shade: 0.6 }, () => { for (const k of [0.95, 0.78, 0.6]) p.ink([[-rx, ry * k], [rx, ry * k + 0.4]], 0.25); });
  });
}

// ---------- hands ----------

/** From the wrist down, as seen from outside the arm, with the thumb to the right. */
export function hand(p: Pen, set: HandSet, skin: string, k: number, mirror: boolean, glove?: string): void {
  const shade = mix(dim(skin, 0.65), '#c05a48', 0.14);
  const how: Form = { line: 0.3, shade: 0.9, dark: shade };
  const ink = { ink: mix(dim(skin), INK, 0.5), from: 0, to: 0.6 };
  p.at(0, 0, 0, (mirror ? -1 : 1) * k, k, () => {
    if (set === 'rest') {
      p.form('-2.7 3!, -3 -2, -3.6 -6, -3.7 -10, -3 -13.4, -2 -14.4, -1.5 -12.6!, -1.2 -15.2, -0.2 -16, 0.5 -13.6!, 0.9 -15.8, 2 -16, 2.4 -13!, 2.8 -14.2, 3.7 -13.8, 3.9 -10, 3.6 -6.6!, 4.8 -9.4, 5.9 -10.4, 6.6 -9.4, 5.8 -5.6, 4 -2.4, 2.6 3!', skin, how);
      p.ink('-1.5 -12.6, -1.7 -9.6', 0.22, ink);
      p.ink('0.5 -13.6, 0.4 -9.4', 0.22, ink);
      p.ink('2.4 -13, 2.2 -9.6', 0.22, ink);
      p.ink('3.6 -6.6, 3.2 -4.6', 0.22, ink);
    } else if (set === 'open') {
      // The palm, with the fingers apart.
      p.form('-2.6 3!, -3.2 -1, -4.4 -5, -6.4 -9.4, -7 -11.8, -5.8 -12.2, -4 -9.4, -3 -8!, -3.6 -12, -3.7 -15, -2.5 -15.4, -1.5 -12, -0.8 -8.6!, -0.3 -13, 0.2 -16, 1.5 -16, 1.5 -12.4, 1.5 -8.6!, 3 -12, 4.4 -14.4, 5.4 -13.8, 4.6 -10.6, 3.6 -7!, 5.6 -7, 8 -8.2, 8.7 -7.2, 7.2 -5, 4.6 -2.6, 2.6 3!', skin, how);
      p.ink('3.4 -3.4, 1.6 -5, 1.2 -7', 0.2, ink);
      p.ink('-3.2 -5.6, -1 -6.6, 1.6 -6.4', 0.2, ink);
    } else {
      // Closed round something that lies across.
      p.form('-2.7 3!, -3.6 -2, -4.2 -6, -3.6 -9.4, -1.6 -10.8, 1.6 -11, 4 -9.6, 4.8 -6.4, 3.8 -2, 2.6 3!', skin, how);
      for (const x of [-1.8, 0.2, 2.2]) p.ink(`${x} -10.6, ${x + 0.1} -7.4`, 0.24, ink);
      p.form('4 -2!, 5.4 -4.6, 4.8 -7, 2.6 -7.8, 0.4 -7.2, 0.6 -5.8, 2.6 -5.6, 2.8 -3.4!', skin, { line: 0.26, shade: 0.5, dark: shade });
    }
    if (glove) p.form('-3.2 3.4!, -3.6 -2, -4.2 -6.6!, 0 -7.6, 4 -6.4!, 3.6 -2.6, 3 3.4!', glove, { line: 0.3, shade: 1 });
  });
}

// ---------- feet ----------

export interface Shoe { upper: string; sole: string; trim: string }
/** A boot's foot, from an ankle `high` above the ground. */
export function shoe(p: Pen, view: number, s: Shoe, k: number, high: number, out: 1 | -1): void {
  const g = -high;
  const far = Math.abs(view);
  const mirror = view > 0 ? -1 : 1;
  const how: Form = { line: 0.45, shade: 1.3 };
  const laces = (list: readonly P[]) => { for (const [x, y] of list) { p.ink([[x - 1.6, y + 0.5], [x + 1.6, y - 0.4]], 0.5, { ink: s.trim, from: 0.8, to: 0.8 }); p.ink([[x - 1.6, y - 0.5], [x + 1.6, y + 0.5]], 0.5, { ink: s.trim, from: 0.8, to: 0.8 }); } };
  if (far < 20) {
    p.at(0, 0, 0, out * k, 1, () => {
      p.form(`-4.2 6!, -4.3 1, -4.9 ${g + 5}, -5.3 ${g + 0.8}, -3.8 ${g - 1}, 0.8 ${g - 1.5}, 5 ${g - 1}, 6.2 ${g + 1}, 5.4 ${g + 5}, 4.4 1, 4.2 6!`, s.upper, how, () => {
        p.fill(`-9 ${g + 0.9}!, 0 ${g + 0.1}, 9 ${g + 0.9}!, 9 -30!, -9 -30!`, s.sole);
        p.ink(`-9 ${g + 0.9}, 0 ${g + 0.1}, 9 ${g + 0.9}`, 0.3, { from: 1, to: 1 });
        p.ink(`-5 ${g + 4.6}, 0.4 ${g + 6.2}, 6 ${g + 4.6}`, 0.34);
        laces([[0.2, g + 7.6], [0.2, g + 9.8]]);
      });
    });
  } else if (far < 130) {
    const len = far < 60 ? 0.72 : 1;
    p.at(0, 0, 0, mirror * k, 1, () => p.form(`-4.4 6!, -5 1, -5.9 ${g + 3}, -6 ${g}!, 2 ${g}, ${18 * len} ${g}!, ${19.3 * len} ${g + 2}, ${16.8 * len} ${g + 4.8}, ${11 * len} ${g + 6.6}, 6.2 ${g + 9.6}, 4.8 2, 4.6 6!`, s.upper, how, () => {
      p.fill(`-12 ${g + 1.5}!, 30 ${g + 1.5}!, 30 -30!, -12 -30!`, s.sole);
      p.ink(`-12 ${g + 1.5}, 30 ${g + 1.5}`, 0.3, { from: 1, to: 1 });
      p.ink(`${12.6 * len} ${g + 1.4}, ${11.6 * len} ${g + 4}, ${13.4 * len} ${g + 6.6}`, 0.32);
      p.ink(`-6 ${g + 6}, -2.4 ${g + 5}, -1.8 ${g + 1.5}`, 0.3);
      laces([[8.2 * len, g + 8], [6.2 * len, g + 10.2]]);
    }));
  } else {
    p.at(0, 0, 0, (far > 170 ? out : mirror) * k, 1, () => {
      const toe = far > 170 ? 5.6 : 10;
      p.form(`-4.3 6!, -4.6 0, -5.2 ${g + 3}, -5 ${g}!, 4.6 ${g}!, ${toe} ${g + 1.4}!, ${toe - 0.6} ${g + 4}, 5 ${g + 6.5}, 4.4 1, 4.2 6!`, s.upper, how, () => {
        p.fill(`-12 ${g + 1.5}!, 30 ${g + 1.5}!, 30 -30!, -12 -30!`, s.sole);
        p.ink(`-12 ${g + 1.5}, 30 ${g + 1.5}`, 0.3, { from: 1, to: 1 });
        p.ink(`0 6, 0.3 ${g + 1.5}`, 0.3, { from: 1, to: 1 });
      });
    });
  }
}

/** A tail drawn straight, from its root at 0 0 to the right. `half` is half as thick as it is. */
export function tail(p: Pen, long: number, half: number, fur: string, tip: string, { bushy = 1, rings }: { bushy?: number; rings?: string } = {}): void {
  const top: P[] = [];
  const low: P[] = [];
  const n = 46;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = half * (0.85 + 0.25 * Math.sin(t * 2.6)) * (1 + (bushy - 1) * clamp((t - 0.45) / 0.3)) * (t > 0.84 ? Math.max(0, Math.cos(((t - 0.84) / 0.16) * (Math.PI / 2))) ** 0.7 : 1);
    // Fur stands out in points towards the end.
    const fringe = (k: number) => (t > 0.35 ? Math.max(0, ((i + k) % 5) - 2.6) * 0.2 * bushy * half * 0.34 : 0);
    top.push([t * long, w + fringe(0)]);
    low.push([t * long, -w - fringe(2)]);
  }
  p.form([[-half * 0.8, 0], ...top, [long + half * 0.9, half * 0.1], ...low.reverse()], fur, { line: 0.42 }, () => {
    if (rings) for (let t = 0.14; t < 0.8; t += 0.115) { const x = t * long; p.fill(`${x} ${half * 3}!, ${x + 3.6} ${half * 3}!, ${x + 2.4} 0, ${x + 3.4} ${-half * 3}!, ${x + 0.4} ${-half * 3}!, ${x - 1} 0`, rings); }
    const e = long * 0.78;
    p.fill(`${e} ${half * 3}!, ${long + 9} ${half * 3}!, ${long + 9} ${-half * 3}!, ${e} ${-half * 3}!, ${e + 5} ${-half * 0.9}!, ${e - 2} ${-half * 0.35}!, ${e + 5} ${half * 0.2}!, ${e - 1} ${half * 0.7}!`, tip);
    p.fill([...low.map(([x, y]): P => [x, y - 9]), ...low.map(([x, y]): P => [x, y * 0.35]).reverse()], dim(fur), 0.5);
    for (const t of [0.42, 0.55, 0.68, 0.9]) p.ink([[t * long, half * 0.5], [t * long + 4, half * 0.2], [t * long + 8, half * 0.42]], 0.24);
  });
}

/** A braid down a line, in lozenges, with its loose end. */
export function braid(p: Pen, path: Path, wide: number, c: { base: string; lit: string; dark: string }, tie: string): void {
  const l = trace(path);
  const n = 9;
  const at = (t: number): P => { const s = clamp(t) * (l.length - 1); const i = Math.min(l.length - 2, Math.floor(s)); return [lerp(l[i][0], l[i + 1][0], s - i), lerp(l[i][1], l[i + 1][1], s - i)]; };
  const way = (t: number) => { const [a, b] = [at(t - 0.04), at(t + 0.04)]; return Math.atan2(b[0] - a[0], -(b[1] - a[1])) / RAD; };
  const end = 0.8;
  const [ex, ey] = at(end);
  p.at(ex, ey, way(0.92), 1, 1, () => {
    for (const [x, tip, w] of [[-1, -2.6, 2.6], [1.2, 2.8, 2.6], [0, 0.4, 3.4]] as const) {
      p.form(`${x - w * 0.5} 1!, ${x - w * 0.7} -4, ${tip} ${-10 - w}!, ${x + w * 0.7} -4, ${x + w * 0.5} 1!`, c.base, { line: 0.32, shade: 0.7, dark: c.dark });
    }
  });
  for (let i = 0; i < n; i++) {
    const t = (i / n) * end;
    const [x, y] = at(t + 0.04);
    const s = i % 2 ? 1 : -1;
    const w = wide * (1 - 0.28 * (i / n));
    p.at(x, y, way(t), s, 1, () => p.form(`${-w * 0.52} 3.2, ${w * 0.1} 3.8, ${w * 0.56} 1.4, ${w * 0.46} -2.2, ${-w * 0.1} -5.2!, ${-w * 0.42} -1.4`, c.base, { line: 0.34, shade: 0.7, dark: c.dark }, () => {
      p.fill(`${-w * 0.2} 2.6, ${w * 0.3} 2, ${w * 0.3} 0.4, ${-w * 0.1} 1.2`, c.lit);
      p.ink(`${-w * 0.3} 2.4, ${w * 0.16} 0, ${w * 0.1} -3.4`, 0.22, { ink: mix(c.dark, INK, 0.5) });
    }));
  }
  p.at(ex, ey, way(end), 1, 1, () => p.form('-2.2 1.4!, 2.2 1.4!, 2 -1.6!, -2 -1.6!', tie, { line: 0.32, shade: 0.5 }, () => p.fill('-3 0.5!, 3 0.5!, 3 -0.2!, -3 -0.2!', '#f0dfb4')));
}
