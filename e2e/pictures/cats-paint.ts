/** Draws the watercolour cat people in the game's own sky and light. `node playtest/cats-paint.mjs` takes the pictures. */
import * as THREE from 'three';
import type { CatHold, CatId, CatPose } from '@speech-craft/shared';
import { PaintCat } from '../../packages/client/src/cats/paint';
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
const block = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), new THREE.MeshLambertMaterial({ color: 0xa98a66 }));
block.receiveShadow = block.castShadow = true;
scene.add(ground, block);
const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 200);
/** Turned to where the sun of the morning shows their faces. */
const stage = new THREE.Group();
stage.rotation.y = Math.PI;
scene.add(stage);

interface Shot { ids: CatId[]; w: number; h: number; y: number; tall: number; round: number; above?: number; speed?: number; mouth?: number; time?: number; seconds?: number; eyes?: number; pose?: CatPose; holds?: CatHold; at?: [number, number]; light?: boolean; blank?: boolean; far?: number; shadows?: boolean; gap?: number }
const cast = new Map<string, PaintCat>();
const light = new CellLight();

function shoot(s: Shot): string {
  for (const m of cast.values()) m.object.removeFromParent();
  block.visible = s.pose === 'sit';
  s.ids.forEach((id, i) => {
    const key = `${id}${s.light ? ' light' : ''}`;
    if (!cast.has(key)) { const made = new PaintCat(id, s.light); light.on(made.object); cast.set(key, made); }
    const m = cast.get(key)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -(s.gap ?? 0.8), 0, 0);
    stage.add(m.object);
    if (s.pose) {
      // From standing, or on from the picture before: `at` is from when to when.
      const [from, to] = s.at ?? [0, s.seconds ?? 1.5];
      if (!from) for (let k = 0; k < 30; k++) m.live(1 / 60, { speed: 0, mouth: 0, holds: s.holds });
      for (let since = from; since < to - 1e-6; since += 1 / 60) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0, pose: s.pose, since, holds: s.holds });
      return;
    }
    for (let k = 0; k < (s.seconds ?? 1.5) * 60; k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0 });
    for (let k = 0; k < 900 && m.face.drawn.value.x !== (s.eyes ?? 0); k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0 });
  });
  sky.shadows(renderer, scene, s.shadows ?? true);
  sky.update(s.time ?? 0.4, new THREE.Vector3());
  light.at(0, 1, 0, 1);
  renderer.setSize(s.w, s.h, false);
  canvas.style.width = `${s.w}px`;
  camera.aspect = s.w / s.h;
  // From so many blocks away the game's own lens, else a long one.
  camera.fov = s.far ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(37.5)) * (s.h / 1080))) : 20;
  const far = s.far ?? s.tall / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  const up = s.above ?? 0.06;
  camera.position.set(Math.sin(s.round) * far * Math.cos(up), s.y + Math.sin(up) * far, Math.cos(s.round) * far * Math.cos(up));
  camera.lookAt(0, s.y, 0);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return canvas.toDataURL('image/png');
}
const cost = (): object => { renderer.render(scene, camera); const { calls, triangles } = renderer.info.render; return { calls, triangles, each: Object.fromEntries([...cast].map(([id, m]) => { let n = 0; m.object.traverse((o) => { const mesh = o as THREE.SkinnedMesh; if (mesh.isSkinnedMesh) n += mesh.geometry.index!.count / 3; }); return [id, n]; })) }; };
Object.assign(window, { shoot, cost });
