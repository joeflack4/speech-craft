/**
 * The joints of a watercolour cat person, and how to put a hand or a foot somewhere: the elbow and the knee then find
 * their own place. All places are from the figure's feet, facing -z, with the right hand at +x.
 */
import * as THREE from 'three';
import { JOINTS, OUT, PARENTS, signOf, type Build, type Side } from './paint-body';
import { add, clamp, cross, dot, lerp, sub, unit, type V } from './paint-shape';

const { sin, cos, sqrt, abs, hypot } = Math;
type Q = THREE.Quaternion;
export interface Place { p: V; q: Q }
const AHEAD: V = [0, 0, -1];
const DOWN: V = [0, -1, 0];

const basis = new THREE.Matrix4();
const other = new THREE.Matrix4();
const vec = (a: V) => new THREE.Vector3(...a);
/** What is left of `a` across `n`. */
export const across = (a: V, n: V): V => unit(add(a, n, -dot(a, n)));
/** The turn that takes one pair of directions onto another. Each second one is put square to its first. */
export function onto(a0: V, b0: V, a1: V, b1: V): Q {
  const [p0, p1] = [across(b0, a0), across(b1, a1)];
  basis.makeBasis(vec(a1), vec(p1), vec(cross(a1, p1)));
  other.makeBasis(vec(a0), vec(p0), vec(cross(a0, p0))).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(basis.multiply(other));
}
export const turned = (q: Q, a: V): V => vec(a).applyQuaternion(q).toArray() as V;
export const euler = (x: number, y = 0, z = 0, order: THREE.EulerOrder = 'XYZ'): Q => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, order));

export class Rig {
  readonly root = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  constructor(readonly b: Build, readonly pivots: Readonly<Record<string, V>>) {
    for (const name of JOINTS) {
      const bone = (this.bones[name] = Object.assign(new THREE.Bone(), { name }));
      const from = PARENTS[name];
      bone.position.set(...(from ? sub(pivots[name], pivots[from]) : pivots[name]));
      (from ? this.bones[from] : this.root).add(bone);
    }
    // Legs turn about themselves first, so that they can be crossed.
    for (const s of ['L', 'R']) this.bones[`thigh${s}`].rotation.order = 'XZY';
  }

  turn(name: string, x: number, y = 0, z = 0): void { this.bones[name].rotation.set(x, y, z); }
  /** Adds to how a joint is turned. */
  more(name: string, x: number, y = 0, z = 0): void { const { rotation: r } = this.bones[name]; r.set(r.x + x, r.y + y, r.z + z); }
  /** Where a joint is now and how it is turned, from the feet. */
  place(name: string): Place {
    const bone = this.bones[name];
    const own = { p: bone.position.toArray() as V, q: bone.quaternion };
    const from = PARENTS[name];
    if (!from) return { p: own.p, q: own.q.clone() };
    const up = this.place(from);
    return { p: add(up.p, turned(up.q, own.p)), q: up.q.multiply(own.q) };
  }
  /** Where a place on somebody, as they were drawn, is now that `name` has moved. */
  on(name: string, at: V): V { const { p, q } = this.place(name); return add(p, turned(q, sub(at, this.pivots[name]))); }
  private put(name: string, q: Q): void { this.bones[name].quaternion.copy(this.place(PARENTS[name]).q.invert().multiply(q)); }

  /** The bend between two lengths that reaches `to`: where the first ends, turned towards `pole`. */
  private bend(from: V, to: V, a: number, b: number, pole: V): { u: V; v: V } {
    const way = sub(to, from);
    const d = clamp(hypot(...way), abs(a - b) + 0.01, a + b - 0.002);
    const n = unit(way);
    const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const u = unit(add([n[0] * c, n[1] * c, n[2] * c], across(pole, n), sqrt(1 - c * c)));
    return { u, v: unit(sub(add(from, n, d), add(from, u, a))) };
  }

  /** Puts a wrist somewhere, with the elbow towards `elbow`, and the hand pointing along `fingers` with its palm to `palm`. */
  arm(s: Side, wrist: V, elbow: V, fingers?: V, palm?: V): void {
    const k = signOf(s);
    const [a, b] = this.b.arm;
    const along: V = [k * sin(OUT), -cos(OUT), 0];
    const { u, v } = this.bend(this.place(`arm${s}`).p, wrist, a, b, elbow);
    const in_ = hypot(...cross(u, v)) > 0.02 ? across(v, u) : across([-elbow[0], -elbow[1], -elbow[2]], u);
    this.put(`arm${s}`, onto(along, AHEAD, u, in_));
    let thumb = across(add(in_, u, -0.5), v);
    if (fingers) {
      // The forearm turns half of the way with the hand.
      const n = across(palm!, fingers);
      const side = cross(fingers, n);
      const t = across([side[0] * k, side[1] * k, side[2] * k], v);
      if (dot(t, thumb) > -0.85) thumb = across([lerp(thumb[0], t[0], 0.55), lerp(thumb[1], t[1], 0.55), lerp(thumb[2], t[2], 0.55)], v);
    }
    this.put(`fore${s}`, onto(along, AHEAD, v, thumb));
    if (fingers) this.put(`hand${s}`, onto(along, [-k * cos(OUT), -sin(OUT), 0], unit(fingers), palm!));
    else this.turn(`hand${s}`, 0);
  }
  /** Fingers from open (0) to a fist (1). */
  fist(s: Side, much: number, thumb = much): void {
    const k = signOf(s);
    this.turn(`grip${s}`, 0, 0, -k * much * 1.15);
    this.turn(`tip${s}`, 0, 0, -k * much * 1.35);
    this.turn(`thumb${s}`, 0, 0, -k * thumb * 0.5);
  }
  /** Lays a palm on a place. */
  lay(s: Side, at: V, fingers: V, palm: V, elbow: V, curl = 0.15): void {
    const f = unit(fingers);
    const n = across(palm, f);
    const long = this.b.arm[2];
    this.arm(s, add(add(at, f, -0.45 * long), n, -0.1 * long), elbow, f, n);
    this.fist(s, curl);
  }
  /** Closes a hand round something thin at `at`. The thumb's side is towards `up` along it. */
  hold(s: Side, at: V, up: V, fingers: V, elbow: V, tight = 0.95): void {
    const k = signOf(s);
    const w = unit(up);
    const f = across(fingers, w);
    const c = cross(w, f);
    const n: V = [c[0] * k, c[1] * k, c[2] * k];
    const long = this.b.arm[2];
    this.arm(s, add(add(at, f, -0.55 * long), n, -0.14 * long), elbow, f, n);
    this.fist(s, tight);
  }

  /** Puts an ankle somewhere, with the knee towards `knee`. The foot is pitched with its toes up by `toes`, and turned out. */
  leg(s: Side, ankle: V, knee: V = AHEAD, toes = 0, out = 0.12): void {
    const k = signOf(s);
    const { hip, knee: y, ankle: low } = this.b;
    const { u, v } = this.bend(this.place(`thigh${s}`).p, ankle, hip[1] - y, y - low, knee);
    const front = across(knee, u);
    this.put(`thigh${s}`, onto(DOWN, AHEAD, u, front));
    this.put(`shin${s}`, onto(DOWN, AHEAD, v, hypot(...cross(u, v)) > 0.02 ? across(add([0, 0, 0], across(u, v), 1), v) : front));
    this.put(`foot${s}`, euler(toes, -k * out, 0, 'YXZ'));
  }
}
