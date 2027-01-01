/**
 * Cat people as drawings: no solid figure, but pieces of paper on a flat puppet that turns to face whoever looks.
 * There is a drawing for every eighth of a turn; which one is shown, and every movement, changes twelve times a second,
 * as in a drawn film. Between two drawings the layers of the face slide over each other a little, as if it had depth.
 */
import * as THREE from 'three';
import { catMember, type CatId, type CatPose } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel, VillagerNow } from '../villager-models';
import { VIEWS, between, flatten, layers, solve, standing, follow, type Flat, type Pose, type Solved, type View } from './paper-body';
import { act, type Look, type Scene } from './paper-moves';
import { RAD, clamp, lerp, smooth } from './paper-pen';
import { NAP, lying } from './paper-props';
import { giveSheet, takeSheet, type Sheet, type Spot } from './paper-sheet';
import type { EyeSet, MouthSet } from './paper-face';

const { sin, cos, abs, max, min, PI } = Math;
/** Drawings a second. */
const BEAT = 12;
/** The soles' ink line stands on the ground, not in it. */
const LIFT = 1;
const turnOf = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;
const UP = new THREE.Vector3(0, 1, 0);

/** How many drawings a change from one pose to another takes. What is quick in itself starts at once. */
const CHANGE: Partial<Record<CatPose, number>> = { pounce: 2, reach: 2, nap: 6, stalk: 5 };
/** After so many drawings of lying down, the curled-up one. */
const DOWN = 5;
/** Those in which a hand is free to make a point. */
const FREE: ReadonlySet<string> = new Set(['stand', 'sit', 'ground']);

/** One drawing of each set is shown. */
type Shown = Record<string, string>;

export class PaperCat implements VillagerModel {
  readonly object = new THREE.Group();
  readonly height: number;
  readonly mesh: THREE.Mesh;
  /** Which drawing is up, and how far the viewer stands beside where it was drawn from. */
  view: View = 0;
  off = 0;
  pose: Pose = standing();
  shown: Shown = { eyes: 'open', mouth: 'rest', hand0: 'rest', hand1: 'rest' };
  /** The pose as it lies flat now. */
  flat!: Flat;
  /** Curled up, which is a drawing of its own. */
  asleep = false;
  private solved?: Solved;
  private before?: Solved;
  private doing = '';
  private changed = 1;
  private changing = 1;
  private own = 0;
  private readonly sheet: Sheet;
  private readonly manner: Sheet['paper']['manner'];
  /** Where the viewer is, in degrees round them: 0 in front, 90 at their left. */
  private from = 0;
  private since = 1;
  private clock = Math.random() * 40;
  private phase = 0;
  private stride = 0;
  private talk = 0;
  private loud = 0;
  private sway = 0;
  private swayed = 0;
  private turning = 0;
  private blinkAt = 1.5 + Math.random() * 2;
  private blinking = 9;
  private earAt = 3;
  private gone = false;
  private readonly at = new THREE.Vector3();

  constructor(private readonly id: CatId) {
    this.sheet = takeSheet(id);
    const { build, manner } = this.sheet.paper;
    this.manner = manner;
    this.height = catMember(id)!.height;
    const corners = max(...VIEWS.map((v) => this.sheet.views[v].reduce((n, { cuts: [c, r] }) => n + (c + 1) * (r + 1), 0)));
    const faces = max(...VIEWS.map((v) => this.sheet.views[v].reduce((n, { cuts: [c, r] }) => n + c * r * 6, 0)));
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['uv', 2]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(corners * size), size).setUsage(THREE.DynamicDrawUsage));
    // Paper is lit as the ground it stands on, whichever way it turns: by the height of the sun and the sky's own light.
    const normal = new Float32Array(corners * 3);
    for (let i = 1; i < normal.length; i += 3) normal[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(faces), 1).setUsage(THREE.DynamicDrawUsage));
    const map = this.sheet.texture;
    // First the layers, from the back to the front, with soft edges; then how near they are, for what is drawn after.
    const ink = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.01, shadowSide: THREE.FrontSide });
    const depth = new THREE.MeshBasicMaterial({ map, transparent: true, colorWrite: false, alphaTest: 0.5, shadowSide: THREE.FrontSide });
    this.mesh = new THREE.Mesh(g, [ink, depth]);
    this.mesh.castShadow = true;
    const high = build.chin + build.head;
    // Arms, leaps and a fishing rod reach further than they are tall.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, high / 200, 0), high / 100 + 1.4);
    this.mesh.onBeforeRender = (_r, _s, camera) => this.face(camera);
    // Its shadow is that of the drawing held square to the sun, so it is never a thin line.
    this.mesh.onBeforeShadow = (_r, _o, _c, light) => {
      const way = this.at.setFromMatrixPosition(light.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(this.mesh.matrixWorld));
      const m = new THREE.Matrix4().makeRotationAxis(UP, Math.atan2(way.x, way.z)).setPosition(new THREE.Vector3().setFromMatrixPosition(this.mesh.matrixWorld));
      this.mesh.modelViewMatrix.multiplyMatrices(light.matrixWorldInverse, m);
    };
    this.object.add(this.mesh);
    this.step({ speed: 0, mouth: 0 });
  }

  /** Turns the paper to the viewer. Which drawing that asks for is seen to at the next beat. */
  private face(camera: THREE.Camera): void {
    const at = this.at.setFromMatrixPosition(camera.matrixWorld);
    this.object.worldToLocal(at);
    this.mesh.rotation.y = Math.atan2(at.x, at.z);
    this.mesh.updateMatrixWorld(true);
    this.seenFrom(Math.atan2(-at.x, -at.z) / RAD);
  }

  seenFrom(degrees: number): void { this.from = degrees; }

  live(dt: number, now: VillagerNow): void {
    this.since += dt;
    if (this.since < 1 / BEAT) return;
    // After a long pause they go on from here, rather than catch up.
    this.since = this.since > 3 / BEAT ? 0 : this.since - 1 / BEAT;
    this.step(now);
  }

  private step(now: VillagerNow): void {
    const dt = 1 / BEAT;
    this.clock += dt;
    const pose = now.pose === 'walk' ? undefined : now.pose;
    const key = `${pose ?? 'stand'} ${now.holds ?? ''}`;
    if (key !== this.doing) {
      this.before = this.solved;
      this.changing = CHANGE[pose ?? 'stand'] ?? 4;
      this.changed = 0;
      this.own = 0;
      // Up from a nap through the same crouch that led to it.
      if (this.asleep) this.before = solve(this.sheet.paper.build, this.crouched());
      this.doing = key;
    } else this.own += dt;
    this.changed++;
    this.asleep = pose === 'nap' && (this.changed > DOWN || (now.since ?? 0) > 1);
    const { q, scene } = this.stand(now.speed, clamp(now.mouth), dt, pose ?? 'stand');
    if (now.holds) scene.holds = now.holds;
    scene.since = now.since ?? this.own;
    const look = act(q, pose, scene);
    const next = solve(this.sheet.paper.build, q);
    const t = clamp(this.changed / this.changing);
    this.solved = this.before && t < 1 ? between(this.before, next, smooth(0, 1, t)) : next;
    this.pose = this.solved.pose;
    this.choose();
    this.expression(look, scene.say, scene.t);
    this.flat = flatten(this.sheet.paper.build, this.solved, this.view, this.off);
    if (this.asleep) this.lieDown();
    this.lay();
  }

  private crouched(): Pose {
    const q = standing();
    act(q, 'nap', { b: this.sheet.paper.build, id: this.id, t: 0, since: 0, speed: 0, phase: 0, wide: 0, say: 0, points: [0, 0], calm: true });
    return q;
  }

  /** Head, tail and breath of the sleeper. */
  private lieDown(): void {
    const { paper } = this.sheet;
    const { size } = paper.nap;
    const { chin, turn, tail } = NAP[abs(this.view) > 100 ? 'back' : 'front'];
    const breath = sin(this.clock * 1.15);
    const q = { ...standing(), ears: this.pose.ears };
    q.chest.breath = breath * 0.012;
    const flat = flatten(paper.build, q, this.view);
    flat.head = { at: [chin[0] * size, chin[1] * size + breath * 0.25 + 1], turn, yaw: 0, nod: 0 };
    flat.tail = lying(tail, size);
    // Its tip twitches in a dream.
    const twitch = sin(this.clock * 0.9) > 0.86 ? sin(this.clock * 13) * 1.6 : 0;
    const end = flat.tail.length - 1;
    for (let i = end - 5; i <= end; i++) flat.tail[i] = [flat.tail[i][0], flat.tail[i][1] + (twitch * (i - end + 6)) / 6];
    this.flat = flat;
  }

  /** The drawing nearest to where the viewer stands, and not at once back to the last one. */
  private choose(): void {
    const from = this.from - this.pose.spin;
    const off = turnOf(from - this.view);
    if (abs(off) > 27) {
      this.view = VIEWS.reduce((a, b) => (abs(turnOf(from - b)) < abs(turnOf(from - a)) ? b : a));
      this.turning = 2;
    } else if (this.turning) this.turning--;
    this.off = Math.round(turnOf(from - this.view) / 4) * 4;
  }

  /** Standing and walking, and what goes on in every pose: breath, the nods of somebody talking, cloth that lags behind. */
  private stand(speed: number, mouth: number, dt: number, pose: string): { q: Pose; scene: Scene } {
    const { pace, lively } = this.manner;
    const calm = scenery.calm;
    const t = this.clock * pace;
    const { build } = this.sheet.paper;
    const q = standing();
    const still = standing();
    this.sheet.paper.stance(still);

    // Walking: the faster, the longer the step, up to a run.
    const going = clamp(speed / 2.4);
    this.stride += (going - this.stride) * 0.45;
    const wide = this.stride < 0.03 ? 0 : this.stride * (calm ? 0.6 : 1);
    const leg = (build.leg[0] + build.leg[1]) / 100;
    this.phase += min(0.9, (dt * (1.6 + speed * 1.35)) / leg * 0.95) * (going > 0.02 ? 1 : 0);
    const swing = sin(this.phase);
    const stand = 1 - smooth(0, 0.4, wide);
    const breath = calm ? 0 : sin(t * 1.9);

    // Saying something, and how loud just now.
    this.loud = mouth > this.loud ? mouth : lerp(this.loud, mouth, 0.6);
    this.talk += ((mouth > 0.04 ? 1 : 0) - this.talk) * (mouth > 0.04 ? 0.5 : 0.14);
    const say = (calm ? 0.35 : 1) * (this.talk < 0.05 ? 0 : this.talk);

    q.hips.roll = still.hips.roll * stand + swing * 2 * wide + (calm ? 0 : sin(t * 0.5) * 0.6);
    q.chest.roll = still.chest.roll * stand - swing * 2.6 * wide + (calm ? 0 : sin(t * 0.5 + 0.7) * 0.7) + say * lively * sin(t * 1.3) * 0.9;
    q.chest.lean = 6 * wide;
    q.chest.breath = breath * 0.006 * (1 - wide * 0.6);
    q.head.roll = still.head.roll * (1 - say * 0.6) + (calm ? 0 : sin(t * 0.43) * 1.3) + say * lively * (sin(t * 2.3) * 2.2 + sin(t * 1.1) * 1.4);
    q.head.nod = say * lively * (sin(t * 5.1) * 2.6 + 1) + (calm ? 0 : sin(t * 0.37) * 1.2);
    q.head.yaw = calm ? 0 : Math.round(sin(t * 0.31) * 1.3) * 5 * stand;
    const points: [number, number] = [0, 0];
    for (const i of [0, 1] as const) {
      const s = i ? -1 : 1;
      // The leg on the ground stays nearly straight; the one in the air bends.
      const a = this.phase + (i ? PI : 0);
      q.legs[i] = { lift: sin(a) * 30 * wide + 4 * wide, out: lerp(1.5, still.legs[i].out, stand), bend: (8 + max(0, cos(a)) * 46) * wide };
      const rest = still.arms[i];
      const arm = { lift: -s * swing * 30 * wide, out: 9, bend: 14 + 20 * wide, inward: 3 };
      // One hand, then the other, goes up to make a point.
      const turn = smooth(0.15, 0.8, sin(t * 0.95 + i * 2.6)) * say * min(1, lively) * (1 - wide) * (FREE.has(pose) ? 1 : 0);
      points[i] = turn;
      const beat = sin(t * 5.1) * 6;
      const point = { lift: 20, out: 20 + i * 4, bend: 84 + beat, inward: -34 };
      const mixed = (k: 'lift' | 'out' | 'bend' | 'inward') => lerp(lerp(arm[k], rest[k] + (k === 'out' ? breath * 0.7 : 0), stand), point[k], turn);
      q.arms[i] = { lift: mixed('lift'), out: mixed('out'), bend: mixed('bend'), inward: mixed('inward'), hand: turn > 0.45 ? 'open' : stand > 0.5 ? rest.hand : 'rest' };
    }
    // The lower foot is on the ground.
    const reach = (l: Pose['legs'][0]) => cos(l.lift * RAD) * cos(l.out * RAD) * build.leg[0] + cos((l.lift - l.bend) * RAD) * build.leg[1];
    q.hips.up = max(...q.legs.map(reach)) - build.leg[0] - build.leg[1];

    // Cloth and hair are dragged along, and swing on a little.
    const to = sin((this.view + this.off) * RAD) * wide * 0.5 + (calm ? 0 : sin(t * 1.1) * 0.05) + (this.turning ? 0.18 : 0);
    this.swayed = this.swayed * 0.62 + (to - this.sway) * 0.42;
    this.sway += this.swayed;
    q.sway = clamp(this.sway, -0.8, 0.8);
    q.swing = swing * wide * 0.35;
    const wag = calm ? 0.2 : 1;
    q.tail = { from: sin(t * 0.8) * 7 * wag + wide * 26, curl: sin(t * 0.8 - 0.9) * 22 * wag - wide * 40 + say * 14, wave: t * 1.5 * wag };

    if (this.clock > this.earAt) { this.earAt = this.clock + 2.5 + Math.random() * 5; q.ears = calm ? 0 : 9; } else q.ears = say * 4 * sin(t * 2.3);
    return { q, scene: { b: build, id: this.id, t, since: 0, speed, phase: this.phase, wide, say, points, calm } };
  }

  private expression(look: Look, say: number, t: number): void {
    for (const i of [0, 1] as const) this.shown[`hand${i}`] = this.pose.arms[i].hand ?? 'rest';
    if (this.asleep) { this.shown.eyes = 'shut'; this.shown.mouth = 'rest'; return; }
    // Half, shut, half: three drawings.
    if (this.clock > this.blinkAt) { this.blinking = 0; this.blinkAt = this.clock + (2.4 + Math.random() * 3.2) * (scenery.calm ? 1.6 : 1); }
    const lids: EyeSet[] = ['half', 'shut', 'half'];
    const talking = say > 0.35;
    this.shown.eyes = lids[this.blinking++] ?? (talking && look.eyes !== 'glad' ? undefined : look.eyes) ?? (say > 0.5 && sin(t * 0.7) > 0.93 ? 'glad' : 'open');
    // How far open goes with how loud it is; which shape it has goes round, as sounds do.
    const loud = this.loud;
    const turn = Math.floor(this.clock * BEAT) % 5;
    const shape: MouthSet = loud < 0.05 ? (talking ? undefined : look.mouth) ?? 'rest' : loud < 0.2 ? (['little', 'teeth', 'little', 'rest', 'little'] as const)[turn] : loud < 0.5 ? (['open', 'teeth', 'round', 'open', 'little'] as const)[turn] : (['wide', 'open', 'wide', 'round', 'open'] as const)[turn];
    this.shown.mouth = shape;
  }

  /** What is up now, from the back to the front. */
  pieces(): Spot[] {
    if (!this.asleep) return layers(this.sheet.views[this.view], this.flat, this.shown);
    const behind = abs(this.view) > 100;
    const head = this.sheet.views[behind ? 180 : 0].filter((s) => s.hold.on === 'head' || s.name === 'tail').map((s) => (s.name === 'tail' ? { ...s, over: 70 } : s));
    return layers([...head, this.sheet.naps[behind ? 'back' : 'front']], this.flat, this.shown);
  }

  /** Lays the pieces on the puppet. */
  private lay(): void {
    const { flat } = this;
    const g = this.mesh.geometry;
    const [position, uv, index] = [g.attributes.position as THREE.BufferAttribute, g.attributes.uv as THREE.BufferAttribute, g.index!];
    // While it changes to another side it is a little narrow, as if seen in the turn.
    const thin = ((this.turning === 2 ? 0.84 : this.turning === 1 ? 0.95 : 1) * (this.asleep ? { 0: 1, 45: 0.94, 90: 0.84, 135: 0.94, 180: 1 }[abs(this.view) as 0]! : 1)) / 100;
    let [n, f] = [0, 0];
    for (const { hold, box, uv: on, cuts: [c, r] } of this.pieces()) {
      const go = follow(flat, hold);
      const first = n;
      for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) {
        const [u, v] = [i / c, j / r];
        const [x, y] = go(lerp(box[0], box[2], u), lerp(box[1], box[3], v));
        position.setXYZ(n, x * thin, (y + LIFT) / 100, 0);
        uv.setXY(n++, lerp(on[0], on[2], u), lerp(on[1], on[3], v));
      }
      for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
        const a = first + j * (c + 1) + i;
        for (const k of [a, a + 1, a + c + 2, a, a + c + 2, a + c + 1]) index.setX(f++, k);
      }
    }
    position.needsUpdate = uv.needsUpdate = index.needsUpdate = true;
    g.clearGroups();
    g.addGroup(0, f, 0);
    g.addGroup(0, f, 1);
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.object.removeFromParent();
    this.mesh.geometry.dispose();
    for (const m of this.mesh.material as THREE.Material[]) m.dispose();
    giveSheet(this.id);
  }
}

export const makePaper = (id: CatId): VillagerModel => new PaperCat(id);
