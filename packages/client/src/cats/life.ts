/**
 * The lifelike cat people of the villager test room. Each is one file made by tools/villagers/life_cats.py and lives in
 * packages/client/villagers-dev, which no build, image or installer has. life-look.ts says how they answer the light.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { catMember, type CatId } from '@speech-craft/shared';
import { look as scenery } from '../look';
import type { VillagerModel } from '../villager-models';
import { LAYERS, Life, paint } from './life-look';

const SIDES = ['L', 'R'] as const;
const TAIL = 9;
/** What the code moves. A file without one of these is broken (see cat-life.test.ts). */
export const LIFE_BONES = ['hips', 'waist', 'belly', 'chest', 'upper', 'neck', 'head', ...Array.from({ length: TAIL }, (_, i) => `tail${i + 1}`),
  ...SIDES.flatMap((s) => ['eye', 'ear', 'clav', 'shoulder', 'arm', 'elbow', 'fore', 'twist', 'hand', 'fingers', 'tips', 'thumb', 'groin', 'thigh', 'knee', 'shin', 'foot', 'toes'].map((b) => b + s))] as const;
export const LIFE_MORPHS = ['blink', 'jaw', 'wide', 'round', 'smile', 'brows'] as const;
type Morph = (typeof LIFE_MORPHS)[number];
/** The bones between: each turns half as far as the joint it shares. */
const HALVES = SIDES.flatMap((s) => [['knee', 'shin'], ['elbow', 'fore'], ['groin', 'thigh'], ['shoulder', 'arm']].map(([half, whole]) => [half + s, whole + s] as const));
/** Strings of bones round a skirt, two to a string. The first is in front, and they go round by their left. */
const ROUND = 8;

function dress(gltf: GLTF): void {
  const made = new Map<string, Life>();
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const mesh of meshes) {
    const from = mesh.material as THREE.MeshStandardMaterial;
    let to = made.get(from.name);
    if (!to) made.set(from.name, (to = paint(from)));
    from.dispose();
    mesh.material = to;
    const grain = mesh.geometry.getAttribute('uv1');
    if (grain) { mesh.geometry.setAttribute('grain', grain); mesh.geometry.deleteAttribute('uv1'); }
    mesh.castShadow = mesh.receiveShadow = true;
    if (['lashes', 'brows', 'tongue', 'teeth'].includes(from.name)) mesh.castShadow = false;
    // Nobody is further from their middle than this, however they move.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
    if (from.name !== 'fur') continue;
    // The same shape once for each layer of fur.
    const layers = new THREE.InstancedBufferGeometry();
    layers.setIndex(mesh.geometry.index);
    for (const [name, a] of Object.entries(mesh.geometry.attributes)) layers.setAttribute(name, a);
    layers.morphAttributes = mesh.geometry.morphAttributes;
    layers.morphTargetsRelative = mesh.geometry.morphTargetsRelative;
    layers.instanceCount = LAYERS;
    mesh.geometry = layers;
  }
}

/** Everybody of one kind shares one file's shapes and pictures, and the last to leave lets go of them. */
const kept = new Map<CatId, { file: Promise<GLTF>; users: number }>();
const loader = new GLTFLoader();
// Pictures as the page's own rules let them in: as images. The loader would fetch them, which its server doesn't allow.
loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(loader.manager); return { name: 'pictures-as-images' }; });

function release(id: CatId): void {
  const one = kept.get(id);
  if (!one || --one.users) return;
  kept.delete(id);
  void one.file.then(({ scene }) => scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const m = mesh.material as Life;
    m.map?.dispose();
    m.normalMap?.dispose();
    m.dispose();
  }), () => {});
}

/** `load` is for tests, which have no server to ask. */
export async function makeLife(id: CatId, load: (url: string) => Promise<GLTF> = (url) => loader.loadAsync(url)): Promise<VillagerModel> {
  let one = kept.get(id);
  if (!one) {
    one = { file: load(`/villagers-dev/life-${id}.glb`).then((gltf) => { dress(gltf); return gltf; }), users: 0 };
    kept.set(id, one);
  }
  one.users++;
  try {
    return new LifeCat(id, (await one.file).scene);
  } catch (err) {
    release(id);
    throw err;
  }
}

/** How each carries themselves. `quick`: how fast they are about it; `much`: how far they move; `tail`: how lively it is; `ears`: how often they turn. */
const WAYS: Record<CatId, { quick: number; much: number; blink: number; glance: number; tail: number; ears: number }> = {
  'cat-girl': { quick: 1.4, much: 1.35, blink: 3.2, glance: 1.4, tail: 1.5, ears: 1.3 },
  'cat-woman': { quick: 1, much: 1, blink: 4, glance: 2.8, tail: 0.85, ears: 2.4 },
  'cat-boy': { quick: 1.3, much: 1.5, blink: 3.2, glance: 1.7, tail: 1.3, ears: 1.7 },
  'cat-man': { quick: 0.85, much: 0.85, blink: 4.4, glance: 3.6, tail: 0.6, ears: 3.2 },
};

/** Something that comes and goes without a pattern, from -1 to 1. */
const drift = (t: number, from: number) => Math.sin(t * 0.71 + from) * 0.5 + Math.sin(t * 1.13 + from * 2.3) * 0.3 + Math.sin(t * 0.37 + from * 4.1) * 0.2;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Everybody who is about: when one speaks, the ears of the others turn to them. */
const about = new Set<LifeCat>();
const FAR = 10;

/** A way to hold the body, for some of its bones: turns about the model's axes in radians. `lift` raises the hips, in blocks; `tail` is how far up its tail is held. */
export interface Pose { turns: Partial<Record<(typeof LIFE_BONES)[number], [number, number, number]>>; lift?: number; tail?: number }

export class LifeCat implements VillagerModel {
  readonly object: THREE.Object3D;
  readonly height: number;
  /** Set to hold the body in some way instead of standing or walking. */
  pose?: Pose;
  private readonly bones: Record<string, THREE.Bone> = {};
  private readonly rest: Record<string, THREE.Vector3> = {};
  private skeleton?: THREE.Skeleton;
  private readonly faces: { mesh: THREE.SkinnedMesh; at: Partial<Record<Morph, number>> }[] = [];
  private readonly way: (typeof WAYS)[CatId];
  private readonly leg: number;
  private readonly skirted: boolean;
  private clock = Math.random() * 100;
  private step = 0;
  private going = 0;
  private blinkAt: number;
  private blinking = 1;
  private glanceAt = 0;
  private readonly glance = { yaw: 0, pitch: 0 };
  private readonly gaze = { yaw: 0, pitch: 0 };
  private readonly turned = { yaw: 0, pitch: 0 };
  private jaw = 0;
  private talking = 0;
  private shapeAt = 0;
  private readonly shape = { wide: 0, round: 0, open: 1 };
  private readonly lips = { wide: 0, round: 0, open: 1 };
  private readonly ears = SIDES.map((_, i) => ({ at: 1 + i, to: 0, yaw: 0, flick: 1, flickAt: 2 + i * 1.7 }));
  /** How far each bone of the skirt hangs forward, and how fast that changes. */
  private readonly hang = Array.from({ length: ROUND * 2 }, () => ({ at: 0, v: 0, side: 0 }));
  private swish = 0;
  private gone = false;
  private readonly half = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly heard = { from: new THREE.Vector3(), until: -1 };

  constructor(private readonly id: CatId, scene: THREE.Object3D) {
    this.height = catMember(id)!.height;
    this.way = WAYS[id];
    this.object = clone(scene);
    this.object.name = `life-${id}`;
    this.object.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        this.bones[o.name] = o as THREE.Bone;
        this.rest[o.name] = o.position.clone();
      }
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      // The copy gives every mesh a skeleton of its own, and each would be worked out and sent to the card.
      this.skeleton ??= mesh.skeleton;
      if (mesh.skeleton !== this.skeleton) { mesh.skeleton.dispose(); mesh.skeleton = this.skeleton; }
      const fur = mesh.geometry as THREE.InstancedBufferGeometry;
      if (fur.isInstancedBufferGeometry) {
        // Fewer layers from further away, and one is enough for a shadow.
        mesh.onBeforeRender = (_r, _s, camera) => { fur.instanceCount = camera.position.distanceTo(this.at.setFromMatrixPosition(mesh.matrixWorld)) < 5 ? LAYERS : 5; };
        mesh.onBeforeShadow = () => { fur.instanceCount = 1; };
      }
      if (mesh.morphTargetDictionary) this.faces.push({ mesh, at: mesh.morphTargetDictionary });
    });
    this.skirted = !!this.bones.hang0a;
    this.leg = this.rest.hips.y + this.rest.thighL.y;
    this.blinkAt = this.clock + 1 + Math.random() * 3;
    for (const e of this.ears) { e.at += this.clock; e.flickAt += this.clock; }
    about.add(this);
    this.live(0, { speed: 0, mouth: 0 });
  }

  /** Something made a sound at a place in the world: for a moment the ears turn that way. */
  hear(from: THREE.Vector3): void {
    this.heard.from.copy(from);
    this.heard.until = this.clock + 0.9 + Math.random() * 0.8;
  }

  live(dt: number, { speed, mouth }: { speed: number; mouth: number }): void {
    dt = Math.min(dt, 0.1);
    const { way, bones, rest } = this;
    const calm = scenery.calm ? 0.35 : 1;
    this.clock += dt;
    const t = this.clock * way.quick;
    const ease = (now: number, to: number, rate: number) => now + (to - now) * (1 - Math.exp(-rate * dt));
    const lively = way.much * calm;

    // Walking: the legs swing as far as the ground goes by, so that the feet don't slide much.
    this.going = ease(this.going, Math.min(1, speed / 0.9), 7);
    const go = this.going;
    const pace = (5.2 + Math.min(speed, 5) * 1.5) * (1.3 / (0.5 + this.leg));
    this.step += dt * pace * Math.min(1, go * 4);
    const wide = go * Math.min(this.skirted ? 0.46 : 0.52, 0.16 + (speed / pace) * 0.95 / this.leg) * (calm < 1 ? 0.8 : 1);
    const s = Math.sin(this.step);
    const c = Math.cos(this.step);
    const still = 1 - go;

    // Standing: the weight goes from one leg to the other now and then, and the chest breathes.
    const lean = Math.tanh(drift(t * 0.45, 1.7) * 2.2) * still * calm;
    const breath = Math.sin(this.clock * (1.35 + way.quick * 0.35) + this.talking) * calm;
    const shift = lean * 0.022;
    const tilt = lean * 0.035;
    const { hips, waist, belly, chest, upper, neck, head } = bones;
    const bob = (Math.abs(c) - 0.6) * wide * 0.07;
    hips.position.set(rest.hips.x + shift + c * 0.012 * go, rest.hips.y + bob - Math.abs(lean) * 0.004, rest.hips.z);
    hips.rotation.set(0, s * wide * 0.16 + drift(t * 0.3, 5) * 0.03 * still * calm, tilt - c * 0.025 * go);
    for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
      const swing = s * sign;
      const coming = c * sign;
      // The leg that comes forward bends at the knee; the other pushes straight.
      const thigh = swing * wide + Math.max(0, coming) * wide * 0.45;
      const knee = Math.max(0, coming) * wide * 1.6 + wide * 0.12;
      // The leg that carries less weight rests with its knee a little bent.
      const loose = Math.max(0, lean * sign * (rest.thighL.x < 0 ? 1 : -1)) * 0.13;
      bones[`thigh${side}`].rotation.set(thigh + loose, 0, -tilt - shift / this.leg + c * 0.025 * go);
      bones[`shin${side}`].rotation.set(-knee - loose * 1.9, 0, 0);
      const heel = Math.max(0, -swing) * Math.max(0, coming + 0.35) * wide * 0.5;
      bones[`foot${side}`].rotation.set(-thigh * 0.6 + knee * 0.55 + loose * 0.9 - heel, 0, shift / this.leg);
      bones[`toes${side}`].rotation.set(heel * 1.2, 0, 0);

      bones[`arm${side}`].rotation.set(-swing * wide * 0.62 + drift(t * 0.5, sign * 3) * 0.03 * lively * still, 0, -tilt * 0.5 + breath * 0.004 * sign);
      bones[`fore${side}`].rotation.set(Math.max(0, -swing) * wide * 0.35 + go * 0.05 + Math.max(0, drift(t * 0.6, sign * 7)) * 0.12 * lively * (0.4 + this.talking * 1.4), 0, 0);
      bones[`twist${side}`].rotation.set(0, 0, 0);
      bones[`hand${side}`].rotation.set(drift(t * 0.7, sign * 9) * 0.06 * lively, 0, 0);
      for (const b of ['fingers', 'tips', 'thumb']) bones[b + side].rotation.set(0, 0, 0);
      bones[`clav${side}`].rotation.set(0, 0, 0);
      bones[`clav${side}`].position.y = rest[`clav${side}`].y + breath * 0.0022;
    }
    waist.rotation.set(-0.03 * go - breath * 0.004, -s * wide * 0.1, -tilt * 0.8 + c * 0.015 * go);
    belly.rotation.set(0, -s * wide * 0.06, -tilt * 0.35);
    chest.rotation.set(breath * 0.009, -s * wide * 0.1 + drift(t * 0.35, 8) * 0.025 * lively * still, -tilt * 0.25);
    chest.scale.set(1 + breath * 0.003, 1, 1 + breath * 0.008);
    upper.rotation.set(0, 0, 0);

    // Looking about: the eyes go first, and the head follows part of the way.
    if (this.clock > this.glanceAt) {
      this.glanceAt = this.clock + way.glance * (0.5 + Math.random() * 1.2);
      const away = Math.random() < 0.45;
      this.glance.yaw = away ? (Math.random() - 0.5) * 0.8 * lively : (Math.random() - 0.5) * 0.06;
      this.glance.pitch = away ? (Math.random() - 0.6) * 0.22 * lively : 0;
    }
    for (const way_ of ['yaw', 'pitch'] as const) {
      this.gaze[way_] = ease(this.gaze[way_], this.glance[way_], 22);
      this.turned[way_] = ease(this.turned[way_], this.glance[way_] * 0.65, 3.2 * way.quick);
    }
    const eyeYaw = clamp(this.gaze.yaw - this.turned.yaw, -0.36, 0.36);
    const eyePitch = clamp(this.gaze.pitch - this.turned.pitch, -0.2, 0.2);
    for (const e of ['eyeL', 'eyeR']) bones[e].rotation.set(eyePitch, eyeYaw, 0);

    // Speaking: the mouth is as open as the voice is loud, in a new shape a few times a second, and the head goes along.
    const loud = clamp(mouth, 0, 1);
    if (loud > 0.15 && this.talking < 0.6) {
      this.object.getWorldPosition(this.at);
      for (const other of about) if (other !== this && other.object.position.distanceTo(this.object.position) < FAR) other.hear(this.at);
    }
    this.jaw = ease(this.jaw, loud, loud > this.jaw ? 32 : 18);
    this.talking = ease(this.talking, loud > 0.04 ? 1 : 0, loud > 0.04 ? 6 : 1.6);
    if (this.clock > this.shapeAt && loud > 0.03) {
      this.shapeAt = this.clock + 0.09 + Math.random() * 0.13;
      const pick = Math.random();
      Object.assign(this.shape, pick < 0.3 ? { wide: 0.3 + Math.random() * 0.5, round: 0, open: 0.7 } : pick < 0.58 ? { wide: 0, round: 0.35 + Math.random() * 0.6, open: 0.75 } : { wide: Math.random() * 0.2, round: 0, open: 0.9 + Math.random() * 0.25 });
    }
    for (const k of ['wide', 'round', 'open'] as const) this.lips[k] = ease(this.lips[k], k === 'open' ? this.shape.open : this.shape[k] * Math.min(1, loud * 3), 15);
    const say = this.talking * lively;
    const nod = Math.sin(t * 5.1) * 0.5 + Math.sin(t * 3.3 + 1) * 0.5;
    neck.rotation.set(-0.3 * nod * 0.05 * say + this.turned.pitch * 0.4, this.turned.yaw * 0.45 + drift(t * 1.3, 2) * 0.05 * say, tilt * 0.3);
    head.rotation.set(this.turned.pitch * 0.6 - nod * 0.028 * say - this.jaw * 0.02 + breath * 0.004, this.turned.yaw * 0.55 + drift(t * 0.8, 4) * 0.02 * lively, drift(t * 0.55, 6) * 0.035 * lively + drift(t * 1.9, 3) * 0.045 * say);

    // Ears: each turns by itself to whatever it hears, forward when they speak, and flicks as if at a fly.
    const listening = this.clock < this.heard.until;
    // Where the sound is from, beside the way they face: positive is to their left.
    const towards = listening ? this.object.worldToLocal(this.at.copy(this.heard.from)) : this.at;
    const bearing = listening ? Math.atan2(-towards.x, -towards.z) : 0;
    for (const [i, e] of this.ears.entries()) {
      const out = i ? -1 : 1; // which way is outward for it
      if (this.clock > e.at) {
        e.at = this.clock + way.ears * (0.4 + Math.random() * 1.3);
        e.to = Math.random() < 0.5 ? 0 : (Math.random() * 0.75 - 0.12) * calm;
      }
      if (this.clock > e.flickAt) { e.flickAt = this.clock + way.ears * (1.5 + Math.random() * 3); e.flick = 0; }
      e.flick = Math.min(1, e.flick + dt / 0.28);
      // An ear can turn from a little inward to half way back.
      if (listening) e.to = clamp(bearing * out, -0.3, 1) * calm;
      e.yaw = ease(e.yaw, e.to * (1 - this.talking * 0.8), 9);
      const flick = Math.sin(e.flick * Math.PI * 3) * (1 - e.flick) * calm;
      bones[`ear${SIDES[i]}`].rotation.set(-0.05 + e.yaw * 0.22 - flick * 0.16, out * (e.yaw + flick * 0.28), out * (e.yaw * 0.16 + flick * 0.12 + this.talking * 0.03 * Math.sin(t * 2 + i)), 'YXZ');
    }

    const { pose } = this;
    if (pose) {
      for (const [bone, turn] of Object.entries(pose.turns)) bones[bone].rotation.set(...(turn as [number, number, number]));
      hips.position.y = rest.hips.y + (pose.lift ?? 0);
    }
    this.follow(dt, speed, t, lively);
    for (const [half, whole] of HALVES) bones[half].quaternion.slerpQuaternions(this.half.identity(), bones[whole].quaternion, 0.5);

    // Blinking: shut fast, open slower, and sometimes twice.
    if (this.clock > this.blinkAt) {
      this.blinking = 0;
      this.blinkAt = this.clock + (Math.random() < 0.14 ? 0.32 : way.blink * (0.45 + Math.random() * 1.1) * (scenery.calm ? 1.5 : 1));
    }
    this.blinking = Math.min(1, this.blinking + dt / 0.22);
    const b = this.blinking;
    const shut = b < 0.3 ? b / 0.3 : b < 0.42 ? 1 : 1 - smoothstep(b, 0.42, 1);
    this.show({
      // Lids follow eyes that look down.
      blink: Math.max(shut, clamp(-eyePitch * 1.2, 0, 0.3)),
      jaw: this.jaw * this.lips.open * 0.62,
      wide: this.lips.wide * 0.8,
      round: this.lips.round * 0.9,
      smile: clamp(0.2 + drift(t * 0.3, 11) * 0.14 - this.lips.round * 0.2, 0, 1),
      brows: clamp(drift(t * 1.6, 12) * 0.35 * say + drift(t * 0.5, 13) * 0.08, 0, 1),
    });
  }

  /** What hangs: the tail, and a skirt pushed by the legs under it. */
  private follow(dt: number, speed: number, t: number, lively: number): void {
    const { bones, way, going: go, pose } = this;
    const up = pose?.tail ?? 0;
    this.swish += dt * way.quick * (1.1 + speed * 1.2 + this.talking * 0.7);
    for (let i = 1; i <= TAIL; i++) {
      const k = i / TAIL;
      // A slow wave runs down it, wider towards the tip, and the tip has a mind of its own.
      const wave = Math.sin(this.swish * 1.5 - k * 2.6) * (0.03 + 0.09 * k) + Math.sin(this.swish * 0.6 - k * 1.3 + 2) * 0.05;
      const tip = Math.max(0, k - 0.6) * drift(t * 1.7, 21) * 0.7;
      bones[`tail${i}`].rotation.set(
        -up * (1.15 - k * 0.5) * 0.28 - (i < 4 ? 0.09 * go : 0) + Math.sin(this.swish * 1.1 - k * 2) * 0.025 * way.tail,
        (wave * way.tail + tip) * lively, 0);
    }
    if (!this.skirted) return;
    const thigh = { L: bones.thighL.rotation, R: bones.thighR.rotation };
    const shin = { L: bones.shinL.rotation, R: bones.shinR.rotation };
    const stiff = 90, damp = 11;
    for (let i = 0; i < ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2;
      const front = Math.cos(a), left = Math.sin(a);
      const byLeft = clamp(0.5 + left * 0.8, 0, 1);
      const pitch = thigh.L.x * byLeft + thigh.R.x * (1 - byLeft);
      const low = pitch + shin.L.x * byLeft + shin.R.x * (1 - byLeft);
      const fore = clamp(0.5 + front * 0.75, 0, 1);
      // A knee that comes up takes the cloth before it along; the cloth behind it stays.
      const top = pitch > 0 ? pitch * lerp(0.25, lerp(0.8, 1, smoothstep(pitch, 0.5, 1)), fore) : pitch * lerp(0.85, 0.25, fore);
      const fall = Math.sin(this.swish * 1.3 + i) * 0.012 - go * 0.05;
      const bottom = front >= 0 ? Math.max(fall, lerp(fall, low + 0.06, fore)) : Math.min(fall, lerp(low - 0.05, fall, fore));
      const sideways = (thigh.L.z * byLeft + thigh.R.z * (1 - byLeft)) * Math.abs(left);
      for (const [k, want] of [[0, top], [1, bottom]] as const) {
        const h = this.hang[i * 2 + k];
        if (dt) { h.v += ((want - h.at) * stiff - h.v * damp) * dt; h.at += h.v * dt; }
        // Cloth may swing away from a leg, never into it.
        if (front > 0.3) h.at = Math.max(h.at, want - 0.04);
        if (front < -0.3) h.at = Math.min(h.at, want + 0.04);
        if (pose) { h.at = want; h.v = 0; }
      }
      bones[`hang${i}a`].rotation.set(this.hang[i * 2].at, 0, sideways);
      bones[`hang${i}b`].rotation.set(this.hang[i * 2 + 1].at - this.hang[i * 2].at, 0, -sideways * 0.6);
    }
  }

  /** Sets the face as it is. Pictures and tests use it too. */
  show(face: Partial<Record<Morph, number>>): void {
    for (const { mesh, at } of this.faces) for (const m of LIFE_MORPHS) if (at[m] !== undefined && face[m] !== undefined) mesh.morphTargetInfluences![at[m]] = face[m];
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    about.delete(this);
    this.object.removeFromParent();
    this.skeleton?.dispose();
    this.object.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      // The copies made to light them (light.ts), not the ones everybody shares.
      if (mesh.isSkinnedMesh && !(mesh.material as Life).userData.shared) (mesh.material as Life).dispose();
    });
    release(this.id);
  }
}
