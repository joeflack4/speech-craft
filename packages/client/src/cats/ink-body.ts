/** What every inked cat person has: a frame of bones, limbs to hang clothes on, a head, hands, ears and a tail. */
import { EYES, LIPS, placeOf } from './ink-face';
import { INK, type Draw, type Spot } from './ink-paint';
import { Shape, add, clamp, cross, lerp, mixV, mixW, smooth, sub, throughV, times, tube, unit, type Kind, type Look, type Point, type Ring, type Tube, type V, type Weights } from './ink-shape';
import { Sheet } from './ink-paint';

const { sin, cos, max, PI, exp, sqrt } = Math;
const SIDES = ['L', 'R'] as const;
export type Side = -1 | 1;
/** Left is -x: they look to -z. */
export const end = (side: Side): 'L' | 'R' => (side < 0 ? 'L' : 'R');

/** Each bone and the one it hangs on. */
export const PARENT: Record<string, string> = {
  hips: '', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', earL: 'head', earR: 'head', hair1: 'head', hair2: 'hair1', hair3: 'hair2', lockL: 'head', lockR: 'head',
  ...Object.fromEntries(SIDES.flatMap((s) => [[`upper${s}`, 'chest'], [`fore${s}`, `upper${s}`], [`hand${s}`, `fore${s}`], [`fingers${s}`, `hand${s}`], [`thigh${s}`, 'hips'], [`shin${s}`, `thigh${s}`], [`foot${s}`, `shin${s}`]])),
  tail1: 'hips', tail2: 'tail1', tail3: 'tail2', tail4: 'tail3', tail5: 'tail4',
};
/** Cloth that hangs from the hips swings on its own bones, and what they hold has one each. */
Object.assign(PARENT, { skirtL: 'hips', skirtR: 'hips', hemL: 'skirtL', hemR: 'skirtR', basket: '', rod: '', line: 'rod', flute: '', broom: '' });
export const BONES = Object.keys(PARENT);
/** Where the things they hold are while they are made: far enough apart that none is in another's way. */
export const PROPS: Record<'basket' | 'rod' | 'line' | 'flute' | 'broom', V> = { basket: [0, 1, 0], rod: [0, 1, 0], line: [0, 2.45, 0], flute: [0, 1, 0], broom: [0, 1, 0] };

/** A smooth line through rows of numbers, the first of which says where each stands. It never swings past them. */
export function curve(rows: readonly (readonly number[])[]): (x: number) => number[] {
  const cols = rows[0].length - 1;
  const slope = (i: number, c: number) => {
    const d = (j: number) => (rows[j + 1][c] - rows[j][c]) / (rows[j + 1][0] - rows[j][0]);
    if (i === 0) return d(0);
    if (i === rows.length - 1) return d(i - 1);
    const [a, b] = [d(i - 1), d(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  return (x) => {
    let i = 0;
    while (i < rows.length - 2 && x > rows[i + 1][0]) i++;
    const [a, b] = [rows[i], rows[i + 1]];
    const long = b[0] - a[0];
    const k = clamp((x - a[0]) / long);
    return Array.from({ length: cols }, (_, n) => {
      const c = n + 1;
      const [k2, k3] = [k * k, k * k * k];
      return a[c] * (2 * k3 - 3 * k2 + 1) + b[c] * (3 * k2 - 2 * k3) + slope(i, c) * long * (k3 - 2 * k2 + k) + slope(i + 1, c) * long * (k3 - k2);
    });
  };
}

export interface Frame {
  /** From the chin to the crown of the skull, and where the chin is. */
  head: number; chin: number;
  /** How wide the face is next to a grown woman's, and how strong its jaw. */
  face?: number; jaw?: number;
  neck: { y: number; w: number; z: number };
  shoulder: [number, number]; upper: number; fore: number;
  hip: [number, number]; knee: number; ankle: number;
  waist: number;
  /** From the neck down: height, half width, depth in front and behind, and how far back its middle is. */
  torso: [number, number, number, number, number][];
  foot: number;
  /** Where the tail comes out, and the way it goes. */
  tail: V[];
  earAt: { az: number; h: number; long: number; wide: number; lean: number; turn: number };
  hair: V[];
  /** Where the loose locks at the sides hang from, round their right: see `skull`. */
  locks?: V;
}

/** How far the arms stand off while the clothes are cut. */
export const ARM_OUT = 0.3;

export class Body {
  readonly shape: Shape;
  readonly sheet = new Sheet();
  readonly joints: Record<string, V> = {};
  readonly torso: Tube;
  private readonly skullAt: (h: number) => number[];

  /** `detail` is how many faces everything has, 1 being all of them. */
  constructor(readonly f: Frame, detail = 1) {
    this.shape = new Shape(BONES, detail);
    // Height, half width, how far the front and the back reach, and where between them it is widest.
    const jaw = f.jaw ?? 1;
    const wide = f.face ?? 1;
    this.skullAt = curve([
      [0, 0.03 * jaw, 0.272, -0.2, 0.235], [0.02, 0.078 * jaw, 0.315, -0.17, 0.24], [0.06, 0.13 * jaw, 0.336, -0.09, 0.21], [0.1, 0.172 * jaw, 0.326, -0.03, 0.19], [0.15, 0.216 * jaw, 0.339, 0.05, 0.15], [0.22, 0.266 * (0.5 + 0.5 * jaw), 0.342, 0.18, 0.1], [0.32, 0.312, 0.352, 0.33, 0.04], [0.44, 0.345, 0.35, 0.42, 0],
      [0.56, 0.362, 0.374, 0.46, 0], [0.7, 0.358, 0.378, 0.45, 0], [0.82, 0.318, 0.328, 0.39, 0], [0.91, 0.24, 0.24, 0.29, 0], [0.97, 0.14, 0.135, 0.17, 0], [1, 0, 0, 0, 0],
    ].map(([h, w, ...z]) => [h, w * wide, ...z]));
    const { joints: j } = this;
    const [hx, hy] = f.hip;
    j.hips = [0, hy + 0.05, 0];
    j.spine = [0, f.waist, 0.005];
    j.chest = [0, lerp(f.waist, f.shoulder[1], 0.42), 0.005];
    j.neck = [0, f.neck.y, f.neck.z];
    j.head = [0, f.chin + f.head * 0.14, f.neck.z - 0.005];
    for (const side of [-1, 1] as Side[]) {
      const s = end(side);
      j[`upper${s}`] = [side * f.shoulder[0], f.shoulder[1], 0];
      j[`fore${s}`] = this.onArm(side, 1);
      j[`hand${s}`] = this.onArm(side, 2);
      j[`fingers${s}`] = add(this.onArm(side, 2), this.armWay(side), f.head * 0.33);
      j[`thigh${s}`] = [side * hx, hy, 0];
      j[`shin${s}`] = [side * hx, f.knee, 0];
      j[`foot${s}`] = [side * hx, f.ankle, 0];
      j[`skirt${s}`] = [side * hx, hy, 0];
      j[`hem${s}`] = [side * hx, f.knee, 0];
      j[`ear${s}`] = this.skull(side * f.earAt.az, f.earAt.h, 1);
      const [az, h, r] = f.locks ?? [56, 0.6, 1.1];
      j[`lock${s}`] = this.skull(side * az, h, r);
    }
    f.tail.slice(0, 5).forEach((p, i) => { j[`tail${i + 1}`] = p; });
    [0, 1, 2].forEach((i) => { j[`hair${i + 1}`] = f.hair[i]; });
    Object.assign(j, PROPS);
    this.torso = tube(Array.from({ length: 17 }, (_, i) => {
      const y = lerp(f.torso[0][0], f.torso[f.torso.length - 1][0], i / 16);
      const [w, a, b, z] = curve([...f.torso].reverse())(y);
      return { at: [0, y, z] as V, w, f: a, b, bones: this.trunk(y), n: 2.25 };
    }));
  }

  trunk(y: number): Weights {
    const { waist, shoulder } = this.f;
    const all = shoulder[1] - waist;
    return mixW(mixW({ hips: 1 }, { spine: 1 }, smooth(waist - 0.25 * all, waist + 0.1 * all, y)), { chest: 1 }, smooth(waist + 0.15 * all, waist + 0.6 * all, y));
  }

  // ---------- limbs ----------

  armWay(side: Side): V { return [side * sin(ARM_OUT), -cos(ARM_OUT), 0]; }
  /** On the arm: 0 is the shoulder, 1 the elbow, 2 the wrist. */
  onArm(side: Side, t: number): V {
    const { shoulder: [x, y], upper, fore } = this.f;
    if (t < 0) return [side * (x + t * upper * 0.9), y + t * upper * 0.15, 0];
    return add([side * x, y, 0], this.armWay(side), t < 1 ? t * upper : upper + (t - 1) * fore);
  }
  onLeg(side: Side, t: number): V {
    const { hip: [x, y], knee, ankle } = this.f;
    return [side * x, t < 1 ? lerp(y, knee, t) : lerp(knee, ankle, t - 1), 0];
  }
  /** A tube along a limb: rows of where, half width, depth in front, depth behind, and a shift forward. */
  limb(what: 'arm' | 'leg', side: Side, rows: readonly (readonly [number, number, number, number, number?])[]): Tube {
    const s = end(side);
    const at = curve(rows.map(([t, w, f, b, z = 0]) => [t, w, f, b, z]));
    const [t0, t1] = [rows[0][0], rows[rows.length - 1][0]];
    const many = max(3, Math.ceil((t1 - t0) * 11));
    const rings: Ring[] = Array.from({ length: many + 1 }, (_, i) => {
      const t = lerp(t0, t1, i / many);
      const [w, f, b, z] = at(t);
      const on = what === 'arm' ? this.onArm(side, t) : this.onLeg(side, t);
      const [a, c, d, e] = what === 'arm' ? ['chest', `upper${s}`, `fore${s}`, `hand${s}`] : ['hips', `thigh${s}`, `shin${s}`, `foot${s}`];
      const bones = mixW(mixW(mixW({ [a]: 1 }, { [c]: 1 }, smooth(-0.28, 0.16, t)), { [d]: 1 }, smooth(0.84, 1.16, t)), { [e]: 1 }, smooth(1.9, 2.1, t));
      return { at: add(on, [0, 0, -1], z), w, f, b, bones };
    });
    return tube(rings);
  }

  /** The swinging part of a dress: it hangs from the hips, and the legs carry it along. Rows are like those of the torso. */
  skirt(rows: readonly (readonly [number, number, number, number, number])[], held = 1): Tube {
    const at = curve([...rows].reverse());
    const [y0, y1] = [rows[0][0], rows[rows.length - 1][0]];
    const many = 12;
    const t = tube(Array.from({ length: many + 1 }, (_, i) => {
      const y = lerp(y0, y1, i / many);
      const [w, f, b, z] = at(y);
      return { at: [0, y, z] as V, w, f, b, bones: { hips: 1 }, n: 2.15 };
    }));
    return { ...t, surface: (u, v, out) => {
      const p = t.surface(u, v, out);
      const side = sin(u * 2 * PI);
      const right = smooth(-0.55, 0.55, side);
      const y = p.p[1];
      const much = held * smooth(this.f.hip[1] + 0.05, this.f.hip[1] - 0.1, y);
      const low = smooth(this.f.knee + 0.05, this.f.knee - 0.08, y) * 0.9;
      const leg = (s: string) => ({ [`skirt${s}`]: 1 - low, [`hem${s}`]: low });
      return { ...p, w: mixW({ hips: 1 }, mixW(leg('L'), leg('R'), right), much) };
    } };
  }

  spot(w: number, h: number, draw: Draw): Spot { return this.sheet.spot(w, h, draw); }

  // ---------- the head ----------

  /** On the skull: degrees round from the nose, towards their right; how high; and how far out, 1 being the skin. */
  skull(az: number, h: number, r = 1): V {
    const a = (az * PI) / 180;
    return this.onSkull(sin(a), cos(a), h, r);
  }
  private onSkull(x: number, front: number, h: number, r: number): V {
    const { head: H, chin, neck } = this.f;
    const [w, f, b, mid] = this.skullAt(clamp(h));
    const z = front > 0 ? -(mid + (f - mid) * front) : -mid - (b + mid) * front;
    return [x * w * r * H, chin + h * H + (r - 1) * H * 0.45 * smooth(0.6, 1, h), (z * r) * H + neck.z * 0.35];
  }
  /** Where the face is, at a place across and up: for the drawings that lie on it. */
  private onFace(x: number, h: number): V {
    const [w] = this.skullAt(h);
    const s = clamp(x / w, -0.985, 0.985);
    const p = this.onSkull(s, sqrt(1 - s * s), h, 1);
    return [p[0], p[1], p[2] - this.nose(x, h) * this.f.head];
  }
  private nose(x: number, h: number): number {
    const up = h > 0.262 ? exp(-(((h - 0.262) / 0.085) ** 2)) : exp(-(((h - 0.262) / 0.022) ** 2));
    return 0.042 * up * exp(-((x / 0.036) ** 2)) + 0.009 * exp(-(((h - 0.15) / 0.022) ** 2)) * exp(-((x / 0.09) ** 2));
  }
  /** Shadow falls on a face as on an egg. */
  private egg = (p: V, n: V): V => {
    const { head: H, chin } = this.f;
    if (n[1] < -0.55) return n;
    return [p[0] * 1.05, (p[1] - (chin + 0.42 * H)) * 0.3, p[2] - 0.02 * H];
  };

  /** The skull; `more` is painted on it, going round from the back (0) by the face (0.5), and down from the crown. */
  head(skin: string, deep: string, more?: Draw): void {
    const look: Look = {
      kind: 'skin', shade: this.egg, line: 0.8,
      spot: this.spot(0.5, 0.26, (pen) => {
        pen.fill(skin);
        // The shadow of the hair: one shape with points, as the locks above it have.
        const t = (h: number) => 1 - h;
        pen.shape([[0.22, t(1)], [0.22, t(0.5)], [0.27, t(0.4)], [0.3, t(0.62)], [0.36, t(0.58)], [0.4, t(0.66)], [0.45, t(0.6)], [0.5, t(0.68)], [0.55, t(0.61)], [0.6, t(0.66)], [0.64, t(0.58)], [0.7, t(0.62)], [0.73, t(0.4)], [0.78, t(0.5)], [0.78, t(1)]], deep);
        pen.fill(deep, 0, 0, 0.24, 1).fill(deep, 0.76, 0, 1, 1);
        more?.(pen);
      }),
    };
    this.shape.sheet(this.shape.n(36, 24), this.shape.n(28, 20), (s, t) => {
      const a = s * 2 * PI;
      const h = 1 - t;
      const p = this.onSkull(sin(a), -cos(a), h, 1);
      const x = p[0] / this.f.head;
      if (-cos(a) > 0) p[2] -= this.nose(x, h) * this.f.head;
      return { p, w: { head: 1 } };
    }, look, { flip: true });
  }

  /** The two drawings on the face, eyes and mouth, as a shape of their own. */
  features(): Shape {
    const face = new Shape(BONES, this.shape.detail);
    for (const [what, box] of [['eyes', EYES], ['lips', LIPS]] as const) {
      const at = placeOf(what, 0);
      // The mouth has room at its sides, as it slides towards whoever looks (ink-material.ts).
      const wider = what === 'lips' ? 0.16 / LIPS.x : 1;
      const spot: Spot = { uv: (s, t) => [at.x + (0.5 + (s - 0.5) * wider) * at.w, at.y - t * at.h] };
      const wide = (h: number) => this.skullAt(h)[0] * 0.97;
      face.sheet(face.n(what === 'eyes' ? 22 : 8, 6), face.n(what === 'eyes' ? 12 : 7, 5), (s, t) => {
        const h = lerp(box.y1, box.y0, t);
        const x = lerp(box.x, -box.x, s) * wider;
        const on = this.onFace(clamp(x, -wide(h), wide(h)), h);
        const out = unit([on[0] * 0.8, 0, on[2]]);
        return { p: add(on, out, 0.0016), w: { head: 1 } };
      }, { spot, line: 0 }, { flip: true });
    }
    return face;
  }

  /** From degrees, height and distance, as `skull`. Under 0.3 hair hangs straight down. */
  hang([az, h, r]: V): V {
    const p = this.skull(az, max(0.36, h), r);
    return h < 0.36 ? [p[0], p[1] - (0.36 - h) * this.f.head, p[2]] : p;
  }
  /** A lock of hair on the head. `wide` is in heads. */
  lock(path: readonly V[], wide: number, look: Look, more: { thick?: number; steps?: number; belly?: number; bones?: (t: number, p: V) => Weights; bow?: number; root?: number } = {}): void {
    const { belly = 0.35, bones = () => ({ head: 1 }), root = 0.55 } = more;
    const mid: V = [0, this.f.chin + this.f.head * 0.5, this.f.neck.z * 0.35 + 0.004];
    const H = this.f.head;
    this.shape.lock((t) => this.hang(throughV(path, t * (path.length - 1))), (t) => wide * H * (t < belly ? lerp(root, 1, sin((t / belly) * PI / 2)) : cos(((t - belly) / (1 - belly)) * PI / 2) ** 0.85), (p) => unit([p[0] - mid[0], (p[1] - mid[1]) * (p[1] > mid[1] ? 1 : 0), p[2] - mid[2]]), { ...look, shade: look.shade ?? this.ball }, bones, more);
  }
  /** Hair takes the shadow as one round mass, with only a little of each lock in it. */
  ball = (p: V, n: V): V => {
    const c: V = [0, this.f.chin + this.f.head * 0.52, 0.005];
    return add(unit(sub(p, c)), n, 0.5);
  };
  /** The weights of a lock that swings by itself from `from` on. */
  swing = (bone: string, from = 0.25, to = 0.6) => (t: number): Weights => mixW({ head: 1 }, { [bone]: 1 }, smooth(from, to, t));
  /** What covers the skull under the locks: down to `low` at each place round the head. */
  scalp(low: (az: number) => number, look: Look, r = 1.05): void {
    this.shape.sheet(this.shape.n(32, 20), this.shape.n(16, 9), (s, t) => {
      const az = (s - 0.5) * 360;
      // From the crown down; the last row turns in under the edge.
      const last = t > 0.99;
      const h = lerp(1, low(az), last ? 1 : t / 0.92);
      return { p: this.hang([az, h, last ? 0.97 : r]), w: { head: 1 } };
    }, { kind: 'hair', shade: this.ball, ...look });
  }

  neck(skin: string, deep: string): void {
    const { f } = this;
    const H = f.head;
    const low = f.neck.y - 0.05;
    const t = tube([
      { at: [0, f.chin + 0.26 * H, f.neck.z - 0.02 * H], w: f.neck.w * 0.96, f: f.neck.w * 0.9, b: f.neck.w, bones: { head: 1 } },
      { at: [0, f.chin + 0.06 * H, f.neck.z - 0.01 * H], w: f.neck.w * 0.94, f: f.neck.w * 0.92, b: f.neck.w, bones: { head: 0.55, neck: 0.45 } },
      { at: [0, lerp(f.chin, f.neck.y, 0.6), f.neck.z], w: f.neck.w, f: f.neck.w, b: f.neck.w * 1.05, bones: { neck: 0.9, chest: 0.1 } },
      { at: [0, low, f.neck.z + 0.006], w: f.neck.w * 1.5, f: f.neck.w * 1.2, b: f.neck.w * 1.2, bones: { neck: 0.3, chest: 0.7 } },
    ]);
    this.shape.tube(t, 20, 8, { kind: 'skin', line: 0.8, spot: this.spot(t.round, t.long, (pen) => {
      pen.fill(skin).shape([[-0.1, -0.1], [1.1, -0.1], [1.1, 0.7], [0.8, 0.62], [0.62, 0.72], [0.5, 0.56], [0.36, 0.6], [0.2, 0.55], [-0.1, 0.7]], deep);
      pen.brush([[0.6, 0.5], [0.56, 0.75], [0.52, 0.92]], 2.2).brush([[0.42, 0.62], [0.45, 0.8], [0.485, 0.92]], 1.6);
    }) });
  }

  // ---------- hands ----------

  /** A slim hand, half closed. `curl` is how far the fingers bend. */
  hand(side: Side, skin: string, deep: string, curl = 1, size = 1): void {
    const s = end(side);
    const long = this.f.head * 0.72 * size;
    const from = this.onArm(side, 2);
    const down = this.armWay(side);
    const palm = cross(down, [0, 0, side * 1]);
    const inward: V = palm[0] * side < 0 ? palm : times(palm, -1);
    const at = (d: number, z: number, i = 0): V => add(add(add(from, down, d * long), [0, 0, -1], z * long), inward, i * long);
    const w: Weights = { [`hand${s}`]: 1 };
    const spot = this.spot(0.1, 0.1, (pen) => { pen.fill(skin).brush([[0.3, 0.1], [0.35, 0.5], [0.33, 0.9]], 1.2, deep); });
    const look: Look = { kind: 'skin', spot, line: 0.62 };
    const back = tube([
      { at: at(-0.1, 0), w: 0.1 * long, f: 0.125 * long, bones: { [`fore${s}`]: 0.5, [`hand${s}`]: 0.5 } },
      { at: at(0.06, 0), w: 0.095 * long, f: 0.14 * long, bones: w },
      { at: at(0.24, 0.005), w: 0.1 * long, f: 0.205 * long, b: 0.19 * long, bones: w },
      { at: at(0.42, 0), w: 0.085 * long, f: 0.205 * long, b: 0.2 * long, bones: w },
      { at: at(0.5, 0), w: 0.055 * long, f: 0.17 * long, b: 0.165 * long, bones: w },
    ]);
    this.shape.tube(back, 14, 7, look, { caps: 'end' });
    const finger = (base: V, lengths: number[], thick: number, angles: number[], aside: number, bones: Weights, root: Weights) => {
      let p = base;
      const path: V[] = [p];
      let a = 0;
      lengths.forEach((l, i) => { a += angles[i] * curl; p = add(add(p, unit(add(times(down, cos(a)), inward, sin(a))), l * long), [0, 0, -1], aside * l * long); path.push(p); });
      const t = tube(path.map((q, i) => ({ at: q, w: thick * long * [1, 1, 0.92, 0.62][i], f: thick * long * [1, 1, 0.92, 0.62][i], bones: i ? bones : root })));
      this.shape.tube(t, 6, 5, look, { caps: 'end' });
    };
    const all: Weights = { [`fingers${s}`]: 1 };
    const half: Weights = { [`fingers${s}`]: 0.5, [`hand${s}`]: 0.5 };
    ([[0.145, 0.44, 0.9], [0.05, 0.46, 1], [-0.05, 0.45, 0.94], [-0.14, 0.42, 0.76]] as const).forEach(([z, d, k], i) =>
      finger(at(d, z), [0.2 * k, 0.17 * k, 0.13 * k], 0.052 * (i === 3 ? 0.88 : 1), [0.22 + i * 0.06, 0.38 + i * 0.05, 0.3], (1.5 - i) * 0.1, all, half));
    finger(at(0.12, 0.13, 0.04), [0.2, 0.15, 0.12], 0.058, [0.25, 0.1, 0.1], 0.72, w, w);
  }

  // ---------- feet ----------

  /** A boot or shoe over the foot, with a sole. */
  foot(side: Side, look: Look, sole: Look, { high = 1, wide = 1, thick = 0.014, heel = 0.006 } = {}): void {
    const { f } = this;
    const s = end(side);
    const L = f.foot;
    const x = side * f.hip[0];
    const bones: Weights = { [`foot${s}`]: 1 };
    const k = high * f.ankle / 0.09;
    // Along the foot from the heel: where, half width, how high the top is, and how the middle swings in.
    const rows: [number, number, number, number][] = [[0.27, 0.02, 0.05, 0], [0.25, 0.085, 0.085, 0], [0.16, 0.125, 0.115, 0], [0.02, 0.13, 0.12, 0], [-0.14, 0.14, 0.095, 0.01], [-0.32, 0.165, 0.07, 0.012], [-0.5, 0.17, 0.056, 0.008], [-0.64, 0.13, 0.046, -0.004], [-0.71, 0.075, 0.036, -0.014], [-0.73, 0.02, 0.026, -0.018]];
    const ground = thick * 0.7;
    const top = tube(rows.map(([z, w, h, inn]) => ({ at: [x - side * inn * L, ground + 0.45 * h * k, z * L] as V, w: w * L * wide, f: 0.6 * h * k, b: 0.45 * h * k, bones, n: 2.6 })), [0, 1, 0]);
    this.shape.tube(top, 16, 14, look, { caps: 'both', mirrorPaint: side < 0 });
    const flat = tube(rows.map(([z, w, , inn]) => ({ at: [x - side * inn * L, thick / 2 + (z > 0.05 ? heel / 2 : 0), z * L * 1.02] as V, w: (w * 1.08 + 0.006) * L * wide, f: thick / 2 + (z > 0.05 ? heel / 2 : 0), bones, n: 5 })), [0, 1, 0]);
    this.shape.tube(flat, 12, 12, sole, { caps: 'both' });
  }

  // ---------- ears and tail ----------

  /** A big ear, open to the front, with dark fur at its tip and pale fur in it. */
  ear(side: Side, paint: { fur: string; inside: string; tuft: Look; pale: Look; tip?: string; draw?: Draw; notch?: boolean }): void {
    const { az, h, long, wide, lean, turn } = this.f.earAt;
    const s = end(side);
    const H = this.f.head;
    const base = this.skull(side * az, h, 0.96);
    const up = unit([side * lean, 1, 0.1]);
    // Open to the front and a little to the side.
    const front = unit([side * sin(turn), 0.05, -cos(turn)]);
    const across = unit(cross(up, front));
    const w: Weights = { [`ear${s}`]: 1 };
    const root: Weights = { head: 1 };
    const wideAt = (t: number) => wide * H * (0.86 + 0.5 * t - 0.25 * t * t) * (1 - t ** 2.6) ** 0.85;
    const at = (q: number, t: number, deep: number): Point => {
      // The outer edge bulges, the inner one is straighter; the whole ear bends out a little at its tip.
      const out = across[0] * side > 0 ? q : -q;
      const ww = wideAt(t) * (out > 0 ? 1.06 : 0.92);
      const notch = paint.notch && out > 0 ? 1 - 0.5 * exp(-(((t - 0.62) / 0.06) ** 2)) : 1;
      const p = add(add(add(base, up, (t * long - 0.1) * H), across, q * ww * notch + side * sin(t * 1.5) * 0.03 * H * (across[0] > 0 ? 1 : -1)), front, -deep * (1 - q * q) * wide * H * (1 - 0.7 * t));
      return { p, w: mixW(root, w, smooth(0.02, 0.22, t)) };
    };
    const shade = (p: V, n: V): V => add(unit(sub(p, [0, this.f.chin + H * 0.6, 0])), n, 0.9);
    const tip = paint.tip ?? INK;
    const outside = this.spot(0.1, 0.12, (pen) => {
      pen.fill(paint.fur);
      paint.draw?.(pen);
      pen.fill(tip, 0, 0.9, 1, 1);
      for (let i = 0; i < 11; i++) { const x = (i + 0.5) / 11; pen.brush([[x, 1.02], [x + 0.01, 0.86], [x - 0.015, 0.66 + 0.12 * pen.roll()]], 6, tip, { from: 1, belly: 0.1 }); }
      for (let i = 0; i < 9; i++) { const x = 0.08 + 0.84 * pen.roll(); const y = 0.1 + 0.45 * pen.roll(); pen.brush([[x, y], [x + 0.01, y + 0.12]], 1.1); }
    });
    const inside = this.spot(0.1, 0.12, (pen) => {
      pen.fill(paint.inside);
      pen.shape([[0.2, 0], [0.8, 0], [0.72, 0.5], [0.5, 0.86], [0.3, 0.5]], 'rgba(60,20,30,0.28)', true);
      // Black at its root, where the ear goes into the hair.
      pen.shape([[-0.02, -0.02], [-0.02, 0.5], [0.08, 0.3], [0.16, 0.42], [0.24, 0.2], [0.36, 0.3], [0.44, 0.13], [0.56, 0.3], [0.64, 0.16], [0.76, 0.34], [0.84, 0.2], [0.92, 0.42], [1.02, 0.5], [1.02, -0.02]], INK);
      for (let i = 0; i < 6; i++) { const x = 0.14 + i * 0.144; pen.brush([[x, 0.02], [x + (0.5 - x) * 0.2, 0.3], [x + (0.5 - x) * 0.45, 0.5 + 0.15 * pen.roll()]], 2); }
      pen.brush([[0.03, 0.1], [0.06, 0.55], [0.3, 0.92]], 2.4).brush([[0.97, 0.1], [0.94, 0.55], [0.7, 0.92]], 2.4);
    });
    this.shape.sheet(this.shape.n(10, 6), this.shape.n(10, 6), (q, t) => at(2 * q - 1, t * 0.985, 0.95), { spot: outside, kind: 'hair', shade }, { flip: true });
    this.shape.sheet(this.shape.n(10, 6), this.shape.n(10, 6), (q, t) => at(2 * q - 1, t * 0.985, 0.42), { spot: inside, kind: 'skin', shade: (p) => [p[0] * 0.2, 0.25, -1], line: 0 }, { flip: false });
    // Fur: three pale locks from the inner root, and dark ones at the tip.
    const fur = (path: V[], ww: number, look: Look) => this.shape.lock(path, (t) => ww * H * cos(t * PI / 2) ** 0.8, () => front, { ...look, line: 0.7, shade }, () => w, { steps: 6, thick: 0.35 });
    const spotAt = (q: number, t: number, f: number): V => add(at(q, t, 0.42).p, front, f * H);
    const inner = across[0] * side > 0 ? -1 : 1;
    for (const [q, t, l] of [[0.72, 0.16, 0.5], [0.36, 0.12, 0.42], [0.0, 0.1, 0.34]] as const) fur([spotAt(inner * q, t, 0), spotAt(inner * (q - 0.12), t + l * 0.5, 0.045), spotAt(inner * (q - 0.5), t + l, 0.035)], 0.03, paint.pale);
    const top = at(0, 0.93, 0.6).p;
    for (const [a, l] of [[0, 0.16], [-0.35, 0.1], [0.4, 0.09]] as const) fur([add(top, up, -0.05 * H), add(add(top, up, l * 0.45 * H), across, a * l * H * 0.5), add(add(top, up, l * H), across, a * l * H)], 0.022, paint.tuft);
  }

  /** The tail, with long fur at its end. `thick` says how thick it is along it. */
  tail(look: Look, thick: (t: number) => number, tuft: { look: Look; long: number; wide: number; count: number }): void {
    const path = this.f.tail;
    const last = path.length - 1;
    const bones = (t: number): Weights => {
      const k = clamp(t * 5, 0, 4.999);
      const i = Math.floor(k);
      // Each bone carries the piece behind it, with a soft bend between two.
      const near = smooth(0.55, 1, k - i) * 0.5;
      const before = (1 - smooth(0, 0.45, k - i)) * 0.5;
      const name = (n: number) => (n <= 0 ? 'hips' : `tail${Math.min(5, n)}`);
      const out: Weights = {};
      const put = (n: string, x: number) => { out[n] = (out[n] ?? 0) + x; };
      put(name(i + 1), 1 - near - before); put(name(i + 2), near); put(name(i), before);
      return out;
    };
    const many = 22;
    const t = tube(Array.from({ length: many + 1 }, (_, i) => { const k = i / many; return { at: throughV(path, k * last), w: thick(k), f: thick(k), bones: bones(k) }; }), [0, 1, 0]);
    this.shape.tube(t, 10, 24, look, { caps: 'end' });
    const to = throughV(path, last);
    const way = unit(sub(to, throughV(path, last - 0.25)));
    const a = unit(cross(way, [0.3, 1, 0.2]));
    const b = cross(way, a);
    for (let i = 0; i < tuft.count; i++) {
      const g = (i / tuft.count) * 2 * PI;
      const o = add(times(a, cos(g)), b, sin(g));
      const r = thick(0.97);
      const l = tuft.long * (i % 2 ? 0.72 : 1);
      const start = add(add(to, way, -r * 1.6), o, r * 0.5);
      this.shape.lock([start, add(add(start, way, l * 0.4), o, r * 0.75), add(add(start, way, l * 0.75), o, r * 0.5), add(add(add(start, way, l), o, r * 0.1), [0, 1, 0], 0.02 * (i % 3))], (k) => tuft.wide * (k < 0.35 ? lerp(0.7, 1, k / 0.35) : cos(((k - 0.35) / 0.65) * PI / 2)), () => o, tuft.look, () => ({ tail5: 1 }), { steps: 7, thick: 0.55 });
    }
    const end1: V = add(to, way, tuft.long * 0.9);
    this.shape.lock([add(to, way, -0.01), mixV(to, end1, 0.5), end1], (k) => tuft.wide * 0.9 * cos(k * PI / 2), () => a, tuft.look, () => ({ tail5: 1 }), { steps: 6, thick: 0.8 });
  }

  // ---------- things on clothes ----------

  /** A strap along places on a surface. `wide` in metres; `round` and `long` are the size of what it lies on. */
  strap(on: Tube, path: readonly [number, number][], wide: number, look: Look, { out = 0.01, thick = 0.005, steps = 24 }: { out?: number; thick?: number; steps?: number } = {}): void {
    const at = (t: number) => throughV(path.map(([u, v]) => [u, v, 0] as V), t * (path.length - 1));
    this.shape.cloth(on.surface, 2, steps, (s, t) => {
      const [u, v] = at(t);
      const [a, b] = [at(max(0, t - 0.02)), at(Math.min(1, t + 0.02))];
      const d = unit([(b[0] - a[0]) * on.round, (b[1] - a[1]) * on.long, 0]);
      const k = (s - 0.5) * wide;
      return [u - (d[1] * k) / on.round, v + (d[0] * k) / on.long];
    }, look, { out, thick });
  }
  /** A lump on a surface, its face outward: a button, a buckle, a pouch. `tall` is along the surface. */
  stud(on: Tube, u: number, v: number, size: V, look: Look, { out = 0.008, n = 2, turn = 0, nu = 8, nv = 5 } = {}): void {
    const p = on.surface(u, v, out);
    const o = p.n!;
    const down = unit(sub(on.surface(u, v + 0.01).p, on.surface(u, v - 0.01).p));
    const side = unit(cross(o, down));
    const up = unit(cross(side, o));
    const [c, s] = [cos(turn), sin(turn)];
    const x = add(times(side, c), up, s);
    const y = add(times(up, c), side, -s);
    const axes: [V, V, V] = cross(x, y)[0] * o[0] + cross(x, y)[1] * o[1] + cross(x, y)[2] * o[2] > 0 ? [x, y, o] : [times(x, -1), y, o];
    this.shape.lump(p, size, axes, look, { n, nu, nv });
  }
}

export const plain = (colour: string, kind: Kind = 'cloth', line = 1) => (b: Body, size = 0.03): Look => ({ kind, line, spot: b.spot(size, size, (pen) => { pen.fill(colour); }) });

