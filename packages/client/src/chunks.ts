/** Keeps meshes for the chunks around the player, built off the main thread. */
import * as THREE from 'three';
import { CHUNK_SIZE, chunkKey, glows, type Edit, type World } from '@speech-craft/shared';
import type { ToWorker } from './mesh.worker';
import type { ChunkMesh, Layer, MeshData } from './mesher';

const MAX_IN_FLIGHT = 4;

export class Chunks {
  private worker = new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' });
  private meshes = new Map<string, THREE.Group>();
  private dirty = new Set<string>();
  private inFlight = new Set<string>();
  private materials: Record<Layer, THREE.Material>;
  distance = 6;

  constructor(private scene: THREE.Scene, private world: World, atlas: HTMLCanvasElement, seed: number, edits: Edit[]) {
    const map = new THREE.CanvasTexture(atlas);
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    const lit = { map, vertexColors: true };
    this.materials = {
      solid: new THREE.MeshLambertMaterial(lit),
      cutout: new THREE.MeshLambertMaterial({ ...lit, alphaTest: 0.5, side: THREE.DoubleSide }),
      water: new THREE.MeshLambertMaterial({ ...lit, transparent: true, opacity: 0.68, depthWrite: false, side: THREE.DoubleSide }),
      glass: new THREE.MeshLambertMaterial({ ...lit, transparent: true, depthWrite: false }),
      glow: new THREE.MeshBasicMaterial(lit),
    };
    this.post({ type: 'init', seed, gen: world.gen, edits });
    this.worker.onmessage = (e: MessageEvent<{ cx: number; cz: number; mesh: ChunkMesh }>) => this.install(e.data.cx, e.data.cz, e.data.mesh);
  }

  private post(msg: ToWorker): void { this.worker.postMessage(msg); }

  get loaded(): number { return this.meshes.size; }
  get pending(): number { return this.inFlight.size + this.dirty.size; }

  apply(edits: Edit[]): void {
    // A light that comes or goes shows further than the block itself.
    const reach = edits.map(([x, y, z, b]) => (glows(b) || glows(this.world.getBlock(x, y, z)) ? 6 : 1));
    this.world.apply(edits);
    this.post({ type: 'edits', edits });
    for (const [n, [x, , z]] of edits.entries()) {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      const lx = x - cx * CHUNK_SIZE;
      const lz = z - cz * CHUNK_SIZE;
      // Faces and shading of neighbours change when the edit is on a border.
      for (let dx = lx < reach[n] ? -1 : 0; dx <= (lx >= CHUNK_SIZE - reach[n] ? 1 : 0); dx++) {
        for (let dz = lz < reach[n] ? -1 : 0; dz <= (lz >= CHUNK_SIZE - reach[n] ? 1 : 0); dz++) {
          const key = chunkKey(cx + dx, cz + dz);
          if (this.meshes.has(key) || this.inFlight.has(key)) this.dirty.add(key);
        }
      }
    }
  }

  private install(cx: number, cz: number, mesh: ChunkMesh): void {
    const key = chunkKey(cx, cz);
    this.inFlight.delete(key);
    this.remove(key);
    const group = new THREE.Group();
    for (const [layer, data] of Object.entries(mesh) as [Layer, MeshData][]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      g.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      g.setIndex(new THREE.BufferAttribute(data.indices, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.materials[layer]);
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    this.meshes.set(key, group);
    this.scene.add(group);
  }

  private remove(key: string): void {
    const group = this.meshes.get(key);
    if (!group) return;
    for (const child of group.children) (child as THREE.Mesh).geometry.dispose();
    this.scene.remove(group);
    this.meshes.delete(key);
  }

  private request(key: string): void {
    const [cx, cz] = key.split(',').map(Number);
    this.inFlight.add(key);
    this.dirty.delete(key);
    this.post({ type: 'mesh', cx, cz });
  }

  update(x: number, z: number): void {
    const px = Math.floor(x / CHUNK_SIZE);
    const pz = Math.floor(z / CHUNK_SIZE);
    for (const key of this.dirty) {
      if (this.inFlight.size >= MAX_IN_FLIGHT + 4) break;
      if (!this.inFlight.has(key)) this.request(key);
    }
    const r = this.distance;
    const missing: [number, string][] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = dx * dx + dz * dz;
        const key = chunkKey(px + dx, pz + dz);
        if (d <= r * r + r && !this.meshes.has(key) && !this.inFlight.has(key)) missing.push([d, key]);
      }
    }
    for (const [, key] of missing.sort((a, b) => a[0] - b[0])) {
      if (this.inFlight.size >= MAX_IN_FLIGHT) break;
      this.request(key);
    }
    for (const key of this.meshes.keys()) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.hypot(cx - px, cz - pz) > r + 2) {
        this.remove(key);
        this.dirty.delete(key);
        this.world.unload(cx, cz);
        this.post({ type: 'unload', cx, cz });
      }
    }
  }
}
