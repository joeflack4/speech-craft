import { B } from '../blocks';
import type { StructureId } from '../catalogue';
import type { Edit } from '../types';
import { Canvas, palette, pick, type BuildArgs, type BuildEnv, type Palette } from './canvas';
import { LANDMARKS } from './landmarks';

type Gen = (c: Canvas) => void;

const AUTO: Palette = { wall: B.planks, trim: B.log, roof: B.brick, floor: B.planks };
const STONE: Palette = { wall: B.stone, trim: B.cobble, roof: B.cobble, floor: B.cobble };

function room(c: Canvas, p: Palette, hu: number, hw: number, h: number, v0 = 0): void {
  for (let v = v0 + 1; v <= v0 + h; v++) {
    for (let u = -hu; u <= hu; u++) {
      for (let w = -hw; w <= hw; w++) {
        const edgeU = Math.abs(u) === hu;
        const edgeW = Math.abs(w) === hw;
        if (!edgeU && !edgeW) continue;
        const corner = edgeU && edgeW;
        const windowRow = v >= v0 + 2 && v <= v0 + Math.max(2, h - 1);
        const alongSide = edgeU ? w : u;
        const front = w === -hw;
        const spot = front ? Math.abs(u) === 2 : Math.abs(alongSide) % 2 === 1;
        const window = !corner && windowRow && spot && Math.abs(alongSide) < (edgeU ? hw : hu);
        const doorColumn = w === -hw && u === 0;
        let b = corner ? p.trim : window ? B.glass : p.wall;
        if (doorColumn && v <= v0 + 2) b = B.air;
        c.set(u, v, w, b);
      }
    }
  }
  // Door frame and a step.
  for (const u of [-1, 1]) { c.set(u, v0 + 1, -hw, p.trim); c.set(u, v0 + 2, -hw, p.trim); }
  c.set(0, v0 + 3, -hw, p.trim);
  c.door(0, v0 + 1, -hw);
}

function gableRoof(c: Canvas, p: Palette, hu: number, hw: number, base: number): void {
  for (let i = 0; i <= hu + 1; i++) {
    const u = hu + 1 - i;
    const v = base + i;
    for (let w = -hw - 1; w <= hw + 1; w++) {
      c.set(-u, v, w, p.roof);
      c.set(u, v, w, p.roof);
    }
    for (let x = -u + 1; x < u; x++) { c.set(x, v, -hw, p.wall); c.set(x, v, hw, p.wall); }
  }
}

const house: Gen = (c) => {
  const p = palette(c.args.material, AUTO);
  const hu = pick(c.args.size, [2, 3, 3, 4, 5]);
  const hw = pick(c.args.size, [2, 2, 3, 3, 4]);
  const h = pick(c.args.size, [3, 3, 4, 4, 5]);
  c.prepare(hu, hw, h + hu + 3, B.cobble, p.floor);
  room(c, p, hu, hw, h);
  gableRoof(c, p, hu, hw, h + 1);
  c.set(0, h, 0, B.lamp);
  for (let v = h + 1; v <= h + hu + 2; v++) c.set(hu - 1, v, hw - 1, B.cobble);
  c.set(-2 < -hu + 1 ? -2 : -hu + 1, 1, -hw - 1, B.flower);
  c.set(2 > hu - 1 ? 2 : hu - 1, 1, -hw - 1, B.flower);
};

const cabin: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.log, trim: B.cobble, roof: B.planks, floor: B.planks });
  const hu = pick(c.args.size, [2, 2, 3, 3, 4]);
  const hw = pick(c.args.size, [2, 2, 2, 3, 3]);
  c.prepare(hu, hw, 7, B.cobble, p.floor);
  room(c, p, hu, hw, 3);
  c.fill(-hu - 1, 4, -hw - 1, hu + 1, 4, hw + 1, p.roof);
  c.fill(-hu + 1, 5, -hw, hu - 1, 5, hw, p.roof);
  c.set(0, 3, 0, B.lamp);
  c.set(hu - 1, 1, hw - 1, B.planks);
};

function disc(r: number, fn: (u: number, w: number, edge: boolean) => void): void {
  const inside = (u: number, w: number) => u * u + w * w <= r * r + r * 0.8;
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (!inside(u, w)) continue;
      fn(u, w, !inside(u + 1, w) || !inside(u - 1, w) || !inside(u, w + 1) || !inside(u, w - 1));
    }
  }
}

const tower: Gen = (c) => {
  const p = palette(c.args.material, STONE);
  const r = pick(c.args.size, [2, 2, 3, 3, 4]);
  const h = pick(c.args.size, [7, 10, 13, 17, 21]);
  c.prepare(r + 1, r + 1, h + 4, B.cobble);
  disc(r, (u, w, edge) => {
    c.set(u, 0, w, p.floor);
    for (let v = 1; v <= h; v++) {
      if (!edge) continue;
      const window = v % 4 === 3 && (u === 0 || w === 0);
      c.set(u, v, w, window ? B.glass : p.wall);
    }
    c.set(u, h + 1, w, p.floor);
    if (edge) {
      c.set(u, h + 2, w, p.trim);
      if ((u + w + 64) % 2 === 0) c.set(u, h + 3, w, p.trim);
    }
  });
  c.door(0, 1, -r);
  // A ladder up a middle post, through a hole to the roof.
  c.fill(0, 1, 1, 0, h, 1, p.trim);
  for (let v = 1; v <= h + 1; v++) c.shaped('ladder', 0, v, 0);
  c.set(-1, h + 2, -1, B.lamp);
};

const castleWall: Gen = (c) => {
  const p = palette(c.args.material, STONE);
  const half = pick(c.args.size, [4, 6, 8, 10, 12]);
  const h = pick(c.args.size, [3, 4, 5, 6, 7]);
  c.prepare(half, 1, h + 4, B.cobble);
  for (let u = -half; u <= half; u++) {
    const end = Math.abs(u) >= half - 1;
    const top = end ? h + 2 : h;
    for (let v = 0; v <= top; v++) for (let w = 0; w <= 1; w++) c.set(u, v, w, v === top ? p.trim : p.wall);
    if (u % 2 === 0) c.set(u, top + 1, 0, p.trim);
  }
  for (let u = -1; u <= 1; u++) for (let v = 1; v <= Math.min(3, h - 1); v++) for (let w = 0; w <= 1; w++) c.set(u, v, w, B.air);
};

const bridge: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.planks, floor: B.planks });
  const len = pick(c.args.size, [7, 11, 15, 19, 25]);
  const half = Math.floor(len / 2);
  c.base = Math.max(c.env.ground(...c.world(0, -half - 1)), c.env.ground(...c.world(0, half + 1)));
  // Over water wider than itself the deck stays above the waves.
  const [mx, mz] = c.world(0, 0);
  while (c.env.get(mx, c.base + 1, mz) === B.water) c.base++;
  for (let w = -half; w <= half; w++) {
    const rise = Math.round(Math.cos((w / (half + 1)) * (Math.PI / 2)) * Math.min(2, len / 6));
    for (let u = -1; u <= 1; u++) {
      c.set(u, rise, w, p.floor);
      for (let v = rise + 1; v <= rise + 3; v++) c.set(u, v, w, B.air);
    }
    c.set(-2, rise, w, p.trim);
    c.set(2, rise, w, p.trim);
    c.set(-2, rise + 1, w, p.wall);
    c.set(2, rise + 1, w, p.wall);
    if (Math.abs(w) === Math.floor(half / 2) || Math.abs(w) === half) {
      for (const u of [-2, 2]) for (let v = c.groundAt(u, w) + 1; v < rise; v++) c.set(u, v, w, p.trim);
    }
  }
};

const fountain: Gen = (c) => {
  const p = palette(c.args.material, STONE);
  const r = pick(c.args.size, [2, 2, 3, 4, 5]);
  const h = pick(c.args.size, [2, 3, 3, 4, 5]);
  c.prepare(r, r, h + 3, B.cobble);
  disc(r, (u, w, edge) => {
    c.set(u, 0, w, p.floor);
    c.set(u, 1, w, edge ? p.wall : B.water);
  });
  for (let v = 1; v <= h; v++) c.set(0, v, 0, p.trim);
  c.set(0, h + 1, 0, B.water);
  for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) c.set(u, h, w, B.water);
};

const well: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.cobble, trim: B.log, roof: B.planks, floor: B.cobble });
  c.prepare(2, 2, 6, B.cobble);
  for (let u = -1; u <= 1; u++) {
    for (let w = -1; w <= 1; w++) {
      const mid = u === 0 && w === 0;
      c.set(u, 1, w, mid ? B.water : p.wall);
      if (mid) for (let v = -3; v <= 0; v++) c.set(u, v, w, B.water);
    }
  }
  for (const u of [-1, 1]) for (let v = 2; v <= 3; v++) c.set(u, v, 0, p.trim);
  c.fill(-2, 4, -1, 2, 4, 1, p.roof);
  c.fill(-1, 5, 0, 1, 5, 0, p.roof);
};

const statue: Gen = (c) => {
  // An original blocky robot waving hello.
  const k = c.args.size >= 4 ? 2 : 1;
  const p = palette(c.args.material, { wall: B.stone, trim: B.lamp, roof: B.wool_blue, floor: B.cobble });
  const box = (u0: number, v0: number, u1: number, v1: number, b: number) =>
    c.fill(u0 * k, 1 + v0 * k, 0, u1 * k + k - 1, v1 * k + k, k - 1, b);
  c.prepare(3 * k + 1, k + 1, 10 * k + 3, B.cobble);
  c.fill(-2 * k, 1, -1, 2 * k + k - 1, 1, k, p.floor);
  box(-1, 1, -1, 3, p.wall);
  box(1, 1, 1, 3, p.wall);
  box(-1, 4, 1, 6, p.wall);
  box(-2, 4, -2, 6, p.roof);
  box(2, 6, 2, 8, p.roof);
  box(-1, 7, 1, 8, p.wall);
  c.set(-k, 1 + 8 * k, -1, p.trim);
  c.set(k, 1 + 8 * k, -1, p.trim);
  box(0, 9, 0, 9, p.trim);
};

const staircase: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.planks, floor: B.planks });
  const n = pick(c.args.size, [4, 6, 9, 12, 16]);
  const half = Math.floor(n / 2);
  c.prepare(1, half, n + 3, B.cobble);
  for (let i = 0; i < n; i++) {
    const w = i - half;
    for (let u = -1; u <= 1; u++) {
      for (let v = Math.min(1, c.groundAt(u, w) + 1); v <= i + 1; v++) c.set(u, v, w, v === i + 1 ? p.floor : p.trim);
      for (let v = i + 2; v <= i + 4; v++) c.set(u, v, w, B.air);
    }
  }
};

const pyramid: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.sand, trim: B.sand, roof: B.sand, floor: B.sand });
  const r = pick(c.args.size, [3, 4, 6, 8, 10]);
  c.prepare(r, r, r + 2, p.wall, p.floor);
  for (let i = 0; i <= r; i++) c.fill(-r + i, 1 + i, -r + i, r - i, 1 + i, r - i, p.wall);
  c.set(0, r + 2, 0, B.lamp);
  for (let w = -r; w <= 0; w++) c.fill(0, 1, w, 0, 2, w, B.air);
  c.set(0, 1, 0, B.lamp);
  c.door(0, 1, -r);
};

const igloo: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.snow, trim: B.snow, roof: B.snow, floor: B.snow });
  const r = pick(c.args.size, [3, 3, 4, 5, 6]);
  c.prepare(r, r + 2, r + 2, p.floor, p.floor);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      for (let v = 1; v <= r; v++) {
        const d = Math.sqrt(u * u + w * w + (v - 1) * (v - 1));
        if (d <= r + 0.4 && d > r - 0.8) c.set(u, v, w, p.wall);
      }
    }
  }
  for (let w = -r - 2; w <= -r + 1; w++) {
    for (let u = -1; u <= 1; u++) for (let v = 1; v <= 3; v++) {
      c.set(u, v, w, u === 0 && v < 3 ? B.air : p.trim);
    }
  }
  c.set(0, 1, r - 1, B.lamp);
  c.door(0, 1, -r - 2);
};

const treehouse: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.leaves, floor: B.planks });
  const h = pick(c.args.size, [4, 5, 6, 8, 10]);
  c.prepare(4, 4, h + 9, B.dirt);
  c.fill(-3, h, -3, 3, h, 3, p.floor);
  for (let u = -2; u <= 2; u++) for (let w = -1; w <= 3; w++) {
    if (Math.abs(u) !== 2 && w !== -1 && w !== 3) continue;
    for (let v = h + 1; v <= h + 3; v++) {
      const win = v === h + 2 && (u === 0 || w === 1);
      c.set(u, v, w, win ? B.glass : p.wall);
    }
  }
  c.door(0, h + 1, -1);
  c.fill(-3, h + 4, -2, 3, h + 4, 4, p.roof);
  c.fill(-2, h + 5, -1, 2, h + 5, 3, p.roof);
  c.fill(-1, h + 6, 0, 1, h + 6, 2, p.roof);
  c.fill(0, 1, 0, 0, h + 3, 0, p.trim);
  c.set(0, h + 3, 1, B.lamp);
  // Steps up to the platform.
  for (let v = 1; v <= h; v++) {
    const w = -3 - (h - v);
    c.fill(2, v, w, 3, v, w, p.floor);
    c.fill(2, v + 1, w, 3, v + 3, w, B.air);
  }
};

const path: Gen = (c) => {
  const floor = palette(c.args.material, STONE).floor;
  const len = pick(c.args.size, [6, 10, 16, 24, 34]);
  const start = -Math.floor(len / 2);
  for (let w = start; w < start + len; w++) {
    for (let u = -1; u <= 1; u++) {
      const g = c.groundAt(u, w);
      c.set(u, g, w, c.rand(u, w) < 0.2 ? B.stone : floor);
      for (let v = g + 1; v <= g + 2; v++) c.set(u, v, w, B.air);
    }
    if ((w - start) % 8 === 4) {
      const g = c.groundAt(2, w);
      c.fill(2, g + 1, w, 2, g + 2, w, B.log);
      c.set(2, g + 3, w, B.lamp);
    }
  }
};

const fencePen: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.planks, floor: B.grass });
  const r = pick(c.args.size, [2, 3, 4, 6, 8]);
  // Wooden fences when that fits; any other material makes a low wall of it.
  const fences = c.args.material === 'auto' || c.args.material === 'wood';
  c.level(r, r);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      if (Math.abs(u) !== r && Math.abs(w) !== r) continue;
      const g = c.groundAt(u, w);
      const post = (u + w + 64) % 2 === 0;
      if (w === -r && u === 0) c.shaped('gate', u, g + 1, w);
      else if (fences) c.set(u, g + 1, w, B.fence);
      else {
        c.set(u, g + 1, w, post ? p.trim : p.wall);
        if (post) c.set(u, g + 2, w, p.trim);
      }
    }
  }
};

const garden: Gen = (c) => {
  const edge = c.args.material === 'auto' ? B.planks : palette(c.args.material, AUTO).wall;
  const r = pick(c.args.size, [2, 3, 4, 5, 6]);
  c.prepare(r, r, 4, B.dirt);
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      const rim = Math.abs(u) === r || Math.abs(w) === r;
      c.set(u, 0, w, rim ? edge : w % 2 === 0 ? B.grass : B.dirt);
      if (!rim && w % 2 === 0) c.set(u, 1, w, c.rand(u, w) < 0.8 ? B.flower : B.leaves);
    }
  }
};

const campfire: Gen = (c) => {
  c.prepare(3, 3, 4, B.dirt);
  for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) c.set(u, 1, w, B.cobble);
  c.set(0, 0, 0, B.cobble);
  // The glow goes on top of its red base, where the stones round it don't shut the light in.
  if (c.args.size >= 2) c.set(0, 1, 0, B.wool_red);
  c.set(0, c.args.size >= 2 ? 2 : 1, 0, B.lamp);
  c.fill(-3, 1, -1, -3, 1, 1, B.log);
  c.fill(3, 1, -1, 3, 1, 1, B.log);
  c.fill(-1, 1, 3, 1, 1, 3, B.log);
};

const lighthouse: Gen = (c) => {
  const stripe = c.args.material === 'auto' ? B.wool_red : palette(c.args.material, STONE).wall;
  const r = pick(c.args.size, [2, 2, 3, 3, 4]);
  const h = pick(c.args.size, [9, 12, 16, 20, 25]);
  c.prepare(r + 1, r + 1, h + 6, B.cobble);
  disc(r, (u, w, edge) => {
    c.set(u, 0, w, B.cobble);
    for (let v = 1; v <= h; v++) if (edge) c.set(u, v, w, Math.floor(v / 3) % 2 === 0 ? stripe : B.wool_white);
    c.set(u, h + 1, w, B.planks);
    if (edge) for (let v = h + 2; v <= h + 3; v++) c.set(u, v, w, B.glass);
    c.set(u, h + 4, w, stripe);
  });
  c.fill(0, h + 2, 0, 0, h + 3, 0, B.lamp);
  c.set(0, h + 5, 0, stripe);
  c.door(0, 1, -r);
};

const GENERATORS: Record<StructureId, Gen> = {
  house, cabin, tower, castle_wall: castleWall, bridge, fountain, well, statue, staircase, pyramid, igloo, treehouse,
  path, fence_pen: fencePen, garden, campfire, lighthouse, ...LANDMARKS,
};

export function generateStructure(kind: StructureId, env: BuildEnv, args: BuildArgs): Edit[] {
  const canvas = new Canvas(env, args);
  GENERATORS[kind](canvas);
  return canvas.edits();
}
