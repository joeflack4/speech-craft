/** Draws the inked cat people in the game's own sky and light. `node playtest/cats-ink.mjs` takes the pictures. */
import * as THREE from 'three';
import { CATS, type CatId } from '@speech-craft/shared';
import { InkCat } from '../../packages/client/src/cats/ink';
import type { Gaze, Mouth } from '../../packages/client/src/cats/ink-face';
import { CellLight } from '../../packages/client/src/light';
import { Sky } from '../../packages/client/src/sky';

Math.random = () => 0.5;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const sky = new Sky(scene);
sky.setDistance(8);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8aa86a }));
ground.receiveShadow = true;
scene.add(ground);
const light = new CellLight();
const cast = new Map<string, InkCat>();
const stage = new THREE.Group();
scene.add(stage);

export interface Shot { ids: CatId[]; w: number; h: number; /** Degrees they are turned to their left. */ turn?: number; /** The middle of the picture, and how much of the height it shows. */ y: number; tall: number; x?: number; above?: number; far?: number; face?: [Gaze, Mouth]; speed?: number; mouth?: number; seconds?: number; time?: number; plain?: boolean; gap?: number; /** Sat on a block, on the ground with the knees up, or reaching up and forward: to see what the clothes do. */ pose?: 'sit' | 'ground' | 'reach'; light?: boolean }

function pose(m: InkCat, how: 'sit' | 'ground' | 'reach'): void {
  const { bones: b } = m;
  const k = m.height / 1.7;
  if (how === 'reach') { m.reach(1, [0.16 * k, 1.62 * k, -0.3 * k], [1, -0.6, 0.2]); m.reach(-1, [-0.06 * k, 1.1 * k, -0.34 * k], [1, -0.6, 0.2], 0, 1.8); m.reach(1, [0.06 * k, 1.1 * k, -0.34 * k], [1, -0.6, 0.2], 0, 1.8); return; }
  const [thigh, shin, seat] = how === 'sit' ? [1.5, -1.45, 0.5 + 0.07] : [2.05, -2.15, 0.1];
  b.hips.position.set(0, seat * (how === 'sit' ? 1 : k), 0);
  for (const s of ['L', 'R']) { b[`thigh${s}`].rotation.set(thigh, 0, 0); b[`shin${s}`].rotation.set(shin, 0, 0); b[`foot${s}`].rotation.set(0, 0, 0); }
  b.tail1.rotation.set(how === 'sit' ? 0.3 : 0.9, 0.3, 0);
  for (const s of [-1, 1] as const) m.reach(s, [s * 0.1 * k, seat + 0.14 * k + (how === 'sit' ? 0 : 0.18 * k), -0.26 * k], [1, -0.3, 0.3]);
}

function shoot(s: Shot): HTMLCanvasElement {
  stage.clear();
  s.ids.forEach((id, i) => {
    const key = `${id}${s.light ? ' light' : ''}`;
    if (!cast.has(key)) { const made = new InkCat(id, s.light ? 'light' : 'full'); light.on(made.object); cast.set(key, made); }
    const m = cast.get(key)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -(s.gap ?? 0.85), 0, 0);
    m.object.rotation.y = ((s.turn ?? 0) * Math.PI) / 180;
    stage.add(m.object);
    for (let k = 0; k < (s.seconds ?? 1) * 60; k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0 });
    if (s.face) m.show(...s.face);
    if (s.pose) pose(m, s.pose);
  });
  const white = s.plain ?? true;
  sky.shadows(renderer, scene, false);
  sky.update(s.time ?? 0.4, new THREE.Vector3());
  ground.visible = !white;
  if (white) scene.background = new THREE.Color(0xffffff);
  light.at(0, 1, 0, 1);
  renderer.setPixelRatio(1);
  renderer.setSize(s.w, s.h, false);
  const fov = s.far ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(37.5)) * (s.h / 1080))) : 20;
  const camera = new THREE.PerspectiveCamera(fov, s.w / s.h, 0.05, 200);
  const far = s.far ?? s.tall / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  const up = s.above ?? 0.04;
  camera.position.set(s.x ?? 0, s.y + Math.sin(up) * far, -Math.cos(up) * far);
  camera.lookAt(s.x ?? 0, s.y, 0);
  renderer.render(scene, camera);
  const out = document.createElement('canvas');
  [out.width, out.height] = [s.w, s.h];
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  return out;
}

/** Rows of pictures on one sheet. */
function sheet(rows: Shot[][]): string {
  const done = rows.map((r) => r.map(shoot));
  const out = document.createElement('canvas');
  out.width = Math.max(...done.map((r) => r.reduce((n, c) => n + c.width, 0)));
  out.height = done.reduce((n, r) => n + Math.max(...r.map((c) => c.height)), 0);
  const pen = out.getContext('2d')!;
  let y = 0;
  for (const r of done) { let x = 0; for (const c of r) { pen.drawImage(c, x, y); x += c.width; } y += Math.max(...r.map((c) => c.height)); }
  return out.toDataURL('image/png');
}
const cost = () => CATS.flatMap((c) => (['full', 'light'] as const).map((detail) => { const m = new InkCat(c.id, detail); stage.clear(); stage.add(m.object); ground.visible = false; const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 50); camera.position.set(0, 1, -3); camera.lookAt(0, 1, 0); const shown = sky as unknown as { dome: { mesh: THREE.Object3D } }; shown.dome.mesh.visible = false; renderer.render(scene, camera); const all = renderer.info.render; const [calls, triangles] = [all.calls, all.triangles]; m.object.visible = false; renderer.render(scene, camera); const out = { id: c.id, detail, triangles: triangles - all.triangles, calls: calls - all.calls, paper: m.paper }; m.dispose(); return out; }));
Object.assign(window, { sheet, cost });
