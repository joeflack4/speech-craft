/**
 * Where a big build would go: a see-through shape of it, with "Build it here?" and three answers. The server says what
 * the shape is and does the building; here it is only drawn.
 */
import * as THREE from 'three';
import { asksFirst, raycast } from '@speech-craft/shared';
import { registerClientFeature, registerMenuSection, registerServerMessage, type ClientGame } from '../hooks';
import { buttonControl, para, toggleControl, withInfo } from '../menu';
import { ask, withdraw } from '../questions';
import './preview.css';

type What = 'yes' | 'no' | 'move';
const KEYS: Record<string, What> = { KeyY: 'yes', KeyN: 'no', KeyG: 'move' };

/** The six faces of a cube: which way each looks, and its corners. */
const FACES: [number[], number[][]][] = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
  [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
];

/** One mesh of only the faces on the outside, lines along its corners, and the edges of the box round it all. */
function outline(cells: readonly number[]): THREE.Group {
  const solid = new Set<string>();
  for (let i = 0; i < cells.length; i += 3) solid.add(`${cells[i]},${cells[i + 1]},${cells[i + 2]}`);
  const points: number[] = [];
  const box = new THREE.Box3();
  const at = new THREE.Vector3();
  for (let i = 0; i < cells.length; i += 3) {
    const [x, y, z] = [cells[i], cells[i + 1], cells[i + 2]];
    box.expandByPoint(at.set(x, y, z)).expandByPoint(at.set(x + 1, y + 1, z + 1));
    for (const [[dx, dy, dz], corners] of FACES) {
      if (solid.has(`${x + dx},${y + dy},${z + dz}`)) continue;
      // A hair outside the block, so that it shows over what is there.
      for (const c of [0, 1, 2, 0, 2, 3]) points.push(x + corners[c][0] + dx * 0.02, y + corners[c][1] + dy * 0.02, z + corners[c][2] + dz * 0.02);
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
  // Only where two faces meet at an angle, so walls and towers can be made out.
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false }));
  const edges = new THREE.Box3Helper(box, 0xffe28a);
  // All of it shows, however short the view is.
  (edges.material as THREE.LineBasicMaterial).fog = false;
  const group = new THREE.Group();
  group.add(mesh, lines, edges);
  return group;
}

let shape: THREE.Group | null = null;
let game: ClientGame;

const card = document.createElement('div');
card.id = 'preview';
card.hidden = true;
const question = document.createElement('b');
question.textContent = 'Build it here?';
const yes = buttonControl('Yes (Y)', () => answer('yes'));
const move = buttonControl('Move it here (G)', () => answer('move'));
const no = buttonControl('No (N)', () => answer('no'));
card.append(question, yes, move, no);
// A button with the focus would be pressed again by Space, which is for jumping.
card.onmousedown = (e) => e.preventDefault();

function answer(what: What): void {
  const { player, world } = game;
  // The server takes its own word for where the player is.
  game.tell('preview:answer', { answer: what, yaw: player.yaw, pitch: player.pitch, hit: raycast(world, player.eye, player.direction, 60) });
}

function hide(): void {
  card.hidden = true;
  withdraw('preview');
  if (!shape) return;
  game.scene.remove(shape);
  shape.traverse((o) => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
  shape = null;
}

registerServerMessage('preview:show', (g, data: { cells: number[]; move: boolean }) => {
  hide();
  game = g;
  shape = outline(data.cells);
  g.scene.add(shape);
  move.hidden = !data.move;
  card.hidden = false;
  ask({ id: 'preview', card, key: (code) => {
    const what = KEYS[code];
    if (!what || (what === 'move' && move.hidden)) return false;
    answer(what);
    return true;
  } });
});
registerServerMessage('preview:hide', hide);

registerClientFeature({
  id: 'preview',
  entered(g) {
    game = g;
    hide();
    document.getElementById('hud')!.append(card);
  },
});

registerMenuSection({
  id: 'building', title: 'Building', group: 'pip', order: 46,
  render(root, g) {
    root.append(withInfo(toggleControl('Ask before big builds', asksFirst(g.settings), (ask) => g.changeSettings({ features: { preview: { ask } } })), 'asking before big builds', () => [
      para('Before a **big build**, such as a castle, Pip shows where it would go and asks **Build it here?** Nothing is built or taken from your bag before you say yes.'),
      para('Press **Y** for yes or **N** for no, or tell Pip. To put it somewhere else, look there and press **G** or say **move it here**. The question goes away after a minute.'),
      para('It starts on in survival and off in creative. This switch is for everyone in the world.'),
    ]));
  },
});
