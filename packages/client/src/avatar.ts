/**
 * "Pip": an original little lantern robot that hovers by the player, or a friend shaped like a player that walks beside them.
 * Either looks at what it thinks you mean, emotes, and darts at creatures when it helps in a fight.
 */
import * as THREE from 'three';
import { lanternLight, lanternSwell } from './lantern';
import { PIP_FIGHT, type Emote, type Vec3, type World } from '@speech-craft/shared';
import { PipFriend } from './pip-friend';
import { textSprite } from './sprites';
import type { Settings } from './settings';

/** Seconds a strike is seen for, and the dart that goes with it. */
const STRIKE = 0.3;

export type Mood = 'idle' | 'listening' | 'thinking' | Emote;

const CORE: Record<Mood, number> = {
  idle: 0xffd76a, neutral: 0xffd76a, happy: 0xffd76a, listening: 0x7ff0c0, thinking: 0xb99bff, confused: 0xffa44d,
  excited: 0xff86b6, sorry: 0x7fa8ff,
};

const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const cube = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
};

interface Eye { open: THREE.Mesh; arc: THREE.Group }

export class Avatar {
  readonly root = new THREE.Group(); // position and facing
  private body = new THREE.Group(); // tilt, hop, spin
  private core = basic(CORE.idle);
  /** The mood's colour, before any flicker. */
  private colour = new THREE.Color(CORE.idle);
  private halo = basic(0xfff2a8, { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  private shine = 0;
  /** How strongly the lantern should flicker, 0 to 1. */
  flicker = 0;
  private eyes: Eye[] = [];
  private bulb: THREE.Mesh;
  private dots = new THREE.Group();
  private ring: THREE.Mesh;
  private question: THREE.Group;
  private hands: THREE.Mesh[] = [];
  private zzz = new THREE.Group();
  /** Out of hearts: it curls up by its player. */
  asleep = false;
  /** While it can get hurt, it stands further out in a fight, to draw creatures away. */
  brave = false;
  private beam: THREE.Mesh;
  private sparkles = new THREE.Group();
  private marks = new THREE.Group(); // what a mood adds around the head
  private friend: PipFriend;
  private bolt: THREE.Mesh;
  private burst = new THREE.Group();
  private struck = -Infinity;
  /** The creature being fought, or null. */
  fighting: { at: Vec3 } | null = null;
  look: Settings['pipLook'] = 'lantern';
  private mood: Mood = 'idle';
  private moodUntil = 0;
  private moodStart = 0;
  private focus: THREE.Vector3 | null = null;
  private focusUntil = 0;
  private clock = 0;
  private placed = false;
  visible = true;

  constructor(private readonly scene: THREE.Scene) {
    const shell = basic(0x3c4a6b);
    this.body.add(cube(0.62, 0.56, 0.56, this.core), cube(1, 0.95, 0.9, this.halo));
    for (const x of [-0.33, 0.33]) for (const z of [-0.3, 0.3]) this.body.add(cube(0.08, 0.66, 0.08, shell, x, 0, z));
    this.body.add(cube(0.76, 0.1, 0.7, shell, 0, 0.35, 0), cube(0.76, 0.1, 0.7, shell, 0, -0.35, 0), cube(0.06, 0.18, 0.06, shell, 0, 0.49, 0));
    this.bulb = cube(0.13, 0.13, 0.13, basic(0xff6f91), 0, 0.62, 0);
    this.body.add(this.bulb, cube(0.58, 0.38, 0.04, basic(0xfff6dc), 0, 0.02, 0.29));
    const ink = basic(0x1d2433);
    for (const x of [-0.14, 0.14]) {
      const open = cube(0.11, 0.17, 0.03, ink, x, 0.04, 0.32);
      open.add(cube(0.04, 0.05, 0.01, basic(0xffffff), 0.02, 0.04, 0.02));
      const arc = new THREE.Group();
      const a = cube(0.1, 0.035, 0.03, ink, -0.036, 0, 0);
      const b = cube(0.1, 0.035, 0.03, ink, 0.036, 0, 0);
      a.rotation.z = 0.7;
      b.rotation.z = -0.7;
      arc.add(a, b);
      arc.position.set(x, 0.05, 0.32);
      this.body.add(open, arc);
      this.eyes.push({ open, arc });
    }
    for (const x of [-0.52, 0.52]) {
      const hand = cube(0.14, 0.14, 0.14, shell, x, -0.18, 0.05);
      this.hands.push(hand);
      this.body.add(hand);
    }
    for (let i = 0; i < 3; i++) this.dots.add(cube(0.1, 0.1, 0.1, basic(0xffffff), Math.cos((i * Math.PI * 2) / 3) * 0.62, 0, Math.sin((i * Math.PI * 2) / 3) * 0.62));
    this.dots.position.y = 0.75;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 6, 32), basic(0x7ff0c0, { transparent: true, opacity: 0.8 }));
    this.question = new THREE.Group();
    const white = basic(0xffffff);
    for (const [x, y] of [[-0.08, 0.2], [0, 0.26], [0.08, 0.2], [0.04, 0.12], [0, 0.05], [0, -0.09]]) this.question.add(cube(0.07, 0.07, 0.07, white, x, y, 0));
    this.question.position.set(0.45, 0.75, 0);
    this.friend = new PipFriend(this.core);
    this.marks.add(this.dots, this.ring, this.question);
    this.root.add(this.body, this.friend.figure, this.marks);

    const light = () => basic(0xfff2a8, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const boltGeometry = new THREE.CylinderGeometry(0.05, 0.02, 1, 6, 1, true);
    boltGeometry.rotateX(Math.PI / 2);
    this.bolt = new THREE.Mesh(boltGeometry, light());
    for (let i = 0; i < 6; i++) this.burst.add(cube(0.1, 0.1, 0.1, light()));
    this.bolt.visible = this.burst.visible = false;

    const beamGeometry = new THREE.CylinderGeometry(0.02, 0.07, 1, 8, 1, true);
    beamGeometry.rotateX(Math.PI / 2);
    this.beam = new THREE.Mesh(beamGeometry, basic(0xfff2a8, { transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    for (let i = 0; i < 24; i++) this.sparkles.add(cube(0.09, 0.09, 0.09, basic(i % 2 ? 0xfff2a8 : 0xffffff, { transparent: true })));
    for (let i = 0; i < 3; i++) this.zzz.add(textSprite('z', 0.2 + i * 0.07, '#cfe6ff', 'rgba(0,0,0,0)'));
    this.root.visible = this.beam.visible = this.sparkles.visible = this.zzz.visible = false; // until the first update
    scene.add(this.root, this.beam, this.sparkles, this.bolt, this.burst, this.zzz);
  }

  /** For another player's Pip, which gets a name of its own. */
  unnamed(): void { this.friend.tag.visible = false; }

  /** The parts that things are put on, for each look. */
  get parts() { return { lantern: this.body, hands: this.hands, friend: this.friend }; }

  /** A hit on what it is fighting. */
  strike(): void { this.struck = this.clock; }

  dispose(): void {
    this.friend.person.dispose();
    this.scene.remove(this.zzz);
    for (const z of this.zzz.children as THREE.Sprite[]) { z.material.map?.dispose(); z.material.dispose(); }
    for (const part of [this.root, this.beam, this.sparkles, this.bolt, this.burst]) {
      this.scene.remove(part);
      part.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
    }
  }

  setMood(mood: Mood, seconds = Infinity): void {
    if (mood !== this.mood) this.moodStart = this.clock;
    this.mood = mood;
    this.moodUntil = this.clock + seconds;
  }

  /** Look at (and drift toward) the thing the helper thinks the player means. */
  lookAtThing(position: Vec3 | null, seconds = 4): void {
    this.focus = position ? new THREE.Vector3(position[0] + 0.5, position[1] + 0.5, position[2] + 0.5) : null;
    this.focusUntil = this.clock + seconds;
  }

  get headPosition(): THREE.Vector3 {
    return this.root.position.clone().add(new THREE.Vector3(0, this.look === 'friend' ? 1.9 : 0.55, 0));
  }

  /** `world` and `feet` are only needed for the friend, which walks. */
  update(dt: number, eye: THREE.Vector3, yaw: number, world?: World, feet?: Vec3): void {
    this.clock += dt;
    const t = this.clock;
    if (t > this.moodUntil) this.setMood('idle');
    if (t > this.focusUntil) this.focus = null;
    const mood = this.mood;
    const age = t - this.moodStart;
    const walks = this.look === 'friend' && !!world && !!feet;

    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    // Walking, it keeps a little further off, or it would be under the player's nose.
    const home = eye.clone().addScaledVector(forward, walks ? 4.2 : 2.7).addScaledVector(right, walks ? 1.5 : 1.6);
    home.y -= 0.25;
    let target = home;
    const foe = !this.asleep && this.fighting ? new THREE.Vector3(...this.fighting.at) : null;
    const acting = !foe && this.focus && mood !== 'thinking' && mood !== 'listening';
    if (this.asleep) {
      target = eye.clone().addScaledVector(forward, 3).addScaledVector(right, walks ? 0.4 : 1.2);
      target.y = (feet ? feet[1] : eye.y - 1.62) + 0.35;
    } else if (foe) {
      // Beside the creature, so as not to stand in the way of it, but never far from the player.
      const toward = foe.clone().sub(eye).setY(0);
      const distance = toward.length();
      toward.normalize();
      const side = new THREE.Vector3(-toward.z, 0, toward.x);
      const out = this.brave ? PIP_FIGHT.out : walks ? 4 : 2.8;
      const away = toward.multiplyScalar(Math.max(out, distance)).addScaledVector(side, this.brave ? PIP_FIGHT.side : 1.7).clampLength(0, PIP_FIGHT.leash);
      target = eye.clone().add(away);
      target.y = foe.y + 0.9;
    } else if (acting) {
      // Fly part of the way toward the spot, staying where the player can see it.
      const toward = this.focus!.clone().sub(eye).setY(0);
      const distance = toward.length();
      // Stay inside the player's view, even when the spot is off to one side.
      const angle = Math.atan2(toward.dot(right), toward.dot(forward));
      const seen = THREE.MathUtils.clamp(angle, -0.6, 0.6);
      const range = THREE.MathUtils.clamp(distance - 2.5, 3, 9);
      target = eye.clone()
        .addScaledVector(forward, Math.cos(seen) * range)
        .addScaledVector(right, Math.sin(seen) * range + 0.8);
      target.y = eye.y + 0.4;
    }
    const strike = (t - this.struck) / STRIKE;
    const lookAt = foe ?? (this.asleep || mood === 'listening' || !this.focus ? eye : this.focus);
    const smooth = 1 - Math.exp(-8 * dt);
    this.body.visible = !walks;
    this.friend.figure.visible = walks;
    this.root.scale.setScalar(walks ? 1 : 0.55);
    this.marks.scale.setScalar(walks ? 0.6 : 1);
    this.marks.position.y = walks ? 1.05 : 0;
    if (walks) {
      this.friend.walk(dt, world, target, feet, foe ? 9 : 7, this.root.position);
      // Turns on the spot to face it, standing upright.
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(this.root.position.x - lookAt.x, this.root.position.z - lookAt.z));
      this.root.quaternion.slerp(turn, smooth);
      this.placed = false;
    } else {
      this.friend.reset();
      // Snap after teleports rather than flying across the world.
      if (!this.placed || this.root.position.distanceTo(eye) > 20) { this.root.position.copy(home); this.placed = true; }
      this.root.position.lerp(target, 1 - Math.exp(-(foe ? 9 : acting ? 3.5 : 6) * dt));
      const aim = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(lookAt, this.root.position, new THREE.Vector3(0, 1, 0)));
      this.root.quaternion.slerp(aim, smooth);
    }
    this.drawStrike(strike, foe, walks ? 0.9 : 0);

    // Body language.
    const hop = mood === 'excited' || mood === 'happy' ? Math.abs(Math.sin(age * 9)) * Math.max(0, 1 - age / 1.6) * 0.45 : 0;
    this.body.position.y = Math.sin(t * 2.2) * 0.07 + hop - (mood === 'sorry' ? 0.12 : 0);
    this.body.rotation.set(
      mood === 'sorry' ? 0.3 : mood === 'thinking' ? -0.2 : 0,
      mood === 'excited' && age < 0.8 ? (age / 0.8) * Math.PI * 2 : mood === 'thinking' ? Math.sin(t * 3) * 0.35 : 0,
      mood === 'confused' ? 0.32 : mood === 'thinking' ? Math.sin(t * 2) * 0.18 : 0,
    );
    this.hands.forEach((h, i) => {
      h.position.y = mood === 'excited' ? 0.1 + Math.sin(t * 14 + i * Math.PI) * 0.12 : -0.18 + Math.sin(t * 2.2 + i * 2) * 0.04;
    });

    // A quick dart at it and back.
    if (foe && strike < 1) this.body.position.z = Math.sin(strike * Math.PI) * 1.1;
    else this.body.position.z = 0;
    this.friend.pose(mood, age, !!acting || (!!foe && strike < 1), this.asleep);
    if (this.asleep) {
      this.body.position.y = Math.sin(t * 1.4) * 0.03;
      this.body.rotation.set(0.25, 0, 0.45);
      this.hands.forEach((h) => { h.position.y = -0.24; });
    }

    const blink = t % 3.7 > 3.55 ? 0.12 : 1;
    const arcs = !this.asleep && (mood === 'happy' || mood === 'excited');
    this.eyes.forEach(({ open, arc }, i) => {
      open.visible = !arcs;
      arc.visible = arcs;
      let sx = 1;
      let sy = blink;
      if (mood === 'listening') { sx = 1.2; sy = 1.2 * blink; }
      if (mood === 'confused') { sx = sy = i === 0 ? 1.35 : 0.65; }
      if (mood === 'sorry') sy = 0.45;
      if (this.asleep) sy = 0.14;
      open.scale.set(sx, sy, 1);
      open.position.y = mood === 'thinking' ? 0.1 : 0.04;
    });

    this.colour.lerp(new THREE.Color(CORE[mood]), 1 - Math.exp(-10 * dt));
    // Eased, so that it never jumps as ore comes and goes.
    this.shine += (this.flicker - this.shine) * (1 - Math.exp(-1.2 * dt));
    this.core.color.copy(this.colour).multiplyScalar(lanternLight(this.shine, t) * (this.asleep ? 0.6 : 1));
    this.halo.opacity = this.shine * lanternSwell(t) * 0.35;
    this.halo.visible = this.halo.opacity > 0.01;
    this.bulb.scale.setScalar(1 + (mood === 'thinking' ? Math.abs(Math.sin(t * 8)) * 0.6 : 0));
    this.dots.visible = mood === 'thinking';
    this.dots.rotation.y = t * 4;
    this.ring.visible = mood === 'listening';
    this.ring.scale.setScalar(1 + (t % 1) * 0.45);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 1 - (t % 1);
    this.question.visible = mood === 'confused';

    this.root.visible = this.visible;
    this.zzz.visible = this.visible && this.asleep;
    if (this.zzz.visible) {
      this.zzz.position.copy(this.root.position);
      this.zzz.position.y += walks ? 0.8 : 0.35;
      this.zzz.children.forEach((z, i) => {
        const phase = (t * 0.35 + i / 3) % 1;
        z.position.set(0.15 + phase * 0.35, phase * 0.8, 0);
        (z as THREE.Sprite).material.opacity = Math.min(1, (1 - phase) * 2);
      });
    }
    const showBeam = this.visible && !!acting;
    this.beam.visible = this.sparkles.visible = showBeam;
    if (showBeam) {
      const from = this.root.position.clone();
      if (walks) from.y += 0.9;
      this.beam.position.copy(from).add(this.focus!).multiplyScalar(0.5);
      this.beam.scale.set(1, 1, from.distanceTo(this.focus!));
      this.beam.lookAt(this.focus!);
      this.sparkles.children.forEach((s, i) => {
        const phase = (t * 0.8 + i / this.sparkles.children.length) % 1;
        const a = i * 2.4 + t;
        s.position.set(this.focus!.x + Math.cos(a) * (0.4 + (i % 4) * 0.35), this.focus!.y - 0.4 + phase * 2.6, this.focus!.z + Math.sin(a) * (0.4 + (i % 4) * 0.35));
        ((s as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - phase;
      });
    }
  }
  /** A short line of light to the creature and a few sparks, fading once. Small, so nothing flashes. */
  private drawStrike(k: number, foe: THREE.Vector3 | null, up: number): void {
    this.bolt.visible = this.burst.visible = this.visible && !!foe && k < 1;
    if (!this.bolt.visible) return;
    const from = this.root.position.clone();
    from.y += up;
    this.bolt.position.copy(from).add(foe!).multiplyScalar(0.5);
    this.bolt.scale.set(1, 1, from.distanceTo(foe!));
    this.bolt.lookAt(foe!);
    (this.bolt.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    this.burst.children.forEach((s, i) => {
      const a = (i * Math.PI) / 3;
      s.position.set(foe!.x + Math.cos(a) * k * 0.6, foe!.y + (i % 2 ? 0.3 : -0.1) * k, foe!.z + Math.sin(a) * k * 0.6);
      ((s as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k;
    });
  }
}
