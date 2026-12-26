/** Other players: each in the look they picked, with name tags and smooth movement. */
import * as THREE from 'three';
import { lookFor, playerBox, rayBoxes, readLook, type PlayerInfo, type PlayerState, type Vec3 } from '@speech-craft/shared';
import type { Caster } from './blobs';
import { CellLight } from './light';
import { Person } from './person';
import { textSprite } from './sprites';

interface Remote {
  info: PlayerInfo; group: THREE.Group; person: Person; tag: THREE.Sprite; target: PlayerState; light: CellLight; from: THREE.Vector3;
  /** Seconds of red left since they were hurt. */
  flash: number;
  out: boolean;
}
const FLASH = 0.25;
const RED = new THREE.Color(0xff2a2a);

/** Who is sitting or lying down, and where: on a seat, or on a bed by its foot. */
export const poses = new Map<string, { kind: 'sit' | 'lie'; cell: Vec3; yaw: number }>();
/** The figures of the other players, to be dressed. */
export const figures = new Map<string, Person>();
/** Each one's right hand, for features to put things in. */
export const hands = new Map<string, THREE.Group>();
/** Their names, and where they are and which way they face. */
export const people = new Map<string, { name: string; group: THREE.Group }>();

/** A big head nods less than the player looks up or down, or hair and chin would go through the shoulders. */
const NOD = 0.6;

export class Remotes {
  private players = new Map<string, Remote>();
  constructor(private scene: THREE.Scene) {}

  add(info: PlayerInfo): void {
    this.remove(info.id);
    const group = new THREE.Group();
    const person = new Person(readLook(info.look, lookFor(info.id)));
    const tag = textSprite(info.name, 0.24);
    tag.position.y = 2.2;
    hands.set(info.id, person.hands[1]);
    figures.set(info.id, person);
    people.set(info.id, { name: info.name, group });
    group.add(person.root, tag);
    group.position.set(...info.pos);
    group.rotation.y = info.yaw;
    this.scene.add(group);
    this.players.set(info.id, { info, group, person, tag, target: info, light: new CellLight(), from: group.position.clone(), flash: 0, out: false });
  }

  /** Somebody is another character from now on. They stay where they are. */
  change(id: string, name: string, look: string): void {
    const p = this.players.get(id);
    if (!p) return;
    const { x, y, z } = p.group.position;
    const { target } = p;
    this.add({ ...p.info, ...target, name, look, pos: [x, y, z], yaw: p.group.rotation.y });
    this.move(id, target);
  }

  move(id: string, state: PlayerState): void {
    const p = this.players.get(id);
    if (p) p.target = state;
  }

  /** Somebody was hurt: they show red for a moment. Returns where they are. */
  hurt(id: string): Vec3 | undefined {
    const p = this.players.get(id);
    if (!p) return;
    p.flash = FLASH;
    return p.group.position.toArray();
  }

  /** Somebody is out of hearts, or back. */
  out(id: string, out: boolean): void {
    const p = this.players.get(id);
    if (p) p.out = out;
  }

  /** The other player under the crosshair, closer than `reach`: not one who is out of hearts or asleep. */
  pick(origin: Vec3, dir: Vec3, reach: number): { id: string; distance: number } | null {
    let best: { id: string; distance: number } | null = null;
    for (const [id, { group, out }] of this.players) {
      const pose = poses.get(id);
      if (out || pose?.kind === 'lie') continue;
      const distance = rayBoxes(playerBox(!!pose), group.position.toArray(), origin, dir)?.t;
      if (distance !== undefined && distance <= (best?.distance ?? reach)) best = { id, distance };
    }
    return best;
  }

  remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.scene.remove(p.group);
    p.person.dispose();
    p.tag.material.map?.dispose();
    p.tag.material.dispose();
    this.players.delete(id);
    hands.delete(id);
    figures.delete(id);
    people.delete(id);
  }

  get count(): number { return this.players.size; }

  /** Who casts a soft shadow, and how wide. */
  casters(into: Caster[]): Caster[] {
    for (const [id, { group }] of this.players) if (!poses.has(id)) into.push([group.position.x, group.position.y, group.position.z, 0.45]);
    return into;
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-12 * dt);
    for (const [id, remote] of this.players) {
      const { group, person, tag, target, light, from } = remote;
      const pose = poses.get(id);
      const sitting = pose?.kind === 'sit';
      const lying = pose?.kind === 'lie';
      const figure = person.root;
      // Lying on their back, head on the pillow; sitting a little up and forward, legs out in front.
      figure.rotation.x = lying ? Math.PI / 2 - 0.14 : 0;
      figure.position.set(0, lying ? 0.77 : sitting ? 0.2 : 0, lying ? -0.35 : sitting ? -0.06 : 0);
      person.hands[1].visible = !lying;
      tag.position.y = lying ? 1.7 : 2.2;
      from.copy(group.position);
      if (pose) {
        group.position.set(pose.cell[0] + 0.5, pose.cell[1], pose.cell[2] + 0.5);
        group.rotation.y = pose.yaw;
        person.head.rotation.x = lying ? 0 : target.pitch * NOD;
      } else {
        group.position.lerp(new THREE.Vector3(...target.pos), k);
        const turn = Math.atan2(Math.sin(target.yaw - group.rotation.y), Math.cos(target.yaw - group.rotation.y));
        group.rotation.y += turn * k;
        person.head.rotation.x += (target.pitch * NOD - person.head.rotation.x) * k;
      }
      person.live(dt, { speed: dt > 0 ? Math.min(8, Math.hypot(group.position.x - from.x, group.position.z - from.z) / dt) : 0, pose: pose?.kind });
      light.at(group.position.x, group.position.y + 1, group.position.z, dt);
      // Each time, for what has just been put in its hand.
      light.on(group);
      if (remote.flash > 0) {
        remote.flash = Math.max(0, remote.flash - dt);
        // Their own materials by now: lighting them made a copy of what people share.
        person.root.traverse((o) => {
          const material = (o as THREE.Mesh).material;
          if (material instanceof THREE.MeshLambertMaterial) material.emissive.set(0).lerp(RED, remote.flash / FLASH);
        });
      }
    }
  }
}
