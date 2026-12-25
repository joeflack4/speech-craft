/** First-person movement with box collision against the voxel world. */
import { BLOCKS, FACINGS, FACING_DIR, HEIGHT, bodyBumps, deepWater, flowPush, inTheWay, unstick, type Box, type Edit, type Vec3, type World } from '@speech-craft/shared';

export const EYE = 1.62;
const HALF = 0.3;
const TALL = 1.8;
/** Stairs and slabs this high are walked up without jumping. */
const STEP = 0.6;
const CLIMB = 3;

export class Player {
  pos: Vec3 = [0, 40, 0]; // feet
  vel: Vec3 = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  flying = false;
  onGround = false;
  /** Where the eyes are while sitting or lying down. The body stays put until they get up. */
  rest?: Vec3;
  /** Times the walking speed, such as with a shield up. */
  pace = 1;
  /** Sideways shove from being hit. Fades away. */
  private shove: [number, number] = [0, 0];
  /** How far the eyes still lag behind a step up, so that stairs feel smooth. */
  private lag = 0;

  constructor(private world: World) {}

  private get = (x: number, y: number, z: number): number => this.world.getBlock(x, y, z);

  private collides(x: number, y: number, z: number): Box | null { return bodyBumps(this.get, [x, y, z], HALF * 2, TALL); }

  /** Would any of these blocks, once placed, overlap the player? */
  blockedBy(edits: readonly Edit[]): boolean { return inTheWay(this.get, edits, this.pos, HALF * 2, TALL); }

  private moveAxis(axis: 0 | 1 | 2, amount: number): boolean {
    const steps = Math.ceil(Math.abs(amount) / 0.4) || 1;
    const step = amount / steps;
    for (let i = 0; i < steps; i++) {
      const next: Vec3 = [...this.pos];
      next[axis] += step;
      const hit = this.collides(...next);
      if (hit) {
        if (axis !== 1 && this.stepUp(next, hit)) continue;
        // Close the remaining gap.
        if (axis === 1) this.pos[1] = step < 0 ? hit[4] : hit[1] - TALL - 0.001;
        else this.pos[axis] = step > 0 ? hit[axis] - HALF - 0.001 : hit[axis + 3] + HALF + 0.001;
        return true;
      }
      this.pos = next;
    }
    return false;
  }

  /** Walks up onto something low in the way, such as a stair. */
  private stepUp([x, , z]: Vec3, hit: Box): boolean {
    const y = this.pos[1];
    if (!this.onGround || this.flying || hit[4] - y > STEP + 0.001) return false;
    if (this.collides(this.pos[0], hit[4], this.pos[2]) || this.collides(x, hit[4], z)) return false;
    this.lag += hit[4] - y;
    this.pos = [x, hit[4], z];
    return true;
  }

  /** The way to the wall of a ladder the player is on, or undefined. */
  private ladder(): [number, number] | undefined {
    const [x, y, z] = this.pos;
    for (const up of [0.01, 1]) {
      const shape = BLOCKS[this.get(Math.floor(x), Math.floor(y + up), Math.floor(z))]?.shape;
      if (shape?.family === 'ladder') return FACING_DIR[FACINGS[shape.facing]];
    }
    return undefined;
  }

  push([x, y, z]: Vec3): void {
    this.shove = [x, z];
    if (!this.flying) this.vel[1] = Math.max(this.vel[1], y);
  }

  /** For a page that is drawing no frames: drops at once to where the player would come to rest. */
  settle(): void {
    if (this.flying || this.rest) return;
    for (let i = 0; i < 200; i++) {
      this.update(0.05, new Set());
      if (this.onGround) return;
    }
  }

  update(dt: number, keys: ReadonlySet<string>): void {
    if (this.rest) return;
    // If something was built around us, climb out of it.
    unstick(this.get, this.pos, HALF * 2, TALL);
    this.lag *= Math.exp(-14 * dt);

    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    if (keys.has('ArrowLeft')) this.yaw += dt * 2.2;
    if (keys.has('ArrowRight')) this.yaw -= dt * 2.2;

    const sprint = keys.has('ShiftLeft') && !this.flying ? 1.6 : 1;
    const speed = (this.flying ? 12 : 4.5) * sprint * this.pace;
    const len = Math.hypot(forward, strafe) || 1;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.vel[0] = ((-sin * forward + cos * strafe) / len) * speed;
    this.vel[2] = ((-cos * forward - sin * strafe) / len) * speed;

    const inWater = deepWater(this.world.getBlock(Math.floor(this.pos[0]), Math.floor(this.pos[1] + 0.4), Math.floor(this.pos[2])));
    const up = keys.has('Space');
    const wall = this.flying ? undefined : this.ladder();
    if (this.flying) {
      this.vel[1] = (up ? 9 : 0) - (keys.has('ShiftLeft') || keys.has('KeyC') ? 9 : 0);
    } else if (wall) {
      // Space climbs, and so does walking into the ladder's wall. Shift holds still; otherwise it is a slow slide down.
      const into = this.vel[0] * wall[0] + this.vel[2] * wall[1] > 1;
      this.vel[1] = up || into ? CLIMB : keys.has('ShiftLeft') ? 0 : -1.5;
      this.vel[0] *= 0.6;
      this.vel[2] *= 0.6;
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

    // Flowing water carries gently; walls stop it as they stop walking.
    const [fx, fz] = this.flying ? [0, 0] : flowPush(this.get, this.pos);
    const blockedX = this.moveAxis(0, (this.vel[0] + fx) * dt);
    const blockedZ = this.moveAxis(2, (this.vel[2] + fz) * dt);
    const hitY = this.moveAxis(1, this.vel[1] * dt);
    this.onGround = (hitY && this.vel[1] < 0) || (!!wall && this.vel[1] === 0);
    // Coming down onto something ends flight, or they would hang there when it is broken.
    if (hitY && this.vel[1] < 0) this.flying = false;
    if (hitY) this.vel[1] = 0;

    // Auto-jump up single steps, which is friendlier for younger players.
    if ((blockedX || blockedZ) && this.onGround && !this.flying && (forward || strafe)) {
      const ax = this.pos[0] + Math.sign(this.vel[0]) * (blockedX ? 0.2 : 0);
      const az = this.pos[2] + Math.sign(this.vel[2]) * (blockedZ ? 0.2 : 0);
      if (!this.collides(ax, this.pos[1] + 1.05, az)) this.vel[1] = 8.8;
    }
    if (this.pos[1] < -10) this.pos[1] = HEIGHT;
  }

  get eye(): Vec3 { return this.rest ? [...this.rest] : [this.pos[0], this.pos[1] + EYE - this.lag, this.pos[2]]; }

  get direction(): Vec3 {
    return [-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)];
  }
}
