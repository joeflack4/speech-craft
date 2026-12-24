/** Box movement through the voxel world for entities: gravity, walls, water, and stepping up one block. */
import { B, HEIGHT, isSolid, type Vec3 } from '@speech-craft/shared';

export type GetBlock = (x: number, y: number, z: number) => number;
export interface Body {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  /** Walked into something it could not step up. */
  blocked: boolean;
}
const GAP = 0.001;

export function boxHits(get: GetBlock, [x, y, z]: Vec3, width: number, height: number): boolean {
  const half = width / 2;
  for (let bx = Math.floor(x - half); bx <= Math.floor(x + half); bx++) {
    for (let by = Math.floor(y); by <= Math.floor(y + height - GAP); by++) {
      if (by >= HEIGHT) continue;
      for (let bz = Math.floor(z - half); bz <= Math.floor(z + half); bz++) if (isSolid(get(bx, by, bz))) return true;
    }
  }
  return false;
}

/** Moves along one axis in short steps; true if something was in the way. */
function slide(get: GetBlock, pos: Vec3, axis: 0 | 1 | 2, amount: number, width: number, height: number): boolean {
  const steps = Math.ceil(Math.abs(amount) / 0.4);
  const step = amount / (steps || 1);
  const [before, after] = axis === 1 ? [0, height] : [width / 2, width / 2];
  for (let i = 0; i < steps; i++) {
    const next: Vec3 = [...pos];
    next[axis] += step;
    if (boxHits(get, next, width, height)) {
      pos[axis] = step > 0 ? Math.floor(next[axis] + after) - after - GAP : Math.floor(next[axis] - before) + 1 + before + (axis === 1 ? 0 : GAP);
      return true;
    }
    pos[axis] = next[axis];
  }
  return false;
}

export function moveBody(get: GetBlock, body: Body, width: number, height: number, dt: number): void {
  const { pos, vel } = body;
  // If something was built around it, it climbs out on top.
  for (let i = 0; i < HEIGHT && boxHits(get, pos, width, height); i++) pos[1] = Math.floor(pos[1]) + 1;

  const inWater = get(Math.floor(pos[0]), Math.floor(pos[1] + height / 2), Math.floor(pos[2])) === B.water;
  vel[1] = inWater ? Math.min(vel[1] + 20 * dt, 2) : Math.max(vel[1] - 28 * dt, -50);

  body.blocked = false;
  for (const axis of [0, 2] as const) {
    const amount = vel[axis] * dt;
    const start = pos[axis];
    if (!amount || !slide(get, pos, axis, amount, width, height)) continue;
    const up: Vec3 = [...pos];
    up[1] = Math.floor(pos[1] + GAP) + 1;
    up[axis] = start;
    const over: Vec3 = [...up];
    // Look a little further than this step, or it could stand on the edge of nothing.
    over[axis] += Math.sign(amount) * Math.max(Math.abs(amount), 0.1);
    if ((body.onGround || inWater) && !boxHits(get, up, width, height) && !boxHits(get, over, width, height)) { pos[1] = up[1]; pos[axis] = over[axis]; } else body.blocked = true;
  }
  const hitY = slide(get, pos, 1, vel[1] * dt, width, height);
  body.onGround = hitY && vel[1] < 0;
  if (hitY) vel[1] = 0;
}
