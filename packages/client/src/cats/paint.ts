/**
 * The cat people as watercolour pictures that move: soft washes and thin coloured pencil on a solid figure. They change
 * from one drawing to the next about twelve times a second, as drawn films do. Who they are: paint-folk.ts; what they do:
 * paint-moves.ts, with the joints in paint-rig.ts; what they hold: paint-props.ts; how they are built: paint-body.ts,
 * paint-shape.ts; how they are painted: paint-brushwork.ts, paint-material.ts.
 *
 * `makePaintLight` makes them for a headset: fewer than half the corners, half the picture, and nothing that differs
 * between the two eyes.
 */
import * as THREE from 'three';
import { CAT_POSES, catMember, type CatId, type CatPose } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel, VillagerNow } from '../villager-models';
import { HEMS, JOINTS, OUT, TAIL, hemWay } from './paint-body';
import { features } from './paint-brushwork';
import { FOLK, drawn, type Manner } from './paint-folk';
import { Paint, paper, type FaceNow } from './paint-material';
import { MOVES, nothing, sizeOf, type Moment, type Prop, type Shown } from './paint-moves';
import { giveBackProps, takeProps } from './paint-props';
import { Rig, turned } from './paint-rig';
import { clamp, lerp, smooth, sub, unit, type V } from './paint-shape';

const { sin, cos, abs, max, min, floor } = Math;
/** Drawings a second. */
const DRAWINGS = 12;
/** How much of the corners a light one has each way. */
const LESS = 0.6;

/** What a figure is made of. Everybody of one kind shares it, and the last to leave lets go of it. */
interface Kept { shapes: [THREE.BufferGeometry, THREE.BufferGeometry]; page: THREE.Texture; features: THREE.Texture; pivots: Record<string, V>; users: number }
const kept = new Map<string, Kept>();
function take(id: CatId, light: boolean): Kept {
  const key = `${id}${light ? ' light' : ''}`;
  let one = kept.get(key);
  if (!one) {
    const { figure, page } = drawn(id, light ? LESS : 1);
    kept.set(key, (one = { shapes: figure.s.geometry(), page: page.finish(light ? 0.5 : 1), features: features(FOLK[id].features), pivots: figure.pivots, users: 0 }));
  }
  one.users++;
  return one;
}
function giveBack(id: CatId, light: boolean): void {
  const key = `${id}${light ? ' light' : ''}`;
  const one = kept.get(key);
  if (!one || --one.users) return;
  for (const g of one.shapes) g.dispose();
  one.page.dispose();
  one.features.dispose();
  kept.delete(key);
}
/** How many kinds are in use, for tests. */
export const paintKept = (): number => kept.size;

const DOWN = new THREE.Vector3(0, -1, 0);
const ROUND = Array.from({ length: HEMS }, (_, i) => { const way = new THREE.Vector3(...hemWay(i)); return { way, axis: new THREE.Vector3().crossVectors(DOWN, way).normalize() }; });
const q1 = new THREE.Quaternion();
/** Something that comes and goes without a pattern, from -1 to 1. */
const gone = (t: number, from: number) => sin(t * 0.71 + from) * 0.5 + sin(t * 1.13 + from * 2.3) * 0.3 + sin(t * 0.37 + from * 4.1) * 0.2;

/** Something loose: it stays behind when what holds it moves, and swings past when that stops. */
class Loose {
  x = 0;
  private v = 0;
  constructor(private readonly stiff: number, private readonly slow: number) {}
  pull(by: number, dt: number): number {
    for (let i = 0; i < 3; i++) { const d = dt / 3; this.v += (by - this.x * this.stiff - this.v * this.slow) * d; this.x += this.v * d; }
    return (this.x = clamp(this.x, -1.2, 1.2));
  }
}
/** How long the change from one move to the next takes. */
const CHANGE: Partial<Record<CatPose, number>> = { pounce: 0.1, reach: 0.16, nap: 0.6, dance: 0.2 };
const PROPS: readonly Prop[] = ['basket', 'fish', 'flute', 'broom', 'rod', 'line'];

export class PaintCat implements VillagerModel {
  readonly object: THREE.Group;
  readonly height: number;
  readonly face: FaceNow;
  /** What may be in their hands. */
  readonly held: Record<Prop, THREE.Group>;
  private readonly rig: Rig;
  private readonly meshes: THREE.SkinnedMesh[];
  private readonly made: Paint[];
  private readonly kept: Kept;
  private readonly manner: Manner;
  private clock = Math.random() * 60;
  private wait = 0;
  private step = 0;
  private going = 0;
  private loud = 0;
  private talking = 0;
  private blinkAt: number;
  private lidded = 9;
  private glanceAt = 0;
  private glance = [0, 0];
  private gaze = [0, 0];
  private turned = [0, 0];
  private readonly twitch = [9, 9];
  private pose: CatPose = 'stand';
  private since = 0;
  private holds?: VillagerNow['holds'];
  /** How they were in the last drawing of the move before this one. */
  private before?: { at: number; turns: THREE.Quaternion[]; hips: THREE.Vector3; held: Partial<Record<Prop, [THREE.Vector3, THREE.Quaternion]>> };
  private changing = 9;
  private lastHips?: { p: V; yaw: number; pitch: number; head: V };
  private readonly loose = { nod: new Loose(95, 9), shake: new Loose(95, 9), rise: new Loose(70, 7), swing: new Loose(60, 6), drift: new Loose(60, 6), fly: new Loose(26, 6) };
  private done = false;

  constructor(private readonly id: CatId, private readonly light = false) {
    this.height = catMember(id)!.height;
    const { manner, build, eyes, sizes, iris } = FOLK[id];
    this.manner = manner;
    this.kept = take(id, light);
    const { shapes, page, features: own, pivots } = this.kept;
    this.rig = new Rig(build, pivots);
    this.object = this.rig.root;
    this.object.name = `paint-${id}`;
    this.object.updateMatrixWorld(true);
    this.face = {
      page: { value: page }, features: { value: own }, paper: { value: paper.take() }, drawn: { value: new THREE.Vector3(0, 0, 0) },
      gaze: { value: new THREE.Vector4(0, 0, iris ? sizes[0] / iris : 1, iris ? sizes[1] / iris : 1) }, ground: { value: new THREE.Vector3() },
      head: { value: new THREE.Vector4(0, build.chin, 0, build.head) }, places: { value: new THREE.Vector4(...eyes) }, sizes: { value: new THREE.Vector4(...sizes) },
    };
    const props = takeProps(light);
    const inHand: FaceNow = { ...this.face, page: { value: props.page }, ground: { value: new THREE.Vector3() } };
    this.made = [new Paint(this.face, false, light), new Paint(this.face, true, light), new Paint(inHand, false, light), new Paint(inHand, true, light)];
    const skeleton = new THREE.Skeleton(JOINTS.map((n) => this.rig.bones[n]));
    this.meshes = [0, 1].map((i) => {
      const mesh = new THREE.SkinnedMesh(shapes[i], this.made[i]);
      mesh.bind(skeleton, new THREE.Matrix4());
      // Nobody is further from their middle than this, however they move.
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.height / 2, 0), this.height * 1.15);
      mesh.castShadow = !i;
      mesh.receiveShadow = true;
      this.object.add(mesh);
      return mesh;
    });
    this.held = Object.fromEntries(PROPS.map((name) => {
      const group = Object.assign(new THREE.Group(), { name: `held-${name}`, visible: false });
      // A light one's things have no pencil line, which saves a third of what is drawn.
      for (const i of light ? [0] : [0, 1]) {
        const mesh = new THREE.Mesh(props.shapes[name][i], this.made[2 + i]);
        mesh.castShadow = !i;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      this.object.add(group);
      return [name, group];
    })) as unknown as Record<Prop, THREE.Group>;
    this.blinkAt = this.clock + 1 + Math.random() * 3;
    this.draw(0, 0);
  }

  live(dt: number, now: VillagerNow): void {
    dt = min(dt, 0.25);
    this.clock += dt;
    this.wait += dt;
    const pose = now.pose && Object.hasOwn(CAT_POSES, now.pose) ? now.pose : 'stand';
    const both = (p: CatPose) => (p === 'walk' ? 'stand' : p);
    if (both(pose) !== both(this.pose)) this.change(CHANGE[pose] ?? 0.32);
    else if (now.holds !== this.holds) this.change(0.2);
    this.since = now.since ?? (pose === this.pose ? this.since + dt : 0);
    this.pose = pose;
    this.holds = now.holds;
    const loud = pose === 'nap' ? 0 : clamp(now.mouth);
    // The loudest moment since the last drawing is the one that is drawn.
    this.loud = max(this.loud, loud);
    if (this.wait < 1 / DRAWINGS) return;
    const passed = this.wait;
    this.wait %= 1 / DRAWINGS;
    this.draw(passed - this.wait, now.speed);
    this.loud = loud;
  }

  private change(over: number): void {
    const { bones } = this.rig;
    this.before = {
      at: over, turns: JOINTS.map((n) => bones[n].quaternion.clone()), hips: bones.hips.position.clone(),
      held: Object.fromEntries(PROPS.filter((n) => this.held[n].visible).map((n) => [n, [this.held[n].position.clone(), this.held[n].quaternion.clone()]])),
    };
    this.changing = 0;
  }

  /** The next drawing, `dt` after the last. */
  private draw(dt: number, speed: number): void {
    const { manner: m, rig, pose } = this;
    const { bones, b } = rig;
    const calm = scenery.calm ? 0.35 : 1;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-rate * dt));
    const t = this.clock * m.pace;
    const lively = m.lively * calm;
    this.going = ease(this.going, min(1, speed / (pose === 'stalk' ? 0.4 : 0.9)), 9);
    const go = this.going;
    const leg = b.hip[1];
    const pace = (4.6 + min(speed, 5) * 1.55) * (1.25 / (0.45 + leg));
    this.step += dt * pace * min(1, go * 4);
    const wide = go * min(0.55, 0.16 + ((speed / pace) * 0.95) / leg) * m.stride;
    const [s, c] = [sin(this.step), cos(this.step)];
    this.talking = ease(this.talking, this.loud > 0.04 ? 1 : 0, this.loud > 0.04 ? 7 : 2);
    const say = this.talking * lively;

    bones.chest.scale.set(1, 1, 1);
    const shown = nothing();
    const moment: Moment = { pose, since: this.since, t, say: this.talking * min(1, lively + 0.2), go, step: [s, c], wide, holds: this.holds, calm };
    if ((pose === 'stand' || pose === 'walk') && !this.holds) this.ease(t, go, wide, s, c, say, lively, calm);
    else MOVES[this.id][pose](rig, moment, shown);

    // From the last drawing of the move before.
    this.changing += dt;
    const k = this.before ? smooth(0, this.before.at, this.changing) : 1;
    if (this.before && k < 1) {
      const { turns, hips } = this.before;
      JOINTS.forEach((n, i) => bones[n].quaternion.slerp(q1.copy(turns[i]), 1 - k));
      bones.hips.position.lerp(hips, 1 - k);
    } else this.before = undefined;
    this.put(shown, k);

    this.look(dt, t, go, say, lively, shown);
    const { nod, shake, rise, swing, drift, fly } = this.follow(dt);
    // Hair and ears come after the head.
    const hang = pose === 'nap' ? 0.25 : 1;
    rig.turn('hairF', -nod * 0.35 * hang, shake * 0.3, 0);
    rig.turn('hairB', clamp(nod * 0.6 + rise * 0.3, -0.12, 0.6) * hang, shake * 0.35, 0);
    rig.turn('hairL', nod * 0.35 * hang, shake * 0.3, -max(0, -shake * 0.4 + rise * 0.35 + fly * 0.5));
    rig.turn('hairR', nod * 0.35 * hang, shake * 0.3, max(0, shake * 0.4 + rise * 0.35 + fly * 0.5));
    const wave = 0.025 * sin(t * 0.9) * calm;
    for (const [n, j] of [['braidL', -1], ['braidR', 1]] as const) rig.turn(n, nod * 0.8 + 0.04 * s * go, 0, j * (rise * 0.7 + fly * 1.1) + shake * 0.5 + wave);
    rig.turn('plait', -0.02 + nod * 0.25 - abs(rise) * 0.2 - fly * 0.5, 0, wave + c * 0.05 * go + swing * 0.5);
    rig.turn('hat', 0.03 * abs(s) * go + max(0, rise) * 0.25, 0, 0.02 * s * go);
    for (const n of ['earL', 'earR']) rig.more(n, -rise * 0.25 + nod * 0.15);

    this.tail(shown, t, go, s, lively, rise, swing, calm);
    this.cloth(shown, t, s, go, say, { swing, drift, fly, rise });
    this.show(dt, t, calm, say, shown);
  }

  /** Standing at ease, or walking with empty hands. */
  private ease(t: number, go: number, wide: number, s: number, c: number, say: number, lively: number, calm: number): void {
    const { manner: m, rig } = this;
    const leg = rig.b.hip[1];
    const still = 1 - go;
    const breath = sin(this.clock * 1.9 * (0.7 + m.pace * 0.3)) * calm;
    // The weight on one leg, and now and then on the other.
    const lean = m.weight * still * (0.75 + 0.25 * sin(t * 0.21));
    const tilt = lean * 0.085;
    rig.bones.hips.position.set(lean * 0.03 + c * 0.01 * go, leg - abs(lean) * 0.004 + (abs(c) - 0.6) * wide * 0.06, 0);
    rig.turn('hips', 0, s * wide * 0.16 - lean * 0.06, -tilt - c * 0.02 * go);
    for (const [side, k] of [['L', -1], ['R', 1]] as const) {
      const swing = s * k;
      const coming = max(0, c * k);
      const loose = max(0, -lean * k);
      const thigh = swing * wide + coming * wide * 0.4 + loose * 0.17;
      const knee = coming * wide * 1.5 + wide * 0.1 + loose * 0.3;
      rig.turn(`thigh${side}`, thigh, -k * loose * 0.25, tilt + k * 0.02 + k * loose * 0.05);
      rig.turn(`shin${side}`, -knee);
      rig.turn(`foot${side}`, -thigh * 0.75 + knee * 0.75, 0, -tilt * 0.6);
      const [ahead, out, elbow, across] = m.arms[k < 0 ? 0 : 1];
      // While they talk, one hand and then the other comes up to help.
      const help = say * smooth(0.15, 0.95, sin(t * 1.2 + k * 1.3)) * still;
      const beat = help * sin(t * 5.1) * 0.09;
      rig.turn(`arm${side}`, lerp(ahead, 0.06, go) - swing * wide * 0.85 + help * 0.3 + gone(t * 0.5, k * 3) * 0.03 * lively * still, 0, k * (lerp(out, 0.17, go) + help * 0.1 - OUT + breath * 0.008) + tilt * 0.6);
      rig.turn(`fore${side}`, lerp(elbow, 0.3 + max(0, -swing) * 0.3, go) + help * 1.15 + beat, 0, -k * (across * still + help * 0.15));
      rig.turn(`hand${side}`, help * 0.25 + gone(t * 0.7, k * 9) * 0.05, help * k * -0.5, k * help * 0.25);
      // A hand that is raised while they stand, holds on to what is there: a strap, or a lantern.
      rig.fist(side, (elbow > 1 ? 0.5 * still : 0.1) * (1 - help));
    }
    rig.turn('waist', -0.035 * go - breath * 0.005, -s * wide * 0.13 + lean * 0.04, tilt * 1.25 + c * 0.018 * go);
    rig.turn('chest', breath * 0.01 + 0.01, -s * wide * 0.12 + lean * 0.05 + gone(t * 0.35, 8) * 0.025 * lively * still, tilt * 0.45);
    rig.bones.chest.scale.set(1 + breath * 0.004, 1, 1 + breath * 0.009);
    rig.turn('neck', 0, m.head[0] * still * 0.4, -tilt * 0.4);
    rig.turn('head', breath * 0.005, m.head[0] * still * 0.6, m.head[1] * still);
  }

  /** Puts what is held where the hands are. */
  private put(shown: Shown, k: number): void {
    const size = sizeOf(this.rig);
    for (const name of PROPS) {
      const group = this.held[name];
      const at = shown.props[name];
      group.visible = !!at;
      if (!at) continue;
      group.position.set(...at.p);
      group.quaternion.copy(at.q);
      if (name === 'line') group.scale.set(1, max(0.05, at.long ?? 1), 1); else group.scale.setScalar(size);
      const was = this.before?.held[name];
      if (was && k < 1) { group.position.lerp(was[0], 1 - k); group.quaternion.slerp(was[1], 1 - k); }
    }
  }

  /** Looking about, and the ears. */
  private look(dt: number, t: number, go: number, say: number, lively: number, shown: Shown): void {
    const { rig, manner: m } = this;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-rate * dt));
    if (this.clock > this.glanceAt) {
      this.glanceAt = this.clock + (2.6 / m.pace) * (0.5 + Math.random() * 1.2);
      this.glance = Math.random() < 0.42 ? [(Math.random() - 0.5) * 0.7 * lively, (Math.random() - 0.55) * 0.2 * lively] : [0, 0];
    }
    // The eyes first, then the head part of the way.
    for (const i of [0, 1]) {
      this.gaze[i] = ease(this.gaze[i], this.glance[i] * shown.about, 25);
      this.turned[i] = ease(this.turned[i], this.glance[i] * 0.7 * shown.about, 4);
    }
    if (this.pose !== 'nap') {
      const nod = sin(t * 5.2) * 0.5 + sin(t * 3.3 + 1) * 0.5;
      rig.more('neck', this.turned[1] * 0.4 - nod * 0.012 * say, this.turned[0] * 0.4);
      rig.more('head', this.turned[1] * 0.6 - nod * 0.03 * say, this.turned[0] * 0.6, gone(t * 0.55, 6) * 0.035 * lively * max(0.3, shown.about) + gone(t * 1.9, 3) * 0.05 * say);
    }
    const { gaze } = this.face;
    gaze.value.x = clamp(this.turned[0] - this.gaze[0], -0.4, 0.4) * 0.5;
    gaze.value.y = clamp(this.turned[1] - this.gaze[1], -0.2, 0.2) * 0.7;
    // One ear or the other flicks, and both turn a little to what is going on.
    for (const i of [0, 1]) {
      if (this.twitch[i] > 0.5 && Math.random() < dt * 0.22 * lively) this.twitch[i] = 0;
      this.twitch[i] += dt;
      const k = i ? 1 : -1;
      const flick = this.twitch[i] < 0.34 ? [1, -0.45, 0.7, 0][min(3, floor(this.twitch[i] / 0.084))] : 0;
      // Below 0 they lie back.
      rig.turn(i ? 'earR' : 'earL', 0.1 * flick + 0.05 * gone(t * 0.6, i * 5) - 0.1 * go - min(0, shown.ears) * 0.9, k * (0.28 * flick + 0.07 * gone(t * 0.4, 3 + i)) + k * shown.ears * 0.4, -k * (0.2 * flick + 0.05 * say * sin(t * 2) + min(0, shown.ears) * 0.5));
    }
  }

  /** How everything loose lags behind the body since the last drawing. */
  private follow(dt: number): Record<'nod' | 'shake' | 'rise' | 'swing' | 'drift' | 'fly', number> {
    const { rig, loose } = this;
    const { p, q } = rig.place('hips');
    const head = rig.place('head').q;
    const [front, face] = [turned(q, [0, 0, -1]), turned(head, [0, 0, -1])];
    const yaw = Math.atan2(-front[0], -front[2]);
    const pitch = Math.asin(clamp(face[1], -1, 1));
    const last = this.lastHips;
    this.lastHips = { p, yaw, pitch, head: face };
    const calm = scenery.calm ? 0.35 : 1;
    if (!last || dt <= 0) return { nod: 0, shake: 0, rise: 0, swing: 0, drift: 0, fly: 0 };
    const near = (n: number) => Math.atan2(sin(n), cos(n));
    const rate = (a: number, most: number) => clamp(a / dt, -most, most) * calm;
    const spin = rate(near(yaw - last.yaw), 9);
    const turnedBy = near(Math.atan2(-face[0], -face[2]) - Math.atan2(-last.head[0], -last.head[2]));
    return {
      nod: loose.nod.pull(-rate(pitch - last.pitch, 5) * 9, dt),
      shake: loose.shake.pull(-rate(turnedBy, 6) * 6, dt),
      rise: loose.rise.pull(-rate(p[1] - last.p[1], 2.2) * 16, dt),
      swing: loose.swing.pull(-rate(p[0] - last.p[0], 1.5) * 16 - spin * 2.2, dt),
      drift: loose.drift.pull(-rate(p[2] - last.p[2], 1.5) * 14, dt),
      fly: loose.fly.pull(abs(spin) * 2.2, dt),
    };
  }

  /** A slow wave that runs down the tail, which else lies where the move says. */
  private tail(shown: Shown, t: number, go: number, s: number, lively: number, rise: number, swing: number, calm: number): void {
    const { rig, manner: m, kept: { pivots } } = this;
    const { bones } = rig;
    for (let i = 0; i < TAIL; i++) {
      const k = i / TAIL;
      const wave = (sin(t * 1.25 - i * 0.62) * (0.05 + 0.09 * k) * lively + gone(t * 0.3, i * 0.2) * 0.03) * shown.wag + swing * (0.1 + 0.12 * k);
      const lift = sin(t * 0.8 - i * 0.5) * 0.03 * lively * shown.wag - rise * (0.06 + 0.1 * k);
      if (!shown.tail) {
        rig.turn(`tail${i}`, (i < 3 ? m.tail * 0.15 - shown.lift * 0.3 : shown.lift * 0.08) + lift + go * (i < 3 ? 0.1 : -0.05), wave, wave * 0.5 + s * 0.05 * go);
        continue;
      }
      const at = (i / (TAIL - 1)) * (shown.tail.length - 1);
      const j = min(shown.tail.length - 2, floor(at));
      const [a, b] = [shown.tail[j], shown.tail[j + 1]];
      const way = unit([lerp(a[0], b[0], at - j), lerp(a[1], b[1], at - j), lerp(a[2], b[2], at - j)]);
      const along = unit(sub(pivots[`tail${min(TAIL - 1, i + 1)}`], pivots[`tail${min(TAIL - 2, i)}`]));
      const up = rig.place(i ? `tail${i - 1}` : 'hips').q.invert();
      bones[`tail${i}`].quaternion.copy(up.multiply(q1.setFromUnitVectors(new THREE.Vector3(...along), new THREE.Vector3(...way))));
      if (calm) bones[`tail${i}`].rotateY(wave * 0.8);
    }
    if (!this.before || !shown.tail) return;
    // It gets there with the rest of them.
    const k = smooth(0, this.before.at, this.changing);
    for (let i = 0; i < TAIL; i++) bones[`tail${i}`].quaternion.slerp(q1.copy(this.before.turns[JOINTS.indexOf(`tail${i}`)]), 1 - k);
  }

  /** Skirts and long hems hang straight down, are pushed out by the legs under them, and come after the body as it moves. */
  private cloth(shown: Shown, t: number, s: number, go: number, say: number, loose: { swing: number; drift: number; fly: number; rise: number }): void {
    const { bones, b } = this.rig;
    const calm = scenery.calm ? 0 : 1;
    const legs = (['L', 'R'] as const).map((side) => {
      const thigh = bones[`thigh${side}`].quaternion;
      return { a: DOWN.clone().applyQuaternion(thigh), b: DOWN.clone().applyQuaternion(q1.copy(thigh).multiply(bones[`shin${side}`].quaternion)), k: side === 'L' ? -1 : 1 };
    });
    // Which way is down for somebody who leans or lies.
    const down = DOWN.clone().applyQuaternion(q1.copy(bones.hips.quaternion).invert());
    /** How far from straight down something goes, this way round. */
    const angle = (d: THREE.Vector3, way: THREE.Vector3) => { const h = d.dot(way); const low = -d.y; return Math.atan2(h, low > 0.02 ? low : low * smooth(0.25, 0.7, abs(h)) + 0.02); };
    ROUND.forEach(({ way, axis }, i) => {
      // A leg pushes the half of the skirt that is its own.
      const reach = (which: 'a' | 'b') => max(...legs.map((l) => { const a = angle(l[which], way); const own = smooth(-0.75, 0.1, way.x * l.k); return a > 0 ? a * own : a; }));
      const hang = clamp(angle(down, way), -1.3, 1.5);
      const still = (sin(t * 1.1 + i * 0.9) * 0.012 + sin(this.step * 2 + i * 0.8) * 0.045 * go + s * way.x * 0.05 * go + say * 0.012 * sin(t * 2.3 + i)) * calm;
      const sway = clamp(loose.swing * way.x + loose.drift * way.z, -0.4, 0.4) * 0.8 + clamp(loose.fly * 0.75 + max(0, loose.rise) * 0.45, 0, 0.9) + still;
      const lie = max(shown.back * max(0, way.z), shown.round, -0.45);
      const a = reach('a') * 0.96;
      // What is lifted has its own slant already.
      const flat = (n: number) => n - b.flare * smooth(0.3, 1.1, n);
      if (shown.wrap) {
        // Lying curled up, it goes with the legs: over the knees in front, and under the seat behind.
        const ahead = 0.5 - 0.5 * way.z;
        bones[`hem${i}`].quaternion.copy(q1.setFromEuler(new THREE.Euler(lerp(0.75, 1.75, ahead), 0, 0)));
        bones[`low${i}`].quaternion.setFromEuler(new THREE.Euler(b.drop < b.knee + 0.05 ? lerp(-0.6, -1.7, ahead) : lerp(0.6, -0.2, ahead), 0, 0));
        return;
      }
      const up = flat(max(hang + (hang > 0.5 ? 0 : sway), a, lie)) + (a > hang ? still : 0);
      // A short one ends on the thigh and droops a little there; a long one goes over the knee and down the shin.
      const long = smooth(b.knee + 0.1, b.knee + 0.05, b.drop);
      const low = flat(max(hang + sway * 1.5, lerp(a - 0.18 - 0.9 * smooth(1.2, 1.9, a), reach('b') * 0.9 - 0.02 - 0.5 * max(0, way.z) * smooth(0.5, 1, -hang), long), shown.round > 0.5 ? 1.45 : lie > 0 ? lie * 0.9 : -1.3)) + go * 0.03;
      bones[`hem${i}`].quaternion.setFromAxisAngle(axis, up);
      bones[`low${i}`].quaternion.setFromAxisAngle(axis, clamp(low - up, -2.2, 1.6));
    });
  }

  /** The face: blinks in three or four drawings, sometimes twice, and a mouth for how loud they are. */
  private show(dt: number, t: number, calm: number, say: number, shown: Shown): void {
    if (this.clock > this.blinkAt) { this.lidded = 0; this.blinkAt = this.clock + (Math.random() < 0.15 ? 0.4 : 1.6 + Math.random() * 3.6 * (calm < 1 ? 1.5 : 1)); } else this.lidded += dt;
    const blink = this.lidded < 0.07 ? 1 : this.lidded < 0.19 ? 2 : this.lidded < 0.26 ? 1 : 0;
    const open = this.loud;
    const beat = floor(this.clock * 7);
    const mouth = open < 0.05 ? 0 : open < 0.25 ? (beat % 3 ? 1 : 4) : open < 0.6 ? (beat % 4 ? 2 : 4) : beat % 5 ? 3 : 2;
    const posed = (shown.mouth ?? 8) - 8;
    this.face.drawn.value.set(max(blink, shown.lid ?? 0), mouth || posed, say * max(0, 0.3 + 0.7 * sin(t * 2.1 + sin(t * 0.9))) + (shown.brow ?? 0));
    this.face.ground.value.set(shown.ground, shown.seat ?? 0, shown.seat ? -0.5 : -99);
  }

  dispose(): void {
    if (this.done) return;
    this.done = true;
    this.object.removeFromParent();
    this.meshes[0].skeleton.dispose();
    // Those that light put on them (light.ts) are copies, if somebody lit them twice.
    const worn = new Set<THREE.Material>(this.made);
    this.object.traverse((o) => { const { material } = o as THREE.Mesh; if (material) worn.add(material as THREE.Material); });
    for (const m of worn) m.dispose();
    paper.giveBack();
    giveBackProps(this.light);
    giveBack(this.id, this.light);
  }
}
export const makePaint = async (id: CatId): Promise<VillagerModel> => new PaintCat(id);
/** The same people for a headset. */
export const makePaintLight = async (id: CatId): Promise<VillagerModel> => new PaintCat(id, true);
