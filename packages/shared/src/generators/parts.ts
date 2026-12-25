/** The building parts that only plans use: walls, towers, gates and the rest. */
import { B } from '../blocks';
import type { BuildingPart } from '../plans';
import type { Edit } from '../types';
import { Canvas, palette, pick, type BuildArgs, type BuildEnv, type Palette } from './canvas';

/** What the layout decides about a part, beyond size and material. */
export interface PartShape {
  /** Half-length of a wall, half-width of a roof, floor or moat. */
  hu?: number;
  hw?: number;
  /** A wall leaves this much of its middle to the gate. */
  gap?: number;
  /** A corner tower's door is on the side of the yard: -1 or 1. */
  inward?: number;
  /** A roof or a flag sits this high. */
  lift?: number;
}

type Gen = (c: Canvas, shape: PartShape) => void;

const STONE: Palette = { wall: B.stone, trim: B.cobble, roof: B.wool_blue, floor: B.cobble };
const stone = (c: Canvas) => palette(c.args.material, STONE);

export const wallHeight = (size: number) => pick(size, [3, 4, 5, 5, 6]);
export const towerRadius = (size: number) => pick(size, [2, 2, 2, 3, 3]);
export const gateHalf = (size: number) => (size > 1 ? 3 : 2);

/** A pole with a little flag that points right. */
function flag(c: Canvas, u: number, v: number, w: number, colour: number): void {
  for (let i = 0; i < 4; i++) c.set(u, v + i, w, B.log);
  c.fill(u + 1, v + 2, w, u + 2, v + 3, w, colour);
}

/** Stepped roof on a square, narrowing by one each level. Returns the height of its tip. */
function cone(c: Canvas, r: number, v: number, block: number): number {
  for (let i = r; i >= 0; i--, v++) {
    for (let u = -i; u <= i; u++) for (let w = -i; w <= i; w++) if (Math.max(Math.abs(u), Math.abs(w)) === i) c.set(u, v, w, block);
  }
  return v;
}

/** One stretch of wall along u, one block thick. The side at negative w is the outside. */
const wall: Gen = (c, { hu, gap = -1 }) => {
  const p = stone(c);
  const half = hu ?? pick(c.args.size, [2, 3, 4, 5, 6]);
  const h = wallHeight(c.args.size);
  for (let u = -half; u <= half; u++) {
    if (Math.abs(u) <= gap) continue;
    c.set(u, 0, 0, p.floor);
    for (let v = 1; v <= h; v++) c.set(u, v, 0, v === h ? p.trim : p.wall);
    if ((u + half) % 2 === 0) c.set(u, h + 1, 0, p.trim);
    // Buttresses outside, with a lantern on every other one.
    if (u % 4 === 0 && Math.abs(u) < half - 2 && Math.abs(u) > gap + 1) {
      for (let v = 1; v < h - 1; v++) c.set(u, v, -1, p.trim);
      if (u % 8 === 4 || u % 8 === -4) c.set(u, h - 1, -1, B.lamp);
    }
  }
};

/** A square tower for a corner of the walls, with a lookout under a pointed roof. */
const cornerTower: Gen = (c, { inward = 1 }) => {
  const p = stone(c);
  const r = towerRadius(c.args.size);
  const h = wallHeight(c.args.size) + 3;
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      const corner = Math.abs(u) === r && Math.abs(w) === r;
      const edge = Math.abs(u) === r || Math.abs(w) === r;
      c.set(u, 0, w, p.floor);
      for (let v = 1; v < h; v++) {
        const slit = edge && (v === 3 || v === h - 3) && (u === 0 || w === 0) && !corner;
        c.set(u, v, w, !edge ? B.air : slit ? B.glass : corner ? p.trim : p.wall);
      }
      c.set(u, h, w, p.floor);
      for (let v = h + 1; v <= h + 3; v++) c.set(u, v, w, corner ? p.trim : B.air);
      if (edge && !corner) c.set(u, h + 1, w, p.wall);
    }
  }
  c.door(inward, 1, -r);
  for (let v = 1; v <= h; v++) c.shaped('ladder', 0, v, r - 1);
  c.set(0, h + 1, 0, B.lamp);
  const tip = cone(c, r, h + 4, p.roof);
  flag(c, 0, tip, 0, B.wool_yellow);
};

/** Two posts, an arch and a row of doors in a gap of the front wall. */
const gate: Gen = (c) => {
  const p = stone(c);
  const h = wallHeight(c.args.size);
  const half = gateHalf(c.args.size);
  const open = half - 2;
  const top = Math.max(h, 4);
  for (let u = -half; u <= half; u++) {
    const post = Math.abs(u) > open;
    for (let w = -1; w <= 1; w++) c.set(u, 0, w, p.floor);
    if (post) {
      for (let w = -1; w <= 1; w++) {
        for (let v = 1; v <= top + 2; v++) c.set(u, v, w, v === top + 2 || Math.abs(u) === half ? p.trim : p.wall);
        if (w !== 0) c.set(u, top + 3, w, p.trim);
      }
    } else {
      // The doors stand in the middle of the passage.
      for (const w of [-1, 1]) for (let v = 1; v <= 2; v++) c.set(u, v, w, B.air);
      c.door(u, 1, 0);
      for (let w = -1; w <= 1; w++) {
        for (let v = 3; v <= top; v++) c.set(u, v, w, v === top ? p.trim : p.wall);
      }
      if (u % 2 === 0) c.set(u, top + 1, -1, p.trim);
    }
  }
  for (const u of [-open - 1, open + 1]) {
    c.set(u, top, -1, B.lamp);
    c.fill(u, 2, -1, u, top - 1, -1, B.wool_blue);
    flag(c, u, top + 3, 0, B.wool_yellow);
  }
};

/** The strong house of a castle: two floors, windows, a roof to stand on and a turret with a flag. */
const keep: Gen = (c) => {
  const p = stone(c);
  const r = pick(c.args.size, [3, 3, 4, 4, 5]);
  const h = pick(c.args.size, [7, 8, 9, 11, 13]);
  const mid = Math.floor(h / 2) + 1;
  for (let u = -r; u <= r; u++) {
    for (let w = -r; w <= r; w++) {
      const corner = Math.abs(u) === r && Math.abs(w) === r;
      const edge = Math.abs(u) === r || Math.abs(w) === r;
      const along = Math.abs(u) === r ? w : u;
      c.set(u, 0, w, B.planks);
      for (let v = 1; v < h; v++) {
        const window = !corner && Math.abs(along) === r - 1 && (v === 2 || v === 3 || v === mid + 1 || v === mid + 2);
        const floor = v === mid ? B.planks : B.air;
        c.set(u, v, w, !edge ? floor : window ? B.glass : corner ? p.trim : p.wall);
      }
      c.set(u, h, w, p.floor);
      for (let v = h + 1; v <= h + 3; v++) c.set(u, v, w, B.air);
      if (edge) c.set(u, h + 1, w, p.trim);
      if (corner) { c.set(u, h + 2, w, p.trim); c.set(u, h + 3, w, B.lamp); } else if (edge && along % 2 === 0) c.set(u, h + 2, w, p.trim);
    }
  }
  // The doorway, with a banner on each side.
  c.door(0, 1, -r);
  c.set(0, 3, -r, p.trim);
  for (const u of [-1, 1]) {
    c.set(u, 1, -r, p.trim);
    c.set(u, 2, -r, p.trim);
    c.fill(u, 4, -r - 1, u, Math.min(h - 2, 6), -r - 1, B.wool_red);
  }
  for (let v = 1; v <= h; v++) c.shaped('ladder', r - 2, v, r - 1);
  // The turret.
  for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) {
    for (let v = h + 1; v <= h + 3; v++) if (u || w) c.set(u, v, w, v === h + 2 && (!u || !w) ? B.glass : p.wall);
  }
  c.set(0, h + 1, 0, B.lamp);
  const tip = cone(c, 2, h + 4, p.roof);
  flag(c, 0, tip, 0, B.wool_red);
  c.set(0, mid - 1, 0, B.lamp);
};

const floor: Gen = (c, { hu, hw }) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.planks, floor: B.planks });
  const a = hu ?? pick(c.args.size, [2, 3, 4, 5, 6]);
  const b = hw ?? a;
  for (let u = -a; u <= a; u++) for (let w = -b; w <= b; w++) c.set(u, 0, w, Math.abs(u) === a || Math.abs(w) === b ? p.trim : p.floor);
};

/** A stepped roof. By itself it stands on four posts. */
const roof: Gen = (c, { hu, hw, lift }) => {
  const p = palette(c.args.material, { wall: B.log, trim: B.log, roof: B.wool_red, floor: B.planks });
  const a = hu ?? pick(c.args.size, [2, 3, 4, 5, 6]);
  const b = hw ?? a;
  const base = lift ?? 4;
  if (lift === undefined) for (const u of [-a, a]) for (const w of [-b, b]) c.fill(u, 1, w, u, base - 1, w, p.trim);
  for (let i = 0; a - i >= 0 && b - i >= 0; i++) {
    for (let u = -(a - i); u <= a - i; u++) {
      for (let w = -(b - i); w <= b - i; w++) {
        if (Math.abs(u) === a - i || Math.abs(w) === b - i || Math.min(a, b) === i) c.set(u, base + i, w, p.roof);
      }
    }
  }
};

/** A ditch of water round the walls, with a deck in front of the gate. */
const moat: Gen = (c, { hu = 8, hw = 8 }) => {
  for (let u = -hu - 1; u <= hu + 1; u++) {
    for (let w = -hw - 1; w <= hw + 1; w++) {
      if (Math.abs(u) < hu && Math.abs(w) < hw) continue;
      const deck = w < 0 && Math.abs(u) <= 2;
      c.set(u, 0, w, deck ? B.planks : B.water);
      c.set(u, -1, w, B.water);
      c.set(u, -2, w, B.sand);
      if (deck && Math.abs(u) === 2) { c.set(u, 1, w, B.fence); }
    }
  }
};

/** A big red barn with a wide doorway, hay inside and a white edge to its roof. */
const barn: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.wool_red, trim: B.wool_white, roof: B.planks, floor: B.planks });
  const a = pick(c.args.size, [3, 3, 4, 4, 5]);
  const b = pick(c.args.size, [2, 3, 3, 4, 5]);
  const h = pick(c.args.size, [3, 4, 4, 5, 5]);
  for (let u = -a; u <= a; u++) {
    for (let w = -b; w <= b; w++) {
      const edgeU = Math.abs(u) === a;
      const edgeW = Math.abs(w) === b;
      c.set(u, 0, w, p.floor);
      for (let v = 1; v <= h; v++) {
        const doorway = w === -b && Math.abs(u) <= 1 && v <= 3;
        c.set(u, v, w, (edgeU || edgeW) && !doorway ? ((edgeU && edgeW) || v === h ? p.trim : p.wall) : B.air);
      }
    }
  }
  // The roof comes in from both sides, with the gable filled.
  for (let i = 0; i <= a + 1; i++) {
    const u = a + 1 - i;
    const v = h + 1 + Math.floor(i * 0.75);
    for (let w = -b - 1; w <= b + 1; w++) {
      for (const side of [-u, u]) c.set(side, v, w, Math.abs(w) === b + 1 ? p.trim : p.roof);
    }
    for (let x = -u + 1; x < u; x++) for (const w of [-b, b]) for (let y = h + 1; y < v; y++) c.set(x, y, w, p.wall);
  }
  c.set(0, h + 1, -b, B.glass);
  for (const [u, v, w] of [[-a + 1, 1, b - 1], [-a + 2, 1, b - 1], [-a + 1, 2, b - 1], [a - 1, 1, b - 1], [a - 1, 1, b - 2]]) c.set(u, v, w, B.wool_yellow);
  c.set(0, h, 0, B.lamp);
};

/** A square of harbour water with a stone quay, lantern posts and stacked cargo. */
const basin: Gen = (c) => {
  const a = pick(c.args.size, [4, 5, 7, 8, 9]);
  const b = pick(c.args.size, [5, 6, 8, 10, 12]);
  for (let u = -a - 1; u <= a + 1; u++) {
    for (let w = -b - 1; w <= b + 1; w++) {
      const rim = Math.abs(u) > a || Math.abs(w) > b;
      c.set(u, 0, w, rim ? B.cobble : B.water);
      c.set(u, -1, w, rim ? B.cobble : B.water);
      c.set(u, -2, w, rim ? B.cobble : B.sand);
    }
  }
  for (const u of [-a - 1, a + 1]) {
    for (const w of [-b - 1, b + 1]) { c.set(u, 1, w, B.log); c.set(u, 2, w, B.log); c.set(u, 3, w, B.lamp); }
    for (const [v, w] of [[1, 0], [1, 1], [2, 0]]) c.set(u, v, w, B.planks);
  }
};

/** A wooden walkway out over water, from the near edge, on posts. */
const pier: Gen = (c) => {
  const len = pick(c.args.size, [5, 7, 9, 12, 14]);
  const start = -Math.floor(len / 2);
  for (let w = start; w < start + len; w++) {
    for (let u = -1; u <= 1; u++) c.set(u, 0, w, B.planks);
    if ((w - start) % 3 === 2) for (const u of [-1, 1]) { c.set(u, -1, w, B.log); c.set(u, 1, w, B.fence); }
  }
  const end = start + len - 1;
  c.fill(0, 1, end, 0, 2, end, B.log);
  c.set(0, 3, end, B.lamp);
};

/** A little sailing boat, pointing away. */
const boat: Gen = (c) => {
  const p = palette(c.args.material, { wall: B.planks, trim: B.log, roof: B.wool_white, floor: B.planks });
  const l = pick(c.args.size, [2, 3, 3, 4, 4]);
  for (let w = -l; w <= l + 1; w++) {
    const narrow = w === l + 1 || w === -l;
    for (let u = -1; u <= 1; u++) {
      if (narrow && u) continue;
      c.set(u, 0, w, p.trim);
      if (narrow || u) c.set(u, 1, w, p.wall);
    }
  }
  const mast = l + 3;
  c.fill(0, 1, 0, 0, mast, 0, p.trim);
  // A square sail, with a stripe.
  for (let v = 3; v < mast; v++) c.fill(-2, v, 1, 2, v, 1, v === 4 ? B.wool_blue : p.roof);
  c.set(0, mast + 1, 0, B.wool_red);
};

/** A wool tent, open at the front, with somewhere to lie down and a lantern. */
const tent: Gen = (c) => {
  const cloth = c.args.material === 'auto' ? B.wool_green : palette(c.args.material, STONE).wall;
  const l = pick(c.args.size, [1, 2, 2, 3, 3]);
  for (let w = -l; w <= l; w++) {
    const stripe = (w + l) % 2 ? B.wool_white : cloth;
    c.fill(-2, 1, w, -2, 1, w, stripe);
    c.fill(2, 1, w, 2, 1, w, stripe);
    c.set(-1, 2, w, stripe);
    c.set(1, 2, w, stripe);
    c.set(0, 3, w, stripe);
    for (let u = -1; u <= 1; u++) { c.set(u, 0, w, B.planks); c.set(u, 1, w, B.air); }
    c.set(0, 2, w, B.air);
  }
  for (let u = -1; u <= 1; u++) c.set(u, 1, l, cloth);
  c.set(0, 2, l, cloth);
  // A little flag over the way in.
  c.set(0, 4, -l, B.log);
  c.set(0, 5, -l, B.log);
  c.set(1, 5, -l, B.wool_red);
  c.set(1, 1, l - 1, B.wool_red);
  c.set(-1, 1, l - 1, B.lamp);
};

const GENERATORS: Record<BuildingPart, Gen> = { barn, wall, corner_tower: cornerTower, gate, keep, floor, roof, moat, basin, pier, boat, tent };

export function generatePart(kind: BuildingPart, env: BuildEnv, args: BuildArgs, shape: PartShape = {}): Edit[] {
  const canvas = new Canvas(env, args);
  GENERATORS[kind](canvas, shape);
  return canvas.edits();
}
