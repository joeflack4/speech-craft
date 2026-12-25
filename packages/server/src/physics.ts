/** Box movement through the voxel world for entities: gravity, walls, water, and stepping up one block. */
import { bodyBumps, deepWater, isWet, unstick, type Box, type GetBlock, type Vec3 } from '@speech-craft/shared';

export type { GetBlock };
export interface Body {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  /** Walked into something it could not step up. */
  blocked: boolean;
}
const GAP = 0.001;
/** How far above its feet a swimmer can climb out, enough for a bank one block above the water. */
export const SWIM_UP = 1.7;

export const boxHits = (get: GetBlock, pos: Vec3, width: number, height: number): boolean => !!bodyBumps(get, pos, width, height);

/** Moves along one axis in short steps; returns what was in the way, if anything. */
function slide(get: GetBlock, pos: Vec3, axis: 0 | 1 | 2, amount: number, width: number, height: number): Box | null {
  const steps = Math.ceil(Math.abs(amount) / 0.4);
  const step = amount / (steps || 1);
  const [before, after] = axis === 1 ? [0, height] : [width / 2, width / 2];
  for (let i = 0; i < steps; i++) {
    const next: Vec3 = [...pos];
    next[axis] += step;
    const hit = bodyBumps(get, next, width, height);
    if (hit) {
      pos[axis] = step > 0 ? hit[axis] - after - GAP : hit[axis + 3] + before + (axis === 1 ? 0 : GAP);
      return hit;
    }
    pos[axis] = next[axis];
  }
  return null;
}

/** `drift` is what flowing water adds: it carries, but never climbs out onto a ledge. */
export function moveBody(get: GetBlock, body: Body, width: number, height: number, dt: number, drift: readonly [number, number] = [0, 0]): void {
  const { pos, vel } = body;
  // If something was built around it, it climbs out on top.
  unstick(get, pos, width, height);

  const inWater = deepWater(get(Math.floor(pos[0]), Math.floor(pos[1] + height / 2), Math.floor(pos[2])));
  vel[1] = inWater ? Math.min(vel[1] + 20 * dt, 2) : Math.max(vel[1] - 28 * dt, -50);

  // Bobbing at the surface counts too.
  const afloat = inWater || isWet(get(Math.floor(pos[0]), Math.floor(pos[1]), Math.floor(pos[2])));

  body.blocked = false;
  for (const axis of [0, 2] as const) {
    const amount = (vel[axis] + drift[axis / 2]) * dt;
    const start = pos[axis];
    const hit = amount ? slide(get, pos, axis, amount, width, height) : null;
    // Only carried into it, not walking: it simply stops there.
    if (!hit || !vel[axis]) continue;
    const up: Vec3 = [...pos];
    // Onto the top of what is in the way, if that is no more than a block up. A fence is higher. Swimmers float a little
    // lower than the surface, so from water they can scramble a bit further.
    up[1] = hit[4];
    up[axis] = start;
    const over: Vec3 = [...up];
    // Look a little further than this step, or it could stand on the edge of nothing.
    over[axis] += Math.sign(amount) * Math.max(Math.abs(amount), 0.1);
    if ((body.onGround || afloat) && up[1] - pos[1] <= (afloat ? SWIM_UP : 1) + GAP && !boxHits(get, up, width, height) && !boxHits(get, over, width, height)) { pos[1] = up[1]; pos[axis] = over[axis]; } else body.blocked = true;
  }
  const hitY = !!slide(get, pos, 1, vel[1] * dt, width, height);
  body.onGround = hitY && vel[1] < 0;
  if (hitY) vel[1] = 0;
}
