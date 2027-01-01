/**
 * Puts the bones of a `semi` cat person where a pose wants them: a hand or a foot goes to a place, and the elbow and the
 * knee follow. All places are from the figure's feet, in blocks, facing -z, with the right hand at +x. As they stand, no
 * bone is turned, so where each part points is read from where the next one is.
 */
import * as THREE from 'three';

export type V = readonly [number, number, number];
export type Side = 'L' | 'R';
type Q = THREE.Quaternion;
export const SIDES = [['L', -1], ['R', 1]] as const;
const { sin, cos, sqrt, abs, hypot, max, min } = Math;

export const clamp = (x: number, a = 0, b = 1): number => min(max(x, a), b);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** From 0 at `a` to 1 at `b`, slow at both ends. */
export const ease = (a: number, b: number, x: number): number => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const between = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
/** What is left of `a` across `n`. */
export const across = (a: V, n: V): V => unit(add(a, n, -dot(a, n)));
const vec = (a: V) => new THREE.Vector3(...a);
const tuple = (v: THREE.Vector3): V => [v.x, v.y, v.z];
export const turned = (q: Q, a: V): V => tuple(vec(a).applyQuaternion(q));
export const euler = (x: number, y = 0, z = 0, order: THREE.EulerOrder = 'YXZ'): Q => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));

const one = new THREE.Matrix4();
const two = new THREE.Matrix4();
/** The turn that takes one pair of directions onto another. The second of each pair is put square to its first. */
export function onto(a0: V, b0: V, a1: V, b1: V): Q {
  const [p0, p1] = [across(b0, a0), across(b1, a1)];
  one.makeBasis(vec(a1), vec(p1), vec(cross(a1, p1)));
  two.makeBasis(vec(a0), vec(p0), vec(cross(a0, p0))).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(one.multiply(two));
}

const AHEAD: V = [0, 0, -1];
const BACK: V = [0, 0, 1];

export class SemiRig {
  /** Where each joint is from its parent, and from the feet, as they stand. */
  private readonly from: Record<string, V> = {};
  readonly rest: Record<string, V> = {};
  private readonly parents: Record<string, string | undefined> = {};
  /** From the knee up, from the ankle to the knee, the ankle over the ground; the upper arm, the lower arm, the hand to its knuckles. */
  readonly thigh: number;
  readonly shin: number;
  readonly ankle: number;
  private readonly reach: readonly [number, number, number];

  constructor(readonly bones: Record<string, THREE.Bone>, rest: Record<string, THREE.Vector3>, readonly height: number) {
    for (const name of Object.keys(bones)) {
      const up = bones[name].parent;
      this.parents[name] = up && bones[up.name] === up ? up.name : undefined;
      this.from[name] = tuple(rest[name]);
    }
    for (const name of Object.keys(bones)) this.rest[name] = this.standing(name);
    const long = (name: string) => hypot(...this.from[name]);
    [this.thigh, this.shin, this.ankle] = [long('shinL'), long('footL'), this.rest.footL[1]];
    this.reach = [long('foreL'), long('handL'), long('gripL')];
  }
  private standing(name: string): V {
    const up = this.parents[name];
    return up ? add(this.standing(up), this.from[name]) : this.from[name];
  }
  /** Where a joint is from the one it hangs on, as they stand. */
  restOf(name: string): V { return this.from[name]; }
  /** How big they are beside a grown one. */
  get size(): number { return this.height / 1.75; }

  place(name: string): { p: V; q: Q } {
    const bone = this.bones[name];
    const up = this.parents[name];
    if (!up) return { p: tuple(bone.position), q: bone.quaternion.clone() };
    const { p, q } = this.place(up);
    return { p: add(p, turned(q, tuple(bone.position))), q: q.multiply(bone.quaternion) };
  }
  /** Where a place on somebody who stands is, now that `name` has moved. */
  on(name: string, at: V): V { const { p, q } = this.place(name); return add(p, turned(q, sub(at, this.rest[name]))); }
  /** Turns a joint so that it stands so, seen from the feet. */
  put(name: string, q: Q): void {
    const up = this.parents[name];
    this.bones[name].quaternion.copy(up ? this.place(up).q.invert().multiply(q) : q);
  }
  turn(name: string, x: number, y = 0, z = 0): void { this.bones[name].rotation.set(x, y, z); }

  /** The hip joints' middle goes to `at`, and the hips are turned. */
  hips(at: V, x = 0, y = 0, z = 0): void {
    const q = euler(x, y, z);
    const { hips } = this.bones;
    hips.quaternion.copy(q);
    const mid = add(this.from.thighL, this.from.thighR);
    hips.position.set(...add(at, turned(q, [0, mid[1] / 2, mid[2] / 2]), -1));
  }
  /** Bends the back, half in the waist and half in the chest: less than 0 is forward. */
  spine(x: number, y = 0, z = 0): void { for (const n of ['waist', 'chest']) this.turn(n, x / 2, y / 2, z / 2); }
  /** Holds the head so, whatever the back does: more than 0 looks up. */
  head(x: number, y = 0, z = 0): void {
    const to = euler(x, y, z);
    this.put('neck', this.place('chest').q.slerp(to, 0.5));
    this.put('head', to);
  }

  private bend(from: V, to: V, a: number, b: number, pole: V): { u: V; v: V } {
    const way = sub(to, from);
    const d = clamp(hypot(...way), abs(a - b) + 0.01, a + b - 0.0015);
    const n = unit(way);
    const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const u = unit(add([n[0] * c, n[1] * c, n[2] * c], across(pole, n), sqrt(1 - c * c)));
    return { u, v: unit(sub(add(from, n, d), add(from, u, a))) };
  }
  private limb(upper: string, lower: string, end: string, to: V, pole: V, side: V): { u: V; v: V; out: V } {
    const [a, b] = [this.from[lower], this.from[end]];
    const { u, v } = this.bend(this.place(upper).p, to, hypot(...a), hypot(...b), pole);
    const bent = hypot(...cross(u, v)) > 0.03;
    const out = bent ? across(u, v) : across(pole, v);
    this.put(upper, onto(unit(a), side, u, bent ? across([-v[0], -v[1], -v[2]], u) : across(pole, u)));
    this.put(lower, onto(unit(b), side, v, out));
    return { u, v, out };
  }

  /** Puts an ankle somewhere, with the knee towards `knee`. The toes are lifted by `toes` and the foot is turned to its own side by `out`. */
  leg(s: Side, ankle: V, knee: V = AHEAD, toes = 0, out = 0.1): void {
    this.limb(`thigh${s}`, `shin${s}`, `foot${s}`, ankle, knee, AHEAD);
    this.put(`foot${s}`, euler(toes, (s === 'L' ? 1 : -1) * out));
  }
  /** Puts a wrist somewhere, with the elbow towards `elbow`, and the hand pointing along `fingers` with its palm to `palm`. */
  arm(s: Side, wrist: V, elbow: V, fingers?: V, palm?: V): void {
    const k = s === 'L' ? -1 : 1;
    const { v, out } = this.limb(`arm${s}`, `fore${s}`, `hand${s}`, wrist, elbow, BACK);
    const f0 = unit(this.from[`grip${s}`]);
    const p0 = across([-k, 0, 0], f0);
    if (!fingers) { this.turn(`hand${s}`, 0); return; }
    const f = unit(fingers);
    const q = onto(f0, p0, f, palm!);
    // The lower arm turns most of the way with the hand, as an arm does, so that the wrist isn't wrung.
    const way = across(turned(q, across(BACK, f0)), v);
    const twist = Math.atan2(dot(cross(out, way), v), dot(out, way));
    const share = clamp(twist * 0.6, -1.3, 1.3);
    const c = cross(v, out);
    this.put(`fore${s}`, onto(unit(this.from[`hand${s}`]), BACK, v, [out[0] * cos(share) + c[0] * sin(share), out[1] * cos(share) + c[1] * sin(share), out[2] * cos(share) + c[2] * sin(share)]));
    this.put(`hand${s}`, q);
  }
  /** Fingers from open (0) to a fist (1). */
  fist(s: Side, much: number): void {
    const k = s === 'L' ? -1 : 1;
    const f0 = unit(this.from[`grip${s}`]);
    const axis = vec(cross(f0, across([-k, 0, 0], f0)));
    this.bones[`grip${s}`].quaternion.setFromAxisAngle(axis, much * 1.25);
    this.bones[`curl${s}`].quaternion.setFromAxisAngle(axis, much * 1.6);
  }
  /** Lays a palm on a place. */
  lay(s: Side, at: V, fingers: V, palm: V, elbow: V, curl = 0.12): void {
    const f = unit(fingers);
    const n = across(palm, f);
    this.arm(s, add(add(at, f, -0.8 * this.reach[2]), n, -0.016 * this.size), elbow, f, n);
    this.fist(s, curl);
  }
  /** Closes a hand round something thin at `at`, which runs along `up` on the thumb's side. */
  hold(s: Side, at: V, up: V, fingers: V, elbow: V, tight = 0.9): void {
    const k = s === 'L' ? -1 : 1;
    const w = unit(up);
    const f = across(fingers, w);
    const c = cross(w, f);
    const n: V = [c[0] * k, c[1] * k, c[2] * k];
    this.arm(s, add(add(at, f, -0.98 * this.reach[2]), n, -0.03 * this.size), elbow, f, n);
    this.fist(s, tight);
  }

  /** Lays the tail along some directions, from its root to its tip, over whatever is under it. */
  tail(ways: readonly V[], many: number, floor: (x: number, z: number) => number, wave: (i: number) => V): void {
    for (let i = 0; i < many; i++) {
      const name = `tail${i}`;
      const own = this.from[`tail${min(i + 1, many - 1)}`];
      const long = hypot(...own);
      const at = (i / (many - 1)) * (ways.length - 1);
      const j = min(Math.floor(at), ways.length - 2);
      let way = unit(add(between(ways[j], ways[j + 1], at - j), wave(i)));
      const { p } = this.place(name);
      const thick = mix(0.05, 0.035, i / many) * this.size;
      const low = floor(p[0] + way[0] * long, p[2] + way[2] * long) + thick;
      if (p[1] + way[1] * long < low) way = unit([way[0], clamp((low - p[1]) / long, -0.95, 0.95) * (hypot(way[0], way[2]) || 1), way[2]]);
      this.put(name, new THREE.Quaternion().setFromUnitVectors(vec(unit(own)), vec(way)));
    }
  }
}
