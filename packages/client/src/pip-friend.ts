/**
 * Pip as a friend: a person as players are, in lantern colours, walking about on the ground.
 * This is all drawing: the server knows nothing of where Pip is.
 */
import * as THREE from 'three';
import { isWet, bodyBumps, readLook, STARTER, type Look, type Vec3, type World } from '@speech-craft/shared';
import { Person } from './person';
import { coloursOf } from './person-shape';
import { textSprite } from './sprites';

/** Hair as bright as its light, and the dark blue of its lantern to wear. */
const PIP_LOOK: Look = { ...readLook(''), hair: 1, eyes: 2, mouth: 0, cheeks: 0, outfit: 7, hat: 0 };
const PIP_COLOURS = {
  ...coloursOf(STARTER), skin: new THREE.Color(0xffe3bd), hair: new THREE.Color(0xffc845), eye: new THREE.Color(0xd98a1f),
  main: new THREE.Color(0x3c4a6b), second: new THREE.Color(0xffd76a), shoes: new THREE.Color(0x3c4a6b),
};

const WIDTH = 0.5;
const TALL = 1.3;
const JUMP = 8.6;
const GRAVITY = 26;
/** Further than this behind, and it hops to the player. */
const LEFT_BEHIND = 12;
const HOP_SECONDS = 0.45;

export class PipFriend {
  readonly person = new Person(PIP_LOOK, { name: 'pip', colours: PIP_COLOURS });
  readonly figure = this.person.root;
  readonly head = this.person.head;
  /** The name over its head. */
  readonly tag = textSprite('Pip', 0.24);
  readonly hands = this.person.hands;
  readonly body = this.person.body;
  private readonly pos: Vec3 = [0, 0, 0]; // feet
  private vy = 0;
  private onGround = false;
  private walking = false;
  /** Something is in its right hand. */
  armed = false;
  private since = 0;
  private stuck = 0;
  private placed = false;
  private readonly lamp = new THREE.Group();
  private hop?: { from: Vec3; age: number };
  private nextHop = 0;
  private clock = 0;

  /** `glow` is the lantern's own light, so that the two looks change colour together. */
  constructor(glow: THREE.Material) {
    // A little lantern on top and a glowing heart.
    const shell = new THREE.MeshBasicMaterial({ color: 0x3c4a6b });
    const box = (w: number, h: number, d: number, material: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.y = y;
      this.lamp.add(mesh);
    };
    box(0.2, 0.19, 0.2, glow, 0.13);
    box(0.27, 0.05, 0.27, shell, 0.02);
    box(0.26, 0.05, 0.26, shell, 0.25);
    box(0.05, 0.08, 0.05, shell, 0.3);
    this.lamp.position.y = 0.43;
    this.lamp.scale.setScalar(1.2);
    this.head.add(this.lamp);
    const outline = new THREE.Shape().moveTo(0, -0.075).bezierCurveTo(-0.12, 0.01, -0.075, 0.09, 0, 0.04).bezierCurveTo(0.075, 0.09, 0.12, 0.01, 0, -0.075);
    const heart = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: 0.03, bevelEnabled: false }), glow);
    heart.position.set(0, 0.7, -0.232);
    heart.scale.setScalar(1.3);
    this.body.add(heart);
    this.tag.position.y = 2.35;
    this.figure.add(this.tag);
    this.figure.scale.setScalar(0.8);
  }

  /** Where it is next time: no walking there from where it was. */
  reset(): void { this.placed = false; }

  /** Walks toward `goal`, and writes where it is now into `out`. */
  walk(dt: number, world: World, goal: THREE.Vector3, feet: Vec3, speed: number, out: THREE.Vector3): void {
    this.clock += dt;
    this.since = dt;
    const get = (x: number, y: number, z: number) => world.getBlock(x, y, z);
    const hits = (x: number, y: number, z: number) => bodyBumps(get, [x, y, z], WIDTH, TALL);
    const wet = (x: number, y: number, z: number) => isWet(world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
    const [x, y, z] = this.pos;
    const away = Math.hypot(x - feet[0], z - feet[2]);
    const deep = wet(x, y + 0.8, z);
    const lost = away > LEFT_BEHIND || y < 0 || this.stuck > 2 || deep;
    if (!this.placed || ((lost || Math.abs(y - feet[1]) > 8) && this.clock >= this.nextHop)) {
      this.nextHop = this.clock + 1.5;
      const spot = this.ground(get, goal, feet) ?? this.ground(get, new THREE.Vector3(...feet), feet);
      // Off a player who is flying high, it simply waits below.
      if (!this.placed || lost || (spot && Math.abs(spot[1] - feet[1]) + 3 < Math.abs(y - feet[1]))) {
        if (spot || !this.placed || away > LEFT_BEHIND) {
          if (this.placed) this.hop = { from: [...this.pos], age: 0 };
          this.pos.splice(0, 3, ...(spot ?? [goal.x, feet[1], goal.z]));
          this.vy = 0;
          this.stuck = 0;
          this.placed = true;
        }
      }
    }

    const dx = goal.x - this.pos[0];
    const dz = goal.z - this.pos[2];
    const d = Math.hypot(dx, dz);
    // Not forever shuffling about: it sets off when a step behind, and then goes all the way.
    this.walking = d > (this.walking ? 0.25 : 0.9);
    let blocked = false;
    if (this.walking) {
      const step = Math.min(d, speed * dt);
      for (const [axis, by] of [[0, (dx / d) * step], [2, (dz / d) * step]] as const) {
        const next: Vec3 = [...this.pos];
        next[axis] += by;
        if (!hits(...next)) { this.pos[axis] = next[axis]; continue; }
        blocked = true;
        // Up one block with a simple jump.
        if (this.onGround && !hits(next[0], next[1] + 1.05, next[2])) this.vy = JUMP;
      }
    }
    this.stuck = blocked ? this.stuck + dt : 0;

    if (wet(this.pos[0], this.pos[1] + 0.3, this.pos[2])) this.vy = Math.max(this.vy, 2);
    this.vy = Math.max(-20, this.vy - GRAVITY * dt);
    const down = this.pos[1] + this.vy * dt;
    const hit = hits(this.pos[0], down, this.pos[2]);
    this.onGround = !!hit && this.vy <= 0;
    if (hit) {
      if (this.vy <= 0) this.pos[1] = hit[4];
      this.vy = 0;
    } else this.pos[1] = down;

    out.set(...this.pos);
    if (this.hop) {
      this.hop.age += dt;
      const k = Math.min(1, this.hop.age / HOP_SECONDS);
      out.set(...this.hop.from).lerp(new THREE.Vector3(...this.pos), k);
      out.y += Math.sin(k * Math.PI) * 1.2;
      if (k >= 1) this.hop = undefined;
    }
  }

  /** Somewhere dry to stand at these x and z, at the player's height or below. */
  private ground(get: (x: number, y: number, z: number) => number, at: THREE.Vector3, feet: Vec3): Vec3 | undefined {
    for (let y = Math.floor(feet[1]) + 2; y > Math.max(1, feet[1] - 48); y--) {
      if (bodyBumps(get, [at.x, y, at.z], WIDTH, TALL)) continue;
      if (!bodyBumps(get, [at.x, y - 0.1, at.z], WIDTH, 0.1)) continue;
      return isWet(get(Math.floor(at.x), y, Math.floor(at.z))) ? undefined : [at.x, y, at.z];
    }
    return undefined;
  }

  /** With a helmet on, the lantern has to go. */
  wear(armor: readonly string[]): void {
    this.person.wear(armor);
    this.lamp.visible = !armor.some((id) => id.endsWith('_helmet'));
  }

  /** Arms and head. `point` raises an arm toward what is meant. */
  pose(mood: string, age: number, point: boolean, asleep = false): void {
    const t = this.clock;
    this.figure.rotation.z = 0;
    this.tag.position.set(0, 2.35, 0);
    if (!this.figure.visible) return;
    const [left, right] = this.hands;
    left.userData.busy = asleep || mood === 'excited';
    right.userData.busy = left.userData.busy || point || this.armed;
    this.person.live(this.since, { speed: this.walking ? 5 : 0, ...(asleep ? { pose: 'lie' as const } : {}) });
    if (asleep) {
      // Its name stays above it, though it lies on its side.
      this.tag.position.set(1.17, 0.26, 0);
      // Curled on its side, breathing slowly.
      this.hands.forEach((h, i) => h.position.set(i ? 0.1 : -0.1, 0.72, -0.26));
      this.person.reach();
      this.figure.position.y = 0.3 + Math.sin(t * 1.4) * 0.02;
      this.figure.rotation.set(0, 0, 1.35);
      this.head.rotation.set(-0.3, 0, -0.12);
      return;
    }
    if (mood === 'excited') this.hands.forEach((h, i) => h.position.set(i ? 0.42 : -0.42, 0.88 + Math.sin(t * 14 + i * Math.PI) * 0.1, -0.12));
    else if (this.armed) right.position.set(0.29, 0.585, -0.17);
    if (point) right.position.set(0.26, 0.86, -0.3);
    this.person.reach();
    const hop = mood === 'excited' || mood === 'happy' ? Math.abs(Math.sin(age * 9)) * Math.max(0, 1 - age / 1.6) * 0.45 : 0;
    this.figure.position.y = hop;
    this.figure.rotation.y = mood === 'excited' && age < 0.8 ? (age / 0.8) * Math.PI * 2 : 0;
    this.head.rotation.set(
      mood === 'sorry' ? -0.45 : mood === 'thinking' ? 0.2 : 0,
      mood === 'thinking' ? Math.sin(t * 3) * 0.35 : 0,
      mood === 'confused' ? 0.3 : mood === 'thinking' ? Math.sin(t * 2) * 0.15 : 0,
    );
  }
}
