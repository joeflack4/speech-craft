/** Fishing on screen: the float, the line to it, and a clear sign when something bites. */
import * as THREE from 'three';
import { B, FISH, FISHING, ROD, raycast, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerServerMessage, type ClientGame } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { hands } from '../remote';
import { play, registerSound } from '../sounds';
import { textSprite } from '../sprites';
import { held, select } from './survival';

interface Float { group: THREE.Group; cork: THREE.Group; sign: THREE.Object3D; line: THREE.Line; at: Vec3; bite: boolean; age: number }
const floats = new Map<string, Float>();
let scene: THREE.Scene | undefined;

function remove(id: string): void {
  const float = floats.get(id);
  if (!float) return;
  float.group.removeFromParent();
  float.line.removeFromParent();
  floats.delete(id);
}

function add(game: ClientGame, id: string, at: Vec3): void {
  remove(id);
  scene = game.scene;
  const group = new THREE.Group();
  const cork = new THREE.Group();
  const half = (colour: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.18), new THREE.MeshBasicMaterial({ color: colour }));
    mesh.position.y = y;
    cork.add(mesh);
  };
  half(0xff4f5e, 0.1);
  half(0xfff6dd, 0);
  half(0x3c4a6b, 0.19);
  cork.children[2].scale.set(0.3, 1, 0.3);
  const sign = textSprite('!', 0.34, '#3c2a10', '#ffd76a');
  sign.position.y = 0.8;
  sign.visible = false;
  group.add(cork, sign);
  group.position.set(at[0] + 0.5, at[1] + 0.86, at[2] + 0.5);
  const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xf4f6ff }));
  line.frustumCulled = false;
  scene.add(group, line);
  floats.set(id, { group, cork, sign, line, at, bite: false, age: 0 });
  play('fishing_plop', { at: group.position.toArray() as Vec3 });
}

function frame(game: ClientGame, dt: number): void {
  for (const [id, float] of floats) {
    const { group, cork, sign, line } = float;
    float.age += dt;
    cork.position.y = float.bite ? -0.09 + Math.sin(float.age * 22) * 0.05 : Math.sin(float.age * 2.4) * 0.025;
    sign.visible = float.bite;
    sign.position.y = 0.6 + Math.abs(Math.sin(float.age * 7)) * 0.1;
    // From the rod: ahead and to the right of one's own eyes, or from another player's hand.
    let from: THREE.Vector3 | undefined;
    if (id === game.me.id) {
      // Where the tip of the rod shows on screen.
      const turn = new THREE.Euler(game.player.pitch, game.player.yaw, 0, 'YXZ');
      from = new THREE.Vector3(0.34, -0.21, -0.8).applyEuler(turn).add(new THREE.Vector3(...game.player.eye));
    } else from = hands.get(id)?.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.6, 0));
    line.visible = !!from;
    if (from) line.geometry.setFromPoints([from, group.position.clone().add(new THREE.Vector3(0, cork.position.y + 0.18, 0))]);
  }
}

registerServerMessage('fishing:line', (game, data: { id: string; at: Vec3 }) => add(game, data.id, data.at));
registerServerMessage('fishing:done', (_game, data: { id: string }) => remove(data.id));
registerServerMessage('fishing:bite', (_game, data: { id: string }) => {
  const float = floats.get(data.id);
  if (!float) return;
  float.bite = true;
  play('fishing_bite', { at: float.group.position.toArray() as Vec3 });
});
registerServerMessage('fishing:calm', (_game, data: { id: string }) => { const float = floats.get(data.id); if (float) float.bite = false; });

registerSound('fishing_plop', { layers: [{ wave: 'sine', freq: 520, to: 180, length: 0.14, gain: 0.2 }, { wave: 'noise', freq: 1200, length: 0.12, gain: 0.08, filter: 'lowpass' }], far: 20 });
registerSound('fishing_bite', {
  layers: [{ wave: 'triangle', freq: 660, length: 0.12, gain: 0.25 }, { wave: 'triangle', freq: 990, length: 0.18, gain: 0.25, at: 0.11 }, { wave: 'noise', freq: 800, length: 0.2, gain: 0.12, at: 0.05, filter: 'lowpass' }],
  far: 20, important: true,
});

const paint = (ctx: CanvasRenderingContext2D, colour: string, list: number[][]) => {
  ctx.fillStyle = colour;
  for (const [x, y, w = 1, h = 1] of list) ctx.fillRect(x, y, w, h);
};
registerItemIcon(ROD, (ctx) => {
  paint(ctx, '#8a6236', Array.from({ length: 12 }, (_, i) => [2 + i, 13 - i, 2, 2]));
  paint(ctx, '#3fb8a8', [[1, 13, 3, 3], [6, 11, 3, 3]]);
  paint(ctx, '#ff4f5e', [[13, 1, 2, 2]]);
});
for (const fish of FISH) {
  const body = `#${fish.colour.toString(16).padStart(6, '0')}`;
  for (const cooked of [false, true]) {
    registerItemIcon(cooked ? `cooked_${fish.id}` : fish.id, (ctx) => {
      paint(ctx, cooked ? '#c9813f' : body, [[4, 6, 8, 5], [5, 5, 6, 7], [12, 7, 1, 3], [1, 4, 2, 9], [3, 6, 1, 5]]);
      paint(ctx, cooked ? '#8a4f22' : '#ffffff', cooked ? [[6, 6, 1, 5], [9, 6, 1, 5]] : [[6, 9, 5, 2]]);
      paint(ctx, '#2a2a44', [[10, 7, 1, 1]]);
    });
  }
}

const water = (game: ClientGame): Vec3 | undefined => {
  const hit = raycast(game.world, game.player.eye, game.player.direction, FISHING.reach - 0.5);
  return hit && game.world.getBlock(...hit.block) === B.water ? hit.block : undefined;
};

registerClientFeature({
  id: 'fishing',
  entered() { for (const id of [...floats.keys()]) remove(id); },
  frame,
  mouse(game, button, down, aim) {
    if (button !== 2 || !down || game.settings.mode !== 'survival') return false;
    if (floats.has(game.me.id)) {
      game.tell('fishing:pull');
      return true;
    }
    // Animals are left alone: only a boat may be in the way.
    if (held(game)?.item !== ROD || (aim.entity && aim.entity.kind !== 'boat')) return false;
    const block = water(game);
    if (!block) return false;
    select(game);
    game.tell('fishing:cast', { block });
    return true;
  },
});
