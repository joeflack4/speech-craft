/** Draws the lifelike cat people in the game's own sky and light. `node playtest/cats-life.mjs` takes the pictures. */
import * as THREE from 'three';
import { catMember, type CatId } from '@speech-craft/shared';
import { LifeCat, makeLife, type Pose } from '../../packages/client/src/cats/life';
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
scene.add(ground);
const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.25, 0), new THREE.MeshLambertMaterial({ color: 0x9c7a54 }));
seat.castShadow = seat.receiveShadow = true;
scene.add(seat);
const camera = new THREE.PerspectiveCamera(20, 1, 0.05, 200);
const cast = new Map<CatId, LifeCat>();
const light = new CellLight();
/** Turned to where the sun of the morning shows their faces. */
const stage = new THREE.Group();
stage.rotation.y = Math.PI;
scene.add(stage);

const both = (b: string, [x, y, z]: [number, number, number]): Record<string, [number, number, number]> => ({ [`${b}L`]: [x, y, z], [`${b}R`]: [x, -y, -z] });
/** Ways to bend everything as far as it goes, to see that nothing breaks. */
const POSES: Record<string, Pose & { seat?: number }> = {
  sit: { turns: { ...both('thigh', [1.5, 0, -0.06]), ...both('shin', [-1.5, 0, 0]), ...both('fore', [0.9, 0, 0]), ...both('arm', [0.25, 0, 0]) }, lift: 0, tail: 0.9, seat: 0.5 },
  ground: { turns: { ...both('thigh', [1.75, 0, -0.35]), ...both('shin', [-2.2, 0, 0]), ...both('arm', [0.7, 0, 0]), ...both('fore', [0.7, 0, 0]), waist: [-0.15, 0, 0], belly: [-0.15, 0, 0] }, tail: 1.3 },
  curl: { turns: { ...both('thigh', [2.2, 0, 0]), ...both('shin', [-2.3, 0, 0]), ...both('arm', [0.9, 0, 0]), ...both('fore', [1.5, 0, 0]), waist: [-0.35, 0, 0], belly: [-0.35, 0, 0], chest: [-0.3, 0, 0], upper: [-0.25, 0, 0], neck: [-0.3, 0, 0], head: [-0.2, 0, 0] }, tail: 1.3 },
  stretch: { turns: { armL: [2.9, 0, -0.25], armR: [2.9, 0, 0.25], foreL: [0.2, 0, 0], foreR: [0.2, 0, 0], clavL: [0, 0, -0.35], clavR: [0, 0, 0.35], chest: [0.15, 0, 0], belly: [0.1, 0, 0], neck: [0.15, 0, 0] } },
  hold: { turns: { ...both('arm', [0.55, 0, 0.1]), ...both('fore', [1.05, 0, 0]), ...both('twist', [0, 1.1, 0]), ...both('fingers', [0.5, 0, 0]), ...both('tips', [0.5, 0, 0]) } },
  dance: { turns: { thighL: [1.15, 0, -0.35], shinL: [-1.3, 0, 0], armL: [0.3, 0, -1.9], armR: [0.4, 0, 1.4], foreL: [0.6, 0, 0], foreR: [1.2, 0, 0], chest: [0, 0.3, 0.1] } },
};

interface Shot { ids: CatId[]; w: number; h: number; at: [number, number, number]; tall: number; round: number; above?: number; face?: Record<string, number>; speed?: number; mouth?: number; time?: number; seconds?: number; bone?: string; pose?: string; gap?: number }

async function shoot(s: Shot): Promise<void> {
  for (const m of cast.values()) m.object.removeFromParent();
  seat.visible = false;
  for (const [i, id] of s.ids.entries()) {
    if (!cast.has(id)) {
      const made = (await makeLife(id)) as LifeCat;
      light.on(made.object);
      cast.set(id, made);
    }
    const m = cast.get(id)!;
    m.object.position.set((i - (s.ids.length - 1) / 2) * -(s.gap ?? 0.85), 0, 0);
    stage.add(m.object);
    const pose = s.pose ? POSES[s.pose] : undefined;
    m.pose = pose;
    for (let k = 0; k < (s.seconds ?? 1.5) * 60; k++) m.live(1 / 60, { speed: s.speed ?? 0, mouth: s.mouth ?? 0 });
    if (pose && s.pose !== 'hold' && s.pose !== 'stretch' && s.pose !== 'dance') {
      m.object.updateMatrixWorld(true);
      const hips = m.object.getObjectByName('hips')!.getWorldPosition(new THREE.Vector3());
      m.object.position.y = (pose.seat ?? 0) + 0.11 * (catMember(id)!.height / 1.7) - hips.y;
      if (pose.seat) { seat.visible = true; seat.position.set(0, 0, 0).add(stage.worldToLocal(hips.clone())).setY(0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI).add(new THREE.Vector3(0, 0, -0.28)); }
    }
    if (!s.face) continue;
    m.show(s.face);
    for (const b of ['eyeL', 'eyeR', 'neck', 'head']) m.object.getObjectByName(b)!.rotation.set(0, 0, 0);
  }
  sky.shadows(renderer, scene, true);
  sky.update(s.time ?? 0.4, new THREE.Vector3());
  light.at(0, 1, 0, 1);
  renderer.setSize(s.w, s.h, false);
  canvas.style.width = `${s.w}px`;
  camera.aspect = s.w / s.h;
  const far = s.tall / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  const up = s.above ?? 0.05;
  const at = new THREE.Vector3(...s.at);
  if (s.bone) {
    stage.updateMatrixWorld(true);
    at.add(cast.get(s.ids[0])!.object.getObjectByName(s.bone)!.getWorldPosition(new THREE.Vector3()));
  }
  camera.position.set(at.x + Math.sin(s.round) * far * Math.cos(up), at.y + Math.sin(up) * far, at.z + Math.cos(s.round) * far * Math.cos(up));
  camera.lookAt(at);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}

Object.assign(window, { shoot, drawn: () => renderer.info.render });
