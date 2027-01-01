/**
 * The cat people as watercolour pictures that move: soft washes and thin coloured pencil on a solid figure. They change
 * from one drawing to the next about twelve times a second, as drawn films do. What they are: paint-folk.ts; how they are
 * built: paint-body.ts, paint-shape.ts; how they are painted: paint-brushwork.ts, paint-material.ts.
 */
import * as THREE from 'three';
import { catMember, type CatId } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel } from '../villager-models';
import { HEMS, JOINTS, OUT, PARENTS, TAIL, hemWay, type Side } from './paint-body';
import { features } from './paint-brushwork';
import { FOLK, drawn, type Manner } from './paint-folk';
import { Paint, paper, type FaceNow } from './paint-material';
import { clamp, lerp, smooth, type V } from './paint-shape';

const { sin, cos, abs, max, min } = Math;
/** Drawings a second. */
const DRAWINGS = 12;

/** What a figure is made of. Everybody of one kind shares it, and the last to leave lets go of it. */
interface Kept { shapes: [THREE.BufferGeometry, THREE.BufferGeometry]; page: THREE.Texture; features: THREE.Texture; pivots: Record<string, V>; users: number }
const kept = new Map<CatId, Kept>();
function take(id: CatId): Kept {
  let one = kept.get(id);
  if (!one) {
    const { figure, page } = drawn(id);
    kept.set(id, (one = { shapes: figure.s.geometry(), page: page.finish(), features: features(FOLK[id].features), pivots: figure.pivots, users: 0 }));
  }
  one.users++;
  return one;
}
function giveBack(id: CatId): void {
  const one = kept.get(id);
  if (!one || --one.users) return;
  for (const g of one.shapes) g.dispose();
  one.page.dispose();
  one.features.dispose();
  kept.delete(id);
}
/** How many kinds are in use, for tests. */
export const paintKept = (): number => kept.size;

type Turn = readonly [number, number, number];
/** A way to hold still: how far joints are turned from hanging straight (ahead, about themselves, and sideways), how high the seat is, and how far a skirt spreads by itself. */
export interface Pose { joints: Partial<Record<string, Turn>>; hips?: number; roll?: number; spread?: number; tail?: number }
/** For trying the clothes, and for the movements to come. */
export const POSES: Record<string, Pose> = {
  block: { hips: 0.5, spread: 0.12, tail: 0.95, joints: { thighL: [1.48, 0, -0.06], thighR: [1.48, 0, 0.06], shinL: [-1.42, 0, 0], shinR: [-1.3, 0, 0], armL: [0.55, 0, -0.1], armR: [0.5, 0, 0.1], foreL: [0.75, 0, 0.35], foreR: [0.8, 0, -0.35] } },
  ground: { hips: 0, spread: 1.4, tail: 1.1, joints: { thighL: [1.45, 1.35, -0.75], thighR: [1.4, -1.35, 0.75], shinL: [-2.1, 0, 0], shinR: [-2.1, 0, 0], waist: [-0.08, 0, 0], armL: [0.45, 0, -0.14], armR: [0.45, 0, 0.14], foreL: [0.7, 0, 0.3], foreR: [0.7, 0, -0.3] } },
  hold: { joints: { armL: [0.55, 0, 0.02], armR: [0.55, 0, -0.02], foreL: [1.15, 0, 0.42], foreR: [1.15, 0, -0.42], gripL: [0, 0, 0.3], gripR: [0, 0, -0.3] } },
  lean: { joints: { hips: [0.14, 0, 0], waist: [-0.05, 0, 0], thighL: [0.16, 0, 0], thighR: [0.5, 0, 0], shinR: [-1.1, 0, 0], footR: [0.3, 0, 0], armL: [0.5, 0, 0.2], armR: [0.5, 0, -0.2], foreL: [1.5, 0, 0.9], foreR: [1.4, 0, -0.9] } },
  curl: { hips: 0, roll: 1.42, spread: 0.2, tail: 0.6, joints: { waist: [-0.35, 0, 0], chest: [-0.3, 0, 0], neck: [-0.25, 0, 0], thighL: [1.75, 0, 0], thighR: [1.6, 0, 0], shinL: [-2, 0, 0], shinR: [-1.9, 0, 0], armL: [0.9, 0, 0.1], armR: [0.9, 0, -0.1], foreL: [1.8, 0, 0.2], foreR: [1.7, 0, -0.2] } },
};

const DOWN = new THREE.Vector3(0, -1, 0);
const ROUND = Array.from({ length: HEMS }, (_, i) => { const way = new THREE.Vector3(...hemWay(i)); return { way, axis: new THREE.Vector3().crossVectors(DOWN, way).normalize() }; });
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const gone = (t: number, from: number) => sin(t * 0.71 + from) * 0.5 + sin(t * 1.13 + from * 2.3) * 0.3 + sin(t * 0.37 + from * 4.1) * 0.2;

export class PaintCat implements VillagerModel {
  readonly object = new THREE.Group();
  readonly height: number;
  /** Set to hold somebody in a pose. */
  pose?: Pose;
  readonly face: FaceNow;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly meshes: THREE.SkinnedMesh[];
  private readonly made: Paint[];
  private readonly kept: Kept;
  private readonly manner: Manner;
  private readonly hipHigh: number;
  private clock = Math.random() * 60;
  private wait = 0;
  private step = 0;
  private going = 0;
  private loud = 0;
  private talking = 0;
  private blinkAt: number;
  private since = 9;
  private glanceAt = 0;
  private glance = [0, 0];
  private gaze = [0, 0];
  private turned = [0, 0];
  private twitch = [9, 9];
  private done = false;

  constructor(private readonly id: CatId) {
    this.height = catMember(id)!.height;
    const { manner, build, eyes, sizes } = FOLK[id];
    this.manner = manner;
    this.hipHigh = build.hip[1];
    this.kept = take(id);
    const { shapes, page, features: own, pivots } = this.kept;
    for (const name of JOINTS) {
      const bone = (this.bones[name] = Object.assign(new THREE.Bone(), { name }));
      const from = PARENTS[name];
      const [x, y, z] = pivots[name];
      const [a, b, c] = from ? pivots[from] : [0, 0, 0];
      bone.position.set(x - a, y - b, z - c);
      (from ? this.bones[from] : this.object).add(bone);
    }
    // Legs turn about themselves first, so that they can be crossed.
    for (const s of ['L', 'R']) this.bones[`thigh${s}`].rotation.order = 'XZY';
    this.object.name = `paint-${id}`;
    this.object.updateMatrixWorld(true);
    this.face = {
      page: { value: page }, features: { value: own }, paper: { value: paper.take() }, drawn: { value: new THREE.Vector3(0, 0, 0) }, gaze: { value: new THREE.Vector2() },
      head: { value: new THREE.Vector4(0, build.chin, 0, build.head) }, places: { value: new THREE.Vector4(...eyes) }, sizes: { value: new THREE.Vector4(...sizes) },
    };
    this.made = [new Paint(this.face), new Paint(this.face, true)];
    const skeleton = new THREE.Skeleton(JOINTS.map((n) => this.bones[n]));
    this.meshes = this.made.map((material, i) => {
      const mesh = new THREE.SkinnedMesh(shapes[i], material);
      mesh.bind(skeleton, new THREE.Matrix4());
      // Nobody is further from their middle than this, however they move.
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.height / 2, 0), this.height);
      mesh.castShadow = !i;
      mesh.receiveShadow = true;
      this.object.add(mesh);
      return mesh;
    });
    this.blinkAt = this.clock + 1 + Math.random() * 3;
    this.live(0, { speed: 0, mouth: 0 });
    this.draw(0, 0);
  }

  live(dt: number, { speed, mouth }: { speed: number; mouth: number }): void {
    dt = min(dt, 0.25);
    this.clock += dt;
    this.wait += dt;
    const loud = clamp(mouth);
    // The loudest moment since the last drawing is the one that is drawn.
    this.loud = max(this.loud, loud);
    if (this.wait < 1 / DRAWINGS) return;
    const passed = this.wait;
    this.wait %= 1 / DRAWINGS;
    this.draw(passed - this.wait, speed);
    this.loud = loud;
  }

  private turn(name: string, x: number, y = 0, z = 0): void { this.bones[name].rotation.set(x, y, z); }

  /** The next drawing, `dt` after the last. */
  private draw(dt: number, speed: number): void {
    const { manner: m, bones, pose } = this;
    const calm = scenery.calm ? 0.35 : 1;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-rate * dt));
    const t = this.clock * m.pace;
    const lively = m.lively * calm;
    this.going = ease(this.going, pose ? 0 : min(1, speed / 0.9), 9);
    const go = this.going;
    const still = 1 - go;
    const leg = this.hipHigh;
    const pace = (4.6 + min(speed, 5) * 1.55) * (1.25 / (0.45 + leg));
    this.step += dt * pace * min(1, go * 4);
    const wide = go * min(0.55, 0.16 + ((speed / pace) * 0.95) / leg) * m.stride;
    const [s, c] = [sin(this.step), cos(this.step)];
    this.talking = ease(this.talking, this.loud > 0.04 ? 1 : 0, this.loud > 0.04 ? 7 : 2);
    const say = this.talking * lively;
    const breath = sin(this.clock * 1.9 * (0.7 + m.pace * 0.3)) * calm;

    // Standing: the weight on one leg, and now and then on the other.
    const shift = m.weight * still * (pose ? 0 : 1);
    const lean = shift * (0.75 + 0.25 * sin(t * 0.21));
    const tilt = lean * 0.085;
    const hips = bones.hips;
    const seat = pose?.hips === undefined ? leg : pose.hips + 0.075;
    hips.position.set(lean * 0.03 + c * 0.01 * go, seat - abs(lean) * 0.004 + (abs(c) - 0.6) * wide * 0.06, 0);
    this.turn('hips', 0, s * wide * 0.16 - lean * 0.06, (pose?.roll ?? 0) - tilt - c * 0.02 * go);
    for (const [side, k] of [['L', -1], ['R', 1]] as const) {
      const swing = s * k;
      const coming = max(0, c * k);
      const loose = max(0, -lean * k);
      const thigh = swing * wide + coming * wide * 0.4 + loose * 0.17;
      const knee = coming * wide * 1.5 + wide * 0.1 + loose * 0.3;
      this.turn(`thigh${side}`, thigh, -k * loose * 0.25, tilt + k * 0.02 + k * loose * 0.05);
      this.turn(`shin${side}`, -knee, 0, 0);
      this.turn(`foot${side}`, -thigh * 0.75 + knee * 0.75, 0, -tilt * 0.6);
      const [ahead, out, elbow, across] = m.arms[k < 0 ? 0 : 1];
      // While they talk, one hand and then the other comes up to help.
      const help = say * smooth(0.15, 0.95, sin(t * 1.2 + k * 1.3)) * still;
      const beat = help * sin(t * 5.1) * 0.09;
      this.turn(`arm${side}`, lerp(ahead, 0.06, go) - swing * wide * 0.85 + help * 0.3 + gone(t * 0.5, k * 3) * 0.03 * lively * still, 0, k * (lerp(out, 0.17, go) + help * 0.1 - OUT + breath * 0.008) + tilt * 0.6);
      this.turn(`fore${side}`, lerp(elbow, 0.3 + max(0, -swing) * 0.3, go) + help * 1.15 + beat, 0, -k * (across * still + help * 0.15));
      this.turn(`hand${side}`, help * 0.25 + gone(t * 0.7, k * 9) * 0.05, help * k * -0.5, k * help * 0.25);
      this.turn(`grip${side}`, 0, 0, k * -0.02 * sin(t * 0.8) - k * help * 0.2);
    }
    this.turn('waist', -0.035 * go - breath * 0.005, -s * wide * 0.13 + lean * 0.04, tilt * 1.25 + c * 0.018 * go);
    this.turn('chest', breath * 0.01 + 0.01, -s * wide * 0.12 + lean * 0.05 + gone(t * 0.35, 8) * 0.025 * lively * still, tilt * 0.45);
    bones.chest.scale.set(1 + breath * 0.004, 1, 1 + breath * 0.009);
    for (const [name, [x, y, z]] of Object.entries(pose?.joints ?? {}) as [string, Turn][]) {
      const arm = name.startsWith('arm');
      this.turn(name, x, y, z + (arm ? (name.endsWith('L') ? 1 : -1) * (OUT - 0.1) : 0) + (name === 'hips' ? pose?.roll ?? 0 : 0));
    }

    // Looking about: the eyes first, then the head part of the way.
    if (this.clock > this.glanceAt) {
      this.glanceAt = this.clock + (2.6 / m.pace) * (0.5 + Math.random() * 1.2);
      const away = Math.random() < 0.42;
      this.glance = away ? [(Math.random() - 0.5) * 0.7 * lively, (Math.random() - 0.55) * 0.2 * lively] : [0, 0];
    }
    for (const i of [0, 1]) {
      this.gaze[i] = ease(this.gaze[i], this.glance[i], 25);
      this.turned[i] = ease(this.turned[i], this.glance[i] * 0.7, 4);
    }
    const nod = sin(t * 5.2) * 0.5 + sin(t * 3.3 + 1) * 0.5;
    this.turn('neck', this.turned[1] * 0.4 - nod * 0.012 * say, this.turned[0] * 0.4 + m.head[0] * still * 0.4, -tilt * 0.4);
    this.turn('head', this.turned[1] * 0.6 - nod * 0.03 * say + breath * 0.005, this.turned[0] * 0.6 + m.head[0] * still * 0.6, m.head[1] * still + gone(t * 0.55, 6) * 0.035 * lively + gone(t * 1.9, 3) * 0.05 * say);
    if (pose?.joints.neck) this.turn('neck', ...pose.joints.neck);
    this.face.gaze.value.set(clamp(this.turned[0] - this.gaze[0], -0.4, 0.4) * 0.5, clamp(this.turned[1] - this.gaze[1], -0.2, 0.2) * 0.7);

    // Ears: one or the other flicks, and both turn a little to what is going on.
    for (const i of [0, 1]) {
      if (this.twitch[i] > 0.5 && Math.random() < dt * 0.22 * lively) this.twitch[i] = 0;
      this.twitch[i] += dt;
      const k = i ? 1 : -1;
      const flick = this.twitch[i] < 0.34 ? [1, -0.45, 0.7, 0][min(3, Math.floor(this.twitch[i] / 0.084))] : 0;
      this.turn(i ? 'earR' : 'earL', 0.1 * flick + 0.05 * gone(t * 0.6, i * 5) - 0.1 * go, k * (0.28 * flick + 0.07 * gone(t * 0.4, 3 + i)), -k * (0.2 * flick + 0.05 * say * sin(t * 2)));
    }

    // The tail: a slow wave that runs down it.
    for (let i = 0; i < TAIL; i++) {
      const k = i / TAIL;
      const wave = sin(t * 1.25 - i * 0.62) * (0.05 + 0.09 * k) * lively + gone(t * 0.3, i * 0.2) * 0.03;
      const sit = pose?.tail ?? 0;
      this.turn(`tail${i}`, (i < 3 ? m.tail * 0.15 - sit * 0.36 : sit * 0.1) + sin(t * 0.8 - i * 0.5) * 0.03 * lively + go * (i < 3 ? 0.1 : -0.05), wave + (sit > 0.9 ? 0.22 : 0), wave * 0.5 + s * 0.05 * go);
    }

    this.cloth(pose?.spread ?? 0, t, s, go, say);
    this.turn('plait', -0.02 + 0.03 * sin(this.step * 2) * go, 0, 0.025 * sin(t * 0.9) * calm + c * 0.05 * go);
    this.turn('hat', 0.03 * abs(s) * go, 0, 0.02 * s * go);

    // Blinking, in three or four drawings, and sometimes twice.
    if (this.clock > this.blinkAt) { this.since = 0; this.blinkAt = this.clock + (Math.random() < 0.15 ? 0.4 : 1.6 + Math.random() * 3.6 * (calm < 1 ? 1.5 : 1)); } else this.since += dt;
    const lid = this.since < 0.07 ? 1 : this.since < 0.19 ? 2 : this.since < 0.26 ? 1 : 0;
    const open = this.loud;
    const beat = Math.floor(this.clock * 7);
    const mouth = open < 0.05 ? 0 : open < 0.25 ? (beat % 3 ? 1 : 4) : open < 0.6 ? (beat % 4 ? 2 : 4) : beat % 5 ? 3 : 2;
    this.face.drawn.value.set(lid, mouth, say * max(0, 0.3 + 0.7 * sin(t * 2.1 + sin(t * 0.9))));
  }

  /** Skirts and long hems fall straight, are pushed out by the legs under them, and come after the body as it moves. */
  private cloth(spread: number, t: number, s: number, go: number, say: number): void {
    const { bones } = this;
    const calm = scenery.calm ? 0 : 1;
    const legs = (['L', 'R'] as Side[]).map((side) => {
      const thigh = bones[`thigh${side}`].quaternion;
      const a = v1.copy(DOWN).applyQuaternion(thigh).clone();
      const b = v2.copy(DOWN).applyQuaternion(q1.copy(thigh).multiply(bones[`shin${side}`].quaternion)).clone();
      return { a, b, k: side === 'L' ? -1 : 1 };
    });
    ROUND.forEach(({ way, axis }, i) => {
      // How far a leg reaches this way, in the half of the skirt that is its own.
      const reach = (which: 'a' | 'b') => max(...legs.map((l) => { const d = l[which]; const own = smooth(-0.75, 0.1, way.x * l.k); return Math.atan2(d.dot(way), max(0.02, -d.y)) * own; }));
      const drift = (sin(t * 1.1 + i * 0.9) * 0.012 + sin(this.step * 2 + i * 0.8) * 0.045 * go + s * way.x * 0.05 * go + say * 0.012 * sin(t * 2.3 + i)) * calm;
      const lie = spread * (spread > 0.9 ? 1 : max(0, way.z));
      const up = max(0, lie, reach('a') * 0.96) + drift;
      const low = max(spread > 0.9 ? 1.45 : 0, reach('b') * 0.9 - 0.02) + drift * 1.8 + go * 0.03;
      bones[`hem${i}`].quaternion.setFromAxisAngle(axis, up);
      bones[`low${i}`].quaternion.setFromAxisAngle(axis, low - up);
    });
  }

  dispose(): void {
    if (this.done) return;
    this.done = true;
    this.object.removeFromParent();
    this.meshes[0].skeleton.dispose();
    // Those that light put on them (light.ts) are copies, if somebody lit them twice.
    for (const m of new Set<THREE.Material>([...this.made, ...this.meshes.map((x) => x.material as THREE.Material)])) m.dispose();
    paper.giveBack();
    giveBack(this.id);
  }
}
export const makePaint = async (id: CatId): Promise<VillagerModel> => new PaintCat(id);
