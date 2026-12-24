/** First-person movement with box collision against the voxel world. */
import { B, HEIGHT, isSolid, type Vec3, type World } from '@speech-craft/shared';

export const EYE = 1.62;
const HALF = 0.3;
const TALL = 1.8;

export class Player {
  pos: Vec3 = [0, 40, 0]; // feet
  vel: Vec3 = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  flying = false;
  onGround = false;
  /** Sideways shove from being hit. Fades away. */
  private shove: [number, number] = [0, 0];

  constructor(private world: World) {}

  private collides(x: number, y: number, z: number): boolean {
    for (let bx = Math.floor(x - HALF); bx <= Math.floor(x + HALF); bx++) {
      for (let by = Math.floor(y); by <= Math.floor(y + TALL - 0.001); by++) {
        for (let bz = Math.floor(z - HALF); bz <= Math.floor(z + HALF); bz++) {
          if (by < HEIGHT && isSolid(this.world.getBlock(bx, by, bz))) return true;
        }
      }
    }
    return false;
  }

  /** Would a solid block at this cell overlap the player? */
  overlaps([x, y, z]: Vec3): boolean {
    const [px, py, pz] = this.pos;
    return px + HALF > x && px - HALF < x + 1 && py + TALL > y && py < y + 1 && pz + HALF > z && pz - HALF < z + 1;
  }

  private moveAxis(axis: 0 | 1 | 2, amount: number): boolean {
    const steps = Math.ceil(Math.abs(amount) / 0.4) || 1;
    const step = amount / steps;
    for (let i = 0; i < steps; i++) {
      const next: Vec3 = [...this.pos];
      next[axis] += step;
      if (this.collides(...next)) {
        // Close the remaining gap.
        if (axis === 1) this.pos[1] = step < 0 ? Math.floor(next[1]) + 1 : Math.floor(next[1] + TALL) - TALL - 0.001;
        else this.pos[axis] = step > 0 ? Math.floor(next[axis] + HALF) - HALF - 0.001 : Math.floor(next[axis] - HALF) + 1 + HALF + 0.001;
        return true;
      }
      this.pos = next;
    }
    return false;
  }

  push([x, y, z]: Vec3): void {
    this.shove = [x, z];
    if (!this.flying) this.vel[1] = Math.max(this.vel[1], y);
  }

  update(dt: number, keys: ReadonlySet<string>): void {
    // If something was built around us, climb out on top of it.
    for (let i = 0; i < HEIGHT && this.collides(...this.pos); i++) this.pos[1] = Math.floor(this.pos[1]) + 1;

    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    if (keys.has('ArrowLeft')) this.yaw += dt * 2.2;
    if (keys.has('ArrowRight')) this.yaw -= dt * 2.2;

    const sprint = keys.has('ShiftLeft') && !this.flying ? 1.6 : 1;
    const speed = (this.flying ? 12 : 4.5) * sprint;
    const len = Math.hypot(forward, strafe) || 1;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.vel[0] = ((-sin * forward + cos * strafe) / len) * speed;
    this.vel[2] = ((-cos * forward - sin * strafe) / len) * speed;

    const inWater = this.world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.4), Math.floor(this.pos[2])) === B.water;
    const up = keys.has('Space');
    if (this.flying) {
      this.vel[1] = (up ? 9 : 0) - (keys.has('ShiftLeft') || keys.has('KeyC') ? 9 : 0);
    } else if (inWater) {
      this.vel[1] = up ? 3.5 : Math.max(this.vel[1] - 10 * dt, -2.5);
      this.vel[0] *= 0.65;
      this.vel[2] *= 0.65;
    } else {
      this.vel[1] = Math.max(this.vel[1] - 28 * dt, -50);
      if (up && this.onGround) this.vel[1] = 8.8;
    }

    this.vel[0] += this.shove[0];
    this.vel[2] += this.shove[1];
    for (const i of [0, 1] as const) this.shove[i] = Math.abs(this.shove[i]) < 0.1 ? 0 : this.shove[i] * Math.exp(-6 * dt);

    const blockedX = this.moveAxis(0, this.vel[0] * dt);
    const blockedZ = this.moveAxis(2, this.vel[2] * dt);
    const hitY = this.moveAxis(1, this.vel[1] * dt);
    this.onGround = hitY && this.vel[1] < 0;
    if (hitY) this.vel[1] = 0;

    // Auto-jump up single steps, which is friendlier for younger players.
    if ((blockedX || blockedZ) && this.onGround && !this.flying && (forward || strafe)) {
      const ax = this.pos[0] + Math.sign(this.vel[0]) * (blockedX ? 0.2 : 0);
      const az = this.pos[2] + Math.sign(this.vel[2]) * (blockedZ ? 0.2 : 0);
      if (!this.collides(ax, this.pos[1] + 1.05, az)) this.vel[1] = 8.8;
    }
    if (this.pos[1] < -10) this.pos[1] = HEIGHT;
  }

  get eye(): Vec3 { return [this.pos[0], this.pos[1] + EYE, this.pos[2]]; }

  get direction(): Vec3 {
    return [-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)];
  }
}
