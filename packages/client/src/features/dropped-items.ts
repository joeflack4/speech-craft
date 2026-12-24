/** Items on the ground, drawn as their own picture slowly turning, and the way back to your fallen bag. */
import * as THREE from 'three';
import { DROPPED_ITEM, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerEntityModel, registerServerMessage, type ClientGame } from '../hooks';
import { itemIcon } from '../item-icons';
import { bagHasThings } from './survival';
import './dropped-items.css';

const SIZE = 0.45;
/** One of each, shared by every item lying about, so that a hundred cost little. */
const plane = new THREE.PlaneGeometry(SIZE, SIZE);
plane.userData.shared = true;
const pictures = new Map<string, THREE.Material>();
function picture(id: string): THREE.Material {
  let material = pictures.get(id);
  if (!material) {
    const map = new THREE.CanvasTexture(itemIcon(id));
    map.magFilter = map.minFilter = THREE.NearestFilter;
    map.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x333333, emissiveMap: map });
    material.userData.shared = true;
    pictures.set(id, material);
  }
  return material;
}

registerEntityModel(DROPPED_ITEM, (entity) => {
  const mesh = new THREE.Mesh(plane, picture(String(entity.state.item)));
  const object = new THREE.Group();
  object.add(mesh);
  // So that they don't all turn and bob as one.
  const offset = Number(entity.id.slice(1)) * 1.7;
  return {
    object,
    update(_entity, _dt, { time }) {
      mesh.rotation.y = time * 1.4 + offset;
      mesh.position.y = SIZE / 2 + 0.1 + Math.sin(time * 2 + offset) * 0.05;
    },
  };
});

// ---------- the way back to your bag ----------

let bagAt: Vec3 | null = null;

const sign = document.createElement('div');
sign.id = 'bagway';
sign.hidden = true;
const arrow = document.createElement('i');
arrow.textContent = '⬆';
arrow.setAttribute('aria-hidden', 'true');
const words = document.createElement('span');
sign.append(arrow, words);

/** A tall faint light over it, to be seen from far off. */
const beam = new THREE.Mesh(
  new THREE.BoxGeometry(0.25, 40, 0.25),
  new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.35, depthWrite: false, fog: false }),
);
beam.visible = false;

function point(game: ClientGame): void {
  const show = !!bagAt && game.settings.mode === 'survival' && !game.me.vitals.dead;
  sign.hidden = !show;
  beam.visible = show;
  if (!show) return;
  const [x, y, z] = bagAt!;
  beam.position.set(x + 0.5, y + 21, z + 0.5);
  const [px, py, pz] = game.player.pos;
  const dx = x + 0.5 - px;
  const dz = z + 0.5 - pz;
  const { yaw } = game.player;
  const ahead = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
  const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  arrow.style.transform = `rotate(${Math.atan2(right, ahead)}rad)`;
  const far = Math.round(Math.hypot(dx, dz));
  const height = y - py > 3 ? ', higher up' : py - y > 3 ? ', lower down' : '';
  const text = `Your bag: ${far} ${far === 1 ? 'block' : 'blocks'}${height}`;
  if (words.textContent !== text) words.textContent = text;
}

registerServerMessage('drops:bag', (_game, at: Vec3 | null) => { bagAt = at; });

registerClientFeature({
  id: 'drops',
  entered(game) {
    document.getElementById('hud')!.append(sign);
    game.scene.add(beam);
  },
  frame: point,
  died(game) {
    point(game);
    // The bag shown here is still the one from before it fell.
    document.getElementById('deathbag')!.hidden = game.settings.mode !== 'survival'
      || game.options<{ keepBag: boolean }>('survival').keepBag || !bagHasThings();
  },
});
