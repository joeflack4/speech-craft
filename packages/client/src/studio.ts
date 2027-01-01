/** Where pictures of people are taken: one small drawing surface of its own, for the bag, the menus and the creator. */
import * as THREE from 'three';
import type { Look } from '@speech-craft/shared';
import { Person } from './person';
import { HEAD } from './person-shape';

export type Framing = 'whole' | 'bust' | 'head' | 'face' | 'eyes' | 'mouth' | 'cheeks' | 'clothes' | 'body';
/** What the picture is about: the middle of it, how much of the height it shows, and from how far round and above. */
const FRAMES: Record<Framing, [number, number, number, number]> = {
  whole: [0.93, 2.06, 0.42, 0.1], bust: [0.95, 0.72, 0.36, 0.05], head: [HEAD + 0.03, 1.24, 0.55, 0.1], face: [HEAD - 0.02, 0.9, 0.5, 0.05], eyes: [HEAD - 0.03, 0.56, 0, 0], mouth: [HEAD - 0.15, 0.32, 0, 0],
  cheeks: [HEAD - 0.12, 0.44, 0.6, 0], clothes: [0.47, 1.06, 0.42, 0.08],
  // Straight from the front, shoulders to hips: where one body differs from another.
  body: [0.6, 0.7, 0, 0.05],
};

/** The light people are pictured in. */
export function lamps(): THREE.Light[] {
  const sun = new THREE.DirectionalLight(0xfff3e2, 1.35);
  sun.position.set(-2.2, 3, -3.4);
  return [new THREE.HemisphereLight(0xffffff, 0xb79f95, 1.85), sun];
}

let studio: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined;
function open() {
  if (!studio) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    const scene = new THREE.Scene();
    scene.add(...lamps());
    studio = { renderer, scene, camera: new THREE.PerspectiveCamera(20, 1, 0.1, 30) };
  }
  return studio;
}
/** Lets go of the drawing surface. The next picture makes a new one. */
export function closeStudio(): void {
  studio?.renderer.dispose();
  studio?.renderer.forceContextLoss();
  studio = undefined;
}

/** Draws somebody onto a canvas. `turn` is how far they have been turned round. */
export function draw(person: Person, canvas: HTMLCanvasElement, framing: Framing = 'whole', turn = 0): void {
  const { renderer, scene, camera } = open();
  const { width, height } = canvas;
  if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
  const [y, tall, round, above] = FRAMES[framing];
  camera.aspect = width / height;
  // Narrow pictures step back until the shoulders fit.
  const far = (tall / 2 / Math.tan(THREE.MathUtils.degToRad(10))) * Math.max(1, (framing === 'whole' ? 0.6 : 0.94) / camera.aspect);
  camera.position.set(-Math.sin(round) * far * Math.cos(above), y + Math.sin(above) * far, -Math.cos(round) * far * Math.cos(above));
  camera.lookAt(0, y, 0);
  camera.updateProjectionMatrix();
  person.root.rotation.y = turn;
  scene.add(person.root);
  renderer.render(scene, camera);
  person.root.removeFromParent();
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(renderer.domElement, 0, 0);
}

/** A still picture of a look, in armor if there is any. */
export function picture(look: Look, width: number, height: number, framing: Framing = 'whole', worn: readonly string[] = []): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const person = new Person(look);
  person.wear(worn);
  draw(person, canvas, framing);
  person.dispose();
  return canvas;
}
