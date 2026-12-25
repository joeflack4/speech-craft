/** Small bits that fly: one pool with a fixed limit, drawn in one call. */
import * as THREE from 'three';

const MOST = 400;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; fall: number; colour: THREE.Color }

export interface Burst {
  colour: number;
  count: number;
  /** How far round the middle they start. */
  spread?: number;
  /** Sideways speed, upward speed and pull downward, in blocks a second. */
  out?: number;
  up?: number;
  fall?: number;
  life?: number;
  size?: number;
  /** 0 to 1: how brightly lit the place is. */
  light?: number;
}

export class Particles {
  private readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MOST);
  private readonly bits: Bit[] = [];
  private readonly at = new THREE.Matrix4();
  /** How many may fly at once: 0 on Low. */
  limit = 220;

  constructor(private readonly random = Math.random) {
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  addTo(scene: THREE.Scene): void { scene.add(this.mesh); }
  get flying(): number { return this.bits.length; }
  clear(): void { this.bits.length = 0; this.mesh.visible = false; }

  burst(x: number, y: number, z: number, { colour, count, spread = 0.3, out = 1, up = 1.5, fall = 9, life = 0.6, size = 0.09, light = 1 }: Burst): void {
    const r = () => this.random() * 2 - 1;
    for (let i = 0; i < count && this.bits.length < this.limit; i++) {
      this.bits.push({
        x: x + r() * spread, y: y + r() * spread, z: z + r() * spread,
        vx: r() * out, vy: up * (0.5 + this.random()), vz: r() * out,
        age: 0, life: life * (0.7 + this.random() * 0.6), size: size * (0.7 + this.random() * 0.6), fall,
        colour: new THREE.Color(colour).multiplyScalar(light * (0.85 + this.random() * 0.3)),
      });
    }
  }

  update(dt: number): void {
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      b.vy -= b.fall * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      // They shrink away at the end.
      const s = b.size * Math.min(1, (b.life - b.age) / (b.life * 0.4));
      this.mesh.setMatrixAt(n, this.at.makeScale(s, s, s).setPosition(b.x, b.y, b.z));
      this.mesh.setColorAt(n, b.colour);
      this.bits[n++] = b;
    }
    this.bits.length = n;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }
}
