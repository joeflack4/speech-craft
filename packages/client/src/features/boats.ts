/** Boats on screen: what they look like, getting about in one, and putting down and picking up. */
import * as THREE from 'three';
import { B, BOAT, boatFits, isFlower, raycast, seatOf, type EntityView, type Vec3 } from '@speech-craft/shared';
import { registerClientFeature, registerEntityModel, registerServerMessage, type ClientGame } from '../hooks';
import { registerItemIcon } from '../item-icons';
import { poses } from '../remote';
import { play, registerSound } from '../sounds';
import { held } from './survival';

const lit = (color: number) => new THREE.MeshLambertMaterial({ color });

/** The drawn boats, to put the one being rowed where this game has it, a moment ahead of the server. */
const drawn = new Map<string, THREE.Object3D>();

registerEntityModel(BOAT.kind, (entity) => {
  const object = new THREE.Group();
  const hull = new THREE.Group();
  const wood = lit(0xb98350);
  const dark = lit(0x8a5a30);
  const trim = lit(0x3fb8a8);
  const add = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    hull.add(mesh);
    return mesh;
  };
  // A floor just clear of the water, two sides, a pointed front and a square back.
  add(dark, 0.86, 0.12, 1.5, 0, 0, 0.05);
  add(dark, 0.5, 0.12, 0.3, 0, 0, -0.82);
  for (const side of [-1, 1]) {
    add(wood, 0.12, 0.34, 1.4, side * 0.48, 0.18, 0.1);
    add(trim, 0.16, 0.08, 1.46, side * 0.49, 0.38, 0.1);
    add(wood, 0.12, 0.34, 0.66, side * 0.27, 0.18, -0.82, -side * 0.72);
    add(trim, 0.16, 0.08, 0.7, side * 0.275, 0.38, -0.825, -side * 0.72);
  }
  add(wood, 0.96, 0.34, 0.12, 0, 0.18, 0.82);
  add(trim, 1.1, 0.08, 0.16, 0, 0.38, 0.83);
  add(dark, 0.18, 0.4, 0.18, 0, 0.26, -1.05);
  add(wood, 0.86, 0.06, 0.2, 0, 0.2, 0.55);
  // A leaf for a flag.
  add(dark, 0.05, 0.28, 0.05, 0, 0.5, -1.05);
  add(lit(0xffd76a), 0.03, 0.12, 0.2, 0, 0.58, -0.95);
  const oars = [-1, 1].map((side) => {
    const oar = new THREE.Group();
    oar.position.set(side * 0.55, 0.38, 0.28);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.06), dark);
    shaft.position.x = side * 0.3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.18), trim);
    blade.position.x = side * 0.8;
    oar.add(shaft, blade);
    hull.add(oar);
    return { oar, side };
  });
  object.add(hull);
  object.scale.setScalar(0.88);
  drawn.set(entity.id, object);
  let stroke = 0;
  let rocking = 0;
  return {
    object,
    update(view: EntityView, dt: number, { time }) {
      const moving = Math.hypot(view.vel[0], view.vel[2]) > 0.3;
      rocking += ((moving ? 1 : 0.4) - rocking) * Math.min(1, dt * 3);
      if (moving) stroke += dt * 6;
      hull.position.y = Math.sin(time * 2.1 + view.pos[0]) * 0.025 * rocking;
      hull.rotation.z = Math.sin(time * 1.7 + view.pos[2]) * 0.035 * rocking;
      for (const { oar, side } of oars) {
        oar.rotation.y = Math.sin(stroke) * 0.5 * side;
        oar.rotation.z = -side * (0.28 + Math.max(0, Math.cos(stroke)) * 0.16);
      }
    },
    dispose() { if (drawn.get(entity.id) === object) drawn.delete(entity.id); },
  };
});

registerItemIcon('boat', (ctx) => {
  const box = (colour: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };
  box('#3fb8a8', 1, 7, 14, 2);
  box('#b98350', 2, 9, 12, 3);
  box('#8a5a30', 4, 12, 8, 2);
  box('#8a5a30', 8, 1, 1, 6);
  box('#ffd76a', 9, 2, 4, 3);
});

registerSound('boats_splash', { layers: [{ wave: 'noise', freq: 900, to: 300, length: 0.35, gain: 0.18, filter: 'lowpass' }], far: 24, gap: 0.3 });

// ---------- riding ----------

const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyF']);
const down = new Set<string>();
/** The boat this player is in, and, while rowing, where this game has it. */
let riding: { id: string; x: number; z: number; yaw: number; sent: number; told: string } | null = null;
/** Just got out of this one; the server may not know yet. */
let left = '';
const seated = new Set<string>();

function mine(game: ClientGame): { view: EntityView; guest: boolean } | undefined {
  for (const view of game.entities.values()) {
    if (view.kind !== BOAT.kind) continue;
    if (view.state.rider === game.me.id || view.state.guest === game.me.id) {
      if (view.id !== left) return { view, guest: view.state.guest === game.me.id };
    } else if (view.id === left) left = '';
  }
  return undefined;
}

/** The nearest dry spot to step onto, the way the player looks first. */
function ashore(game: ClientGame, [x, y, z]: Vec3): Vec3 {
  const get = (bx: number, by: number, bz: number) => game.world.getBlock(bx, by, bz);
  const open = (b: number) => b === B.air || isFlower(b);
  for (const far of [1.2, 1.8, 2.5]) {
    for (let turn = 0; turn < 16; turn++) {
      const angle = game.player.yaw + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * (Math.PI / 8);
      const [px, pz] = [x - Math.sin(angle) * far, z - Math.cos(angle) * far];
      const [bx, bz] = [Math.floor(px), Math.floor(pz)];
      for (const by of [Math.floor(y) + 1, Math.floor(y), Math.floor(y) + 2]) {
        const floor = get(bx, by - 1, bz);
        if (floor !== B.air && floor !== B.water && open(get(bx, by, bz)) && open(get(bx, by + 1, bz))) return [bx + 0.5, by, bz + 0.5];
      }
    }
  }
  // No shore near: into the water beside the boat.
  return [x + Math.cos(game.player.yaw), y, z - Math.sin(game.player.yaw)];
}

function getUp(game: ClientGame, move: boolean): void {
  if (!riding) return;
  const view = game.entities.get(riding.id);
  game.player.rest = undefined;
  game.player.vel = [0, 0, 0];
  if (move && view) game.player.pos = ashore(game, [riding.x, view.pos[1], riding.z]);
  riding = null;
}

/** WASD, the way the player looks, as walking does. Slides along a bank it meets. */
function row(game: ClientGame, view: EntityView, dt: number): void {
  const r = riding!;
  const is = (...codes: string[]) => (codes.some((c) => down.has(c)) ? 1 : 0);
  game.player.yaw += (is('ArrowLeft') - is('ArrowRight')) * dt * 2.2;
  const forward = is('KeyW', 'ArrowUp') - is('KeyS', 'ArrowDown');
  const strafe = is('KeyD') - is('KeyA');
  if (!forward && !strafe) return;
  const [sin, cos] = [Math.sin(game.player.yaw), Math.cos(game.player.yaw)];
  const step = (BOAT.speed * dt) / Math.hypot(forward, strafe);
  const dx = (-sin * forward + cos * strafe) * step;
  const dz = (-cos * forward - sin * strafe) * step;
  const get = (x: number, y: number, z: number) => game.world.getBlock(x, y, z);
  const fits = (x: number, z: number) => boatFits(get, x, view.pos[1], z);
  const stuck = !fits(r.x, r.z);
  const [x, z] = stuck || fits(r.x + dx, r.z + dz) ? [r.x + dx, r.z + dz] : fits(r.x + dx, r.z) ? [r.x + dx, r.z] : fits(r.x, r.z + dz) ? [r.x, r.z + dz] : [r.x, r.z];
  if (stuck && !fits(x, z)) return;
  if (Math.hypot(x - r.x, z - r.z) < 1e-4) return;
  const way = Math.atan2(-(x - r.x), -(z - r.z));
  // Backing up keeps the front where it was.
  const turn = Math.atan2(Math.sin(way - r.yaw + (forward < 0 ? Math.PI : 0)), Math.cos(way - r.yaw + (forward < 0 ? Math.PI : 0)));
  r.yaw += turn * Math.min(1, dt * 6);
  r.x = x;
  r.z = z;
}

function frame(game: ClientGame, dt: number): void {
  // Others in boats are drawn sitting.
  for (const id of seated) poses.delete(id);
  seated.clear();
  for (const view of game.entities.values()) {
    if (view.kind !== BOAT.kind) continue;
    const at = drawn.get(view.id)?.parent;
    for (const seat of ['rider', 'guest'] as const) {
      const id = view.state[seat];
      if (!id || id === game.me.id || !at) continue;
      const [x, y, z] = seatOf(at.position.toArray() as Vec3, at.rotation.y, seat === 'guest');
      poses.set(String(id), { kind: 'sit', cell: [x - 0.5, y - 0.2, z - 0.5], yaw: at.rotation.y });
      seated.add(String(id));
    }
  }
  const found = mine(game);
  if (!found) return getUp(game, false);
  const { view, guest } = found;
  if (riding?.id !== view.id) {
    riding = { id: view.id, x: view.pos[0], z: view.pos[2], yaw: view.yaw, sent: 0, told: '' };
    down.clear();
    play('boats_splash', { at: view.pos });
  }
  if (game.panelOpen || game.menuOpen || document.activeElement?.id === 'chatinput') down.clear();
  const at = drawn.get(view.id)?.parent;
  if (guest) {
    if (at) Object.assign(riding, { x: at.position.x, z: at.position.z, yaw: at.rotation.y });
  } else {
    row(game, view, dt);
    at?.position.set(riding.x, view.pos[1], riding.z);
    if (at) at.rotation.y = riding.yaw;
    const now = performance.now();
    const text = `${riding.x.toFixed(2)},${riding.z.toFixed(2)},${riding.yaw.toFixed(2)}`;
    if (now - riding.sent > 110 && text !== riding.told) {
      // The first time only says where it already is.
      if (riding.told) game.tell('boats:move', { x: riding.x, z: riding.z, yaw: riding.yaw });
      riding.sent = now;
      riding.told = text;
    }
  }
  const seat = seatOf([riding.x, view.pos[1], riding.z], riding.yaw, guest);
  game.player.flying = false;
  game.player.vel = [0, 0, 0];
  game.player.pos = seat;
  game.player.rest = [seat[0], view.pos[1] + 1.15, seat[2]];
}

/** Water under the crosshair, for putting a boat on. */
function water(game: ClientGame): Vec3 | undefined {
  const hit = raycast(game.world, game.player.eye, game.player.direction, BOAT.reach - 0.5);
  return hit && game.world.getBlock(...hit.block) === B.water ? hit.block : undefined;
}
const boatInHand = (game: ClientGame) => game.settings.mode === 'survival' && held(game)?.item === 'boat';

registerServerMessage('boats:back', (_game, data: { id: string; pos: Vec3 }) => {
  if (riding?.id === data.id) Object.assign(riding, { x: data.pos[0], z: data.pos[2] });
});

registerClientFeature({
  id: 'boats',
  entered() { riding = null; left = ''; drawn.clear(); },
  frame,
  message(game, msg) {
    // Sent somewhere else: out of the boat first.
    if (msg.type !== 'teleport' || !riding) return;
    left = riding.id;
    game.tell('boats:leave');
    getUp(game, false);
  },
  key(game, code, pressed) {
    if (!pressed) { down.delete(code); return false; }
    if (riding) {
      if (!KEYS.has(code)) return false;
      if (code.startsWith('Shift')) {
        left = riding.id;
        game.tell('boats:leave');
        play('boats_splash', { at: game.player.pos });
        getUp(game, true);
      } else down.add(code);
      return true;
    }
    if (code !== 'KeyB') return false;
    const block = water(game);
    if (block) game.tell('boats:place', { block });
    else game.hint('Look at some water, then press B to put a boat on it.');
    return true;
  },
  mouse(game, button, pressed, aim) {
    if (!pressed) return false;
    if (aim.entity?.kind === BOAT.kind) {
      // A right click gets in, which is the usual action.
      if (button !== 0) return false;
      if (!riding) game.tell('boats:pickup', { id: aim.entity.id });
      return true;
    }
    if (button !== 2 || aim.entity || !boatInHand(game)) return false;
    const block = water(game);
    if (!block) return false;
    game.tell('boats:place', { block });
    return true;
  },
  died(game) { getUp(game, false); },
});
