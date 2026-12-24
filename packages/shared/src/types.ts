export type Vec3 = [number, number, number];
/** A block change: x, y, z, block id. */
export type Edit = [number, number, number, number];
export type Facing = 'n' | 'e' | 's' | 'w';

export const FACING_DIR: Record<Facing, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

/** yaw 0 looks toward -z (north); positive yaw turns left, matching a three.js camera. */
export const forwardFromYaw = (yaw: number): [number, number] => [-Math.sin(yaw), -Math.cos(yaw)];

export function facingFromYaw(yaw: number): Facing {
  const [x, z] = forwardFromYaw(yaw);
  if (Math.abs(x) > Math.abs(z)) return x > 0 ? 'e' : 'w';
  return z > 0 ? 's' : 'n';
}
