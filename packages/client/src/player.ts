/** First-person movement with box collision against the voxel world. */
import { BLOCKS, FACINGS, FACING_DIR, HEIGHT, SIDES, bodyBumps, deepWater, flowPush, inTheWay, unstick, type Box, type Edit, type Vec3, type World } from '@speech-craft/shared';

export const EYE = 1.62;
const HALF = 0.3;
const TALL = 1.8;
/** Stairs and slabs this high are walked up without jumping. */
const STEP = 0.6;
const CLIMB = 3;
/** Climbing out of water: how near the bank counts as against it, the highest the feet are lifted, and how fast. */
const BANK_NEAR = 0.25;
const BANK_LIFT = 1.8;
const BANK_UP = 6;
/** How far the climb carries them over the edge, which puts their middle over the shore. */
const BANK_OVER = 0.6;

export class Player {
  pos: Vec3 = [0, 40, 0]; // feet
  vel: Vec3 = [0, 0, 0];
  yaw = 0;
  pitch = 0;
  flying = false;
  onGround = false;
  /** Jumps and hard enough landings so far, and how fast the last of those was: a slow frame may hold a whole one. */
  jumps = 0;
  landings = 0;
  landSpeed = 0;
  /** Where the eyes are while sitting or lying down. The body stays put until they get up. */
  rest?: Vec3;
  /** Times the walking speed, such as with a shield up. */
  pace = 1;
  /** Sideways shove from being hit. Fades away. */
  private shove: [number, number] = [0, 0];
  /** How far the eyes still lag behind a step up, so that stairs feel smooth. */
  private lag = 0;
  /** A climb out of water under way: where it started, which way, how high, and how long it may still take. */
  private out?: { from: Vec3; way: readonly [number, number]; top: number; left: number };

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

  /**
   * The bank a swimmer is against and can climb onto: no more than one block above the water. Swimming alone never gets
   * there, because it stops lifting as soon as the player breaks the surface.
   */
  private bank(): Player['out'] {
    const [x, y, z] = this.pos;
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    const wet = (h: number): boolean => deepWater(this.get(cx, h, cz));
    // Bobbing at the surface, the feet are still in the top water.
    let cell = Math.floor(y + 0.4);
    if (!wet(cell)) cell = Math.floor(y);
    if (!wet(cell)) return undefined;
    while (wet(cell + 1)) cell++;
    const highest = Math.min(cell + 2, y + BANK_LIFT) + 0.001;

    // Walking, only a bank they are heading for; otherwise any they touch, the one they face first.
    const moving = this.vel[0] !== 0 || this.vel[2] !== 0;
    const [ax, az] = moving ? [this.vel[0], this.vel[2]] : [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const ways = SIDES.map((way) => ({ way, toward: way[0] * ax + way[1] * az })).sort((a, b) => b.toward - a.toward);
    for (const { way: [dx, dz], toward } of ways) {
      if (moving && toward <= 0.1) break;
      if (!this.collides(x + dx * BANK_NEAR, y, z + dz * BANK_NEAR)) continue;
      const overX = x + dx * BANK_OVER;
      const overZ = z + dz * BANK_OVER;
      let top = y;
      for (let hit = this.collides(overX, top, overZ); hit && top <= highest; hit = this.collides(overX, top, overZ)) top = hit[4];
      if (top === y || top > highest || this.collides(x, top, z)) continue;
      return { from: [x, y, z], way: [dx, dz], top, left: 0.8 };
    }
    return undefined;
  }

  /** Moves a climb out of water along: up, then over. False once it is over, given up or no longer theirs. */
  private climbOut(dt: number): boolean {
    const out = this.out;
    if (!out) return false;
    const [dx, dz] = out.way;
    const gone = (this.pos[0] - out.from[0]) * dx + (this.pos[2] - out.from[2]) * dz;
    const below = out.top + 0.02 - this.pos[1];
    out.left -= dt;
    // Being moved somewhere else, as on coming back to a bed, ends it too.
    if (out.left < 0 || gone >= BANK_OVER - 0.01 || below > BANK_LIFT + 0.5 || Math.hypot(this.pos[0] - out.from[0], this.pos[2] - out.from[2]) > 2) {
      this.out = undefined;
      return false;
    }
    this.vel[1] = Math.max(0, Math.min(BANK_UP, below / dt));
    const speed = Math.min(4.5, (BANK_OVER - gone) / dt);
    this.vel[0] = dx * speed;
    this.vel[2] = dz * speed;
    return true;
  }

  private jump(): void {
    this.vel[1] = 8.8;
    this.jumps++;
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
    if (this.rest) { this.out = undefined; return; }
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
    if (!up || this.flying || wall) this.out = undefined;
    else this.out ??= this.bank();
    const climbing = this.climbOut(dt);
    if (climbing) {
      // climbOut has set the way.
    } else if (this.flying) {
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
      if (up && this.onGround) this.jump();
    }

    this.vel[0] += this.shove[0];
    this.vel[2] += this.shove[1];
    for (const i of [0, 1] as const) this.shove[i] = Math.abs(this.shove[i]) < 0.1 ? 0 : this.shove[i] * Math.exp(-6 * dt);

    // Flowing water carries gently; walls stop it as they stop walking.
    const [fx, fz] = this.flying || climbing ? [0, 0] : flowPush(this.get, this.pos);
    const blockedX = this.moveAxis(0, (this.vel[0] + fx) * dt);
    const blockedZ = this.moveAxis(2, (this.vel[2] + fz) * dt);
    const hitY = this.moveAxis(1, this.vel[1] * dt);
    if (hitY && !this.onGround && this.vel[1] < -7) { this.landings++; this.landSpeed = -this.vel[1]; }
    this.onGround = (hitY && this.vel[1] < 0) || (!!wall && this.vel[1] === 0);
    // Coming down onto something ends flight, or they would hang there when it is broken.
    if (hitY && this.vel[1] < 0) this.flying = false;
    if (hitY) this.vel[1] = 0;

    // Auto-jump up single steps, which is friendlier for younger players.
    if ((blockedX || blockedZ) && this.onGround && !this.flying && (forward || strafe)) {
      const ax = this.pos[0] + Math.sign(this.vel[0]) * (blockedX ? 0.2 : 0);
      const az = this.pos[2] + Math.sign(this.vel[2]) * (blockedZ ? 0.2 : 0);
      if (!this.collides(ax, this.pos[1] + 1.05, az)) this.jump();
    }
    if (this.pos[1] < -10) this.pos[1] = HEIGHT;
  }

  get eye(): Vec3 { return this.rest ? [...this.rest] : [this.pos[0], this.pos[1] + EYE - this.lag, this.pos[2]]; }

  get direction(): Vec3 {
    return [-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)];
  }
}
