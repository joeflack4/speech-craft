/** How armor and the shield look: their little pictures, and the shield as a solid thing. On a person it is in person-shape.ts. */
import * as THREE from 'three';
import { ARMOR_MATERIALS, ARMOR_SLOTS, SHIELD, type ArmorSlot } from '@speech-craft/shared';
import { css, registerItemIcon } from './item-icons';

const INK = '#1f2030';
type Rect = [number, number, number?, number?];

// ---------- pictures ----------

const SHAPES: Record<ArmorSlot, Rect[]> = {
  helmet: [[5, 3, 6, 1], [4, 4, 8, 1], [3, 5, 10, 4], [3, 9, 2, 3], [11, 9, 2, 3]],
  chest: [[2, 3, 4, 3], [10, 3, 4, 3], [5, 4, 6, 9], [4, 11, 8, 2], [2, 6, 2, 2], [12, 6, 2, 2]],
  legs: [[4, 2, 8, 3], [4, 5, 3, 9], [9, 5, 3, 9]],
  boots: [[3, 4, 3, 7], [10, 4, 3, 7], [2, 11, 4, 3], [10, 11, 4, 3]],
};
/** Each material has a mark of its own, for those who can't tell the colours apart. */
const MARKS: Record<string, { colour: string; on: Record<ArmorSlot, Rect[]> }> = (() => {
  const at = (helmet: Rect[], chest: Rect[], legs: Rect[], boots: Rect[]) => ({ helmet, chest, legs, boots });
  return {
    // Stitches.
    cloth: { colour: '#fff2d8', on: at([[4, 7], [7, 7], [10, 7]], [[7, 5], [7, 7], [7, 9], [7, 11]], [[5, 6], [5, 9], [10, 6], [10, 9]], [[4, 5], [4, 8], [11, 5], [11, 8]]) },
    iron: { colour: '#8d93a8', on: at([[3, 8, 10, 1]], [[5, 10, 6, 1]], [[4, 4, 8, 1]], [[3, 9, 3, 1], [10, 9, 3, 1]]) },
    diamond: { colour: '#ffffff', on: at([[7, 5, 2, 2]], [[7, 6, 2, 2]], [[5, 3], [10, 3]], [[3, 5], [12, 5]]) },
    // Lines of wind.
    breezestone: { colour: '#ffffff', on: at([[5, 5, 4, 1], [7, 7, 5, 1]], [[5, 6, 4, 1], [7, 9, 4, 1]], [[4, 7, 3, 1], [9, 10, 3, 1]], [[1, 6, 4, 1], [11, 8, 4, 1]]) },
    // Little glowing lights.
    lanternstone: { colour: '#fff6a0', on: at([[5, 6, 2, 2], [9, 6, 2, 2]], [[6, 6], [9, 6], [7, 9, 2, 2]], [[5, 8], [10, 8], [5, 12], [10, 12]], [[4, 7, 1, 2], [11, 7, 1, 2]]) },
  };
})();

function paint(ctx: CanvasRenderingContext2D, rects: Rect[], colour: string): void {
  ctx.fillStyle = colour;
  for (const [x, y, w = 1, h = 1] of rects) ctx.fillRect(x, y, w, h);
}
/** A dark edge round a shape, so it reads against any slot. */
const edged = (ctx: CanvasRenderingContext2D, rects: Rect[], colour: string) => {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) paint(ctx, rects.map(([x, y, w, h]) => [x + dx, y + dy, w, h]), INK);
  paint(ctx, rects, colour);
};

for (const m of ARMOR_MATERIALS) {
  for (const slot of ARMOR_SLOTS) {
    registerItemIcon(`${m.id}_${slot}`, (ctx) => {
      edged(ctx, SHAPES[slot], css(m.colour));
      paint(ctx, MARKS[m.id].on[slot], MARKS[m.id].colour);
    });
  }
}
registerItemIcon(SHIELD, (ctx) => {
  edged(ctx, [[3, 2, 10, 8], [4, 10, 8, 2], [5, 12, 6, 1], [6, 13, 4, 1]], '#8d93a8');
  paint(ctx, [[4, 3, 8, 7], [5, 10, 6, 2], [7, 12, 2, 1]], '#c4935a');
  paint(ctx, [[6, 5, 4, 4]], '#ffd76a');
  paint(ctx, [[7, 4, 2, 1], [7, 9, 2, 1]], INK);
});

// ---------- the shield ----------

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}
const box = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);

let shield: THREE.Group | undefined;
/** About 0.5 wide and 0.6 high, its face toward -z. */
export function shieldModel(): THREE.Object3D {
  if (!shield) {
    shield = new THREE.Group();
    const shape = (k: number) => new THREE.Shape()
      .moveTo(-0.25 * k, 0.28 * k).lineTo(0.25 * k, 0.28 * k).lineTo(0.25 * k, 0)
      .quadraticCurveTo(0.22 * k, -0.24 * k, 0, -0.34 * k).quadraticCurveTo(-0.22 * k, -0.24 * k, -0.25 * k, 0).closePath();
    const slab = (k: number, depth: number, color: number, z: number) =>
      mesh(new THREE.ExtrudeGeometry(shape(k), { depth, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color }), 0, 0, z);
    // A metal rim round a wooden face, with a lantern on it.
    shield.add(slab(1, 0.05, 0x8d93a8, -0.025), slab(0.84, 0.02, 0xc4935a, -0.043));
    shield.add(box(0.13, 0.15, 0.03, new THREE.MeshBasicMaterial({ color: 0xffd76a }), 0, 0, -0.05));
    for (const y of [-0.095, 0.095]) shield.add(box(0.16, 0.035, 0.035, new THREE.MeshLambertMaterial({ color: 0x1f2544 }), 0, y, -0.05));
    // The side you see yourself: planks, and a strap to hold it by.
    shield.add(slab(0.84, 0.02, 0xa9783f, 0.023));
    for (const x of [-0.07, 0.07]) shield.add(box(0.012, 0.42, 0.012, new THREE.MeshLambertMaterial({ color: 0x7a5230 }), x, -0.01, 0.045));
    shield.add(box(0.28, 0.05, 0.03, new THREE.MeshLambertMaterial({ color: 0x5b3a22 }), 0, 0.04, 0.06));
  }
  return shield.clone();
}
