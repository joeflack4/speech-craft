import { B } from '../blocks';
import type { MaterialId } from '../catalogue';
import type { Edit } from '../types';
import { Canvas, palette, pick, type BuildArgs, type BuildEnv } from './canvas';

export type AreaShape = 'flat_square' | 'cube' | 'circle';

const inShape = (shape: AreaShape, u: number, w: number, r: number) => shape !== 'circle' || Math.hypot(u, w) <= r + 0.3;

export function fillBlock(material: MaterialId): number {
  return palette(material, { wall: B.planks, trim: B.log, roof: B.planks, floor: B.planks }).wall;
}

export function generateArea(mode: 'fill' | 'clear', shape: AreaShape, env: BuildEnv, args: BuildArgs): Edit[] {
  const c = new Canvas(env, args);
  const r = pick(args.size, [1, 2, 3, 5, 7]);
  c.level(r, r);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (!inShape(shape, u, w, r)) continue;
      if (mode === 'fill') {
        if (shape === 'cube') for (let v = 1; v <= r * 2 + 1; v++) c.set(u, v, w, fillBlock(args.material));
        else c.set(u, c.groundAt(u, w), w, fillBlock(args.material));
      } else {
        // Flatten: fill dips, then clear everything above.
        for (let v = Math.max(-4, c.groundAt(u, w) + 1); v <= 0; v++) c.set(u, v, w, v === 0 ? B.grass : B.dirt);
        const up = shape === 'cube' ? r * 2 + 1 : 12;
        for (let v = 1; v <= up; v++) c.set(u, v, w, B.air);
      }
    }
  }
  return c.edits();
}
