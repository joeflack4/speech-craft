/** Draws the paper cat people in the game's own sky and light, among blocks. playtest/paper-pictures.mjs takes the pictures. */
import * as THREE from 'three';
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import { makeCat } from '../../packages/client/src/cats';
import type { PaperCat } from '../../packages/client/src/cats/paper';
import { drawSheet } from '../../packages/client/src/cats/paper-sheet';
import { CellLight } from '../../packages/client/src/light';
import { Sky } from '../../packages/client/src/sky';

const canvas = document.createElement('canvas');
document.body.style.margin = '0';
document.body.replaceChildren(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const sky = new Sky(scene);
sky.setDistance(8);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8aa86a }));
ground.receiveShadow = true;
const block = (x: number, y: number, z: number, color: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color })); b.position.set(x, y + 0.5, z); b.castShadow = b.receiveShadow = true; scene.add(b); };
for (const [x, y] of [[-3, 0], [-3, 1], [-2, 0], [3, 0], [3, 1], [3, 2], [4, 0]]) block(x, y, 2.5, y ? 0xb98d5a : 0x9a9a98);
scene.add(ground);
const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 200);

export interface Shot {
  ids: CatId[]; w: number; h: number; /** Degrees round them that the camera stands, and how far away. */ round?: number; away?: number; fov?: number;
  at?: number; eye?: number; gap?: number; speed?: number; mouth?: number; seconds?: number; time?: number; shadows?: boolean; shown?: Record<string, string>; level?: [number, number]; turned?: number[]; still?: boolean;
  /** What they do and hold, and for how long; `seconds` is how long they have done it. */
  pose?: CatPose; holds?: CatHold;
}
const cast = new Map<CatId, PaperCat>();
const light = new CellLight();

async function shoot(s: Shot): Promise<void> {
  for (const m of cast.values()) m.object.removeFromParent();
  sky.shadows(renderer, scene, s.shadows ?? true);
  sky.update(s.time ?? 0.4, new THREE.Vector3());
  light.level.value.set(...(s.level ?? [1, 0]));
  renderer.setSize(s.w, s.h, false);
  canvas.style.width = `${s.w}px`;
  camera.aspect = s.w / s.h;
  camera.fov = s.fov ?? 20;
  const [round, away] = [(s.round ?? 0) * (Math.PI / 180), s.away ?? 6];
  const at = s.at ?? 0.9;
  // They face -z, and their left is -x.
  camera.position.set(-Math.sin(round) * away, s.eye ?? at, -Math.cos(round) * away);
  camera.lookAt(0, at, 0);
  camera.updateProjectionMatrix();
  for (const [i, id] of s.ids.entries()) {
    if (!cast.has(id)) { const made = (await makeCat(id, 'paper')) as PaperCat; light.on(made.object); cast.set(id, made); }
    const m = cast.get(id)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -(s.gap ?? 0.85), 0, 0);
    m.object.rotation.y = -((s.turned?.[i] ?? 0) * Math.PI) / 180;
    scene.add(m.object);
  }
  renderer.render(scene, camera);
  for (const id of s.ids) {
    const m = cast.get(id)!;
    // Each picture of something they do starts from standing.
    if (s.pose) for (let k = 0; k < 8; k++) m.live(1 / 12 + 0.0001, { speed: 0, mouth: 0 });
    for (let k = 0; k < (s.seconds ?? 1) * 12; k++) m.live(1 / 12 + 0.0001, { speed: s.speed ?? 0, mouth: s.mouth ?? 0, pose: s.pose, holds: s.holds, ...(s.pose ? { since: k / 12 } : {}) });
    if (s.shown) { Object.assign(m.shown, { eyes: 'open' }, s.shown); (m as unknown as { lay(): void }).lay(); } else if (!s.still && !s.pose) { m.shown.eyes = 'open'; (m as unknown as { lay(): void }).lay(); }
  }
  renderer.render(scene, camera);
}
/** How big the sheets are, and how many milliseconds a new drawing of one person takes. */
function cost(): object {
  const sheets = [...cast].map(([id, m]) => [id, (m as unknown as { sheet: { size: number[] } }).sheet.size]);
  const from = performance.now();
  for (let i = 0; i < 120; i++) for (const m of cast.values()) m.live(0.09, { speed: 1, mouth: 0.5 });
  const beat = (performance.now() - from) / 120 / cast.size;
  const at = performance.now();
  drawSheet('cat-woman').texture.dispose();
  return { sheets, beat, drawing: performance.now() - at, calls: renderer.info.render.calls };
}
Object.assign(window, { shoot, cost });
