/** A person to put in a scene: one skinned mesh for the whole of them, and how they stand, walk, sit, hold and blink. */
import * as THREE from 'three';
import { writeLook, type Look, type Vec3 } from '@speech-craft/shared';
import { look as scenery } from './look';
import { ARM, BONES, HEAD, PIVOTS, buildOf, makeShape, pivotsOf, type Bone, type Build, type Colours, type Shape } from './person-shape';

/** A little brighter than the land, so that faces read. Copied for each person who stands in the world, to take the light there (light.ts). */
export const skin = new THREE.MeshLambertMaterial({ color: new THREE.Color(1.16, 1.15, 1.13), vertexColors: true, side: THREE.DoubleSide, userData: { shared: true } });
const shine = new THREE.MeshBasicMaterial({ vertexColors: true, userData: { shared: true } });

/** Those who look the same share one shape. It goes when the last of them does: `take` it once, and `giveBack` once. */
interface Kept { solid: THREE.BufferGeometry; glow?: THREE.BufferGeometry; users: number }
const shapes = new Map<string, Kept>();
export function take(key: string, make: () => { geometry(): THREE.BufferGeometry; glow?: Shape }): Kept {
  let kept = shapes.get(key);
  if (!kept) {
    const made = make();
    shapes.set(key, (kept = { solid: made.geometry(), ...(made.glow?.count ? { glow: made.glow.geometry() } : {}), users: 0 }));
  }
  kept.users++;
  return kept;
}
export function giveBack(key: string): void {
  const kept = shapes.get(key);
  if (!kept || --kept.users) return;
  kept.solid.dispose();
  kept.glow?.dispose();
  shapes.delete(key);
}
/** How many shapes are in use, for tests. */
export const shapesKept = (): number => shapes.size;

/** Where an empty hand hangs. */
const REST: Vec3 = [0.262, 0.522, -0.02];
/** Nobody is further from their middle than this, however they lie or reach. */
const AROUND = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5);

/** How somebody moves just now. `speed` is in blocks a second. */
export interface Doing { speed: number; pose?: 'sit' | 'lie' }

export class Person {
  /** Feet at the origin, facing -z. */
  readonly root = new THREE.Group();
  readonly body: THREE.Bone;
  readonly head: THREE.Bone;
  /** Left and right, for things to hold. The arms reach for them. A feature that puts one somewhere sets `userData.busy`. */
  readonly hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  private readonly bones: Record<Bone, THREE.Bone>;
  private readonly mesh: THREE.SkinnedMesh;
  private readonly bright: THREE.SkinnedMesh;
  private readonly build: Build;
  private key = '';
  private worn: readonly string[] = [];
  private step = 0;
  private stride = 0;
  private clock: number;
  /** Not every pair of eyes blinks at once. */
  private readonly beat: number;

  /** `own` is for somebody whose colours are not in the lists; `name` then keeps their shape apart from others'. */
  constructor(readonly look: Look, private readonly own?: { name: string; colours: Colours; more?: (s: Shape) => void }) {
    this.build = buildOf(look);
    const pivots = pivotsOf(this.build);
    this.bones = Object.fromEntries(BONES.map((name) => [name, Object.assign(new THREE.Bone(), { name })])) as Record<Bone, THREE.Bone>;
    for (const name of BONES) {
      const on = name === 'eyes' || name === 'lids' ? this.bones.head : this.root;
      const [x, y, z] = pivots[name];
      const from = on === this.root ? [0, 0, 0] : PIVOTS.head;
      this.bones[name].position.set(x - from[0], y - from[1], z - from[2]);
      on.add(this.bones[name]);
    }
    this.body = this.bones.body;
    this.head = this.bones.head;
    const out = REST[0] + this.build.hand;
    this.hands.forEach((hand, i) => hand.position.set(i ? out : -out, REST[1], REST[2]));
    this.root.add(...this.hands);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(BONES.map((name) => this.bones[name]));
    const none = new THREE.BufferGeometry();
    this.mesh = new THREE.SkinnedMesh(none, skin);
    this.bright = new THREE.SkinnedMesh(none, shine);
    for (const mesh of [this.mesh, this.bright]) {
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = AROUND;
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
    }
    this.clock = Math.random() * 60;
    this.beat = 3.1 + Math.random() * 1.8;
    this.wear([]);
    this.blink(false);
    this.reach();
  }

  /** Puts armor on, by item id, instead of what was there. */
  wear(worn: readonly string[]): void {
    const key = `${this.own?.name ?? writeLook(this.look)} ${worn.join()}`;
    if (key === this.key) return;
    const before = this.key;
    this.key = key;
    this.worn = worn;
    const kept = take(key, () => { const { shape, glow } = makeShape(this.look, this.worn, this.own?.colours, this.own?.more); return { geometry: () => shape.geometry(), glow }; });
    this.mesh.geometry = kept.solid;
    this.bright.visible = !!kept.glow;
    if (kept.glow) this.bright.geometry = kept.glow;
    if (before) giveBack(before);
  }

  /** Eyes shut or open. */
  blink(shut: boolean): void {
    this.bones.eyes.scale.setScalar(shut ? 0.0001 : 1);
    this.bones.lids.scale.setScalar(shut ? 1 : 0.0001);
  }

  /** Turns the arms so that they end in the hands, wherever those are now. */
  reach(): void {
    this.hands.forEach((hand, i) => {
      const bone = this.bones[i ? 'armR' : 'armL'];
      const to = hand.position.clone().sub(bone.position);
      bone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().normalize());
      // A soft little arm stretches a bit.
      bone.scale.set(1, THREE.MathUtils.clamp(to.length() / ARM, 0.85, 1.45), 1);
    });
  }

  /** One frame of being alive. */
  live(dt: number, { speed, pose }: Doing): void {
    this.clock += dt;
    const t = this.clock;
    const calm = scenery.calm;
    const going = pose ? 0 : Math.min(1, speed / 3.2);
    this.stride += (going - this.stride) * (1 - Math.exp(-10 * dt));
    this.step += dt * (4.5 + Math.min(speed, 7) * 1.25) * Math.min(1, going * 4);
    const wide = this.stride * (calm ? 0.5 : 1);
    const swing = Math.sin(this.step) * wide;
    const breath = calm ? 0 : Math.sin(t * 1.9) * (1 - wide * 0.7);
    const { legL, legR, body, head } = this.bones;

    legL.rotation.set(pose === 'sit' ? 1.42 : swing * 0.8, 0, pose === 'sit' ? -0.1 : 0);
    legR.rotation.set(pose === 'sit' ? 1.42 : -swing * 0.8, 0, pose === 'sit' ? 0.1 : 0);
    const bob = Math.abs(Math.cos(this.step)) * wide * 0.035;
    body.position.y = bob * 0.8;
    body.scale.set(1 + breath * 0.006, 1 + breath * 0.008, 1 + breath * 0.012);
    body.rotation.set(-0.05 * wide, swing * 0.1, 0);
    head.position.y = HEAD + bob + breath * 0.006;
    head.rotation.z = calm ? 0 : Math.sin(t * 0.53) * 0.022 + swing * 0.02;

    const { hand: more, shoulder } = this.build;
    this.hands.forEach((hand, i) => {
      if (hand.userData.busy) return;
      const side = i ? 1 : -1;
      const to = i ? swing : -swing;
      if (pose === 'sit') hand.position.set(side * (0.2 + more), 0.55, -0.2);
      else if (pose === 'lie') hand.position.set(side * (0.27 + more), 0.53, -0.05);
      else hand.position.set(side * (REST[0] + more + wide * 0.02 + breath * 0.003), REST[1] + Math.abs(to) * 0.05 + bob, REST[2] - to * 0.21);
    });
    for (const [bone, side] of [['armL', -1], ['armR', 1]] as const) this.bones[bone].position.set(side * (PIVOTS.armR[0] + shoulder), PIVOTS.armR[1] + bob * 0.8, 0);
    this.reach();
    const every = this.beat * (calm ? 2 : 1);
    this.blink(pose === 'lie' || t % every > every - 0.13);
  }

  dispose(): void {
    this.root.removeFromParent();
    if (this.key) giveBack(this.key);
    this.key = '';
    this.mesh.skeleton.dispose();
    // The copies made to light it, not the ones everybody shares.
    for (const mesh of [this.mesh, this.bright]) if (mesh.material !== skin && mesh.material !== shine) (mesh.material as THREE.Material).dispose();
  }
}
