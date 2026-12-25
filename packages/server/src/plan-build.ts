/**
 * Puts a plan (shared/plans.ts) into the world as one object. The yard is levelled to one height, so that walls stay
 * closed and doors and paths meet: hills are cut away, dips and shallow water are filled, and steps lead up or down to
 * the way in. Other builds, chests, plants and blocks placed by hand are left alone, and parts that would need that
 * ground, deep water or too much height are left out.
 */
import {
  B, FACINGS, FACING_DIR, HEIGHT, buildPiece, facingFromYaw, isCrop, isFlower, isLeaves, isPlant, isSolid, isTilled, isWater, layoutPlan, turnBlock, turnColumn,
  type BuildArgs, type Edit, type Facing, type Layout, type MaterialId, type PartId, type PlanPiece, type Plan, type Vec3,
} from '@speech-craft/shared';
import { keepHands } from './by-hand';
import { boxKind } from './containers';
import type { TurnContext } from './context';
import type { GameState, Transaction, WorldObject } from './state';

/** Water deeper than this is left as it is. */
const DEEP = 4;
const SIZE_WORDS = ['tiny ', 'small ', '', 'big ', 'huge '];

export interface PlanBuilt {
  obj: WorldObject;
  /** The cells in the order they are to appear: the ground, then one list for each part. */
  stages: Vec3[][];
  /** Said to the player. */
  message: string;
}

type Column = [number, number];
interface Site {
  state: GameState;
  layout: Layout;
  x: number;
  z: number;
  facing: Facing;
}

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const column = (x: number, z: number) => `${x},${z}`;

function world({ x, z, facing }: Site, u: number, w: number): Column {
  const [fx, fz] = FACING_DIR[facing];
  return [x - fz * u + fx * w, z + fx * u + fz * w];
}

function columns(site: Site): Column[] {
  const [u0, u1, w0, w1] = site.layout.rect;
  const out: Column[] = [];
  for (let u = u0; u <= u1; u++) for (let w = w0; w <= w1; w++) out.push(world(site, u, w));
  return out;
}

/** The land, and how deep the water on it is. */
function lie(state: GameState, x: number, z: number): { ground: number; depth: number } {
  const ground = state.ground(x, z);
  let depth = 0;
  while (ground + depth + 1 < HEIGHT && state.get(x, ground + depth + 1, z) === B.water) depth++;
  return { ground, depth };
}

/** The height the yard is made: the middle one of the land and water it covers. */
function levelOf(site: Site): number {
  const tops = columns(site).map(([x, z]) => { const l = lie(site.state, x, z); return l.ground + l.depth; }).sort((a, b) => a - b);
  return tops[Math.floor(tops.length / 2)];
}

/**
 * Whether a column holds something that mustn't be built over. `hands`: blocks placed by hand count, at any height.
 * `byHand`: chests, tilled soil and whatever else was put there count too.
 */
function taken(state: GameState, x: number, z: number, level: number, byHand: boolean, hands = byHand): boolean {
  for (let y = Math.max(1, level - 3); y < Math.min(HEIGHT, level + 20); y++) {
    const b = state.get(x, y, z);
    if (b === B.air) continue;
    if (hands && state.byHand(x, y, z)) return true;
    if (isPlant(b) || isCrop(b) || (byHand && (boxKind(b) || isTilled(b)))) return true;
    const owner = state.ownerOf(x, y, z);
    if (owner) { if (!['flowers', 'path', 'fill'].includes(owner.kind)) return true; }
    else if (byHand && y > level && b !== B.water && !isFlower(b) && !isLeaves(b) && state.world.placed(x, y, z)) return true;
  }
  return false;
}

/** The nearest spot with the fewest columns in the way. */
function findSpot(site: Site, byHand: boolean): Site {
  const [fx, fz] = FACING_DIR[site.facing];
  let best = site;
  let least = Infinity;
  const tries: Column[] = [[0, 0]];
  for (let step = 6; step <= 24; step += 6) tries.push([step, 0], [-step, 0], [0, step], [step, step], [-step, step]);
  for (const [right, ahead] of tries) {
    const moved = { ...site, x: site.x - fz * right + fx * ahead, z: site.z + fx * right + fz * ahead };
    const level = levelOf(moved);
    let bad = 0;
    for (const [x, z] of columns(moved)) if (taken(site.state, x, z, level, byHand) || lie(site.state, x, z).depth > DEEP) bad++;
    if (bad < least) { least = bad; best = moved; }
    if (!bad) break;
  }
  return best;
}

interface Cells { map: Map<string, { at: Edit; stage: number }>; lowest: Map<string, number> }
const noCells = (): Cells => ({ map: new Map(), lowest: new Map() });

function put(cells: Cells, [x, y, z, b]: Edit, stage: number): void {
  if (y < 1 || y >= HEIGHT) return;
  cells.map.set(key(x, y, z), { at: [x, y, z, b], stage });
  const c = column(x, z);
  if (y < (cells.lowest.get(c) ?? HEIGHT)) cells.lowest.set(c, y);
}

/**
 * The ground under and over the yard: earth below, a floor where no part has one, nothing natural above, and steps out
 * of the way in until they meet the land.
 */
function groundWork(site: Site, level: number, cells: Cells, byHand: boolean, hands = byHand): void {
  const { state, layout } = site;
  const paved = new Set(layout.paths.map(([u, w]) => column(...world(site, u, w))));
  const add = (x: number, y: number, z: number, b: number) => { if (!cells.map.has(key(x, y, z))) put(cells, [x, y, z, b], 0); };
  for (const [x, z] of columns(site)) {
    const { ground, depth } = lie(state, x, z);
    if (depth > DEEP || taken(state, x, z, level, byHand, hands)) continue;
    add(x, level, z, paved.has(column(x, z)) ? B.cobble : B.grass);
    // Up to the lowest block that is there already, asked before any earth is added.
    const top = Math.min(level, cells.lowest.get(column(x, z)) ?? level);
    for (let y = ground + 1; y < top; y++) if (!isSolid(state.get(x, y, z))) add(x, y, z, B.dirt);
    for (let y = level + 1; y < Math.min(HEIGHT, Math.max(ground, level) + 10); y++) if (state.get(x, y, z) !== B.air) add(x, y, z, B.air);
  }
  const front = layout.rect[2];
  let y = level;
  for (let k = 1; k <= 16; k++) {
    const [mx, mz] = world(site, 0, front - k);
    const there = lie(state, mx, mz);
    const goal = there.ground + there.depth;
    y += Math.sign(goal - y);
    if (y === goal && k > 2 && !there.depth) break;
    for (let u = -1; u <= 1; u++) {
      const [x, z] = world(site, u, front - k);
      if (taken(state, x, z, y, byHand, hands)) continue;
      add(x, y, z, B.cobble);
      for (let v = lie(state, x, z).ground + 1; v < y; v++) if (!isSolid(state.get(x, v, z))) add(x, v, z, B.dirt);
      for (let v = y + 1; v <= y + 4; v++) if (state.get(x, v, z) !== B.air) add(x, v, z, B.air);
    }
  }
}

/** The cells to stamp, and the order they appear in. */
function finish(state: GameState, cells: Cells): { edits: Edit[]; stages: Vec3[][] } {
  const edits: Edit[] = [];
  const stages: Vec3[][] = [];
  for (const { at, stage } of cells.map.values()) {
    if (at[3] === B.air && state.get(at[0], at[1], at[2]) === B.air) continue;
    edits.push(at);
    (stages[stage] ??= []).push([at[0], at[1], at[2]]);
  }
  edits.sort((a, b) => a[1] - b[1]);
  return { edits, stages: stages.filter(Boolean) };
}

interface Arranged { edits: Edit[]; stages: Vec3[][]; level: number; built: PlanPiece[]; left: [PartId, string][] }

/** Everything a plan would put down on a site, without doing it. */
function arrange(site: Site, plan: Plan, seed: number, byHand: boolean, extras: boolean): Arranged {
  const { state, layout, x, z, facing } = site;
  const level = levelOf(site);
  const cells = noCells();
  const built: PlanPiece[] = [];
  const left: [PartId, string][] = [];
  layout.pieces.forEach((given, i) => {
    if (given.extra && !extras) return;
    let p = given;
    let made = buildPiece(p, x, z, facing, level, seed + i);
    // Anything that reaches the top of the world may have lost its top: try it smaller.
    const tooHigh = () => made.some((c) => c[3] !== B.air && c[1] >= HEIGHT - 1);
    while (p.size > 1 && tooHigh()) {
      p = { ...p, size: p.size - 1 };
      made = buildPiece(p, x, z, facing, level, seed + i);
    }
    if (tooHigh()) return void left.push([p.part, "it's too high up here"]);
    const spots = new Map(made.filter((c) => c[3] !== B.air).map((c) => [column(c[0], c[2]), [c[0], c[2]] as Column]));
    let deep = 0;
    for (const [px, pz] of spots.values()) {
      if (taken(state, px, pz, level, byHand)) return void left.push([p.part, "something else is in the way"]);
      if (lie(state, px, pz).depth > DEEP) deep++;
    }
    if (!isWater(p.part) && deep * 4 > spots.size) return void left.push([p.part, 'the water there is too deep']);
    for (const [cx, cy, cz, b] of made) {
      // Air only matters where it carves what another part drew, or below the floor. The rest is cleared with the ground.
      if (b !== B.air || cy <= level || cells.map.has(key(cx, cy, cz))) put(cells, [cx, cy, cz, b], i + 1);
    }
    built.push(p);
  });
  if (built.length) groundWork(site, level, cells, byHand);
  return { ...finish(state, cells), level, built, left };
}

const NAMES: Partial<Record<PartId, [string, string]>> = {
  fence_pen: ['a pen', 'pens'], river_segment: ['a river', 'rivers'], basin: ['a harbour pool', 'harbour pools'],
  forest_patch: ['a little forest', 'little forests'], flowers: ['flowers', 'patches of flowers'],
};
const plain = (part: PartId) => part.replace(/_/g, ' ');
const counted = (part: PartId, n: number) => {
  const [one, many] = NAMES[part] ?? [`${/^[aeiou]/.test(part) ? 'an' : 'a'} ${plain(part)}`, `${plain(part)}s`];
  return n === 1 ? one : `${n} ${many}`;
};
const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

function counts(parts: PartId[]): string {
  const n = new Map<PartId, number>();
  for (const p of parts) n.set(p, (n.get(p) ?? 0) + 1);
  return listed([...n].map(([part, count]) => counted(part, count)));
}

export const planName = (plan: Plan, material: MaterialId) =>
  `${material === 'auto' ? '' : `${material.replace('wool_', '').replace(/_/g, ' ')} `}${plan.name}`;

function sentence(plan: Plan, args: BuildArgs, built: PlanPiece[], left: [PartId, string][]): string {
  const name = `${SIZE_WORDS[args.size - 1]}${planName(plan, args.material)}`;
  let text = `Here's ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} with ${counts(built.map((p) => p.part))}`;
  for (const why of new Set(left.map(([, w]) => w))) {
    const parts = left.filter(([, w]) => w === why).map(([p]) => p);
    const [first] = parts;
    const missing = parts.length === 1 ? `the ${plain(first)}` : counts(parts);
    text += `. I left out ${missing} because ${why}`;
  }
  return text;
}

const siteFor = (state: GameState, plan: Plan, args: BuildArgs): Site =>
  ({ state, layout: layoutPlan(plan, args.size, args.material), x: args.x, z: args.z, facing: args.facing });

/** Far enough ahead that nobody is standing where it goes. */
function ahead(site: Site, pos: Vec3, facing: Facing): Site {
  const [fx, fz] = FACING_DIR[facing];
  const along = (site.x - Math.floor(pos[0])) * fx + (site.z - Math.floor(pos[2])) * fz;
  const need = -site.layout.rect[2] + 5;
  return along >= need ? site : { ...site, x: site.x + fx * (need - along), z: site.z + fz * (need - along) };
}

/** Lay a plan out for a fresh build: in front of the player, on the clearest ground near the spot. */
function choose(state: GameState, ctx: TurnContext, plan: Plan, args: BuildArgs): Site {
  return findSpot(ahead(siteFor(state, plan, args), ctx.view.pos, args.facing), true);
}

/**
 * Builds a plan where `args` says. `replaced` is the same build before a change: it stays on its spot, under its id.
 * A string says why nothing could be done. A rebuild leaves alone what was placed by hand under it or inside it, and
 * all of it where `recolor` says the shape is the same.
 */
export function buildPlan(
  state: GameState, ctx: TurnContext, tx: Transaction, player: string, plan: Plan, wanted: BuildArgs, maxEdits: number, replaced?: string, recolor = false,
): PlanBuilt | string {
  let args = wanted;
  for (;;) {
    const site = replaced ? siteFor(state, plan, args) : choose(state, ctx, plan, args);
    let made = arrange(site, plan, args.seed, !replaced, true);
    if (made.edits.length > maxEdits) made = arrange(site, plan, args.seed, !replaced, false);
    if (made.edits.length > maxEdits) {
      if (args.size <= 1) return "That's too big for me to build in one go";
      args = { ...args, size: args.size - 1 };
      continue;
    }
    if (!made.built.length) return "I couldn't fit anything there";
    const recipeArgs = { ...args, x: site.x, z: site.z };
    const edits = replaced ? keepHands(state, made.edits, ([, y, , b]) => recolor || b === B.air || y <= made.level) : made.edits;
    const obj = state.stamp(edits, {
      kind: plan.id === 'custom' ? 'custom' : plan.id, name: planName(plan, args.material), by: player, natural: false,
      recipe: { type: 'plan', kind: plan.id, args: recipeArgs, plan }, baseY: made.level, center: [site.x, site.z],
    }, tx, replaced);
    let message = sentence(plan, args, made.built, made.left);
    if (args.size < wanted.size) message += `. It's smaller than you asked, so that I can build it all`;
    return { obj, stages: made.stages, message };
  }
}

/** The blocks a plan would put down, for working out what it costs before anything is done. */
export const planCells = (state: GameState, ctx: TurnContext, plan: Plan, args: BuildArgs): Edit[] =>
  arrange(choose(state, ctx, plan, args), plan, args.seed, true, true).edits;

/** Moves or copies a plan, with the ground made ready where it lands. With `turn` (quarters) it turns where it is. */
export function movePlan(state: GameState, obj: WorldObject, x: number, z: number, player: string, tx: Transaction, copy: boolean, turn = 0): { obj: WorldObject; stages: Vec3[][] } {
  const recipe = obj.recipe!;
  const plan = recipe.plan!;
  const [fx, fz] = FACING_DIR[recipe.args.facing];
  const from = siteFor(state, plan, recipe.args);
  // Without the old earth underneath, the air and the steps: the new ground gets its own.
  const kept = state.intact(obj).filter(([cx, cy, cz, b]) =>
    b !== B.air && !(cy < obj.baseY && (b === B.dirt || b === B.cobble)) && (cx - obj.center[0]) * fx + (cz - obj.center[1]) * fz >= from.layout.rect[2]);
  if (!copy) state.erase(obj, tx);
  const facing = FACINGS[(FACINGS.indexOf(recipe.args.facing) + turn) % 4];
  const site = turn ? { ...from, x, z, facing } : findSpot({ ...from, x, z }, false);
  const level = turn ? obj.baseY : levelOf(site);
  const cells = noCells();
  const [dx, dy, dz] = [site.x - obj.center[0], level - obj.baseY, site.z - obj.center[1]];
  for (const [cx, cy, cz, b] of kept) {
    const [ux, uz] = turnColumn(cx, cz, obj.center[0], obj.center[1], turn);
    const [nx, nz] = [ux + dx, uz + dz];
    if (turn || !taken(state, nx, nz, level, false, false)) put(cells, [nx, cy + dy, nz, turnBlock(b, turn)], 1);
  }
  groundWork(site, level, cells, false, true);
  const { edits, stages } = finish(state, cells);
  const moved = state.stamp(edits, {
    kind: obj.kind, name: obj.name, by: player, natural: false, baseY: level, center: [site.x, site.z],
    recipe: { ...recipe, args: { ...recipe.args, x: site.x, z: site.z, facing: site.facing } },
  }, tx, copy ? state.newId() : obj.id);
  return { obj: moved, stages };
}

/** "Next to the house": to its right, with room for both. */
export function besidePlan(plan: Plan, args: BuildArgs, ref: WorldObject): BuildArgs {
  const [fx, fz] = FACING_DIR[args.facing];
  const reach = Math.ceil(Math.max(ref.max[0] - ref.min[0], ref.max[2] - ref.min[2]) / 2) + layoutPlan(plan, args.size).rect[1] + 2;
  return { ...args, x: ref.center[0] - fz * reach, z: ref.center[1] + fx * reach };
}

/** Where a fresh plan goes, from the spot the player meant. */
export const planArgs = (ctx: TurnContext, at: Vec3, size: number, material: MaterialId): BuildArgs => ({
  x: Math.floor(at[0]), z: Math.floor(at[2]), facing: facingFromYaw(ctx.view.yaw), size, material, seed: ctx.seed ?? Math.floor(Math.random() * 1e9),
});
