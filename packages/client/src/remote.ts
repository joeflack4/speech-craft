/** Other players: little round explorer bots, one colour each, with name tags and smooth movement. */
import * as THREE from 'three';
import { hash, type PlayerInfo, type PlayerState } from '@speech-craft/shared';
import { CellLight } from './light';
import { textSprite } from './sprites';

interface Remote { group: THREE.Group; head: THREE.Group; target: PlayerState; light: CellLight }

const lit = (color: THREE.ColorRepresentation) => new THREE.MeshLambertMaterial({ color });
function place(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}
const ball = (radius: number, material: THREE.Material, x = 0, y = 0, z = 0) => place(new THREE.SphereGeometry(radius, 16, 12), material, x, y, z);

/** A stable colour from the player id, kept bright and apart from its neighbours. */
export function playerHue(id: string): number {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) | 0;
  return (hash(3, n) + Number(id.replace(/\D/g, '')) * 0.381966) % 1;
}

export const colours = (hue: number) => ({ suit: new THREE.Color().setHSL(hue, 0.72, 0.56), accent: new THREE.Color().setHSL((hue + 0.45) % 1, 0.8, 0.62) });

/** A player's figure, feet at the origin of the body, facing -z. */
export interface Figure { body: THREE.Group; head: THREE.Group }
export function explorer(wears: { suit: THREE.Color; accent: THREE.Color }): Figure & { hands: THREE.Mesh[] } {
  const suit = lit(wears.suit);
  const accent = lit(wears.accent);
  const cream = lit(0xfff2d8);
  const ink = new THREE.MeshBasicMaterial({ color: 0x1f2544 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const body = new THREE.Group();
  const head = new THREE.Group();

  head.position.y = 1.32;
  head.add(ball(0.4, suit));
  // A cream face plate with big eyes. The front is -z.
  const face = ball(0.3, cream, 0, -0.01, -0.17);
  face.scale.set(1.05, 0.85, 0.75);
  head.add(face);
  for (const x of [-0.11, 0.11]) head.add(ball(0.07, ink, x, 0.02, -0.38), ball(0.022, white, x + 0.025, 0.05, -0.44));
  head.add(place(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 6), ink, 0, 0.48, 0), ball(0.085, accent, 0, 0.63, 0));
  for (const x of [-0.4, 0.4]) head.add(ball(0.1, accent, x, 0, 0));

  body.add(
    place(new THREE.CapsuleGeometry(0.24, 0.22, 6, 14), suit, 0, 0.66, 0),
    ball(0.09, cream, 0, 0.7, -0.21),
    place(new THREE.BoxGeometry(0.34, 0.36, 0.2), accent, 0, 0.72, 0.28),
  );
  const palms = [-0.37, 0.37].map((x) => ball(0.11, cream, x, 0.64, 0));
  body.add(...palms);
  for (const x of [-0.16, 0.16]) {
    const foot = ball(0.14, ink, x, 0.12, -0.04);
    foot.scale.set(1, 0.75, 1.35);
    body.add(foot, place(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), accent, x, 0.3, 0));
  }
  return { body, head, hands: palms };
}

/** Each other player's right hand, for features to put things in. */
export const hands = new Map<string, THREE.Group>();
/** And their figure, to be dressed. */
export const figures = new Map<string, Figure>();

export class Remotes {
  private players = new Map<string, Remote>();
  constructor(private scene: THREE.Scene) {}

  add(info: PlayerInfo): void {
    this.remove(info.id);
    const group = new THREE.Group();
    const { body, head } = explorer(colours(playerHue(info.id)));
    const tag = textSprite(info.name, 0.24);
    tag.position.y = 2.25;
    const hand = new THREE.Group();
    hand.position.set(0.37, 0.64, 0);
    hands.set(info.id, hand);
    figures.set(info.id, { body, head });
    group.add(body, head, tag, hand);
    group.position.set(...info.pos);
    this.scene.add(group);
    this.players.set(info.id, { group, head, target: info, light: new CellLight() });
  }

  move(id: string, state: PlayerState): void {
    const p = this.players.get(id);
    if (p) p.target = state;
  }

  remove(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    this.scene.remove(p.group);
    this.players.delete(id);
    hands.delete(id);
    figures.delete(id);
  }

  get count(): number { return this.players.size; }

  update(dt: number): void {
    const k = 1 - Math.exp(-12 * dt);
    for (const { group, head, target, light } of this.players.values()) {
      group.position.lerp(new THREE.Vector3(...target.pos), k);
      light.at(group.position.x, group.position.y + 1, group.position.z, dt);
      // Each time, for what has just been put in its hand.
      light.on(group);
      const turn = Math.atan2(Math.sin(target.yaw - group.rotation.y), Math.cos(target.yaw - group.rotation.y));
      group.rotation.y += turn * k;
      head.rotation.x += (target.pitch - head.rotation.x) * k;
    }
  }
}
