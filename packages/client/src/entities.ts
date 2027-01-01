/** Draws the server's entities with smooth movement, a red flash when hit, and a small bow-out when beaten. */
import * as THREE from 'three';
import { entityKind, entitySize, rayToEntity, type EntityChange, type EntityView, type Vec3 } from '@speech-craft/shared';
import { Batch } from './batch';
import type { Caster } from './blobs';
import { entityModels, type EntityModel } from './hooks';
import { CellLight } from './light';

interface Drawn { view: EntityView; group: THREE.Group; model: EntityModel; light: CellLight; flash: number; speed: number; glows: { material: THREE.MeshLambertMaterial; own: THREE.Color }[] }

/** Stands in for a kind without a model. */
function plainModel(entity: EntityView): EntityModel {
  const kind = entityKind(entity.kind);
  const [w, h] = [kind?.width ?? 1, kind?.height ?? 1];
  const object = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshLambertMaterial({ color: 0xc58cff }));
  object.position.y = h / 2;
  return { object };
}

const FLASH = 0.25;
const LEAVE = 0.45;
const RED = new THREE.Color(0xff2a2a);

export class Entities {
  readonly views = new Map<string, EntityView>();
  private readonly drawn = new Map<string, Drawn>();
  private leaving: { group: THREE.Group; model: EntityModel; left: number }[] = [];
  private time = 0;
  readonly batch: Batch;

  constructor(private readonly scene: THREE.Scene) {
    this.batch = new Batch(scene);
  }

  add(view: EntityView): void {
    this.remove(view.id, false);
    let model: EntityModel;
    try { model = (entityModels.get(view.kind) ?? plainModel)(view); } catch (err) { console.error(`model for ${view.kind} failed:`, err); model = plainModel(view); }
    const group = new THREE.Group();
    group.add(model.object);
    group.position.set(...view.pos);
    group.rotation.y = view.yaw;
    const light = new CellLight();
    light.on(model.object);
    const glows: Drawn['glows'] = [];
    model.object.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      for (const m of Array.isArray(material) ? material : [material]) if (m instanceof THREE.MeshLambertMaterial) glows.push({ material: m, own: m.emissive.clone() });
    });
    this.scene.add(group);
    this.batch.add(group);
    this.views.set(view.id, view);
    this.drawn.set(view.id, { view, group, model, light, flash: 0, speed: 0, glows });
  }

  change({ id, ...change }: EntityChange): void {
    const view = this.views.get(id);
    if (view) Object.assign(view, change);
  }

  hit(id: string, hp: number): void {
    const drawn = this.drawn.get(id);
    if (!drawn) return;
    drawn.view.hp = hp;
    drawn.flash = FLASH;
  }

  remove(id: string, died: boolean): void {
    const drawn = this.drawn.get(id);
    if (!drawn) return;
    this.views.delete(id);
    this.drawn.delete(id);
    if (died) this.leaving.push({ group: drawn.group, model: drawn.model, left: LEAVE });
    else this.discard(drawn.group, drawn.model);
  }

  private discard(group: THREE.Group, model: EntityModel): void {
    this.scene.remove(group);
    this.batch.remove(group);
    model.dispose?.();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      // What many share, such as an item's picture, stays.
      if (!mesh.geometry?.userData.shared) mesh.geometry?.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (!m?.userData.shared) m?.dispose();
    });
  }

  /** Who casts a soft shadow, and how wide. */
  casters(into: Caster[]): Caster[] {
    for (const { view, group } of this.drawn.values()) {
      const kind = entityKind(view.kind);
      if (!kind || (kind.flies && !kind.grounded) || kind.item || kind.planted) continue;
      into.push([group.position.x, group.position.y, group.position.z, kind.width * entitySize(view) * 0.7]);
    }
    return into;
  }

  /** The entity under the crosshair, closer than `reach`. */
  pick(origin: Vec3, dir: Vec3, reach: number): { entity: EntityView; distance: number } | null {
    let best: { entity: EntityView; distance: number } | null = null;
    for (const entity of this.views.values()) {
      const kind = entityKind(entity.kind);
      if ((kind?.flies && !kind.pick) || kind?.item || kind?.planted) continue;
      const distance = rayToEntity(entity, origin, dir);
      if (distance !== null && distance <= (best?.distance ?? reach)) best = { entity, distance };
    }
    return best;
  }

  /** Call each frame once the camera is in place. */
  draw(camera: THREE.Camera): void { this.batch.draw(camera); }

  update(dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-14 * dt);
    for (const d of this.drawn.values()) {
      const { view, group, model } = d;
      const target = new THREE.Vector3(...view.pos);
      if (group.position.distanceTo(target) > 8) group.position.copy(target);
      else group.position.lerp(target, k);
      group.rotation.y += Math.atan2(Math.sin(view.yaw - group.rotation.y), Math.cos(view.yaw - group.rotation.y)) * k;
      d.speed += (Math.hypot(view.vel[0], view.vel[2]) - d.speed) * k;
      // The light at its middle.
      d.light.at(group.position.x, group.position.y + Math.min(1, (entityKind(view.kind)?.height ?? 1) / 2), group.position.z, dt);
      if (d.flash > 0) {
        d.flash = Math.max(0, d.flash - dt);
        for (const { material, own } of d.glows) material.emissive.copy(own).lerp(RED, d.flash / FLASH);
      }
      try { model.update?.(view, dt, { speed: d.speed, time: this.time }); } catch (err) { console.error(`model for ${view.kind} failed:`, err); model.update = undefined; }
    }
    this.leaving = this.leaving.filter((l) => {
      l.left -= dt;
      if (l.left <= 0) { this.discard(l.group, l.model); return false; }
      if (l.model.leaving) l.model.leaving(l.left / LEAVE, dt);
      else {
        l.group.scale.setScalar(l.left / LEAVE);
        l.group.rotation.z += dt * 4;
      }
      return true;
    });
  }
}
