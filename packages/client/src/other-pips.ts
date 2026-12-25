/** Other players' Pips: each near its player, in the look that player chose, with their name on it. */
import * as THREE from 'three';
import { EYE_HEIGHT, type Vec3, type World } from '@speech-craft/shared';
import { Avatar } from './avatar';
import type { Batch } from './batch';
import { CellLight } from './light';
import { people } from './remote';
import { textSprite } from './sprites';

export type PipLook = 'lantern' | 'friend';
/** Pips further off than this are not drawn. */
const SEEN = 64;

interface Other { name: string; pip: Avatar; tag: THREE.Sprite; light: CellLight }

const shapes = new Map<string, THREE.BufferGeometry>();
/** Gives parts of the same shape one geometry, so that the batch draws them together. */
function share(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry & { parameters?: object }>;
    if (!mesh.isMesh || mesh.geometry.type === 'BoxGeometry' || !mesh.geometry.parameters) return;
    const key = `${mesh.geometry.type} ${JSON.stringify(mesh.geometry.parameters)}`;
    let shape = shapes.get(key);
    if (!shape) {
      shapes.set(key, (shape = mesh.geometry));
      shape.userData.shared = true;
    } else mesh.geometry = shape;
  });
}

export class OtherPips {
  private readonly looks = new Map<string, PipLook>();
  private readonly drawn = new Map<string, Other>();

  look(id: string, look: PipLook | null): void {
    if (look) this.looks.set(id, look);
    else this.looks.delete(id);
  }

  get(id: string): Avatar | undefined { return this.drawn.get(id)?.pip; }

  point(id: string, at: Vec3): void {
    const pip = this.get(id);
    pip?.setMood('happy', 3);
    pip?.lookAtThing(at, 4);
  }

  /** On entering a world. */
  clear(batch: Batch): void {
    for (const id of [...this.drawn.keys()]) this.drop(id, batch);
    this.looks.clear();
  }

  private drop(id: string, batch: Batch): void {
    const other = this.drawn.get(id)!;
    this.drawn.delete(id);
    batch.remove(other.pip.root);
    other.pip.dispose();
    other.tag.removeFromParent();
    other.tag.material.map?.dispose();
    other.tag.material.dispose();
  }

  update(dt: number, scene: THREE.Scene, batch: Batch, world: World, from: Vec3, show: boolean, foe: (id: string) => { at: Vec3 } | null): void {
    const seen = (id: string) => {
      const at = people.get(id)?.group.position;
      const now = this.drawn.get(id);
      // Somebody who is another character now has their name on their Pip changed too.
      return show && this.looks.has(id) && !!at && (!now || now.name === people.get(id)!.name) && Math.hypot(at.x - from[0], at.z - from[2]) <= SEEN;
    };
    for (const id of [...this.drawn.keys()]) if (!seen(id)) this.drop(id, batch);
    for (const [id, look] of this.looks) {
      if (!seen(id)) continue;
      const { name, group } = people.get(id)!;
      let other = this.drawn.get(id);
      if (!other) {
        const pip = new Avatar(scene);
        pip.unnamed();
        share(pip.root);
        batch.add(pip.root);
        const tag = textSprite(`${name}'s Pip`, 0.18);
        scene.add(tag);
        this.drawn.set(id, (other = { name, pip, tag, light: new CellLight() }));
      }
      const { pip, tag, light } = other;
      pip.look = look;
      pip.fighting = foe(id);
      const eye = group.position.clone();
      eye.y += EYE_HEIGHT;
      pip.update(dt, eye, group.rotation.y, world, group.position.toArray());
      const at = pip.root.position;
      light.at(at.x, at.y + 0.5, at.z, dt);
      light.on(pip.root);
      tag.position.copy(at).y += look === 'friend' ? (pip.asleep ? 1.1 : 1.9) : 0.55;
    }
  }
}
