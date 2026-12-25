/** How Pip's own things look on it, on both of its looks. */
import * as THREE from 'three';
import { ARMOR_MATERIALS, itemDef } from '@speech-craft/shared';
import { dress } from './armor-art';
import type { Avatar } from './avatar';
import { model } from './features/tools';

const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

/** Little pieces for the lantern robot, which has no arms or legs to speak of. Its face is toward +z. */
function lanternPieces(id: string): THREE.Mesh[] {
  const armor = itemDef(id)?.armor;
  if (!armor) return [];
  const colour = ARMOR_MATERIALS.find((m) => m.id === armor.material)!.colour;
  const main = new THREE.MeshLambertMaterial({ color: colour });
  const dark = new THREE.MeshLambertMaterial({ color: shade(colour, 0.6) });
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    return mesh;
  };
  if (armor.slot === 'helmet') return [box(0.86, 0.13, 0.8, main, 0, 0.42, 0), box(0.6, 0.1, 0.54, main, 0, 0.52, 0), box(0.9, 0.04, 0.84, dark, 0, 0.34, 0)];
  if (armor.slot === 'chest') return [box(0.8, 0.13, 0.74, main, 0, -0.23, 0), box(0.14, 0.14, 0.05, dark, 0, -0.23, 0.38), ...[-0.4, 0.4].map((x) => box(0.14, 0.26, 0.4, main, x, 0.08, 0))];
  if (armor.slot === 'legs') return [box(0.84, 0.1, 0.78, dark, 0, -0.37, 0), box(0.5, 0.08, 0.5, main, 0, -0.44, 0)];
  return [-0.2, 0.2].flatMap((x) => [box(0.22, 0.16, 0.3, main, x, -0.54, 0.05), box(0.24, 0.05, 0.34, dark, x, -0.63, 0.06)]);
}

function held(id: string, size: number, at: [number, number, number], turn: [number, number, number]): THREE.Object3D | null {
  const thing = id ? model(id) : null;
  thing?.scale.setScalar(size);
  thing?.position.set(...at);
  thing?.rotation.set(...turn);
  return thing;
}

/** Puts the items on, in the order of PIP_SLOTS with '' for none. Returns how to take them off again. */
export function wearOn(pip: Avatar, gear: readonly string[]): () => void {
  const [weapon = '', tool = '', ...armor] = gear;
  const { lantern, hands, friend } = pip.parts;
  const added: THREE.Object3D[] = [];
  const put = (on: THREE.Object3D, thing: THREE.Object3D | null) => { if (thing) { on.add(thing); added.push(thing); } };

  const pieces = armor.flatMap(lanternPieces);
  for (const piece of pieces) put(lantern, piece);
  put(hands[0], held(weapon, 0.8, [-0.08, 0.3, 0.12], [0, -0.5, 0.5]));
  put(lantern, held(tool, 0.75, [0.12, 0.1, -0.42], [0, Math.PI, 0]));

  const undress = dress({ body: friend.body, head: friend.head }, armor);
  put(friend.hands[1], held(weapon, 0.7, [0.08, 0.28, -0.13], [0, Math.PI / 2 - 0.85, 0.5]));
  put(friend.body, held(tool, 0.65, [0, 0.82, 0.42], [0, 0, 0]));

  return () => {
    undress();
    for (const thing of added) thing.removeFromParent();
    for (const piece of pieces) { piece.geometry.dispose(); (piece.material as THREE.Material).dispose(); }
  };
}
