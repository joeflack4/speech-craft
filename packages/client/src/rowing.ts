/** How a rowed boat moves in the rower's own game. No browser here. */
import { BOAT, boatFits, boatWayClear, type GetBlock } from '@speech-craft/shared';
import type { Step } from './steps';

/** A boat as this game has it: where it is and which way its front points. */
export interface Rowed { x: number; z: number; yaw: number }

/**
 * One short step of rowing. WASD goes the way the player looks (`look`, a yaw), as walking does, and the boat slides
 * along a bank it meets. `y` is the height the boat floats at.
 */
export function row(get: GetBlock, boat: Rowed, y: number, look: number, keys: ReadonlySet<string>, dt: number): void {
  const is = (...codes: string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  const forward = is('KeyW', 'ArrowUp') - is('KeyS', 'ArrowDown');
  const strafe = is('KeyD') - is('KeyA');
  if (!forward && !strafe) return;
  const [sin, cos] = [Math.sin(look), Math.cos(look)];
  const step = (BOAT.speed * dt) / Math.hypot(forward, strafe);
  const dx = (-sin * forward + cos * strafe) * step;
  const dz = (-cos * forward - sin * strafe) * step;
  const fits = (x: number, z: number) => boatFits(get, x, y, z);
  const stuck = !fits(boat.x, boat.z);
  const [x, z] = stuck || fits(boat.x + dx, boat.z + dz) ? [boat.x + dx, boat.z + dz] : fits(boat.x + dx, boat.z) ? [boat.x + dx, boat.z] : fits(boat.x, boat.z + dz) ? [boat.x, boat.z + dz] : [boat.x, boat.z];
  if (stuck && !fits(x, z)) return;
  if (Math.hypot(x - boat.x, z - boat.z) < 1e-4) return;
  const way = Math.atan2(-(x - boat.x), -(z - boat.z));
  // Backing up keeps the front where it was.
  const turn = Math.atan2(Math.sin(way - boat.yaw + (forward < 0 ? Math.PI : 0)), Math.cos(way - boat.yaw + (forward < 0 ? Math.PI : 0)));
  boat.yaw += turn * Math.min(1, dt * 6);
  boat.x = x;
  boat.z = z;
}

/**
 * Rows through a frame's steps, turning `looker` with the arrow keys. The server checks the straight line from one
 * message to the next, and a long frame may go round a corner of a bank: `tell` is then given a place on the way.
 * `told` is where the server last heard the boat was, if it has heard.
 */
export function rowThrough(get: GetBlock, boat: Rowed, y: number, looker: { yaw: number }, steps: readonly Step[], told: Rowed | undefined, tell: (at: Rowed) => void): void {
  for (const { dt, keys } of steps) {
    const before = { x: boat.x, z: boat.z, yaw: boat.yaw };
    looker.yaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * dt * 2.2;
    row(get, boat, y, looker.yaw, keys, dt);
    if (!told || boatWayClear(get, [told.x, y, told.z], [boat.x, y, boat.z])) continue;
    if (Math.hypot(before.x - told.x, before.z - told.z) > 0.05) tell((told = before));
  }
}
