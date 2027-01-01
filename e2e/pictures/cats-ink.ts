/** Draws the inked cat people in the game's own sky and light. `node playtest/cats-ink.mjs` takes the pictures. */
import * as THREE from 'three';
import { CATS, type CatHold, type CatId, type CatPose } from '@speech-craft/shared';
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

export interface Shot { ids: CatId[]; w: number; h: number; /** Degrees they are turned to their left. */ turn?: number; /** The middle of the picture, and how much of the height it shows. */ y: number; tall: number; x?: number; above?: number; far?: number; face?: [Gaze, Mouth]; speed?: number; mouth?: number; seconds?: number; time?: number; plain?: boolean; gap?: number; /** What they do, for `seconds`. */ pose?: CatPose; holds?: CatHold; light?: boolean; }

const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9).translate(0, 0.25, 0), new THREE.MeshLambertMaterial({ color: 0xb9ad98 }));

function shoot(s: Shot): HTMLCanvasElement {
  stage.clear();
  s.ids.forEach((id, i) => {
    const key = `${id}${s.light ? ' light' : ''}`;
    if (!cast.has(key)) { const made = new InkCat(id, s.light ? 'light' : 'full'); light.on(made.object); cast.set(key, made); }
    const m = cast.get(key)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -(s.gap ?? 0.85), 0, 0);
    m.object.rotation.y = ((s.turn ?? 0) * Math.PI) / 180;
    stage.add(m.object);
    for (let k = 0; k < (s.seconds ?? 1) * 60; k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0, ...(s.pose ? { pose: s.pose, since: k / 60, holds: s.holds } : {}) });
    if (s.face) m.show(...s.face);
    if (s.pose === 'sit') { const on = seat.clone(); on.position.copy(m.object.position); stage.add(on); }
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
