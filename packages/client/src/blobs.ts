/** Soft round shadows under players, creatures and Pip, all drawn in one call. */
import * as THREE from 'three';
import { BLOCKS, HEIGHT, blockBoxes, type World } from '@speech-craft/shared';

/** Who casts one: where its feet are, and how far its shadow reaches. */
export type Caster = [x: number, y: number, z: number, radius: number];

const MOST = 80;
/** Higher than this above the ground, there is no shadow to see. */
const FALL = 6;

function softSpot(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const soft = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  soft.addColorStop(0, 'rgba(255,255,255,1)');
  soft.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = soft;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** The top of the ground under a point, or null if it is too far down. */
function groundUnder(world: World, x: number, y: number, z: number): number | null {
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  for (let by = Math.min(HEIGHT - 1, Math.floor(y + 0.1)); by >= Math.max(0, Math.floor(y) - FALL); by--) {
    const b = world.getBlock(bx, by, bz);
    const kind = BLOCKS[b]?.kind;
    if (kind !== 'cube' && kind !== 'shape') continue;
    const top = by + (kind === 'cube' ? 1 : Math.max(0, ...blockBoxes(b, 0).map((box) => box[4])));
    if (top <= y + 0.3) return top;
  }
  return null;
}

export class Blobs {
  private readonly mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x0a0c22, map: softSpot(), transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    MOST,
  );
  private readonly at = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  draw(world: World, casters: Caster[]): void {
    let n = 0;
    for (const [x, y, z, radius] of casters) {
      if (n === MOST) break;
      const ground = groundUnder(world, x, y, z);
      if (ground === null) continue;
      // Smaller the higher it is.
      const r = radius * Math.max(0, 1 - Math.max(0, y - ground) / FALL);
      this.mesh.setMatrixAt(n++, this.at.makeScale(r, 1, r).setPosition(x, ground + 0.012, z));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  hide(): void { this.mesh.visible = false; }
}
