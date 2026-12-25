/** Keeps meshes for the chunks around the player, built off the main thread. */
import * as THREE from 'three';
import { CHUNK_SIZE, HEIGHT, MAX_LIGHT, chunkKey, lightCost, lightFrom, lightIndex, type Edit, type World } from '@speech-craft/shared';
import { litByCells, setLightSampler } from './light';
import type { FromWorker, ToWorker } from './mesh.worker';
import type { Layer, MeshData } from './mesher';
import { tiled } from './tiled';

const MAX_IN_FLIGHT = 4;
/** The most chunks asked for between one frame and the next. */
const MAX_PER_FRAME = 12;

export class Chunks {
  private worker = new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' });
  private meshes = new Map<string, THREE.Group>();
  /** Chunks to redo. False means only if their light has changed. */
  private dirty = new Map<string, boolean>();
  private lights = new Map<string, Uint8Array>();
  private inFlight = new Set<string>();
  private materials: Record<Layer, THREE.Material>;
  distance = 6;
  /** Chunks still to load, nearest first, and how many more may be asked for this frame. */
  private wanted: string[] = [];
  private budget = 0;

  constructor(private scene: THREE.Scene, private world: World, atlas: HTMLCanvasElement, seed: number, edits: Edit[]) {
    const map = new THREE.CanvasTexture(atlas);
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.colorSpace = THREE.SRGBColorSpace;
    const lit = { map, vertexColors: true };
    this.materials = {
      solid: tiled(litByCells(new THREE.MeshLambertMaterial(lit))),
      cutout: litByCells(new THREE.MeshLambertMaterial({ ...lit, alphaTest: 0.5, side: THREE.DoubleSide })),
      water: tiled(litByCells(new THREE.MeshLambertMaterial({ ...lit, transparent: true, opacity: 0.68, depthWrite: false, side: THREE.DoubleSide }))),
      glass: tiled(litByCells(new THREE.MeshLambertMaterial({ ...lit, transparent: true, depthWrite: false }))),
      glow: tiled(new THREE.MeshBasicMaterial(lit)),
    };
    this.post({ type: 'init', seed, gen: world.gen, edits });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.install(e.data);
    setLightSampler((x, y, z) => this.lightAt(x, y, z));
  }

  /** Sky and block light in a cell. Inside something that keeps light out, it is the best of what is round it. */
  lightAt(x: number, y: number, z: number): [number, number] {
    if (y < 0 || y >= HEIGHT) return [y < 0 ? 0 : MAX_LIGHT, 0];
    const [cx, cz] = [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
    const light = this.lights.get(chunkKey(cx, cz));
    if (!light) return [MAX_LIGHT, 0];
    const [lx, lz] = [x - cx * CHUNK_SIZE, z - cz * CHUNK_SIZE];
    const block = this.world.getBlock(x, y, z);
    if (lightCost(block) || lightFrom(block)) {
      const v = light[lightIndex(lx, y, lz)];
      return [v >> 4, v & 15];
    }
    let [sky, lamp] = [0, 0];
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const v = light[lightIndex(lx + dx, Math.max(0, Math.min(HEIGHT - 1, y + dy)), lz + dz)];
      sky = Math.max(sky, v >> 4);
      lamp = Math.max(lamp, v & 15);
    }
    return [sky, lamp];
  }

  private post(msg: ToWorker): void { this.worker.postMessage(msg); }

  get loaded(): number { return this.meshes.size; }
  get pending(): number { return this.inFlight.size + this.dirty.size; }

  apply(edits: Edit[]): void {
    // What the server echoes back is already on screen.
    const changes = edits.filter(([x, y, z, b]) => this.world.getBlock(x, y, z) !== b);
    if (!changes.length) return;
    this.world.apply(changes);
    this.post({ type: 'edits', edits: changes });
    for (const [x, , z] of changes) {
      const cx = Math.floor(x / CHUNK_SIZE);
      const cz = Math.floor(z / CHUNK_SIZE);
      const lx = x - cx * CHUNK_SIZE;
      const lz = z - cz * CHUNK_SIZE;
      // Faces and shading change in the chunks within a block of the edit. Light can reach further: the worker sees which.
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = chunkKey(cx + dx, cz + dz);
          if (!this.meshes.has(key) && !this.inFlight.has(key)) continue;
          // Blocks from the edit to the nearest block of that chunk, or to its margin.
          const away = (d: number, l: number) => (d < 0 ? l + 1 : d > 0 ? CHUNK_SIZE - l : 0);
          const gx = away(dx, lx);
          const gz = away(dz, lz);
          if (gx <= 1 && gz <= 1) this.dirty.set(key, true);
          else if (gx + gz <= MAX_LIGHT + 1 && !this.dirty.get(key)) this.dirty.set(key, false);
        }
      }
    }
    // At once, not at the next frame.
    this.flush(Math.floor(changes[0][0] / CHUNK_SIZE), Math.floor(changes[0][2] / CHUNK_SIZE));
  }

  /** Sends off what needs redoing: changed blocks first, then the nearest to (px, pz). */
  private flush(px: number, pz: number): void {
    if (!this.dirty.size) return;
    const far = (key: string) => { const [cx, cz] = key.split(',').map(Number); return Math.abs(cx - px) + Math.abs(cz - pz); };
    for (const [key] of [...this.dirty].sort((a, b) => Number(b[1]) - Number(a[1]) || far(a[0]) - far(b[0]))) {
      if (this.inFlight.size >= MAX_IN_FLIGHT + 5) break;
      if (!this.inFlight.has(key)) this.request(key);
    }
  }

  private install({ cx, cz, mesh, light }: FromWorker): void {
    const key = chunkKey(cx, cz);
    this.inFlight.delete(key);
    // The next one straight away: waiting for a frame makes a slow computer slow to fill the view too.
    this.fill();
    if (!mesh) return;
    this.lights.set(key, light!);
    this.remove(key);
    const group = new THREE.Group();
    for (const [layer, data] of Object.entries(mesh) as [Layer, MeshData][]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      g.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      g.setAttribute('cellLight', new THREE.BufferAttribute(data.light, 2));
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
    const ifLight = this.dirty.get(key) === false;
    this.inFlight.add(key);
    this.dirty.delete(key);
    this.post({ type: 'mesh', cx, cz, ifLight });
  }

  private fill(): void {
    while (this.budget > 0 && this.inFlight.size < MAX_IN_FLIGHT && this.wanted.length) {
      const key = this.wanted.shift()!;
      if (this.meshes.has(key) || this.inFlight.has(key)) continue;
      this.budget--;
      this.request(key);
    }
  }

  update(x: number, z: number): void {
    const px = Math.floor(x / CHUNK_SIZE);
    const pz = Math.floor(z / CHUNK_SIZE);
    this.flush(px, pz);
    const r = this.distance;
    const missing: [number, string][] = [];
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = dx * dx + dz * dz;
        const key = chunkKey(px + dx, pz + dz);
        if (d <= r * r + r && !this.meshes.has(key) && !this.inFlight.has(key)) missing.push([d, key]);
      }
    }
    this.wanted = missing.sort((a, b) => a[0] - b[0]).map(([, key]) => key);
    this.budget = MAX_PER_FRAME;
    this.fill();
    for (const key of this.meshes.keys()) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.hypot(cx - px, cz - pz) > r + 2) {
        this.remove(key);
        this.dirty.delete(key);
        this.lights.delete(key);
        this.world.unload(cx, cz);
        this.post({ type: 'unload', cx, cz });
      }
    }
  }
}
