/**
 * Draws the plain boxes and balls that entities are made of together: one call for each shape instead of one for each
 * part. The parts stay in their models, where they are moved and coloured as before, on a layer the camera doesn't see;
 * each frame their places, colours, flashes and light are copied over. See-through, pictured and wire parts are left be.
 */
import * as THREE from 'three';
import { litByCells } from './light';

type Plain = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;
type Part = THREE.Mesh<THREE.BufferGeometry, Plain>;
interface Bucket { mesh: THREE.InstancedMesh; glow: THREE.InstancedBufferAttribute; light: THREE.InstancedBufferAttribute; count: number }

const unit = new THREE.BoxGeometry(1, 1, 1);
/** The layer of a part that is drawn here. */
const TAKEN = 1;
/** Nothing an entity is made of is further from its middle than this. */
const REACH = 2.5;

/** A box made to measure, which the unit box can stand in for. Not one that has been moved off its middle. */
function isBox(g: THREE.BufferGeometry): g is THREE.BoxGeometry {
  if (!(g instanceof THREE.BoxGeometry)) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  const { widthSegments: w, heightSegments: h, depthSegments: d } = g.parameters;
  const { min, max } = g.boundingBox!;
  return w === 1 && h === 1 && d === 1 && Math.abs(min.x + max.x) + Math.abs(min.y + max.y) + Math.abs(min.z + max.z) < 1e-6;
}

/** The same as a lit material, with each instance's own light and flash. */
function material(like: Plain): THREE.Material {
  if (like instanceof THREE.MeshBasicMaterial) return new THREE.MeshBasicMaterial();
  const lit = litByCells(new THREE.MeshLambertMaterial({ flatShading: like.flatShading, side: like.side }), undefined, true);
  const before = lit.onBeforeCompile;
  lit.onBeforeCompile = (shader, renderer) => {
    before.call(lit, shader, renderer);
    shader.vertexShader = `attribute vec3 cellGlow;\nvarying vec3 vGlow;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = cellGlow;')}`;
    shader.fragmentShader = `varying vec3 vGlow;\n${shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vGlow;')}`;
  };
  lit.customProgramCacheKey = () => 'batch';
  return lit;
}

export class Batch {
  private readonly parts = new Map<THREE.Object3D, Part[]>();
  private readonly buckets = new Map<string, Bucket>();
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), REACH);
  private readonly at = new THREE.Matrix4();

  constructor(private readonly scene: THREE.Scene) {}

  /** Takes over what it can of one entity. */
  add(root: THREE.Object3D): void {
    const parts: Part[] = [];
    root.traverse((o) => {
      const mesh = o as Part;
      const m = mesh.material;
      if (!mesh.isMesh || (mesh as THREE.Object3D as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.Object3D as THREE.SkinnedMesh).isSkinnedMesh || !(m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshBasicMaterial)) return;
      if (m.map || m.transparent || m.wireframe || !(isBox(mesh.geometry) || mesh.geometry.userData.shared)) return;
      mesh.layers.set(TAKEN);
      parts.push(mesh);
    });
    this.parts.set(root, parts);
  }

  remove(root: THREE.Object3D): void { this.parts.delete(root); }

  private bucket(part: Part): Bucket {
    const box = isBox(part.geometry);
    const m = part.material;
    const key = `${box ? 'box' : part.geometry.uuid} ${m.type} ${(m as THREE.MeshLambertMaterial).flatShading === true} ${m.side}`;
    let bucket = this.buckets.get(key);
    if (bucket && bucket.count < bucket.mesh.instanceMatrix.count) return bucket;
    // Full, or the first of its kind: make room for twice as many.
    const room = bucket ? bucket.count * 2 : 64;
    const geometry = (box ? unit : part.geometry).clone();
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    const light = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2);
    geometry.setAttribute('cellGlow', glow);
    geometry.setAttribute('cellLight', light);
    const mesh = new THREE.InstancedMesh(geometry, bucket?.mesh.material ?? material(m), room);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    if (bucket) {
      mesh.instanceMatrix.array.set(bucket.mesh.instanceMatrix.array);
      mesh.instanceColor.array.set(bucket.mesh.instanceColor!.array);
      glow.array.set(bucket.glow.array);
      light.array.set(bucket.light.array);
      this.scene.remove(bucket.mesh);
      bucket.mesh.geometry.dispose();
      bucket.mesh.dispose();
    }
    bucket = { mesh, glow, light, count: bucket?.count ?? 0 };
    this.buckets.set(key, bucket);
    this.scene.add(mesh);
    return bucket;
  }

  /** Copies over every part that shows. Call once a frame, after everything has moved. */
  draw(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.at.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const b of this.buckets.values()) b.count = 0;
    for (const [root, parts] of this.parts) {
      this.sphere.center.copy(root.position).y += 1;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      root.updateMatrixWorld();
      for (const part of parts) {
        let shown: THREE.Object3D | null = part;
        while (shown?.visible && shown !== root) shown = shown.parent;
        if (!shown?.visible) continue;
        const b = this.bucket(part);
        const i = b.count++;
        this.at.copy(part.matrixWorld);
        if (isBox(part.geometry)) {
          const { width, height, depth } = part.geometry.parameters;
          const e = this.at.elements;
          for (let k = 0; k < 3; k++) { e[k] *= width; e[4 + k] *= height; e[8 + k] *= depth; }
        }
        b.mesh.setMatrixAt(i, this.at);
        const m = part.material;
        b.mesh.setColorAt(i, m.color);
        if (m instanceof THREE.MeshLambertMaterial) {
          const k = m.emissiveIntensity;
          b.glow.setXYZ(i, m.emissive.r * k, m.emissive.g * k, m.emissive.b * k);
          const level = m.userData.cell?.value as THREE.Vector2 | undefined;
          b.light.setXY(i, level?.x ?? 1, level?.y ?? 0);
        }
      }
    }
    for (const { mesh, glow, light, count } of this.buckets.values()) {
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = glow.needsUpdate = light.needsUpdate = true;
    }
  }
}
