/** Draws the realistic villagers in the game's own sky and light. `npm run villager-pictures -- real` takes the pictures. */
import * as THREE from 'three';
import { CAST, CATS, catMember, type CastId, type CatId, type CatStyle } from '@speech-craft/shared';
import { makeCat } from '../../packages/client/src/cats/index';
import { makeSemi } from '../../packages/client/src/cats/semi';
import { makeReal } from '../../packages/client/src/villager-real';
import { CellLight } from '../../packages/client/src/light';
import { Sky } from '../../packages/client/src/sky';
import type { VillagerModel, VillagerNow } from '../../packages/client/src/villager-models';

const canvas = document.createElement('canvas');
document.body.style.margin = '0';
document.body.replaceChildren(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
const scene = new THREE.Scene();
const sky = new Sky(scene);
sky.setDistance(8);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8aa86a }));
ground.receiveShadow = true;
scene.add(ground);
const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 200);

interface Shot { ids: (CastId | CatId)[]; style?: CatStyle; light?: boolean; pose?: Record<string, [number, number, number]>; drop?: number; now?: Partial<VillagerNow>; seat?: boolean; w: number; h: number; at: [number, number, number]; tall: number; round: number; above?: number; face?: Record<string, number>; speed?: number; mouth?: number; shadows?: boolean; time?: number; seconds?: number; head?: boolean }
const cast = new Map<CastId | CatId, VillagerModel>();
const light = new CellLight();
/** Turned to where the sun of the morning shows their faces. */
const stage = new THREE.Group();
stage.rotation.y = Math.PI;
scene.add(stage);

/** What somebody who sits has under them. */
const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), new THREE.MeshLambertMaterial({ color: 0xa98a62 }));
seat.castShadow = seat.receiveShadow = true;
stage.add(seat);

async function shoot(s: Shot): Promise<void> {
  seat.visible = !!s.seat;
  for (const m of cast.values()) m.object.removeFromParent();
  for (const [i, id] of s.ids.entries()) {
    if (!cast.has(id)) {
      const made = s.light ? await makeSemi(id as CatId, undefined, true) : catMember(id) ? await makeCat(id as CatId, s.style ?? 'semi') : await makeReal(id as CastId);
      light.on(made.object);
      cast.set(id, made);
    }
    const m = cast.get(id)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -0.78, 0, 0);
    stage.add(m.object);
    for (let k = 0; k < (s.seconds ?? 1.5) * 60; k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0, ...s.now });
    // A pose to try the skinning with: turns of bones, and how far the hips come down.
    for (const [b, turn] of Object.entries(s.pose ?? {})) m.object.getObjectByName(b)?.rotation.set(...turn);
    (m as unknown as { follow?(): void }).follow?.();
    if (s.drop) m.object.getObjectByName('hips')!.position.y -= s.drop;
    if (!s.face) continue;
    (m as unknown as { show(f: object): void }).show(s.face);
    for (const b of ['eyeL', 'eyeR', 'neck', 'head']) m.object.getObjectByName(b)!.rotation.set(0, 0, 0);
  }
  sky.shadows(renderer, scene, s.shadows ?? true);
  sky.update(s.time ?? 0.4, new THREE.Vector3());
  light.at(0, 1, 0, 1);
  renderer.setSize(s.w, s.h, false);
  canvas.style.width = `${s.w}px`;
  camera.aspect = s.w / s.h;
  const far = s.tall / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  const up = s.above ?? 0.05;
  const at = new THREE.Vector3(...s.at);
  if (s.head) {
    stage.updateMatrixWorld(true);
    const head = cast.get(s.ids[0])!.object.getObjectByName('head')!.getWorldPosition(new THREE.Vector3());
    at.add(head);
  }
  camera.position.set(at.x + Math.sin(s.round) * far * Math.cos(up), at.y + Math.sin(up) * far, at.z + Math.cos(s.round) * far * Math.cos(up));
  camera.lookAt(at);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}

/** What six of them cost: draw calls, triangles, and the time of a frame with and without them. */
async function cost(): Promise<object> {
  await shoot({ ids: CAST.map((c) => c.id), w: 1280, h: 720, at: [0, 0.9, 0], tall: 2.6, round: 0 });
  renderer.info.autoReset = true;
  const gl = renderer.getContext();
  const time = (live: boolean) => {
    const px = new Uint8Array(4);
    const all: number[] = [];
    let code = 0;
    for (let i = 0; i < 90; i++) {
      const from = performance.now();
      if (live) { for (const m of cast.values()) m.live(1 / 60, { speed: 1, mouth: 0.5 }); code += performance.now() - from; }
      renderer.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      all.push(performance.now() - from);
    }
    all.sort((a, b) => a - b);
    return { frame: all[45], live: code / 90 };
  };
  const drawn = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  const withThem = time(true);
  sky.shadows(renderer, scene, false);
  renderer.render(scene, camera);
  const noShadows = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...time(true) };
  for (const m of cast.values()) m.object.visible = false;
  const without = time(false);
  for (const m of cast.values()) m.object.visible = true;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return { ...drawn, withThem, noShadows, without, card: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
}

Object.assign(window, { shoot, cost, ids: CAST.map((c) => c.id), cats: CATS.map((c) => c.id) });
