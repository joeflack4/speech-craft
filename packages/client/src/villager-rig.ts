/**
 * A villager of any age who talks, in the game's own style. They are drawn with the pieces a player is made of
 * (person-shape.ts), in a player's size, and a `Frame` then fits the drawing to the age: shorter, rounder, stooped. The
 * whole of them is one mesh in one draw call, and what moves in the face are morphs of it.
 */
import * as THREE from 'three';
import { look as scenery } from './look';
import { ALL_BONES, ARM, HEAD, HEAD_SIZE, HIP, SHOULDER, Shape, pieces, type AnyBone } from './person-shape';
import { giveBack, skin, take } from './person';

type V = [number, number, number];
const { sin, cos, abs, min, max, PI, hypot } = Math;
const { smooth, lerp } = pieces;

/** What the face can do, each from 0 to 1. `round` draws the lips together, `shut` closes the eyes. */
export const MOVES = ['open', 'round', 'brow', 'shut'] as const;
export type Face = Record<(typeof MOVES)[number], number>;

/** The size of a body. A player's is hip 0.42, neck 0.93 and 1 for the rest. */
export interface Frame {
  /** Heights of the hip and of the top of the trunk. */
  hip: number; neck: number;
  /** The head's size by width, height and depth. */
  head: V;
  trunk: number; shoulder: number;
  leg: number; foot: number;
  arm: { thick: number; long: number };
  /** How far forward the neck has come with the years. */
  stoop?: number;
  /** How much wider the head is at a height from -1 to 1. */
  cheek?: (y: number) => number;
}

/** How somebody carries themselves. */
export interface Manner {
  /** 1 is a grown person. Faster is livelier. */
  pace: number;
  /** How much head and hands join in with what is said. */
  lively: number;
  /** Seconds a blink takes. */
  blink: number;
  /** Where the hands are while they stand, left and right, from where they hang. */
  hands?: [V, V];
  /** Long skirts take short steps. */
  stride?: number;
  /** A stick in the right hand. */
  stick?: boolean;
}

export interface Drawing { frame: Frame; manner: Manner; draw: (s: Shape, face: Face) => void }

// ---------- from a player's size to theirs ----------

interface Fit { pivots: Record<AnyBone, V>; place: (bone: AnyBone, p: V) => V; hand: V; arm: number }
function fitOf(f: Frame): Fit {
  const bend = (f.stoop ?? 0) / (f.neck - f.hip) ** 2;
  const lean = ([x, y, z]: V): V => { const d = max(0, y - f.hip); return [x, y - bend * d * d * 0.22, z - bend * d * d]; };
  const up = (y: number) => (y < HIP[1] ? (y * f.hip) / HIP[1] : f.hip + ((y - HIP[1]) * (f.neck - f.hip)) / (0.93 - HIP[1]));
  const trunk = ([x, y, z]: V): V => lean([x * f.trunk, up(y), z * f.trunk]);
  const [, ny, nz] = lean([0, f.neck, 0]);
  const head: V = [0, ny + 0.34 * f.head[1], nz - (f.stoop ?? 0) * 0.25];
  const shoulder = lean([SHOULDER[0] * f.shoulder, up(SHOULDER[1]), 0]);
  const hip = HIP[0] * f.trunk;
  const [low, ankle] = [0.1, 0.1 * f.foot];
  const side = (x: number, [a, b, c]: V): V => [x * a, b, c];
  return {
    pivots: { body: [0, 0, 0], head, eyes: head, lids: head, armL: side(-1, shoulder), armR: shoulder, legL: [-hip, f.hip, 0], legR: [hip, f.hip, 0], prop: [0, 0, 0] },
    arm: ARM * f.arm.long,
    hand: [shoulder[0] + 0.077 * f.arm.thick, shoulder[1] - 0.273 * f.arm.long, shoulder[2] - 0.02],
    place(bone, p) {
      if (bone === 'prop') return p;
      if (bone === 'body') return trunk(p);
      if (bone === 'armL' || bone === 'armR') {
        const x = bone === 'armL' ? -1 : 1;
        return [x * shoulder[0] + (p[0] - x * SHOULDER[0]) * f.arm.thick, shoulder[1] + (p[1] - SHOULDER[1]) * f.arm.long, shoulder[2] + p[2] * f.arm.thick];
      }
      if (bone === 'legL' || bone === 'legR') {
        const x = bone === 'legL' ? -1 : 1;
        const k = lerp(f.foot, f.leg, smooth(0.08, 0.16, p[1]));
        return [x * hip + (p[0] - x * HIP[0]) * k, p[1] < low ? p[1] * f.foot : ankle + ((p[1] - low) * (f.hip - ankle)) / (HIP[1] - low), p[2] * k];
      }
      const y = (p[1] - HEAD) / HEAD_SIZE[1];
      return [p[0] * f.head[0] * (f.cheek?.(y) ?? 1), head[1] + (p[1] - HEAD) * f.head[1], head[2] + p[2] * f.head[2]];
    },
  };
}

/** How high above the ground an empty hand hangs. */
export const handHeight = (f: Frame): number => fitOf(f).hand[1];

/** Moves every corner, and turns each normal as the surface under it turns. */
function warp(s: Shape, move: (bone: AnyBone, p: V) => V): void {
  const e = 1e-4;
  for (let i = 0; i < s.pos.length; i += 3) {
    const bone = ALL_BONES[s.bone[i / 3]];
    const p = s.pos.slice(i, i + 3) as V;
    const at = move(bone, p);
    const [a, b, c] = [0, 1, 2].map((d) => { const q: V = [...p]; q[d] += e; const m = move(bone, q); return [(m[0] - at[0]) / e, (m[1] - at[1]) / e, (m[2] - at[2]) / e] as V; });
    const cross = (u: V, v: V): V => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
    const [x, y, z] = s.normal.slice(i, i + 3);
    const n = [0, 1, 2].map((d) => x * bc[d] + y * ca[d] + z * ab[d]);
    const l = hypot(...n) || 1;
    for (let d = 0; d < 3; d++) { s.pos[i + d] = at[d]; s.normal[i + d] = n[d] / l; }
  }
}

/** The jaw goes down with the mouth, and the chin and a beard with it. */
const jaw = (open: number) => (bone: AnyBone, p: V): V => (bone === 'head' && p[2] < 0
  ? [p[0], p[1] - open * 0.026 * smooth(-0.17, -0.34, p[1] - HEAD) * smooth(0.02, 0.2, -p[2]), p[2]] : p);

const still: Face = { open: 0, round: 0, brow: 0, shut: 0 };
function drawn({ draw }: Drawing, { place }: Fit, face: Face): Shape {
  const s = new Shape();
  draw(s, face);
  const low = jaw(face.open);
  warp(s, (bone, p) => place(bone, low(bone, p)));
  return s;
}

/** The mesh of somebody at rest, and how far each corner goes for each thing the face does. */
export function geometryOf(drawing: Drawing): THREE.BufferGeometry {
  const fit = fitOf(drawing.frame);
  const rest = drawn(drawing, fit, still);
  const moved = MOVES.map((move) => drawn(drawing, fit, { ...still, [move]: 1 }));
  // A closed mouth has no inside to draw or to light, so those come from the open one.
  const g = moved[0].geometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rest.pos, 3));
  g.morphTargetsRelative = true;
  g.morphAttributes.position = moved.map((s, i) => Object.assign(new THREE.Float32BufferAttribute(s.pos.map((n, k) => n - rest.pos[k]), 3), { name: MOVES[i] }));
  return g;
}

// ---------- alive ----------

export class Talker {
  /** Feet at the origin, facing -z. */
  readonly root = new THREE.Group();
  /** From the ground to the top of the hair. */
  readonly height: number;
  readonly mesh: THREE.SkinnedMesh;
  private readonly bones: Record<AnyBone, THREE.Bone>;
  private readonly fit: Fit;
  private readonly manner: Manner;
  private readonly hands: [THREE.Vector3, THREE.Vector3];
  private clock = Math.random() * 60;
  private readonly beat = 2.9 + Math.random() * 1.9;
  private step = 0;
  private stride = 0;
  /** How wide the mouth is now, and how much they are in the middle of saying something. */
  private open = 0;
  private talk = 0;
  private gone = false;

  /** Those with one `key` share one shape. */
  constructor(private readonly key: string, drawing: Drawing) {
    this.fit = fitOf(drawing.frame);
    this.manner = drawing.manner;
    const { pivots, hand } = this.fit;
    this.bones = Object.fromEntries(ALL_BONES.map((name) => [name, Object.assign(new THREE.Bone(), { name })])) as Record<AnyBone, THREE.Bone>;
    for (const name of ALL_BONES) {
      const inHead = name === 'eyes' || name === 'lids';
      if (!inHead) this.bones[name].position.set(...pivots[name]);
      (inHead ? this.bones.head : this.root).add(this.bones[name]);
    }
    this.root.updateMatrixWorld(true);
    const geometry = take(key, () => ({ geometry: () => geometryOf(drawing) })).solid;
    geometry.computeBoundingBox();
    this.height = geometry.boundingBox!.max.y;
    this.mesh = new THREE.SkinnedMesh(geometry, skin);
    this.mesh.bind(new THREE.Skeleton(ALL_BONES.map((name) => this.bones[name])), new THREE.Matrix4());
    // Nobody is further from their middle than this, however they reach.
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.height / 2, 0), this.height * 0.75);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
    this.hands = [new THREE.Vector3(-hand[0], hand[1], hand[2]), new THREE.Vector3(...hand)];
    this.live(0, { speed: 0, mouth: 0 });
  }

  private face(move: (typeof MOVES)[number], much: number): void { this.mesh.morphTargetInfluences![MOVES.indexOf(move)] = much; }

  live(dt: number, { speed, mouth }: { speed: number; mouth: number }): void {
    const { pace, lively, blink, stick } = this.manner;
    const calm = scenery.calm;
    this.clock += dt;
    const t = this.clock * pace;
    const toward = (now: number, to: number, rate: number) => { const n = now + (to - now) * (1 - Math.exp(-rate * dt)); return abs(n - to) < 0.002 ? to : n; };
    const loud = min(1, max(0, mouth));
    // Opens faster than it closes, as sounds do.
    this.open = toward(this.open, loud, loud > this.open ? 32 : 20);
    this.talk = toward(this.talk, loud > 0.04 ? 1 : 0, loud > 0.04 ? 5 : 1.6);
    const say = calm ? this.talk * 0.35 : this.talk;
    this.face('open', this.open);
    this.face('round', this.open * (0.5 + 0.5 * sin(t * 8.3 + 2 * sin(t * 3.1))) * 0.9);
    this.face('brow', say * lively * max(0, 0.35 + 0.65 * sin(t * 2.1 + sin(t * 0.9))));
    // Shut for a moment, now and then twice.
    const every = this.beat / (calm ? 0.5 : 1);
    const since = this.clock % every;
    const again = Math.floor(this.clock / every) % 4 === 1 ? blink * 1.5 : 0;
    const lid = (from: number) => { const k = (since - from) / blink; return k > 0 && k < 1 ? min(1, 1.6 * sin(k * PI)) : 0; };
    const shut = max(lid(0), again ? lid(again) : 0);
    this.face('shut', shut);
    this.bones.eyes.scale.setScalar(shut > 0.9 ? 0.0001 : 1);
    this.bones.lids.scale.setScalar(shut > 0.9 ? 1 : 0.0001);

    const going = min(1, speed / 2.2);
    this.stride = toward(this.stride, going, 10);
    this.step += dt * (4.5 + min(speed, 7) * 1.25) * min(1, going * 4) * lerp(1, pace, 0.6);
    const wide = this.stride * (calm ? 0.5 : 1);
    const swing = sin(this.step) * wide;
    const breath = calm ? 0 : sin(t * 1.9) * (1 - wide * 0.7);
    const { pivots, hand } = this.fit;
    const { body, head, legL, legR, prop } = this.bones;
    const stepping = swing * 0.8 * (this.manner.stride ?? 1);
    legL.rotation.x = stepping;
    legR.rotation.x = -stepping;
    // The lively ones can't stand still while they talk.
    const bounce = calm ? 0 : say * max(0, lively - 1) * 0.03 * abs(sin(t * 2.6));
    const bob = abs(cos(this.step)) * wide * 0.035 + bounce;
    const sway = calm ? 0 : sin(t * 0.61) * 0.012 * (1 - wide) + say * lively * 0.02 * sin(t * 1.3);
    body.position.y = bob * 0.8;
    body.scale.set(1 + breath * 0.007, 1 + breath * 0.007, 1 + breath * 0.014);
    body.rotation.set(-0.05 * wide, swing * 0.1, sway * 0.5);
    const nod = say * lively;
    head.position.set(-sway * 0.7, pivots.head[1] + bob + breath * 0.006, pivots.head[2]);
    head.rotation.set(
      nod * (0.045 * sin(t * 5.3) * (0.5 + 0.5 * sin(t * 1.1)) + 0.03 * sin(t * 2.2)) + (calm ? 0 : 0.012 * sin(t * 0.47)),
      nod * 0.075 * sin(t * 1.45) + (calm ? 0 : 0.05 * sin(t * 0.37) * (1 - wide)),
      (calm ? 0 : sin(t * 0.53) * 0.022) + nod * 0.04 * sin(t * 1.9 + 1) + swing * 0.02,
    );

    this.hands.forEach((to, i) => {
      const side = i ? 1 : -1;
      const [ox, oy, oz] = this.manner.hands?.[i] ?? [0, 0, 0];
      const rests = 1 - min(1, this.stride * 1.6);
      const arc = i ? swing : -swing;
      const holds = stick && i === 1;
      // One hand, then the other, goes up and out to make the point.
      const point = holds ? 0 : say * lively * smooth(0.1, 0.95, sin(t * 1.15 + i * 2.4)) * (1 - wide);
      const beat = point * 0.025 * sin(t * 5.3);
      const open = 1 - min(1, point * 1.1);
      const reach = this.fit.arm / ARM;
      to.set(
        side * (hand[0] + wide * 0.02 + breath * 0.003 + point * 0.035 * reach) + ox * rests * open,
        hand[1] + bob + abs(arc) * 0.05 + oy * rests * open + (point * 0.15 + beat) * reach,
        hand[2] - arc * 0.21 * reach * (holds ? 0.5 : 1) + oz * rests * open - point * 0.17 * reach,
      );
      const bone = this.bones[i ? 'armR' : 'armL'];
      const at = pivots[i ? 'armR' : 'armL'];
      bone.position.set(at[0] - sway * 0.4, at[1] + bob * 0.8, at[2]);
      const way = to.clone().sub(bone.position);
      bone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), way.clone().normalize());
      bone.scale.set(1, THREE.MathUtils.clamp(way.length() / this.fit.arm, 0.85, 1.45), 1);
      if (holds) {
        // Its end stays on the ground, and it leans with the step.
        prop.position.copy(to);
        prop.rotation.set(-arc * 0.35 - 0.05 * (1 - wide), 0, 0.05);
        prop.position.y += 0.02;
      }
    });
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.root.removeFromParent();
    giveBack(this.key);
    this.mesh.skeleton.dispose();
    // The copy made to light them, not the one everybody shares.
    if (this.mesh.material !== skin) (this.mesh.material as THREE.Material).dispose();
  }
}
