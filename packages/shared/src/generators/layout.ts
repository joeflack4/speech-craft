/**
 * Arranges a plan's parts round a yard. All in the plan's own directions: u to the player's right, w away from them.
 * Inside the yard, parts sit in a grid of nine places, so they can't run into each other; walls, towers, the gate and
 * a moat go round it. Everything is built on one level: walls stay closed and doors and paths meet without steps.
 */
import { B } from '../blocks';
import { FEATURES, type FeatureId, type MaterialId, type StructureId } from '../catalogue';
import { BUILDING_PARTS, type BuildingPart, type PartId, type PlaceId, type Plan, type PlanPart } from '../plans';
import { FACINGS } from '../shapes';
import { FACING_DIR, type Edit, type Facing } from '../types';
import { generateFeature } from './features';
import { gateHalf, generatePart, towerRadius, wallHeight, type PartShape } from './parts';
import { generateStructure } from './structures';
import type { BuildEnv } from './canvas';

type Cell = [number, number];
/** u0, u1, w0, w1: the cells a part covers, from its own middle. */
export type Rect = [number, number, number, number];

export interface PlanPiece {
  part: PartId;
  size: number;
  material: MaterialId;
  u: number;
  w: number;
  /** Quarter turns: 0 faces the player, 1 to their left, 2 away, 3 to their right. */
  q: number;
  shape: PartShape;
  box: Rect;
  /** Highest block above the floor. */
  top: number;
  /** Not needed: left out first when there isn't room for everything. */
  extra: boolean;
}

export interface Layout {
  pieces: PlanPiece[];
  /** Half-size of the yard. */
  hu: number;
  hw: number;
  /** Everything the plan covers, to be levelled and floored. */
  rect: Rect;
  paths: Cell[];
}

const LEVEL = 30;
const flat = (level: number): BuildEnv => ({ get: (_x, y) => (y <= level ? B.dirt : B.air), ground: () => level, seaLevel: 0 });

const isBuilding = (part: PartId): part is BuildingPart => (BUILDING_PARTS as readonly string[]).includes(part);
export const isWater = (part: PartId) => part === 'basin' || part === 'pier' || part === 'boat' || part === 'pond' || part === 'moat';

function generate(p: Pick<PlanPiece, 'part' | 'size' | 'material' | 'shape'>, x: number, z: number, facing: Facing, level: number, seed: number): Edit[] {
  const args = { x, z, facing, size: p.size, material: p.material, seed };
  const env = flat(level);
  if (isBuilding(p.part)) return generatePart(p.part, env, args, p.shape);
  if ((FEATURES as readonly string[]).includes(p.part)) return generateFeature(p.part as FeatureId, env, args);
  return generateStructure(p.part as StructureId, env, args);
}

/** The blocks of one part, standing with the plan's middle at (x, z) and its floor at `level`. */
export function buildPiece(p: PlanPiece, x: number, z: number, facing: Facing, level: number, seed: number): Edit[] {
  const [fx, fz] = FACING_DIR[facing];
  const turned = FACINGS[(FACINGS.indexOf(facing) + p.q) % 4];
  return generate(p, x - fz * p.u + fx * p.w, z + fx * p.u + fz * p.w, turned, level + (p.shape.lift ?? 0), seed);
}

function measure(part: PartId, size: number, material: MaterialId, q: number, shape: PartShape): PlanPiece {
  const cells = generate({ part, size, material, shape: { ...shape, lift: undefined } }, 0, 0, FACINGS[q], LEVEL, 1).filter((c) => c[3] !== B.air);
  const us = cells.map((c) => c[0]);
  const ws = cells.map((c) => -c[2]);
  const box: Rect = cells.length ? [Math.min(...us), Math.max(...us), Math.min(...ws), Math.max(...ws)] : [0, 0, 0, 0];
  return { part, size, material, u: 0, w: 0, q, shape, box, top: Math.max(0, ...cells.map((c) => c[1] - LEVEL)), extra: false };
}

const GRID: Partial<Record<PlaceId, Cell>> = {
  front_left: [-1, -1], front: [0, -1], front_right: [1, -1], left: [-1, 0], centre: [0, 0], right: [1, 0],
  back_left: [-1, 1], back: [0, 1], back_right: [1, 1],
};
/** Which way a part in each place looks: into the yard, toward the player when in doubt. */
const TURN: Partial<Record<PlaceId, number>> = { front_left: 3, left: 3, front_right: 1, right: 1, front: 2, centre: 0, back: 0, back_left: 0, back_right: 0 };
const SPREAD: Partial<Record<PlaceId, PlaceId[]>> = {
  around: ['left', 'right', 'back_left', 'back_right', 'back', 'front_left', 'front_right'],
  row: ['back_left', 'back', 'back_right'],
  corners: ['front_left', 'front_right', 'back_left', 'back_right'],
  sides: ['left', 'right', 'back', 'front'],
};
const HOW_MANY: Partial<Record<PlaceId, number>> = { around: 4, row: 3, corners: 4, sides: 4 };
const DOORED = new Set<PartId>(['house', 'cabin', 'tower', 'keep', 'pyramid', 'treehouse', 'fence_pen', 'igloo', 'tent', 'lighthouse', 'barn']);
/** Room between parts to walk through. */
const BETWEEN = 2;

const clamp = (n: number) => Math.min(5, Math.max(1, n));
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const width = (p: PlanPiece) => p.box[1] - p.box[0] + 1;
const depth = (p: PlanPiece) => p.box[3] - p.box[2] + 1;

/** `size` 1 to 5 changes how much there is and how big it is. `material`, unless 'auto', is for the whole plan. */
export function layoutPlan(plan: Plan, size: number, material: MaterialId = 'auto'): Layout {
  const n = clamp(Math.round(size));
  const wanted = plan.parts.filter((p) => n >= (p.from ?? 1));
  const sizeOf = (p: PlanPart) => clamp(p.size + n - 3);
  const madeOf = (p: PlanPart) => (material === 'auto' ? p.material : material);
  const pieces: PlanPiece[] = [];
  const add = (p: PlanPart, q: number, shape: PartShape, u: number, w: number) => {
    const made = measure(p.part, sizeOf(p), madeOf(p), q, shape);
    pieces.push({ ...made, u, w, extra: p.from !== undefined });
    return pieces.at(-1)!;
  };

  const towers = wanted.filter((p) => p.place === 'corners' && (p.part === 'corner_tower' || p.part === 'tower'));
  const walls = wanted.filter((p) => p.part === 'wall' && p.place !== 'centre');
  const gates = wanted.filter((p) => p.part === 'gate');
  const edge = (p: PlanPart) => towers.includes(p) || walls.includes(p) || p.part === 'gate' || p.part === 'moat'
    || p.place === 'on_top' || p.place.startsWith('outside');

  // ---- the grid inside ----
  const slots = new Map<PlaceId, PlanPiece[]>();
  let turn = 0;
  for (const p of wanted.filter((x) => !edge(x))) {
    const spread = SPREAD[p.place];
    const count = p.count?.[n - 1] ?? HOW_MANY[p.place] ?? 1;
    for (let i = 0; i < count; i++) {
      const slot = spread ? spread[p.place === 'around' ? turn++ % spread.length : i % spread.length]
        : p.place;
      const made = measure(p.part, sizeOf(p), madeOf(p), TURN[slot]!, p.part === 'corner_tower' ? { inward: 1 } : {});
      made.extra = p.from !== undefined;
      slots.set(slot, [...(slots.get(slot) ?? []), made]);
    }
  }
  /** Gaps between the parts in one place: a wide one in the middle where the way in runs. */
  const gaps = (slot: PlaceId, list: PlanPiece[]) => list.slice(1).map((_, i) => (GRID[slot]![0] === 0 && list.length % 2 === 0 && i === list.length / 2 - 1 ? 5 : BETWEEN));
  const across = (slot: PlaceId, list: PlanPiece[]) => sum(list.map(width)) + sum(gaps(slot, list));
  const cols = [-1, 0, 1].map((c) => Math.max(c ? 0 : 3, ...[...slots].filter(([s]) => GRID[s]![0] === c).map(([s, l]) => across(s, l))));
  const rows = [-1, 0, 1].map((r) => Math.max(r ? 0 : 3, ...[...slots].filter(([s]) => GRID[s]![1] === r).map(([, l]) => Math.max(...l.map(depth)))));

  const towerR = towers.length ? Math.max(...towers.map((p) => (p.part === 'corner_tower' ? towerRadius(sizeOf(p)) : measure(p.part, sizeOf(p), 'auto', 0, {}).box[1]))) : 0;
  const margin = towers.length ? towerR + 2 : walls.length || gates.length ? 2 : 1;
  /** Far enough from the middle, both ways, for a middle column and one beside it. */
  const reach = (lengths: number[]) => {
    const half = Math.ceil(lengths[1] / 2);
    const side = Math.max(lengths[0], lengths[2]);
    return side ? half + BETWEEN + side : half;
  };
  const gateRoom = gates.length ? Math.max(...gates.map((p) => gateHalf(sizeOf(p)))) + 2 : 0;
  const least = Math.max(plan.yard[n - 1], gateRoom + towerR);
  const hu = Math.max(least, reach(cols) + margin);
  // With nothing across the middle, the near and far parts only have to clear each other.
  const open = ![...slots.keys()].some((s) => GRID[s]![1] === 0);
  const hw = Math.max(least, (open ? Math.ceil((rows[0] + rows[2] + BETWEEN) / 2) : reach(rows)) + margin);

  for (const [slot, list] of slots) {
    const [col, row] = GRID[slot]!;
    const between = gaps(slot, list);
    const total = across(slot, list);
    // Parts at the edge of the yard go against it, leaving the middle open.
    let from = col < 0 ? -hu + margin : col > 0 ? hu - margin - total + 1 : -Math.floor(total / 2);
    list.forEach((p, i) => {
      p.u = from - p.box[0];
      p.w = row < 0 ? -hw + margin - p.box[2] : row > 0 ? hw - margin - p.box[3] : -Math.round((p.box[2] + p.box[3]) / 2);
      from += width(p) + (between[i] ?? 0);
      pieces.push(p);
    });
  }

  // ---- round the yard ----
  const SIDE: Partial<Record<PlaceId, { q: number; u: number; w: number; length: number }>> = {
    front: { q: 0, u: 0, w: -hw, length: hu }, back: { q: 2, u: 0, w: hw, length: hu },
    left: { q: 1, u: -hu, w: 0, length: hw }, right: { q: 3, u: hu, w: 0, length: hw },
  };
  for (const p of walls) {
    for (const side of p.place === 'sides' ? (['front', 'back', 'left', 'right'] as const) : [p.place]) {
      const at = SIDE[side]!;
      const gate = gates.find((g) => g.place === side);
      add(p, at.q, { hu: at.length, gap: gate ? gateHalf(sizeOf(gate)) - 1 : -1 }, at.u, at.w);
    }
  }
  for (const p of gates) add(p, SIDE[p.place]!.q, {}, SIDE[p.place]!.u, SIDE[p.place]!.w);
  for (const p of towers) {
    for (const [sx, sw] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      // The door looks into the yard: near the middle of the plan, on the face toward the other end.
      const q = sw < 0 ? 2 : 0;
      add(p, q, { inward: q ? sx : -sx }, sx * hu, sw * hw);
    }
  }
  let outU = hu;
  let outW = hw;
  const moat = wanted.find((p) => p.part === 'moat');
  if (moat) {
    const away = Math.max(towerR, 1) + 3;
    add(moat, 0, { hu: hu + away, hw: hw + away }, 0, 0);
    outU += away + 1;
    outW += away + 1;
  }

  // ---- outside, and on top ----
  const beside = new Map<PlaceId, number>();
  for (const p of wanted.filter((x) => x.place.startsWith('outside'))) {
    const q = p.place === 'outside_left' ? 1 : p.place === 'outside_right' ? 3 : p.place === 'outside_front' ? 2 : 0;
    for (let i = 0; i < (p.count?.[n - 1] ?? 1); i++) {
      const made = measure(p.part, sizeOf(p), madeOf(p), q, {});
      const taken = beside.get(p.place) ?? 0;
      beside.set(p.place, taken + 1);
      // In turn either side of the middle. In front, clear of the way in.
      const step = (taken % 2 ? -1 : 1) * Math.ceil(taken / 2);
      if (p.place === 'outside_left') { made.u = -outU - 3 - made.box[1]; made.w = step * (depth(made) + 2); }
      else if (p.place === 'outside_right') { made.u = outU + 3 - made.box[0]; made.w = step * (depth(made) + 2); }
      else if (p.place === 'outside_back') { made.w = outW + 3 - made.box[2]; made.u = step * (width(made) + 2); }
      else { made.w = -outW - 3 - made.box[3]; made.u = taken % 2 ? -(width(made) + 3) * Math.ceil((taken + 1) / 2) : (width(made) + 3) * Math.ceil((taken + 1) / 2); }
      made.extra = p.from !== undefined;
      pieces.push(made);
    }
  }
  const inside = [...slots.values()].flat();
  const area = (p: PlanPiece) => width(p) * depth(p);
  const over = new Map<PartId, number>();
  for (const p of wanted.filter((x) => x.place === 'on_top')) {
    if (p.part === 'pier' || p.part === 'boat') {
      const water = pieces.find((x) => x.part === 'basin' || x.part === 'pond');
      if (!water) continue;
      const made = measure(p.part, sizeOf(p), madeOf(p), water.q, {});
      // Side by side in the water: piers from the near edge, boats out in the middle.
      const [fu, fw] = [[0, 1], [1, 0], [0, -1], [-1, 0]][water.q];
      const nth = over.get(p.part) ?? 0;
      over.set(p.part, nth + 1);
      const along = (x: PlanPiece) => (water.q % 2 ? width(x) : depth(x));
      const half = Math.floor(((water.q % 2 ? depth(water) : width(water)) - 1) / 2);
      // The first pier on the left and the first boat on the right, and the next ones between them.
      const side = (p.part === 'pier' ? -1 : 1) * (nth ? -1 : 1) * Math.max(2, half - (nth ? 4 : 3));
      const back = p.part === 'pier' ? -Math.max(0, Math.floor((along(water) - along(made)) / 2)) : nth ? -1 : 2;
      made.u = water.u + side * fw + back * fu;
      made.w = water.w - side * fu + back * fw;
      pieces.push({ ...made, extra: p.from !== undefined });
      continue;
    }
    const under = inside.find((x) => x.part === 'keep') ?? slots.get('centre')?.[0] ?? [...inside].sort((a, b) => area(b) - area(a))[0];
    const lift = under ? under.top : walls.length ? wallHeight(sizeOf(walls[0])) + 1 : 0;
    const [u, w] = under ? [under.u + Math.round((under.box[0] + under.box[1]) / 2), under.w + Math.round((under.box[2] + under.box[3]) / 2)] : [0, 0];
    const shape: PartShape = p.part === 'roof' || p.part === 'floor'
      ? { lift, hu: under ? Math.floor(width(under) / 2) : hu, hw: under ? Math.floor(depth(under) / 2) : hw }
      : { lift };
    add(p, under?.q ?? 0, shape, u, w);
  }

  // ---- the ground it all stands on ----
  const rect: Rect = [-hu - 1, hu + 1, -hw - 1, hw + 1];
  for (const p of pieces) {
    rect[0] = Math.min(rect[0], p.u + p.box[0] - 1);
    rect[1] = Math.max(rect[1], p.u + p.box[1] + 1);
    rect[2] = Math.min(rect[2], p.w + p.box[2] - 1);
    rect[3] = Math.max(rect[3], p.w + p.box[3] + 1);
  }
  const rank = (p: PlanPiece) => (p.shape.lift !== undefined ? 6 : p.part === 'moat' || p.part === 'basin' || p.part === 'pond' ? 0
    : p.part === 'wall' ? 1 : p.part === 'gate' ? 2 : p.part === 'corner_tower' || towers.some((t) => t.part === p.part && p.u !== 0 && Math.abs(p.u) === hu) ? 3 : 4);
  pieces.sort((a, b) => rank(a) - rank(b));
  return { pieces, hu, hw, rect, paths: pathsFor(pieces, rect) };
}

/** A wide way from the near edge to the middle, and a narrower one to it from every door. */
function pathsFor(pieces: PlanPiece[], rect: Rect): Cell[] {
  const covered = (u: number, w: number) => pieces.some((p) => p.part !== 'wall' && p.part !== 'gate' && p.part !== 'moat' && p.shape.lift === undefined
    && u >= p.u + p.box[0] && u <= p.u + p.box[1] && w >= p.w + p.box[2] && w <= p.w + p.box[3]);
  const cells = new Map<string, Cell>();
  const lay = (u: number, w: number) => { if (!covered(u, w)) cells.set(`${u},${w}`, [u, w]); };
  for (let w = rect[2]; w <= 0; w++) for (let u = -1; u <= 1; u++) lay(u, w);
  for (const p of pieces) {
    if (!DOORED.has(p.part) || p.shape.lift !== undefined) continue;
    const [du, dw] = [[0, -1], [-1, 0], [0, 1], [1, 0]][p.q];
    let u = p.u + (du < 0 ? p.box[0] - 1 : du > 0 ? p.box[1] + 1 : 0);
    let w = p.w + (dw < 0 ? p.box[2] - 1 : dw > 0 ? p.box[3] + 1 : 0);
    // Straight out from the door to the middle line that way, then along it to the middle.
    if (dw) while (w !== 0 && Math.sign(-w) === dw) { lay(u, w); w += dw; }
    else while (u !== 0 && Math.sign(-u) === du) { lay(u, w); u += du; }
    for (; u !== 0; u -= Math.sign(u)) lay(u, w);
    for (; w !== 0; w -= Math.sign(w)) lay(u, w);
    lay(0, 0);
  }
  return [...cells.values()];
}
