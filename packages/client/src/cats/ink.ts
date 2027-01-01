/**
 * The cat people as an inked drawing come to life. The shapes are made in code (ink-folk.ts), their lines and folds are
 * drawn on them with a brush (ink-paint.ts, ink-face.ts), and ink-material.ts gives them one hard shadow. They move as
 * drawn films do: twelve drawings a second, each held until the next.
 */
import * as THREE from 'three';
import { catMember, type CatHold, type CatId, type CatPose } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel, VillagerNow } from '../villager-models';
import { BONES, PARENT, end, type Side } from './ink-body';
import { GAZES, MOUTHS, faces, placeOf, type Gaze, type Mouth } from './ink-face';
import { FOLK } from './ink-folk';
import type { Person } from './ink-tailor';
import { InkMaterial } from './ink-material';
import { ACROSS, BUSY, copy, drawn, mix, strideOf, type Build, type Stance } from './ink-pose';
import { clamp, lerp, smooth, type V } from './ink-shape';

const { sin, cos, abs, min, max, floor, PI, sqrt, exp } = Math;
const [UP, DOWN, AHEAD, ASIDE] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)];
/** A bone that goes `down`, its front to `front`. */
const basis = (down: THREE.Vector3, front: THREE.Vector3): THREE.Matrix4 => {
  const x = new THREE.Vector3().crossVectors(down, front).normalize();
  return new THREE.Matrix4().makeBasis(down, new THREE.Vector3().crossVectors(x, down), x);
};
/** How many drawings a second. */
const DRAWINGS = 12;

/** What those who look the same share. It goes when the last of them does. */
interface Kept { person: Person; body: THREE.BufferGeometry; face: THREE.BufferGeometry; cloth: THREE.Texture; faces: THREE.Texture; triangles: number; users: number }
const kept = new Map<string, Kept>();
/** How finely they are made: all of it, or for a headset, which draws everything twice. */
export type Detail = 'full' | 'light';
const FINE: Record<Detail, Record<CatId, number>> = { full: { 'cat-girl': 1, 'cat-woman': 0.88, 'cat-boy': 1, 'cat-man': 0.94 }, light: { 'cat-girl': 0.6, 'cat-woman': 0.49, 'cat-boy': 0.6, 'cat-man': 0.56 } };
function take(id: CatId, detail: Detail): Kept {
  const key = `${id} ${detail}`;
  let k = kept.get(key);
  if (!k) {
    const person = FOLK[id](FINE[detail][id]);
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
  private gait = 0;
  private walk = 0;
  private speed = 0;
  private pose: CatPose = 'stand';
  private holds?: CatHold;
  private began = 0;
  /** What was last drawn, and what the change to another pose began from. */
  private shown?: Stance;
  private before?: Stance;
  /** The last few drawings, newest first: loose things follow them. */
  private readonly trail: { head: THREE.Vector3; hips: THREE.Vector3; round: number; turnBy: number; pull: THREE.Vector3; sway: THREE.Vector3 }[] = [];
  private readonly build: Build;
  private readonly stride: number;
  private readonly tailEnd: THREE.Vector3;
  private loud = 0;
  private talk = 0;
  private readonly beat = 3.2 + Math.random() * 1.6;
  private gone = false;

  constructor(private readonly id: CatId, private readonly detail: Detail = 'full') {
    this.height = catMember(id)!.height;
    const k = (this.k = take(id, detail));
    this.joints = k.person.body.joints;
    this.build = { joints: this.joints, height: this.height, manner: k.person.manner, who: id };
    this.stride = strideOf(this.build);
    const way = k.person.body.f.tail;
    this.tailEnd = new THREE.Vector3(...way[way.length - 1]).sub(new THREE.Vector3(...way[4])).multiplyScalar(1.1);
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
    const around = new THREE.Sphere(new THREE.Vector3(0, this.height / 2, 0), this.height * 1.3);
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

  live(dt: number, now: VillagerNow): void {
    this.clock += dt;
    const loud = clamp(now.mouth);
    this.loud = lerp(this.loud, loud, 1 - exp(-28 * dt));
    this.talk = lerp(this.talk, loud > 0.05 ? 1 : 0, 1 - exp(-(loud > 0.05 ? 6 : 1.8) * dt));
    this.walk = lerp(this.walk, now.speed > 0.05 ? min(1, 0.4 + now.speed) : 0, 1 - exp(-12 * dt));
    this.speed = now.speed;
    // One step takes them as far as their legs do, so the feet stay where they stand.
    this.gait += (dt * now.speed) / this.stride;
    const holds = now.holds;
    const pose: CatPose = now.pose ?? 'stand';
    const changed = pose !== this.pose || holds !== this.holds;
    const drawing = floor(this.clock * DRAWINGS);
    if (drawing === this.held && !changed) return;
    const first = this.held < 0;
    if (changed || first) {
      // From wherever they are: a little the other way first, and then quickly over. Lying down and getting up take longer.
      this.before = first ? undefined : this.shown;
      this.began = drawing;
      this.pose = pose;
      this.holds = holds;
    }
    this.held = drawing;
    this.draw(drawing, now.since === undefined ? drawing - this.began : floor(now.since * DRAWINGS + 0.001));
  }

  private draw(drawing: number, n: number): void {
    const t = drawing / DRAWINGS;
    const calm = scenery.calm;
    const { manner } = this.build;
    const { bones, pose } = this;
    const busy = BUSY.includes(pose);
    const say = this.talk * manner.lively * (calm ? 0.35 : 1) * (busy ? 0.3 : 1);
    const p = t * manner.pace;
    // The lines are drawn anew on every fourth drawing.
    this.hand.redrawn.value = calm ? 0 : floor(drawing / 4) % 7;

    let s = drawn(pose, this.build, { n, t, gait: this.gait, walk: this.walk, speed: this.speed, holds: this.holds, calm });
    const ago = drawing - this.began;
    if (this.before) {
      const far = abs(this.before.hips[1] - s.hips[1]) > 0.14 * this.height || abs(this.before.turn[2] - s.turn[2]) > 0.8;
      const way = pose === 'pounce' || pose === 'reach' ? [0.55] : far ? [-0.06, 0.16, 0.5, 0.84, 1.05] : [-0.06, 0.45, 1.07];
      if (ago < way.length && !calm) s = mix(this.before, s, way[ago]);
      else this.before = undefined;
    }

    // ---- the face
    const every = this.beat * (calm ? 1.7 : 1);
    const since = t % every;
    const twice = floor(t / every) % 3 === 1;
    const in1 = floor(since * DRAWINGS);
    const lid = in1 === 0 || in1 === 2 || (twice && (in1 === 4 || in1 === 6)) ? 'half' : in1 === 1 || (twice && in1 === 5) ? 'shut' : undefined;
    const look = sin(p * 0.37) + sin(p * 0.83 + 1);
    const gaze: Gaze = s.gaze ?? lid ?? (this.talk > 0.3 || busy ? 'ahead' : look > 1.15 ? 'left' : look < -1.25 ? 'right' : 'ahead');
    const l = this.loud;
    const pick = floor(t * 6) % 3;
    const mouth: Mouth = l < 0.07 ? s.mouth ?? 'rest' : l < 0.3 ? 'little' : l < 0.62 ? (pick === 0 ? 'round' : 'open') : pick === 1 ? 'open' : 'wide';
    this.show(gaze, mouth);

    // ---- breath, looking about, and what talking does to them
    s = copy(s);
    const quiet = 1 - 0.7 * this.walk;
    if (!calm && pose !== 'nap') s.chest[0] += 0.012 * sin(p * 1.9) * quiet;
    s.head[0] += say * (0.06 * sin(p * 3.4) + 0.035 * sin(p * 5.3));
    if (!busy) s.head[1] += gaze === 'left' ? 0.12 : gaze === 'right' ? -0.12 : say * 0.1 * sin(p * 1.1);
    s.head[2] += say * 0.06 * sin(p * 1.45);
    s.chest[1] += say * 0.04 * sin(p * 1.7);
    if (!busy && this.holds !== 'basket' && pose !== 'carry') ([1, -1] as const).forEach((side, i) => {
      // A hand that holds nothing comes up now and then, and turns over.
      if (side > 0 && this.holds) return;
      const g = clamp(say * (0.55 + 0.75 * sin(p * 1.3 + i * 2.2))) * (i ? 0.5 : 1) * (1 - 0.7 * this.walk);
      if (g < 0.02) return;
      const u = this.height / 1.7;
      const arm = s.arms[side < 0 ? 0 : 1];
      const up: V = [side * (this.joints.upperR[0] + 0.07 + 0.03 * sin(p * 2.3)) + s.hips[0], s.hips[1] - this.joints.hips[1] + this.joints.chest[1] + (0.02 + 0.035 * sin(p * 3.1 + i)) * u, s.hips[2] - 0.22 * u];
      arm.at = [0, 1, 2].map((k) => lerp(arm.at[k], up[k], g)) as V;
      arm.turn = lerp(arm.turn, 0.6, g); arm.curl = lerp(arm.curl, 0.55, g);
    });
    this.shown = copy(s);

    // ---- the trunk, then the limbs
    const round = new THREE.Quaternion().setFromAxisAngle(UP, s.round);
    const at = (v: V) => new THREE.Vector3(...v).applyQuaternion(round);
    bones.hips.position.copy(at(s.hips));
    bones.hips.quaternion.setFromEuler(new THREE.Euler(...s.turn)).premultiply(round);
    for (const name of ['spine', 'chest', 'neck', 'head'] as const) bones[name].rotation.set(...s[name]);
    const spot: Record<string, THREE.Matrix4> = {};
    const place = (name: string): THREE.Matrix4 => (spot[name] ??= (PARENT[name] ? place(PARENT[name]).clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().compose(bones[name].position, bones[name].quaternion, bones[name].scale)));
    const where = (name: string) => new THREE.Vector3().setFromMatrixPosition(place(name));
    const turned = (name: string) => new THREE.Quaternion().setFromRotationMatrix(place(name));
    ([-1, 1] as const).forEach((side, i) => {
      const e = end(side);
      const arm = s.arms[i];
      this.bend([`upper${e}`, `fore${e}`, `hand${e}`], where(`upper${e}`), turned('chest'), at(arm.at), at(arm.pole), false);
      const cut = bones[`fore${e}`].position.clone().normalize();
      bones[`hand${e}`].quaternion.setFromAxisAngle(cut, arm.turn * side);
      bones[`fingers${e}`].quaternion.setFromAxisAngle(AHEAD, side * (arm.curl - 1) * 0.9);
      const leg = s.legs[i];
      const shin = this.bend([`thigh${e}`, `shin${e}`, `foot${e}`], where(`thigh${e}`), turned('hips'), at(leg.at), at(leg.pole), true);
      const pitch = new THREE.Quaternion().setFromAxisAngle(ASIDE, leg.pitch);
      const sole = round.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, leg.yaw)).multiply(pitch);
      bones[`foot${e}`].quaternion.copy(shin.clone().multiply(pitch).slerp(sole, leg.flat)).premultiply(shin.clone().invert());
    });

    // ---- what follows: it arrives a drawing late, and swings on
    const head = where('head');
    const hips = where('hips');
    const last = this.trail[0];
    const jump = !last || head.distanceTo(last.head) > 0.5 * this.height;
    const turnBy = last ? Math.atan2(sin(s.round - last.round), cos(s.round - last.round)) : 0;
    const pull = jump ? new THREE.Vector3() : last.head.clone().sub(head).multiplyScalar(5).add(new THREE.Vector3(0, 0, this.speed * 0.13));
    const sway = jump ? new THREE.Vector3() : last.hips.clone().sub(hips).multiplyScalar(5);
    const old = jump ? undefined : last;
    // A spring: what it was, pulled to where it should be.
    const swing = (was: THREE.Vector3 | undefined, to: THREE.Vector3) => (was ? was.clone().multiplyScalar(0.45).add(to.clone().multiplyScalar(0.75)) : to.clone()).clampLength(0, 0.9);
    this.trail.unshift({ head, hips, round: s.round, turnBy, pull: swing(old?.pull, pull), sway: swing(old?.sway, sway) });
    this.trail.length = min(this.trail.length, 7);
    const loose = calm ? 0 : 1;
    const ago1 = (i: number) => this.trail[min(i, this.trail.length - 1)];
    const hangs = (name: string, late: number, slack: number, drift: number) => {
      const { pull: q, turnBy: w } = ago1(late);
      const on = turned(PARENT[name]);
      const from = where('head');
      const out = where(name).sub(from).setY(0);
      const down = new THREE.Vector3(0, -1, 0).addScaledVector(q, loose).addScaledVector(out.normalize(), loose * abs(w) * 1.5).add(new THREE.Vector3(loose * drift * sin(p * 1.1 - late), 0, loose * drift * 0.6 * sin(p * 0.9 - late + 1)));
      const to = down.normalize().applyQuaternion(on.invert());
      const turn = new THREE.Quaternion().setFromUnitVectors(DOWN, to);
      const angle = 2 * Math.acos(min(1, abs(turn.w)));
      bones[name].quaternion.identity().slerp(turn, slack * min(1, 0.95 / max(0.001, angle)));
    };
    hangs('hair1', 0, s.slack, 0.03); hangs('hair2', 1, s.slack, 0.05); hangs('hair3', 2, s.slack, 0.08);
    hangs('lockL', 1, s.slack * 0.5, 0.03); hangs('lockR', 1, s.slack * 0.5, 0.03);

    // A skirt goes with the thighs, hangs from the knees, and spreads when they whirl round.
    const wide = 1 + loose * min(0.3, abs(ago1(1).turnBy) * 0.45);
    for (const e of ['L', 'R']) {
      const thigh = bones[`thigh${e}`];
      const skirt = bones[`skirt${e}`];
      const hem = bones[`hem${e}`];
      const way = new THREE.Vector3(0, -1, 0).applyQuaternion(thigh.quaternion);
      const raised = Math.atan2(-way.z, -way.y);
      skirt.quaternion.copy(thigh.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(UP, -loose * ago1(1).turnBy * 0.35));
      // Sat down, the cloth is drawn along to the knees.
      const along = 0.055 * this.height * smooth(0.5, 1.4, raised);
      skirt.position.copy(thigh.position).addScaledVector(way, along);
      const flat = smooth(0.45, 1.3, raised);
      skirt.scale.set(wide * (1 - 0.28 * flat), 1, wide * (1 - 0.54 * flat));
      const knee = new THREE.Vector3(0, -1, 0).applyQuaternion(bones[`shin${e}`].quaternion);
      const bent = Math.atan2(-knee.z, -knee.y);
      const { sway: q } = ago1(1);
      const drop = clamp(-raised * 1.2, min(0, bent) * 1.1, 0.15);
      // It bends where the knee is, wherever the cloth has been drawn to.
      const [h, k] = [this.joints[`hem${e}`], this.joints[`skirt${e}`]];
      hem.position.set(h[0] - k[0], h[1] - k[1] + along * (1 - cos(drop)), h[2] - k[2] - along * sin(drop));
      hem.rotation.set(drop + loose * clamp(-q.z * 0.5 + q.y * 0.4, -0.25, 0.25), 0, loose * clamp(q.x * 0.5, -0.25, 0.25));
    }

    // ---- ears and tail
    const flick = (off: number) => { const q = (t + off) % 4.7; return calm || q > 0.34 ? 0 : sin((q / 0.34) * PI * 2) * 0.34; };
    ([-1, 1] as const).forEach((side, i) => bones[`ear${end(side)}`].rotation.set(0.05 * sin(p * 0.8 + i * 2.1) - 0.1 * say + s.ears[i] * 0.9 + loose * clamp(ago1(1).pull.y * 0.5, -0.3, 0.3), 0, -side * (flick(i * 2.1) + 0.05 * say * sin(p * 2.1 + i * 2.1) + s.ears[i] * 0.45)));
    const [dip, aside, lively] = s.tail;
    for (let i = 1; i <= 5; i++) {
      const name = `tail${i}`;
      const { sway: q, turnBy: w } = ago1(i - 1);
      const g = this.gait * 2 * PI - i * 0.6;
      bones[name].rotation.set(dip + loose * lively * (0.05 * sin(p * 0.9 - i * 0.55) + 0.05 * this.walk * sin(2 * g)) + loose * clamp(q.y * 0.5, -0.3, 0.3), aside + loose * lively * ((0.05 + 0.03 * i) * sin(p * 1.25 - i * 0.75) * (1 + 0.5 * say) + this.walk * 0.1 * sin(g)) - loose * clamp(w * 0.5, -0.4, 0.4) + loose * clamp(q.x * 0.4, -0.3, 0.3), 0);
      delete spot[name];
      // It never goes through the ground, nor through what they sit on.
      const tip = i < 5 ? bones[`tail${i + 1}`].position : this.tailEnd;
      const from = where(name);
      const way = tip.clone().applyQuaternion(turned(name));
      const to = from.clone().add(way);
      const floorAt = (pose === 'sit' && to.z < 0.46 ? 0.5 : 0) + 0.035 * this.height;
      if (to.y < floorAt) {
        const long = way.length();
        const y = clamp(floorAt - from.y, -long * 0.98, long * 0.98);
        const flat = Math.hypot(way.x, way.z) || 1e-4;
        const k = sqrt(long * long - y * y) / flat;
        const on = turned(PARENT[name]).invert();
        const lifted = new THREE.Vector3(way.x * k, y, way.z * k).normalize().applyQuaternion(on);
        const now1 = way.clone().normalize().applyQuaternion(on);
        bones[name].quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(now1, lifted));
        delete spot[name];
      }
    }
    this.carry(where, turned, s);
  }

  /** Puts what they hold where their hands or lips are, and hides the rest. */
  private carry(where: (bone: string) => THREE.Vector3, turned: (bone: string) => THREE.Quaternion, s: Stance): void {
    const { bones, holds, pose } = this;
    const u = this.height / 1.7;
    const size = clamp(u, 0.78, 1.05);
    const grip = (side: Side) => { const e = end(side); return bones[`fore${e}`].position.clone().normalize().multiplyScalar(0.085 * u).applyQuaternion(turned(`hand${e}`)).add(where(`hand${e}`)); };
    const show = (name: string, at: THREE.Vector3, up: THREE.Vector3, scale = size) => { const b = bones[name]; b.position.copy(at); b.quaternion.setFromUnitVectors(UP, up.normalize()); b.scale.setScalar(scale); };
    for (const name of ['basket', 'rod', 'flute', 'broom']) { bones[name].position.copy(where('hips')); bones[name].scale.setScalar(1e-4); }
    const whirl = new THREE.Quaternion().setFromAxisAngle(UP, s.round);
    if (holds === 'basket') {
      const [l, r] = [grip(-1), grip(1)];
      show('basket', l.add(r).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.01, -0.02 * u).applyQuaternion(whirl)), new THREE.Vector3(0, 1, 0), 1);
      bones.basket.quaternion.premultiply(whirl).multiply(new THREE.Quaternion().setFromAxisAngle(UP, 0.25));
    } else if (holds === 'fish') {
      const pulled = s.spine[0] > -0.05 && pose === 'fish' ? 0.5 : 0;
      show('rod', grip(1), pose === 'fish' ? new THREE.Vector3(-0.08, 0.62 + pulled, -1) : new THREE.Vector3(0.05, 1, -0.1));
      // The line hangs straight down from its tip.
      bones.line.quaternion.copy(bones.rod.quaternion).invert();
    } else if (holds === 'flute') {
      if (pose === 'flute') {
        const on = turned('head');
        const H = this.height * 0.14;
        const across = ACROSS[this.id];
        const lips = new THREE.Vector3(0, -0.005, (across ? -0.4 : -0.42) * H).applyQuaternion(on).add(where('head'));
        const dir = (across ? new THREE.Vector3(1, -0.1, 0.16) : new THREE.Vector3(0, -0.86, -0.56)).applyQuaternion(on).normalize();
        show('flute', across ? lips.addScaledVector(dir, -0.055) : lips, dir);
      } else show('flute', grip(1).add(new THREE.Vector3(0, 0.1, 0.08)), new THREE.Vector3(0.05, -0.55, -0.6));
    } else if (holds === 'broom') {
      const [low, high] = [grip(-1), grip(1)];
      const long = 0.26 * size;
      if (pose === 'sweep') {
        const dir = high.clone().sub(low).normalize();
        const down = min(0.72 * size, (low.y - 0.01 - long * dir.y) / max(0.2, dir.y));
        show('broom', low.addScaledVector(dir, -down), dir);
      } else show('broom', new THREE.Vector3(high.x, long + 0.02 + 0.05 * this.walk, high.z), new THREE.Vector3(0.02, 1, -0.04));
    }
  }

  /** Bends two bones so that the end of the second is at a place, and the joint between them looks along `pole`. Gives the turn of the second. */
  private bend([upper, fore, tip]: [string, string, string], from: THREE.Vector3, on: THREE.Quaternion, to: THREE.Vector3, pole: THREE.Vector3, leg: boolean): THREE.Quaternion {
    const { bones } = this;
    const [l1, l2] = [bones[fore].position.length(), bones[tip].position.length()];
    const way = to.clone().sub(from);
    const d = clamp(way.length(), abs(l1 - l2) + 0.01, (l1 + l2) * 0.998);
    way.normalize();
    const out = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const mid = from.clone().addScaledVector(way, c * l1).addScaledVector(out, sqrt(1 - c * c) * l1);
    const last = from.clone().addScaledVector(way, d);
    // Each bone turns from the way it was made to the way it must go. The front of a leg is where the knee looks; that of a
    // bent arm is the inside of the bend, and that of a straight one is ahead.
    const cut = bones[fore].position.clone().normalize();
    const made = basis(cut, AHEAD.clone()).invert();
    const turned = (a: THREE.Vector3, b: THREE.Vector3) => {
      const down = b.clone().sub(a).normalize();
      const front = out.clone().multiplyScalar(leg ? 1 : -1);
      front.addScaledVector(down, -front.dot(down)).normalize();
      if (!leg) {
        const hang = AHEAD.clone().addScaledVector(down, -AHEAD.dot(down));
        if (hang.lengthSq() > 0.02) front.lerp(hang.normalize(), 1 - clamp((1 - d / (l1 + l2)) * 6)).normalize();
      }
      return new THREE.Quaternion().setFromRotationMatrix(basis(down, front).multiply(made));
    };
    const [q1, q2] = [turned(from, mid), turned(mid, last)];
    bones[upper].quaternion.copy(on.clone().invert().multiply(q1));
    bones[fore].quaternion.copy(q1.clone().invert().multiply(q2));
    return q2;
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
