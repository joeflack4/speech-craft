import { turnBlock } from '../turn';
import { B, BLOCKS } from '../blocks';
import type { MaterialId } from '../catalogue';
import { hash } from '../noise';
import { shapeId, type ShapeFamily } from '../shape-table';
import { FACINGS } from '../shapes';
import { HEIGHT } from '../terrain';
import { FACING_DIR, type Edit, type Facing } from '../types';

export interface BuildEnv {
  get(x: number, y: number, z: number): number;
  /** Highest ground block in a column (ignores trees and plants). */
  ground(x: number, z: number): number;
  /** The water line of this world. Left out, it is the one of the first generator. */
  seaLevel?: number;
}

export interface BuildArgs {
  /** Centre of the footprint. */
  x: number;
  z: number;
  /** Direction the player is looking; builds face back toward the player. */
  facing: Facing;
  /** 1 (tiny) .. 5 (huge). */
  size: number;
  material: MaterialId;
  seed: number;
}

/**
 * Draws in local coordinates: u = player's right, v = up, w = away from the player.
 * So the face at negative w is the one the player sees.
 */
export class Canvas {
  private cells = new Map<string, Edit>();
  private f: [number, number];
  private r: [number, number];
  base = 0;

  constructor(readonly env: BuildEnv, readonly args: BuildArgs) {
    this.f = FACING_DIR[args.facing];
    this.r = [-this.f[1], this.f[0]];
    this.base = env.ground(args.x, args.z);
  }

  world(u: number, w: number): [number, number] {
    return [this.args.x + this.r[0] * u + this.f[0] * w, this.args.z + this.r[1] * u + this.f[1] * w];
  }

  set(u: number, v: number, w: number, block: number): void {
    const [x, z] = this.world(u, w);
    const y = this.base + v;
    if (y < 1 || y >= HEIGHT) return;
    // A chest or a furnace shows its front to whoever it was built for.
    if (BLOCKS[block]?.box) block = turnBlock(block, FACINGS.indexOf(this.args.facing));
    this.cells.set(`${x},${y},${z}`, [x, y, z, block]);
  }

  /** Whether something solid has been drawn there. */
  has(u: number, v: number, w: number): boolean {
    const [x, z] = this.world(u, w);
    return !!this.cells.get(`${x},${this.base + v},${z}`)?.[3];
  }

  fill(u0: number, v0: number, w0: number, u1: number, v1: number, w1: number, block: number): void {
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) for (let w = w0; w <= w1; w++) this.set(u, v, w, block);
  }

  /** A shaped block turned the way the builder faces. */
  shaped(family: ShapeFamily, u: number, v: number, w: number, half = 0): void {
    this.set(u, v, w, shapeId(family, FACINGS.indexOf(this.args.facing), half));
  }

  /** A door two blocks high, shut, on the side of its cell toward the player. */
  door(u: number, v: number, w: number): void {
    this.shaped('door', u, v, w);
    this.shaped('door', u, v + 1, w, 1);
  }

  /** Ground height relative to base at a local column. */
  groundAt(u: number, w: number): number {
    const [x, z] = this.world(u, w);
    return this.env.ground(x, z) - this.base;
  }

  /** Set base to the median ground height under the footprint. */
  level(hu: number, hw: number): void {
    const hs: number[] = [];
    for (let u = -hu; u <= hu; u++) {
      for (let w = -hw; w <= hw; w++) {
        const [x, z] = this.world(u, w);
        hs.push(this.env.ground(x, z));
      }
    }
    hs.sort((a, b) => a - b);
    this.base = hs[Math.floor(hs.length / 2)];
  }

  /** Fill gaps under the floor and clear hills/trees above it. */
  prepare(hu: number, hw: number, height: number, under: number = B.cobble, floor?: number): void {
    this.level(hu, hw);
    for (let u = -hu; u <= hu; u++) {
      for (let w = -hw; w <= hw; w++) {
        for (let v = this.groundAt(u, w) + 1; v < 0; v++) this.set(u, v, w, under);
        if (floor !== undefined) this.set(u, 0, w, floor);
        for (let v = 1; v <= height; v++) this.set(u, v, w, B.air);
      }
    }
  }

  rand(a: number, b = 0, c = 0): number {
    return hash(this.args.seed, a, b, c);
  }

  edits(): Edit[] {
    return [...this.cells.values()].sort((a, b) => a[1] - b[1]);
  }
}

export interface Palette { wall: number; trim: number; roof: number; floor: number }

export function palette(material: MaterialId, auto: Palette): Palette {
  switch (material) {
    case 'auto': return auto;
    case 'wood': return { wall: B.planks, trim: B.log, roof: B.log, floor: B.planks };
    case 'stone': return { wall: B.stone, trim: B.cobble, roof: B.cobble, floor: B.cobble };
    case 'brick': return { wall: B.brick, trim: B.stone, roof: B.planks, floor: B.planks };
    case 'glass': return { wall: B.glass, trim: B.wool_white, roof: B.glass, floor: B.planks };
    case 'sand': return { wall: B.sand, trim: B.planks, roof: B.sand, floor: B.sand };
    case 'snow': return { wall: B.snow, trim: B.wool_blue, roof: B.snow, floor: B.snow };
    default: {
      const wool = B[material];
      return { wall: wool, trim: B.wool_white, roof: wool === B.wool_white ? B.wool_red : B.wool_white, floor: B.planks };
    }
  }
}

export const pick = <T>(size: number, values: readonly [T, T, T, T, T]): T => values[Math.min(5, Math.max(1, Math.round(size))) - 1];
