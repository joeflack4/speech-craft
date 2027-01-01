/** Draws the six villagers of the test room beside a player, all to one scale. `npm run villager-pictures` takes the pictures. */
import * as THREE from 'three';
import { CAST, STARTER, type CastStyle } from '@speech-craft/shared';
import { Person } from '../../packages/client/src/person';
import { lamps } from '../../packages/client/src/studio';
import { makeVillager } from '../../packages/client/src/villager-models';

// People blink and sway from a moment of chance.
Math.random = () => 0.5;

interface Shot { name: string; turn: number; mouth: number; speed?: number; seconds?: number; blink?: boolean }
const TURNS: Shot[] = [
  { name: 'front', turn: 0, mouth: 0 }, { name: 'three-quarter', turn: 0.7, mouth: 0 }, { name: 'side', turn: Math.PI / 2, mouth: 0 }, { name: 'mouth open', turn: 0.25, mouth: 1 },
];
const SETS: Record<string, { shots: Shot[]; size: [number, number]; face?: boolean; far?: number }> = {
  sheet: { shots: TURNS, size: [300, 430] },
  faces: { shots: [{ name: 'quiet', turn: 0, mouth: 0 }, { name: 'speaking', turn: 0.35, mouth: 1 }, { name: 'half', turn: -0.35, mouth: 0.45 }, { name: 'blink', turn: 0, mouth: 0, blink: true }], size: [400, 400], face: true },
  more: { shots: [{ name: 'back', turn: Math.PI, mouth: 0 }, { name: 'other side', turn: -Math.PI / 2, mouth: 0 }, { name: 'walking', turn: 0.8, mouth: 0, speed: 2.5, seconds: 1.4 }, { name: 'talking', turn: 0.5, mouth: 0.7, seconds: 2.3 }], size: [300, 430] },
  // As tall on the screen as from 8 blocks away in the game.
  far: { shots: TURNS.slice(0, 2), size: [170, 230], far: 8 },
};

async function villagers(set: string, style: CastStyle = 'chibi'): Promise<string> {
  const { shots, size: [w, h], face, far } = SETS[set];
  const player = new Person(STARTER);
  const people = [
    { name: 'a player', height: 1.72, object: player.root as THREE.Object3D, live: (dt: number, { speed }: { speed: number }) => player.live(dt, { speed }) },
    ...await Promise.all(CAST.map(async (c) => ({ name: c.id, ...await makeVillager(c.id, style) }))),
  ];
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(far ? 1 : 2);
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.add(...lamps());
  const k = far ? 1 : 2;
  const sheet = document.createElement('canvas');
  [sheet.width, sheet.height] = [people.length * w * k, shots.length * h * k];
  const pen = sheet.getContext('2d')!;
  pen.fillStyle = far ? '#8fae7a' : '#aeb9c4';
  pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.font = `${13 * k}px system-ui, sans-serif`;
  const camera = new THREE.PerspectiveCamera(far ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(37.5)) * (h / 1080))) : 16, w / h, 0.1, 60);
  for (const [j, shot] of shots.entries()) for (const [i, person] of people.entries()) {
    const steps = Math.round((shot.seconds ?? 0.6) / 0.02);
    for (let n = 0; n < steps; n++) person.live(0.02, { speed: shot.speed ?? 0, mouth: shot.mouth });
    // On to the middle of a blink.
    const mesh = person.object.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
    if (mesh.morphTargetInfluences?.length) for (let n = 0; n < 900 && (shot.blink ? mesh.morphTargetInfluences[3] < 0.95 : mesh.morphTargetInfluences[3] > 0); n++) person.live(0.01, { speed: shot.speed ?? 0, mouth: shot.mouth });
    person.object.rotation.y = shot.turn;
    const y = face ? person.height * 0.72 : 0.98;
    const back = far ?? (face ? 3.3 : 7.9);
    camera.position.set(0, y + (far ? 0.6 : face ? 0.05 : 0.55), -back);
    camera.lookAt(0, y, 0);
    scene.add(person.object);
    renderer.render(scene, camera);
    scene.remove(person.object);
    pen.drawImage(renderer.domElement, i * w * k, j * h * k);
    pen.fillStyle = '#22252c';
    pen.fillText(`${person.name}, ${shot.name}`, (i * w + 8) * k, (j * h + 16) * k);
  }
  const data = sheet.toDataURL('image/png');
  renderer.dispose();
  return data;
}

Object.assign(window, { villagers });
