import { B } from '../blocks';
import type { FeatureId } from '../catalogue';
import { seaLevel, treeShape } from '../terrain';
import type { Edit } from '../types';
import { Canvas, pick, type BuildArgs, type BuildEnv } from './canvas';

type Gen = (c: Canvas) => void;

function plantTree(c: Canvas, u: number, w: number, trunk: number, radius: number): void {
  const g = c.groundAt(u, w);
  for (const t of treeShape(0, 0, 0, trunk, radius)) c.set(u + t.x, g + t.y, w + t.z, t.b);
}

/** Rock cliff at the back, water falling down its front face into a pool. */
const waterfall: Gen = (c) => {
  const half = pick(c.args.size, [3, 3, 4, 5, 6]);
  const h = pick(c.args.size, [4, 6, 8, 11, 14]);
  const poolR = pick(c.args.size, [2, 3, 3, 4, 5]);
  c.level(half, poolR);
  const fall = c.args.size >= 4 ? 1 : 0; // half-width of the falling water
  // Cliff: rows w = 1..4, stepping down toward the back and sides.
  for (let w = 1; w <= 4; w++) {
    for (let u = -half; u <= half; u++) {
      const side = Math.abs(u) / (half + 1);
      const jitter = Math.floor(c.rand(u, w) * 2);
      let top = Math.round(h * (1 - side * side * 0.7)) - (w - 1) - jitter;
      const channel = Math.abs(u) <= fall && w <= 3;
      if (Math.abs(u) <= fall + 1) top = Math.max(top, h - (w === 4 ? 2 : 0));
      for (let v = Math.min(0, c.groundAt(u, w) + 1); v <= top; v++) {
        const rock = c.rand(u, v, w) < 0.55 ? B.stone : B.cobble;
        c.set(u, v, w, v === top ? B.grass : rock);
      }
      if (channel) { c.set(u, h, w, B.water); c.set(u, h + 1, w, B.air); }
    }
  }
  // The falling sheet of water.
  for (let u = -fall; u <= fall; u++) for (let v = 0; v <= h; v++) c.set(u, v, 0, B.water);
  // Pool in front.
  for (let u = -poolR - 1; u <= poolR + 1; u++) {
    for (let w = -poolR * 2 - 1; w <= 0; w++) {
      const d = Math.hypot(u / (poolR + 0.3), (w + poolR - 0.5) / (poolR + 0.3));
      if (d <= 1) {
        c.set(u, 0, w, B.water);
        if (d < 0.6) c.set(u, -1, w, B.water);
        c.set(u, d < 0.6 ? -2 : -1, w, B.sand);
        for (let v = 1; v <= 3; v++) if (!(Math.abs(u) <= fall && w === 0)) c.set(u, v, w, B.air);
      } else if (d <= 1.45 && w < 0) {
        c.set(u, 0, w, c.rand(u, w) < 0.5 ? B.cobble : B.stone);
        for (let v = c.groundAt(u, w) + 1; v < 0; v++) c.set(u, v, w, B.dirt);
      }
    }
  }
};

const pond: Gen = (c) => {
  const r = pick(c.args.size, [2, 3, 4, 6, 8]);
  c.level(r, r);
  for (let u = -r - 1; u <= r + 1; u++) {
    for (let w = -r - 1; w <= r + 1; w++) {
      const d = Math.hypot(u, w * 1.15) / r + (c.rand(u, w) - 0.5) * 0.12;
      if (d <= 1) {
        const deep = d < 0.55 && r > 2;
        c.set(u, 0, w, B.water);
        c.set(u, -1, w, deep ? B.water : B.sand);
        if (deep) c.set(u, -2, w, B.sand);
        for (let v = 1; v <= 3; v++) c.set(u, v, w, B.air);
      } else if (d <= 1.35) {
        c.set(u, 0, w, B.sand);
        for (let v = c.groundAt(u, w) + 1; v < 0; v++) c.set(u, v, w, B.dirt);
      }
    }
  }
};

const riverSegment: Gen = (c) => {
  const len = pick(c.args.size, [10, 16, 24, 34, 46]);
  const half = Math.floor(len / 2);
  c.level(half, 2);
  const width = c.args.size >= 4 ? 2 : 1;
  for (let u = -half; u <= half; u++) {
    const bend = Math.round(Math.sin(u / 5) * 2);
    for (let w = bend - width - 1; w <= bend + width + 1; w++) {
      const bank = Math.abs(w - bend) > width;
      c.set(u, 0, w, bank ? B.sand : B.water);
      c.set(u, -1, w, bank ? B.dirt : B.water);
      if (!bank) c.set(u, -2, w, B.sand);
      for (let v = 1; v <= 4; v++) c.set(u, v, w, B.air);
    }
  }
};

const hill: Gen = (c) => {
  const r = pick(c.args.size, [3, 5, 7, 9, 12]);
  const h = pick(c.args.size, [2, 3, 5, 7, 10]);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      const d = Math.hypot(u, w) / r;
      if (d > 1) continue;
      const top = Math.round(h * (Math.cos(d * Math.PI) * 0.5 + 0.5));
      const g = c.groundAt(u, w);
      for (let v = g; v <= g + top; v++) c.set(u, v, w, v === g + top ? B.grass : B.dirt);
    }
  }
};

const pit: Gen = (c) => {
  const r = pick(c.args.size, [1, 2, 3, 4, 6]);
  const depth = pick(c.args.size, [2, 3, 5, 7, 10]);
  c.level(r, r);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (Math.hypot(u, w) > r + 0.4) continue;
      for (let v = -depth + 1; v <= 3; v++) if (c.base + v > 1) c.set(u, v, w, B.air);
    }
  }
};

const tree: Gen = (c) => plantTree(c, 0, 0, pick(c.args.size, [3, 4, 5, 6, 7]), 2);

const bigTree: Gen = (c) => {
  const trunk = pick(c.args.size, [7, 8, 10, 12, 15]);
  const r = pick(c.args.size, [3, 3, 4, 5, 6]);
  const g = c.groundAt(0, 0);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      for (let v = -2; v <= r; v++) {
        const d = Math.hypot(u, v * 1.4, w);
        if (d <= r + 0.2 && !(d > r - 0.6 && c.rand(u, v, w) < 0.3)) c.set(u, g + trunk + v, w, B.leaves);
      }
    }
  }
  for (let v = 1; v <= trunk; v++) {
    c.set(0, g + v, 0, B.log);
    if (c.args.size >= 3) { c.set(1, g + v, 0, B.log); c.set(0, g + v, 1, B.log); c.set(1, g + v, 1, B.log); }
  }
};

const flowers: Gen = (c) => {
  const r = pick(c.args.size, [2, 3, 4, 6, 8]);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (Math.hypot(u, w) > r || c.rand(u, w) > 0.45) continue;
      const g = c.groundAt(u, w);
      const [x, z] = c.world(u, w);
      const under = c.env.get(x, c.base + g, z);
      if (under !== B.water && c.env.get(x, c.base + g + 1, z) === B.air) c.set(u, g + 1, w, B.flower);
    }
  }
};

const forestPatch: Gen = (c) => {
  const r = pick(c.args.size, [5, 7, 9, 12, 15]);
  for (let u = -r; u <= r; u += 4) {
    for (let w = -r; w <= r; w += 4) {
      const du = u + Math.floor(c.rand(u, w, 1) * 3) - 1;
      const dw = w + Math.floor(c.rand(u, w, 2) * 3) - 1;
      if (Math.hypot(du, dw) > r || c.rand(u, w, 3) < 0.2) continue;
      if (c.base + c.groundAt(du, dw) <= (c.env.seaLevel ?? seaLevel(1))) continue;
      plantTree(c, du, dw, 4 + Math.floor(c.rand(u, w, 4) * 3), 2);
    }
  }
};

const lampPost: Gen = (c) => {
  const h = pick(c.args.size, [2, 3, 4, 5, 7]);
  const g = c.groundAt(0, 0);
  for (let v = 1; v <= h; v++) c.set(0, g + v, 0, B.log);
  c.set(0, g + h + 1, 0, B.lamp);
};

const rainbow: Gen = (c) => {
  const r = pick(c.args.size, [9, 12, 16, 20, 26]);
  const colours = [B.wool_red, B.wool_yellow, B.wool_green, B.wool_blue, B.wool_purple];
  for (let i = 0; i < colours.length; i++) {
    const radius = r - i;
    for (let a = 0; a <= 180; a += 1) {
      const rad = (a * Math.PI) / 180;
      c.set(Math.round(Math.cos(rad) * radius), 1 + Math.round(Math.sin(rad) * radius), 0, colours[i]);
    }
  }
};

const GENERATORS: Record<FeatureId, Gen> = {
  waterfall, pond, river_segment: riverSegment, hill, pit, tree, big_tree: bigTree, flowers, forest_patch: forestPatch,
  lamp_post: lampPost, rainbow,
};

export function generateFeature(kind: FeatureId, env: BuildEnv, args: BuildArgs): Edit[] {
  const canvas = new Canvas(env, args);
  GENERATORS[kind](canvas);
  return canvas.edits();
}
