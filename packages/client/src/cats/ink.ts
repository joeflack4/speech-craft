/**
 * The cat people as an inked drawing come to life. The shapes are made in code (ink-folk.ts), their lines and folds are
 * drawn on them with a brush (ink-paint.ts, ink-face.ts), and ink-material.ts gives them one hard shadow. They move as
 * drawn films do: twelve drawings a second, each held until the next.
 */
import * as THREE from 'three';
import { catMember, type CatId } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel } from '../villager-models';
import { BONES, PARENT, type Side } from './ink-body';
import { GAZES, MOUTHS, faces, placeOf, type Gaze, type Mouth } from './ink-face';
import { FOLK } from './ink-folk';
import type { Person } from './ink-tailor';
import { InkMaterial } from './ink-material';
import { clamp, lerp, type V } from './ink-shape';

const { sin, cos, abs, min, max, PI, sqrt, exp } = Math;
/** How many drawings a second. */
const DRAWINGS = 12;

/** What those who look the same share. It goes when the last of them does. */
interface Kept { person: Person; body: THREE.BufferGeometry; face: THREE.BufferGeometry; cloth: THREE.Texture; faces: THREE.Texture; triangles: number; users: number }
const kept = new Map<string, Kept>();
/** How finely they are made: all of it, or for a headset, which draws everything twice. */
export type Detail = 'full' | 'light';
const FINE: Record<Detail, number> = { full: 1, light: 0.6 };
function take(id: CatId, detail: Detail): Kept {
  const key = `${id} ${detail}`;
  let k = kept.get(key);
  if (!k) {
    const person = FOLK[id](FINE[detail]);
    const face = person.body.features();
    person.body.sheet.settle(person.body.shape.uv);
    k = { person, body: person.body.shape.geometry(), face: face.geometry(), cloth: person.body.sheet.paint(), faces: faces(person.face), triangles: person.body.shape.triangles, users: 0 };
    kept.set(key, k);
  }
  k.users++;
  return k;
}
function giveBack(key: string): void {
  const k = kept.get(key);
  if (!k || --k.users) return;
  for (const o of [k.body, k.face, k.cloth, k.faces]) o.dispose();
  kept.delete(key);
}
/** How many shapes are in use, for tests. */
export const inkKept = (): number => kept.size;


export class InkCat implements VillagerModel {
  readonly object = new THREE.Group();
  readonly height: number;
  readonly bones: Record<string, THREE.Bone> = {};
  gaze: Gaze = 'ahead';
  mouth: Mouth = 'rest';
  private readonly joints: Record<string, V>;
  private readonly k: Kept;
  private readonly faceShape: THREE.BufferGeometry;
  private readonly plainUv: Float32Array;
  private readonly materials: InkMaterial[];
  private readonly skeleton: THREE.Skeleton;
  private readonly hand = { redrawn: { value: 0 } };
  private clock = Math.random() * 40;
  private held = -1;
  private step = 0;
  private stride = 0;
  private loud = 0;
  private talk = 0;
  private readonly beat = 3.2 + Math.random() * 1.6;
  private gone = false;

  constructor(private readonly id: CatId, private readonly detail: Detail = 'full') {
    this.height = catMember(id)!.height;
    const k = (this.k = take(id, detail));
    this.joints = k.person.body.joints;
    for (const name of BONES) {
      const bone = Object.assign(new THREE.Bone(), { name });
      const on = PARENT[name];
      const [a, b] = [this.joints[name], on ? this.joints[on] : [0, 0, 0]];
      bone.position.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      this.bones[name] = bone;
      (on ? this.bones[on] : this.object).add(bone);
    }
    this.object.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(BONES.map((n) => this.bones[n]));
    // The picture of the face is moved over it to change it, so each has places of their own.
    this.faceShape = k.face.clone();
    this.plainUv = Float32Array.from(k.face.attributes.uv.array);
    const body = new InkMaterial(k.cloth, 'body', this.hand);
    const line = new InkMaterial(k.cloth, 'line', this.hand);
    const face = new InkMaterial(k.faces, 'face', this.hand, 0.006);
    const veil = new InkMaterial(k.faces, 'veil', this.hand, 0.07);
    for (const m of [face, veil]) { m.transparent = true; m.depthWrite = false; }
    this.materials = [body, line, face, veil];
    const around = new THREE.Sphere(new THREE.Vector3(0, this.height / 2, 0), this.height * 0.85);
    ([[k.body, [body, line]], [this.faceShape, face], [this.faceShape, veil]] as const).forEach(([shape, m], i) => {
      const mesh = new THREE.SkinnedMesh(shape, m as THREE.Material);
      mesh.name = ['body', 'face', 'veil'][i];
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.boundingSphere = around;
      mesh.castShadow = i === 0;
      mesh.renderOrder = i;
      this.object.add(mesh);
    });
    this.live(0, { speed: 0, mouth: 0 });
  }

  /** How much of the painted sheet is used, in dots from its top. */
  get paper(): number { return this.k.person.body.sheet.used; }
  get triangles(): number { return this.k.triangles + (this.faceShape.index!.count / 3) * 2; }

  /** Shows these two drawings of the face. */
  show(gaze: Gaze, mouth: Mouth): void {
    if (this.gaze === gaze && this.mouth === mouth && this.held >= 0) return;
    this.gaze = gaze;
    this.mouth = mouth;
    const uv = this.faceShape.attributes.uv as THREE.BufferAttribute;
    const [e0, e1, m0, m1] = [placeOf('eyes', 0), placeOf('eyes', GAZES.indexOf(gaze)), placeOf('lips', 0), placeOf('lips', MOUTHS.indexOf(mouth))];
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = [this.plainUv[i * 2], this.plainUv[i * 2 + 1]];
      const [a, b] = u < m0.x - 0.001 ? [e0, e1] : [m0, m1];
      uv.setXY(i, u + b.x - a.x, v + b.y - a.y);
    }
    uv.needsUpdate = true;
  }

  live(dt: number, now: { speed: number; mouth: number }): void {
    this.clock += dt;
    const loud = clamp(now.mouth);
    this.loud = lerp(this.loud, loud, 1 - exp(-28 * dt));
    this.talk = lerp(this.talk, loud > 0.05 ? 1 : 0, 1 - exp(-(loud > 0.05 ? 6 : 1.8) * dt));
    this.stride = lerp(this.stride, min(1, now.speed / 1.4), 1 - exp(-9 * dt));
    // A full step for every so many blocks, so that the feet don't slide much.
    this.step += dt * now.speed * (2.9 / (this.height * 0.5)) * 0.95;
    const drawing = Math.floor(this.clock * DRAWINGS);
    if (drawing === this.held) return;
    this.held = drawing;
    this.draw(drawing);
  }

  private draw(drawing: number): void {
    const t = drawing / DRAWINGS;
    const calm = scenery.calm;
    const { manner } = this.k.person;
    const { bones } = this;
    const walk = this.stride;
    const still = 1 - walk;
    const say = this.talk * manner.lively * (calm ? 0.35 : 1);
    const p = t * manner.pace;
    const breath = calm ? 0 : sin(p * 1.9);
    for (const b of Object.values(bones)) b.rotation.set(0, 0, 0);

    // The lines are drawn anew on every fourth drawing.
    this.hand.redrawn.value = calm ? 0 : Math.floor(drawing / 4) % 7;

    // ---- the face
    const every = this.beat * (calm ? 1.7 : 1);
    const since = t % every;
    const twice = Math.floor(t / every) % 3 === 1;
    const in1 = Math.floor(since * DRAWINGS);
    const lid = in1 === 0 || in1 === 2 || (twice && (in1 === 4 || in1 === 6)) ? 'half' : in1 === 1 || (twice && in1 === 5) ? 'shut' : undefined;
    const look = sin(p * 0.37) + sin(p * 0.83 + 1);
    const gaze: Gaze = lid ?? (this.talk > 0.3 ? 'ahead' : look > 1.15 ? 'left' : look < -1.25 ? 'right' : 'ahead');
    const l = this.loud;
    const pick = Math.floor(t * 6) % 3;
    const mouth: Mouth = l < 0.07 ? 'rest' : l < 0.3 ? 'little' : l < 0.62 ? (pick === 0 ? 'round' : 'open') : pick === 1 ? 'open' : 'wide';
    this.show(gaze, mouth);

    // ---- legs and hips
    const a = this.step;
    const lean = manner.lean * still;
    const lf = this.joints;
    bones.hips.position.set(0.018 * lean, lf.hips[1] - 0.004 * lean + walk * (0.014 * abs(sin(a)) - 0.018) + breath * 0.001, 0);
    bones.hips.rotation.set(0, walk * sin(a) * 0.12, -0.05 * lean + walk * cos(a) * 0.03);
    for (const [s, side, ph] of [['L', -1, 0], ['R', 1, PI]] as const) {
      const sw = sin(a + ph);
      const lift = max(0, cos(a + ph));
      const thigh = bones[`thigh${s}`];
      const shin = bones[`shin${s}`];
      const foot = bones[`foot${s}`];
      // The leg without the weight rests a little in front, its knee loose.
      const loose = side < 0 ? lean : 0;
      const turn = manner.feet[side < 0 ? 0 : 1] * still;
      thigh.rotation.set(walk * (sw * 0.46 + lift * 0.28) + loose * 0.12, -side * turn, bones.hips.rotation.z * -1 + side * (0.012 * still + loose * 0.03));
      shin.rotation.x = -walk * (lift * 0.95 + 0.1) - loose * 0.2;
      foot.rotation.set(walk * (-sw * 0.3 + lift * 0.3) + loose * 0.09, 0, -side * 0.012 * still);
    }

    // ---- trunk, head
    const sway = calm ? 0 : sin(p * 0.6) * 0.012 * still;
    bones.spine.rotation.set(-0.03 * walk, -walk * sin(a) * 0.1, 0.055 * lean + sway);
    bones.chest.rotation.set(-0.012 * breath - 0.02 * walk, -walk * sin(a) * 0.12 + say * 0.04 * sin(p * 1.7), 0.03 * lean + sway);
    const nod = say * (0.06 * sin(p * 3.4) + 0.035 * sin(p * 5.3));
    bones.neck.rotation.set(0.02, 0, -0.02 * lean);
    bones.head.rotation.set(nod + 0.02 * breath * still, gaze === 'left' ? 0.12 : gaze === 'right' ? -0.12 : say * 0.1 * sin(p * 1.1), -0.035 * lean + say * 0.06 * sin(p * 1.45) + 0.015 * sin(p * 0.45));

    // ---- ears, hair, tail
    const flick = (off: number) => { const q = (t + off) % 4.7; return calm || q > 0.34 ? 0 : sin((q / 0.34) * PI * 2) * 0.34; };
    for (const [s, side, off] of [['L', -1, 0], ['R', 1, 2.1]] as const) bones[`ear${s}`].rotation.set(0.05 * sin(p * 0.8 + off) - 0.1 * say, 0, -side * (flick(off) + 0.05 * say * sin(p * 2.1 + off)));
    const loose = calm ? 0 : 1;
    for (const [i, n] of ['hair1', 'hair2', 'hair3'].entries()) bones[n].rotation.set(loose * (walk * 0.05 * sin(2 * a - i * 0.8)), 0, loose * (0.025 * sin(p * 1.1 - i * 0.7) + walk * 0.05 * sin(a - i * 0.8)) - 0.03 * lean);
    for (let i = 1; i <= 5; i++) bones[`tail${i}`].rotation.set(loose * 0.05 * sin(p * 0.9 - i * 0.55) + walk * 0.05, loose * (0.05 + 0.03 * i) * sin(p * 1.25 - i * 0.75) * (1 + 0.5 * say) + walk * 0.07 * sin(a - i * 0.6), 0);

    // ---- arms: the hands go to their places and the elbows follow
    this.object.updateMatrixWorld(true);
    for (const [i, side] of [[0, 1], [1, -1]] as [number, Side][]) {
      const { at, elbow, turn = 0 } = manner.rest[i];
      const swing = walk * sin(a + (side < 0 ? PI : 0));
      const hips = lf.hips[1];
      const free: V = [side * (lf.upperR[0] + 0.075), hips - 0.055 + abs(swing) * 0.03, -0.03 - swing * 0.19];
      const rest: V = [side * at[0] + 0.018 * lean, hips + at[1], at[2]];
      const k = walk;
      const to: V = [lerp(rest[0], free[0], k), lerp(rest[1], free[1], k), lerp(rest[2], free[2], k)];
      // Talking, a hand comes up now and then and turns over.
      const g = clamp(say * (0.55 + 0.75 * sin(p * 1.3 + i * 2.2))) * (i === 0 ? 1 : 0.5) * (1 - 0.7 * walk);
      const up: V = [side * (lf.upperR[0] + 0.07 + 0.03 * sin(p * 2.3)), lf.chest[1] + 0.02 + 0.035 * sin(p * 3.1 + i), -0.2 * (this.height / 1.7)];
      const goal: V = [lerp(to[0], up[0], g), lerp(to[1], up[1], g), lerp(to[2], up[2], g)];
      this.reach(side, goal, elbow, lerp(turn * (1 - k), -0.5, g), lerp(1, 0.55, g));
    }
  }

  /** Puts a hand somewhere, in the places of the whole body: two bones and the way the elbow looks. */
  reach(side: Side, goal: V, elbow: V, turn = 0, curl = 1): void {
    const s = side < 0 ? 'L' : 'R';
    const [upper, fore, hand] = [this.bones[`upper${s}`], this.bones[`fore${s}`], this.bones[`hand${s}`]];
    const chest = this.bones.chest;
    const inverse = this.object.matrixWorld.clone().invert();
    const from = new THREE.Vector3().setFromMatrixPosition(upper.matrixWorld).applyMatrix4(inverse);
    const to = new THREE.Vector3(...goal);
    const [l1, l2] = [fore.position.length(), hand.position.length()];
    const way = to.clone().sub(from);
    const d = clamp(way.length(), abs(l1 - l2) + 0.01, (l1 + l2) * 0.998);
    way.normalize();
    const pole = new THREE.Vector3(side * elbow[0], elbow[1], elbow[2]);
    pole.addScaledVector(way, -pole.dot(way)).normalize();
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const mid = from.clone().addScaledVector(way, c * l1).addScaledVector(pole, sqrt(1 - c * c) * l1);
    const wrist = from.clone().addScaledVector(way, d);
    // Each bone turns from the way it was cut to the way it must go; the bend of the elbow is kept in one plane.
    const cut = fore.position.clone().normalize();
    const turned = (a: THREE.Vector3, b: THREE.Vector3) => {
      // The front of the arm when it was cut is -z; at a bent elbow the front is the inside of the bend.
      const down = b.clone().sub(a).normalize();
      const inside = pole.clone().negate();
      const front = inside.addScaledVector(down, -inside.dot(down)).normalize();
      const hang = new THREE.Vector3(0, 0, -1);
      hang.addScaledVector(down, -hang.dot(down)).normalize();
      const bent = clamp((1 - d / (l1 + l2)) * 6);
      front.lerp(hang, 1 - bent).normalize();
      const m0 = new THREE.Matrix4().makeBasis(cut, new THREE.Vector3(0, 0, -1), new THREE.Vector3().crossVectors(cut, new THREE.Vector3(0, 0, -1)));
      const m1 = new THREE.Matrix4().makeBasis(down, front, new THREE.Vector3().crossVectors(down, front));
      return new THREE.Quaternion().setFromRotationMatrix(m1.multiply(m0.invert()));
    };
    const base = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().multiplyMatrices(inverse, chest.matrixWorld)).invert();
    const q1 = turned(from, mid);
    const q2 = turned(mid, wrist);
    upper.quaternion.copy(base.multiply(q1));
    fore.quaternion.copy(q1.clone().invert().multiply(q2));
    hand.quaternion.setFromAxisAngle(cut, turn * side);
    this.bones[`fingers${s}`].quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, -1), side * (curl - 1) * 0.9);
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.object.removeFromParent();
    this.faceShape.dispose();
    this.skeleton.dispose();
    for (const m of this.materials) m.dispose();
    giveBack(`${this.id} ${this.detail}`);
  }
}

export const makeInk = async (id: CatId, detail?: Detail): Promise<VillagerModel> => new InkCat(id, detail);
