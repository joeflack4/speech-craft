/**
 * How armor and the shield look: their little pictures, the pieces put on a player's figure, the shield as a solid
 * thing, and a portrait of yourself for the bag.
 */
import * as THREE from 'three';
import { ARMOR_MATERIALS, ARMOR_SLOTS, SHIELD, itemDef, type ArmorSlot } from '@speech-craft/shared';
import { css, registerItemIcon } from './item-icons';
import { colours, explorer, type Figure } from './remote';

const INK = '#1f2030';
type Rect = [number, number, number?, number?];
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();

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

// ---------- on a figure ----------

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}
const ball = (r: number, material: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 14, 10), material, x, y, z);
const box = (w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
/** An open ring of a wall, such as a band round the body. */
const band = (top: number, bottom: number, height: number, material: THREE.Material, y = 0, x = 0) =>
  mesh(new THREE.CylinderGeometry(top, bottom, height, 18, 1, true), material, x, y, 0);
const hoop = (r: number, tube: number, material: THREE.Material, y: number) => {
  const m = mesh(new THREE.TorusGeometry(r, tube, 6, 24), material, 0, y, 0);
  m.rotation.x = Math.PI / 2;
  return m;
};

/** The parts of one piece, to go on the figure's head or body. The front is -z. */
function parts(slot: ArmorSlot, material: string): THREE.Object3D[] {
  const colour = ARMOR_MATERIALS.find((m) => m.id === material)!.colour;
  const main = new THREE.MeshLambertMaterial({ color: colour, side: THREE.DoubleSide });
  const dark = new THREE.MeshLambertMaterial({ color: shade(colour, 0.6), side: THREE.DoubleSide });
  const mark = material === 'lanternstone' ? new THREE.MeshBasicMaterial({ color: 0xfff6a0 })
    : new THREE.MeshLambertMaterial({ color: material === 'iron' ? 0x6d7490 : material === 'cloth' ? 0xfff2d8 : 0xffffff });
  if (slot === 'helmet') {
    const out: THREE.Object3D[] = [
      mesh(new THREE.SphereGeometry(0.44, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.37), main),
      hoop(0.405, material === 'cloth' ? 0.045 : 0.03, dark, 0.17),
    ];
    // Each helmet has a shape of its own on top.
    if (material === 'cloth') out.push(ball(0.1, mark, 0.17, 0.43, 0.05));
    if (material === 'iron') out.push(box(0.07, 0.07, 0.5, dark, 0, 0.43, 0.04));
    if (material === 'diamond') { const gem = mesh(new THREE.OctahedronGeometry(0.09), mark, 0, 0.31, -0.33); out.push(gem); }
    for (const side of [-1, 1]) {
      if (material === 'breezestone') { const wing = box(0.04, 0.12, 0.3, mark, side * 0.43, 0.3, 0.08); wing.rotation.x = -0.45; out.push(wing); }
      if (material === 'lanternstone') out.push(ball(0.075, mark, side * 0.33, 0.29, -0.13));
    }
    return out;
  }
  if (slot === 'chest') {
    const out: THREE.Object3D[] = [band(0.265, 0.28, 0.34, main, 0.73), hoop(0.275, 0.025, dark, 0.9), ball(0.065, mark, 0, 0.76, -0.27)];
    for (const x of [-0.31, 0.31]) {
      const shoulder = ball(material === 'cloth' ? 0.1 : 0.13, main, x, 0.86, 0);
      shoulder.scale.y = 0.75;
      out.push(shoulder);
    }
    return out;
  }
  if (slot === 'legs') {
    return [band(0.27, 0.23, 0.14, dark, 0.5), ball(0.045, mark, 0, 0.5, -0.27),
      ...[-0.16, 0.16].flatMap((x) => [band(0.1, 0.095, 0.24, main, 0.33, x), ball(0.04, mark, x, 0.33, -0.1)])];
  }
  return [-0.16, 0.16].flatMap((x) => {
    const boot = ball(0.17, main, x, 0.125, -0.04);
    boot.scale.set(1.02, 0.82, 1.36);
    const toe = ball(0.04, mark, x, 0.16, -0.26);
    return [boot, band(0.11, 0.11, 0.08, dark, 0.26, x), toe];
  });
}

/** Puts pieces on a figure: item ids in the order of ARMOR_SLOTS, '' for none. Returns how to take them off again. */
export function dress(figure: Figure, worn: readonly string[]): () => void {
  const added: THREE.Object3D[] = [];
  for (const id of worn) {
    const armor = id ? itemDef(id)?.armor : undefined;
    if (!armor) continue;
    for (const part of parts(armor.slot, armor.material)) {
      (armor.slot === 'helmet' ? figure.head : figure.body).add(part);
      added.push(part);
    }
  }
  return () => {
    for (const part of added) {
      part.removeFromParent();
      (part as THREE.Mesh).geometry.dispose();
      ((part as THREE.Mesh).material as THREE.Material).dispose();
    }
  };
}

// ---------- the shield ----------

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

// ---------- yourself, in the bag ----------

let studio: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined;
/** A still picture of your own figure in what it wears. */
export function portrait(hue: number, worn: readonly string[]): HTMLCanvasElement {
  if (!studio) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(220, 300, false);
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-2, 3, -3);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666a80, 1.8), sun);
    const camera = new THREE.PerspectiveCamera(30, 220 / 300, 0.1, 20);
    camera.position.set(-1.5, 1.45, -3.9);
    camera.lookAt(0, 1.01, 0);
    studio = { renderer, scene, camera };
  }
  const figure = explorer(colours(hue));
  const undress = dress(figure, worn);
  studio.scene.add(figure.body, figure.head);
  studio.renderer.render(studio.scene, studio.camera);
  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = 300;
  canvas.getContext('2d')!.drawImage(studio.renderer.domElement, 0, 0);
  undress();
  for (const part of [figure.body, figure.head]) {
    studio.scene.remove(part);
    part.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
  return canvas;
}
