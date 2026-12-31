/** Validates the agent's calls against the catalogue and applies them to the world. */
import {
  B, BLOCKS, DIRS, blockItem, FACINGS, FACING_DIR, facingFromYaw, forwardFromYaw, generateArea, generateFeature, generateStructure, holdsUp,
  inTheWay, isReplaceable, isSolid, isTilled, itemDef, turnBlock, namedPieces, pieceItem, planFromChoices, PLANS, seaLevel, shapeId, validateCall,
  type ActionCall, type Plan, type PlanId, type AreaShape, type BuildArgs, type CallResult, type Edit, type FeatureId, type MaterialId,
  type StructureId, type Vec3, type Wanted, fallsAt, type Weather,
} from '@speech-craft/shared';
import { handLost, handUnder, inTheWayByHand, keepHands } from './by-hand';
import { containersIn, fullInside, lift, overwritten, putDown, replayProblem, roomFor, type Lifted } from './containers';
import type { TurnContext } from './context';
import { plantField } from './field';
import { fixturesOf, liftFixtures, putFixtures, turnFixture, type Fixture, type PutBack } from './fixtures';
import { described, piecesIn, planFurniture, type Want } from './furnish';
import { addItem, type Slots } from './inventory';
import { affords, freeLeaves, settle, settleReplay } from './materials';
import { besidePlan, buildPlan, movePlan, planArgs, planCells, planName } from './plan-build';
import { mendChange, mendObject } from './raid-damage';
import { bounds, newTransaction, type Change, type GameState, type Recipe, type Transaction, type WorldObject } from './state';
import { quartersFor, saidWay, turnObject } from './turn';

export const MAX_EDITS = 20_000;
const blockIds: Record<string, number> = B;
const TIMES: Record<string, number> = { morning: 0.3, noon: 0.5, sunset: 0.755, night: 0.98 };

export interface ExecuteOutcome {
  results: CallResult[];
  teleport?: Vec3;
  give?: number;
  timeChanged: boolean;
  /** Cells of a big build, in the order they are to appear. The world already has them. */
  stages: Vec3[][];
  /** Items given back that the bag had no room for, to be left on the ground. */
  spill: { item: string; at: Vec3 }[];
}

/** "your torch", "your 2 torches and ladder". */
function yours(items: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const item of items) { const name = itemDef(item)!.name.toLowerCase(); counts.set(name, (counts.get(name) ?? 0) + 1); }
  const parts = [...counts].map(([name, n]) => (n > 1 ? `${n} ${name}${name.endsWith('ch') ? 'es' : 's'}` : name));
  return `your ${parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`}`;
}

function generate(state: GameState, r: Recipe): Edit[] {
  const env = { get: state.get, ground: state.ground, seaLevel: seaLevel(state.gen) };
  if (r.type === 'structure') return generateStructure(r.kind as StructureId, env, r.args);
  if (r.type === 'feature') return generateFeature(r.kind as FeatureId, env, r.args);
  return generateArea(r.kind as 'fill' | 'clear', r.shape as AreaShape, env, r.args);
}

/** Generate, but push the build forward if the player would end up inside it. */
function generateClear(state: GameState, recipe: Recipe, ctx: TurnContext): { cells: Edit[]; recipe: Recipe } {
  const cells = generate(state, recipe);
  if (!cells.length) return { cells, recipe };
  const [px, , pz] = ctx.view.pos;
  const { min, max } = bounds(cells);
  if (px < min[0] - 1 || px > max[0] + 2 || pz < min[2] - 1 || pz > max[2] + 2) return { cells, recipe };
  const [fx, fz] = forwardFromYaw(ctx.view.yaw);
  const [dx, dz] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
  let nearest = Infinity;
  for (const [x, , z, b] of cells) if (b !== 0) nearest = Math.min(nearest, (x + 0.5 - px) * dx + (z + 0.5 - pz) * dz);
  const shift = Math.ceil(2.5 - nearest);
  if (!(shift > 0)) return { cells, recipe };
  const moved = { ...recipe, args: { ...recipe.args, x: recipe.args.x + dx * shift, z: recipe.args.z + dz * shift } };
  return { cells: generate(state, moved), recipe: moved };
}

const centreOf = (o: WorldObject): Vec3 => [o.center[0] + 0.5, (o.min[1] + o.max[1]) / 2, o.center[1] + 0.5];
const an = (what: string) => `${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what}`;
const label = (s: string) => s.replace('wool_', '').replace(/_/g, ' ');

type Box = { min: Vec3; max: Vec3 };
const overlaps = (a: Box, b: Box) => a.min[0] <= b.max[0] && a.max[0] >= b.min[0] && a.min[2] <= b.max[2] && a.max[2] >= b.min[2];

/** The object a `near` or a "next to the X" place refers to, if any. */
function anchor(state: GameState, ctx: TurnContext, id: string | undefined): WorldObject | undefined {
  if (!id) return undefined;
  const plain = id.replace(/^place:near:/, '');
  return state.objects.get(plain) ?? ctx.objects.get(plain);
}

/** A free spot beside `ref` for this recipe: right of it, then left, behind, and in front. */
function besideSpot(state: GameState, ctx: TurnContext, recipe: Recipe, ref: WorldObject): Recipe {
  const sample = bounds(generate(state, recipe));
  const half = Math.ceil(Math.max(sample.max[0] - sample.min[0], sample.max[2] - sample.min[2]) / 2);
  const reach = Math.ceil(Math.max(ref.max[0] - ref.min[0], ref.max[2] - ref.min[2]) / 2) + half + 2;
  const [fx, fz] = forwardFromYaw(ctx.view.yaw);
  const [dx, dz] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
  const others = [...state.objects.values(), ref];
  const [px, , pz] = ctx.view.pos;
  let first: Recipe | undefined;
  for (const extra of [0, 3, 7]) {
    for (const [ox, oz] of [[-dz, dx], [dz, -dx], [dx, dz], [-dx, -dz]]) {
      const x = ref.center[0] + ox * (reach + extra);
      const z = ref.center[1] + oz * (reach + extra);
      const moved = { ...recipe, args: { ...recipe.args, x, z } };
      first ??= moved;
      const box = bounds(generate(state, moved));
      const onPlayer = px > box.min[0] - 1 && px < box.max[0] + 2 && pz > box.min[2] - 1 && pz < box.max[2] + 2;
      if (!onPlayer && !others.some((o) => overlaps(o, box))) return moved;
    }
  }
  return first!;
}

/** Things that are meant to lie over or through what is already there. */
const MAY_OVERLAP = new Set(['flowers', 'rainbow', 'path', 'bridge', 'river_segment', 'fill']);

/** Nudge a build to the nearest spot where it doesn't run into something the helper already made. */
function clearOfOthers(state: GameState, ctx: TurnContext, recipe: Recipe): Recipe {
  if (MAY_OVERLAP.has(recipe.kind) || !state.objects.size) return recipe;
  const free = (r: Recipe) => {
    const box = bounds(generate(state, r));
    return ![...state.objects.values()].some((o) => overlaps(o, box));
  };
  if (free(recipe)) return recipe;
  const [fx, fz] = forwardFromYaw(ctx.view.yaw);
  const [dx, dz] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
  for (let step = 3; step <= 21; step += 3) {
    for (const [ox, oz] of [[-dz, dx], [dz, -dx], [dx, dz], [-dx, -dz]]) {
      const moved = { ...recipe, args: { ...recipe.args, x: recipe.args.x + ox * step, z: recipe.args.z + oz * step } };
      if (free(moved)) return moved;
    }
  }
  return recipe;
}

/**
 * The recipe where it is, or else the nearest spot beside it where it replaces nothing placed by hand. A string says
 * what is in the way everywhere.
 */
function asideFromHands(state: GameState, ctx: TurnContext, recipe: Recipe): Recipe | string {
  const first = handUnder(state, generateClear(state, recipe, ctx).cells);
  if (first === undefined) return recipe;
  const [fx, fz] = forwardFromYaw(ctx.view.yaw);
  const [dx, dz] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
  for (let step = 2; step <= 24; step += 2) {
    for (const [ox, oz] of [[-dz, dx], [dz, -dx], [dx, dz]]) {
      const moved = { ...recipe, args: { ...recipe.args, x: recipe.args.x + ox * step, z: recipe.args.z + oz * step } };
      const cells = generateClear(state, moved, ctx).cells;
      if (handUnder(state, cells) !== undefined) continue;
      if (MAY_OVERLAP.has(recipe.kind) || ![...state.objects.values()].some((o) => overlaps(o, bounds(cells)))) return moved;
    }
  }
  return inTheWayByHand(first);
}

/** A spot for a tree or build that is moved or copied where it wouldn't replace anything placed by hand, if there is one. */
function freeOfHands(state: GameState, target: WorldObject, x: number, z: number, own?: WorldObject): [number, number] {
  const cells = state.intact(target);
  const far = Math.max(target.max[0] - target.min[0], target.max[2] - target.min[2]) + 3;
  for (const [ox, oz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [far, 0], [-far, 0], [0, far], [0, -far]]) {
    const [nx, nz] = [x + ox, z + oz];
    const [sx, sy, sz] = [nx - target.center[0], state.ground(nx, nz) - target.baseY, nz - target.center[1]];
    if (handUnder(state, cells.map(([cx, cy, cz, b]): Edit => [cx + sx, cy + sy, cz + sz, b]), own) === undefined) return [nx, nz];
  }
  // Nowhere: the check afterwards says what is in the way.
  return [x, z];
}

/** Where a moved or copied thing goes: not onto itself and not onto the player. */
function destination(state: GameState, ctx: TurnContext, target: WorldObject, to: Vec3 | undefined): { at: Vec3; note: string } {
  const [px, , pz] = ctx.view.pos;
  const half = Math.ceil(Math.max(target.max[0] - target.min[0], target.max[2] - target.min[2]) / 2);
  const inside = (p: Vec3) => p[0] >= target.min[0] - 1 && p[0] <= target.max[0] + 1 && p[2] >= target.min[2] - 1 && p[2] <= target.max[2] + 1;
  let at = to;
  let note = '';
  if (!at || inside(at)) {
    at = ctx.places.get('place:right')!;
    note = ' just to your right';
  }
  if (Math.hypot(at[0] - px, at[2] - pz) < half + 2) {
    const [fx, fz] = forwardFromYaw(ctx.view.yaw);
    const x = Math.floor(px + fx * (half + 4));
    const z = Math.floor(pz + fz * (half + 4));
    at = [x, state.ground(x, z) + 1, z];
  }
  return { at, note };
}

/**
 * Where a door would fit in a wall of this, looking from the player's side and starting at the middle: an open doorway,
 * or two wall blocks with room on both sides.
 */
function doorSpot(state: GameState, ctx: TurnContext, obj: WorldObject): Edit[] | undefined {
  const [px, , pz] = ctx.view.pos;
  const towardX = (obj.min[0] + obj.max[0] + 1) / 2 - px;
  const towardZ = (obj.min[2] + obj.max[2] + 1) / 2 - pz;
  const facing = Math.abs(towardX) > Math.abs(towardZ) ? (towardX > 0 ? 'e' : 'w') : towardZ > 0 ? 's' : 'n';
  const [fx, fz] = FACING_DIR[facing];
  const along = fx ? 0 : 2;
  const across = 2 - along;
  const forward = fx || fz;
  const middle = Math.floor((obj.min[across] + obj.max[across]) / 2);
  const own = new Set(obj.cells.map(([x, y, z]) => `${x},${y},${z}`));
  const depth = obj.max[along] - obj.min[along];
  for (let off = 0; off <= obj.max[across] - obj.min[across]; off++) {
    const side = middle + (off % 2 ? (off + 1) / 2 : -off / 2);
    for (let i = 0; i <= depth; i++) {
      // A big build has earth under its floor, which is no place for a door.
      const low = obj.recipe?.type === 'plan' ? obj.baseY + 1 : obj.min[1];
      for (let y = low; y <= Math.min(obj.max[1], low + 4); y++) {
        const cell: Vec3 = [0, y, 0];
        cell[along] = forward > 0 ? obj.min[along] + i : obj.max[along] - i;
        cell[across] = side;
        const [x, , z] = cell;
        const fits = holdsUp(state.get(x, y - 1, z)) && [y, y + 1].every((h) => {
          const here = state.get(x, h, z);
          return own.has(`${x},${h},${z}`) && !state.byHand(x, h, z) && (isSolid(here) || here === B.air)
            && [-1, 1].every((s) => isSolid(state.get(x + Math.abs(fz) * s, h, z + Math.abs(fx) * s)))
            && [-1, 1].every((s) => isReplaceable(state.get(x + fx * s, h, z + fz * s)));
        });
        const way = FACINGS.indexOf(facing);
        const door: Edit[] = [[x, y, z, shapeId('door', way)], [x, y + 1, z, shapeId('door', way, 1)]];
        if (fits && !inTheWay(state.get, door, ctx.view.pos, 0.6, 1.8)) return door;
      }
    }
  }
  return undefined;
}

/** The pieces asked for: those named in what was said, else the one the helper chose. */
function wantedPieces(said: string, piece: string, colour: string): Want[] | 'usual' {
  const cloth = colour === 'usual' ? undefined : (colour as Want['cloth']);
  const named = namedPieces(said).map((w) => ({ ...w, cloth: w.cloth ?? cloth }));
  if (named.length) return named;
  return piece === 'furniture' ? 'usual' : [{ piece: piece as Wanted, cloth }];
}

/** The building meant: one of the kind said, then the one looked at, then the last one built, then the nearest. */
function buildingFor(state: GameState, ctx: TurnContext, player: string): WorldObject | undefined {
  const [px, , pz] = ctx.view.pos;
  const focused = ctx.candidates.find((c) => c.focused && c.refType === 'object')?.id;
  const off = (o: WorldObject) => Math.hypot(o.center[0] - px, o.center[1] - pz);
  const said = (ctx.said ?? '').toLowerCase();
  const named = (o: WorldObject) => Number(new RegExp(`\\b${o.kind.replace(/_/g, ' ')}\\b`).test(said));
  const near = [...state.objects.values()].filter((o) => !o.natural && off(o) <= 24)
    .sort((a, b) => named(b) - named(a) || Number(b.id === focused) - Number(a.id === focused) || Number(b.id === state.lastBy.get(player)) - Number(a.id === state.lastBy.get(player)) || off(a) - off(b));
  return near.find((o) => typeof planFurniture(state, o, [{ piece: 'rug' }], ctx.view.pos) !== 'string') ?? near[0];
}

/** `bag` is given in survival: Pip then only builds with what is in it. */
export function executeCalls(state: GameState, calls: readonly ActionCall[], ctx: TurnContext, player: string, bag?: Slots): ExecuteOutcome {
  const out: ExecuteOutcome = { results: [], timeChanged: false, stages: [], spill: [] };
  const tx: Transaction = newTransaction(player);
  let current = new Map(ctx.objects);

  for (const given of calls.slice(0, 8)) {
    const call: ActionCall = { ...given, params: { ...given?.params } };
    const fail = (message: string) => out.results.push({ action: String(call.action), ok: false, message });
    const ok = (message: string, extra: Partial<CallResult> = {}) => out.results.push({ action: call.action, ok: true, message, ...extra });
    const isBuild = call.action === 'build_structure' || call.action === 'add_feature' || call.action === 'build_plan';
    // A plan made up of parts (see docs/plans.md) rides along with the call and is checked here.
    let made: Plan | undefined;
    if (call.action === 'build_plan' && call.parts) {
      const checked = planFromChoices(call.parts);
      if (!checked.ok) { fail(checked.error); continue; }
      made = checked.plan;
      call.params.plan = 'castle';
    }

    // "Make it bigger": rebuild this player's last build where it stands.
    const previous = call.amends && isBuild ? state.objects.get(state.lastBy.get(player) ?? '') : undefined;
    const replaced = previous?.by === player && previous.recipe ? previous : undefined;
    let candidates = ctx.candidates;
    if (replaced) {
      const spot: Vec3 = [replaced.recipe!.args.x, replaced.baseY + 1, replaced.recipe!.args.z];
      ctx.places.set('place:previous', spot);
      candidates = [...candidates, { id: 'place:previous', refType: 'place', label: 'where it was' }];
      call.params.at = 'place:previous';
    }

    const v = validateCall(call, candidates, ctx.pip?.catalogue);
    if (!v.ok) { fail(v.error); continue; }
    const p = v.params;
    const place = (id: unknown) => ctx.places.get(String(id));
    // "Next to it", or a "next to the X" place.
    const nearId = call.near
      ? ('call' in call.near ? out.results[call.near.call]?.objectId : call.near.candidate)
      : String(p.at ?? p.to ?? '').startsWith('place:near:') ? String(p.at ?? p.to) : undefined;
    const ref = replaced ? undefined : anchor(state, ctx, nearId);
    const object = (id: unknown): WorldObject | undefined => {
      const o = current.get(String(id));
      if (!o) return undefined;
      const found = o.natural && o.id.startsWith('tree@') ? o : state.objects.get(o.id);
      // What raiders broke is put back first, so that it is whole when moved, removed or changed.
      if (found) mendObject(state, found);
      return found;
    };
    const args = (at: Vec3, size: number, material: MaterialId = 'auto'): BuildArgs => ({
      x: Math.floor(at[0]), z: Math.floor(at[2]), facing: facingFromYaw(ctx.view.yaw), size, material,
      seed: ctx.seed ?? Math.floor(Math.random() * 1e9),
    });

    /** Puts the furniture a building had back into what it was rebuilt as. */
    const refit = (pieces: Want[], obj: WorldObject): WorldObject => {
      if (!pieces.length) return obj;
      const plan = planFurniture(state, obj, pieces, ctx.view.pos, bag);
      return typeof plan === 'string' ? obj : state.amend(obj, plan.edits, step);
    };

    /**
     * A change of material alone leaves chests and furnaces where they are: they are picked up while the thing is made
     * again in the same place, and put back.
     */
    const keep = (obj: WorldObject) => { lifted = lift(state, containersIn(state, obj)); };
    const putBack = () => {
      if (!lifted.length) return;
      putDown(state, lifted);
      step.kept = lifted.map((l) => l.at);
      lifted = [];
    };
    const recolours = (old: Recipe, next: BuildArgs, kind: string) => old.kind === kind && old.args.size === next.size && old.args.material !== next.material;

    const build = (wanted: Recipe, name: string) => {
      let recipe = wanted;
      let pieces: Want[] = [];
      if (replaced) {
        mendObject(state, replaced);
        // The same shape in another material: what is on it stays put.
        const sameShape = recolours(replaced.recipe!, recipe.args, recipe.kind);
        const recolour = sameShape && containersIn(state, replaced).length > 0;
        const full = !recolour && fullInside(state, replaced);
        if (full) return fail(full);
        recipe = { ...recipe, args: { ...recipe.args, facing: replaced.recipe!.args.facing, ...(sameShape ? { seed: replaced.recipe!.args.seed } : {}) } };
        if (!sameShape) takeDown(replaced);
        pieces = piecesIn(state, replaced);
        if (recolour) keep(replaced);
        state.erase(replaced, step);
      } else {
        const aside = asideFromHands(state, ctx, ref ? besideSpot(state, ctx, recipe, ref) : clearOfOthers(state, ctx, recipe));
        if (typeof aside === 'string') return fail(aside);
        recipe = aside;
      }
      // With chests to put back, it mustn't be pushed away from the player.
      const g = lifted.length ? { cells: generate(state, recipe), recipe } : generateClear(state, recipe, ctx);
      // A rebuild keeps what was put inside it.
      if (replaced) g.cells = keepHands(state, g.cells, (c) => c[3] === B.air || recolours(replaced.recipe!, recipe.args, recipe.kind));
      if (g.cells.length > MAX_EDITS) return fail("That's too big for me to build in one go");
      if (!g.cells.length) return fail("I couldn't fit anything there");
      let obj = state.stamp(g.cells, {
        kind: recipe.kind, name, by: player, natural: false, recipe: g.recipe,
        // Read before stamping, so it is the ground level and not the new roof.
        baseY: state.ground(g.recipe.args.x, g.recipe.args.z), center: [g.recipe.args.x, g.recipe.args.z],
      }, step, replaced?.id);
      putBack();
      fixAgain(obj);
      obj = refit(pieces, obj);
      state.lastBy.set(player, obj.id);
      const size = ['tiny ', 'small ', '', 'big ', 'huge '][recipe.args.size - 1];
      const what = `${size}${name}`;
      ok(replaced ? `I rebuilt it as ${an(what)}` : `I built ${an(what)}${ref ? ` next to the ${ref.name}` : ''}`, { objectId: obj.id, position: centreOf(obj) });
    };
    const spotFor = (id: unknown): Vec3 => (call.near && !ref && 'candidate' in call.near ? place(call.near.candidate) : undefined) ?? place(id)!;

    // Each action is made on its own, so it can be taken back: for want of blocks, or to keep a chest safe.
    const step = newTransaction(player);
    const before = { current: new Map(current), last: state.lastBy.get(player) };
    /** Chests picked up to be moved, and why the action has to be taken back. */
    let lifted: Lifted[] = [];
    let problem: string | null = null;
    let stages: Vec3[][] = [];
    /** Survival: another size of the same plan that the bag would pay for. */
    let offer: (() => string) | undefined;
    /** Done once the action is known to stay. */
    let after: (() => void) | undefined;
    /** The thing that was asked to be changed, and what of theirs was carried along with it. */
    let own: WorldObject | undefined = replaced;
    const carried = new Set<string>();
    /** Small things fixed to the build by hand, taken down while it changes (fixtures.ts). */
    let fixtures: Fixture[] = [];
    let put: PutBack = { placed: [], back: [] };
    /** The lifting and putting back of those, which cost nothing. */
    const free = new Set<Change>();
    const takeDown = (obj: WorldObject) => {
      fixtures = fixturesOf(state, obj);
      const from = step.changes.length;
      liftFixtures(state, fixtures, step);
      for (const change of step.changes.slice(from)) free.add(change);
      for (const f of fixtures) for (const [x, y, z] of f.cells) carried.add(String([x, y, z]));
    };
    const fixAgain = (obj: WorldObject, keep?: ReadonlySet<string>) => {
      const from = step.changes.length;
      put = putFixtures(state, fixtures, obj, step, ctx.view.pos, keep);
      for (const change of step.changes.slice(from)) free.add(change);
      (step.handMoved ??= []).push(...put.placed);
      fixtures = [];
    };
    switch (v.action) {
      case 'build_structure': {
        const material = p.material as MaterialId;
        const name = `${material === 'auto' ? '' : `${label(material)} `}${label(String(p.structure))}`;
        build({ type: 'structure', kind: String(p.structure), args: args(spotFor(p.at), Number(p.size), material) }, name);
        break;
      }
      case 'build_plan': {
        const plan = made ?? (replaced?.recipe?.plan && call.amends ? replaced.recipe.plan : PLANS[p.plan as PlanId]);
        let wanted = planArgs(ctx, spotFor(p.at), Number(p.size), p.material as MaterialId);
        if (ref) wanted = besidePlan(plan, wanted, ref);
        if (replaced) {
          mendObject(state, replaced);
          const sameShape = recolours(replaced.recipe!, wanted, plan.id);
          const recolour = sameShape && containersIn(state, replaced).length > 0;
          const full = !recolour && fullInside(state, replaced);
          if (full) { fail(full); break; }
          wanted = { ...wanted, x: replaced.recipe!.args.x, z: replaced.recipe!.args.z, facing: replaced.recipe!.args.facing, ...(sameShape ? { seed: replaced.recipe!.args.seed } : {}) };
          if (!sameShape) takeDown(replaced);
          if (recolour) keep(replaced);
          state.erase(replaced, step);
        }
        const done = buildPlan(state, ctx, step, player, plan, wanted, MAX_EDITS, replaced?.id, !!replaced && recolours(replaced.recipe!, wanted, plan.id));
        if (typeof done === 'string') { problem = done; fail(done); break; }
        putBack();
        fixAgain(done.obj);
        stages = done.stages;
        state.lastBy.set(player, done.obj.id);
        ok(done.message, { objectId: done.obj.id, position: centreOf(done.obj) });
        if (bag && !replaced) offer = () => {
          for (let size = wanted.size - 1; size >= 1; size--) {
            if (!affords(bag, planCells(state, ctx, plan, { ...wanted, size }), state.get)) continue;
            const word = size === 1 ? 'tiny ' : size === 2 ? 'small ' : '';
            return `. I do have enough for ${an(`${word}one`)}: ask me to "build ${an(`${word}${planName(plan, wanted.material)}`)}"`;
          }
          return '';
        };
        break;
      }
      case 'add_feature':
        build({ type: 'feature', kind: String(p.feature), args: args(spotFor(p.at), Number(p.size)) }, label(String(p.feature)));
        break;
      case 'fill_area':
      case 'clear_area': {
        const mode = v.action === 'fill_area' ? 'fill' : 'clear';
        const material = (p.material ?? 'auto') as MaterialId;
        const recipe: Recipe = { type: 'area', kind: mode, shape: String(p.shape), args: args(spotFor(p.at), Number(p.size), material) };
        if (mode === 'fill') { build(recipe, `${material === 'auto' ? 'wood' : label(material)} ${recipe.shape === 'cube' ? 'block' : 'floor'}`); break; }
        const cells = generate(state, recipe);
        for (const [x, y, z, b] of cells.slice(0, MAX_EDITS)) state.set(x, y, z, b, step);
        ok('I cleared the space', { position: place(p.at) });
        break;
      }
      case 'plant_field': {
        const spot = spotFor(p.at);
        const made = plantField(state, spot, String(p.crop), step, bag);
        // Tilling dirt and grass that somebody laid is what a field is for: it is theirs still.
        for (const [x, y, z, previous, next] of step.changes) {
          if (!isTilled(next) || !state.hands.is(x, y, z, previous)) continue;
          carried.add(String([x, y, z]));
          (step.handMoved ??= []).push([x, y, z, next]);
        }
        if (typeof made === 'string') fail(made);
        else ok(`I planted a field with ${made} ${made === 1 ? 'plant' : 'plants'}`, { position: spot });
        break;
      }
      case 'move_object':
      case 'copy_object': {
        const target = object(p.target);
        if (!target) { fail("I can't find that any more"); break; }
        const copy = v.action === 'copy_object';
        let wanted = p.to === null ? undefined : place(p.to);
        if (ref && ref.id !== target.id) {
          const [fx, fz] = forwardFromYaw(ctx.view.yaw);
          const gap = Math.ceil((Math.max(ref.max[0] - ref.min[0], ref.max[2] - ref.min[2]) + Math.max(target.max[0] - target.min[0], target.max[2] - target.min[2])) / 2) + 2;
          wanted = [Math.floor(ref.center[0] - fz * gap), 0, Math.floor(ref.center[1] + fx * gap)];
        }
        const dest = destination(state, ctx, target, wanted);
        // Chests and furnaces in it go along. A copy gets none, so that nothing in them is made twice.
        if (!copy) lifted = lift(state, containersIn(state, target));
        const [toX, toZ] = [Math.floor(dest.at[0]), Math.floor(dest.at[2])];
        if (!copy) own = target;
        let moved: WorldObject;
        if (target.recipe?.plan) ({ obj: moved, stages } = movePlan(state, target, toX, toZ, player, step, copy));
        else moved = state.transplant(target, ...freeOfHands(state, target, toX, toZ, own), player, step, copy);
        const shift = (at: Vec3): Vec3 => [at[0] + moved.center[0] - target.center[0], at[1] + moved.baseY - target.baseY, at[2] + moved.center[1] - target.center[1]];
        if (lifted.every((l) => roomFor(state, shift(l.at)))) {
          putDown(state, lifted, shift);
          step.carried = lifted.map((l) => [l.at, shift(l.at)]);
          lifted = [];
        } else problem = "There's no room over there for what is inside, so I left it where it was";
        if (!copy) current.set(String(p.target), moved);
        state.lastBy.set(player, moved.id);
        ok(`I ${copy ? 'copied' : 'moved'} the ${target.name}${ref && ref.id !== target.id ? ` next to the ${ref.name}` : dest.note}`, { objectId: moved.id, position: centreOf(moved) });
        break;
      }
      case 'turn_object': {
        const target = object(p.target);
        if (!target) { fail("I can't find that any more"); break; }
        const way = saidWay(ctx.said ?? '') ?? String(p.direction);
        const quarters = quartersFor(target, way, ctx.view.pos);
        if (typeof quarters === 'string') { fail(quarters); break; }
        // Chests and furnaces turn with it, contents and all.
        lifted = lift(state, containersIn(state, target));
        const parts = new Set(target.cells.map(([x, y, z]) => String([x, y, z])));
        own = target;
        takeDown(target);
        const done = turnObject(state, target, quarters, player, step, ctx.view.pos, (r) => generate(state, r));
        if (typeof done === 'string') { problem = done; fail(done); break; }
        const { obj, shift } = done;
        if (!lifted.every((l) => roomFor(state, shift(l.at)))) { problem = `There isn't room to turn the ${target.name} with what is inside`; fail(problem); break; }
        lifted = lifted.map((l) => ({ ...l, block: turnBlock(l.block, quarters) }));
        putDown(state, lifted, shift);
        step.carried = lifted.map((l) => [l.at, shift(l.at), quarters]);
        // A chest it was built with stays one of its blocks, still paid for.
        const built = lifted.filter((l) => parts.has(String(l.at)));
        for (const { from, to } of done.carried) {
          carried.add(String(from));
          (step.handMoved ??= []).push(to);
        }
        for (const l of built) {
          const at = shift(l.at);
          obj.cells = [...obj.cells.filter((c) => String(c.slice(0, 3)) !== String(at)), [...at, l.block]];
          obj.replaced = [...obj.replaced, [...at, B.air]];
        }
        after = () => {
          for (const l of built) {
            const item = blockItem(l.block)!;
            if (target.paid?.[item]) (obj.paid ??= {})[item] = Math.min(target.paid[item], (obj.paid[item] ?? 0) + 1);
          }
        };
        state.addObject(obj, newTransaction(player));
        lifted = [];
        fixtures = fixtures.map((f) => turnFixture(f, quarters, target.center));
        fixAgain(obj);
        stages = done.stages;
        current.set(String(p.target), obj);
        state.lastBy.set(player, obj.id);
        const which = { left: ' to the left', right: ' to the right', around: ' around', toward_me: ' to face you' }[way];
        ok(`I turned the ${target.name}${which}`, { objectId: obj.id, position: centreOf(obj) });
        break;
      }
      case 'remove_object': {
        const target = object(p.target);
        if (!target) { fail("I can't find that any more"); break; }
        const full = fullInside(state, target);
        if (full) { fail(full); break; }
        state.erase(target, step);
        ok(`I removed the ${target.name}`, { position: centreOf(target) });
        break;
      }
      case 'recolor_object':
      case 'resize_object': {
        const target = object(p.target);
        if (!target) { fail("I can't find that any more"); break; }
        const recipe = target.recipe;
        if (!recipe || (v.action === 'recolor_object' && recipe.type === 'feature')) {
          fail(`I can only do that to things I've built, not a natural ${target.name}`);
          break;
        }
        const full = v.action === 'resize_object' && fullInside(state, target);
        if (full) { fail(full); break; }
        const size = recipe.args.size + (p.change === 'bigger' ? 1 : p.change === 'smaller' ? -1 : 0);
        if (size < 1 || size > 5) { fail(`It's already as ${size > 5 ? 'big' : 'small'} as I can make it`); break; }
        const material = (v.action === 'recolor_object' ? p.material : recipe.args.material) as MaterialId;
        const next: Recipe = { ...recipe, args: { ...recipe.args, size, material } };
        if (v.action === 'resize_object') takeDown(target);
        const pieces = piecesIn(state, target);
        own = target;
        if (v.action === 'recolor_object') keep(target);
        state.erase(target, step);
        const recolor = v.action === 'recolor_object';
        if (recipe.plan) {
          const done = buildPlan(state, ctx, step, player, recipe.plan, next.args, MAX_EDITS, target.id, recolor);
          if (typeof done === 'string') { problem = done; fail(done); break; }
          putBack();
          fixAgain(done.obj);
          stages = done.stages;
          done.obj = refit(pieces, done.obj);
          current.set(String(p.target), done.obj);
          state.lastBy.set(player, done.obj.id);
          ok(`I rebuilt the ${done.obj.name}${v.action === 'resize_object' ? `, ${String(p.change)} now` : ''}`, { objectId: done.obj.id, position: centreOf(done.obj) });
          break;
        }
        const g = lifted.length ? { cells: generate(state, next), recipe: next } : generateClear(state, next, ctx);
        g.cells = keepHands(state, g.cells, (c) => recolor || c[3] === B.air);
        const name = v.action === 'recolor_object' ? `${label(material)} ${label(recipe.kind)}` : target.name;
        const made = state.stamp(g.cells, {
          kind: target.kind, name, by: player, natural: false, recipe: g.recipe, baseY: target.baseY,
          center: [g.recipe.args.x, g.recipe.args.z],
        }, step, target.id);
        putBack();
        fixAgain(made);
        const obj = refit(pieces, made);
        current.set(String(p.target), obj);
        state.lastBy.set(player, obj.id);
        ok(`I rebuilt the ${obj.name}${v.action === 'resize_object' ? `, ${String(p.change)} now` : ''}`, { objectId: obj.id, position: centreOf(obj) });
        break;
      }
      case 'add_door': {
        const target = object(p.target);
        if (!target || target.natural) { fail(target ? `A ${target.name} can't have a door` : "I can't find that any more"); break; }
        // A big build has doors inside already: it can have one more, through its wall.
        const planned = target.recipe?.type === 'plan';
        if (planned ? target.recipe!.shape === 'door' : state.intact(target).some((c) => BLOCKS[c[3]]?.shape?.family === 'door')) { fail(`The ${target.name} already has a door`); break; }
        let door = doorSpot(state, ctx, target);
        // Small things may be all that is in the way: they can move over.
        if (!door) { takeDown(target); door = doorSpot(state, ctx, target); }
        if (!door) { fail(`I can't find a wall on this side of the ${target.name} where a door fits`); break; }
        own = target;
        const obj = state.amend(target, door, step);
        if (planned) obj.recipe = { ...obj.recipe!, shape: 'door' };
        // The way in and out of the new door stays clear.
        fixAgain(obj, new Set(door.flatMap(([x, y, z]) => DIRS.map(([dx, dz]) => String([x + dx, y, z + dz])))));
        current.set(String(p.target), obj);
        state.lastBy.set(player, obj.id);
        ok(`I put a door on the ${obj.name}`, { objectId: obj.id, position: [door[0][0] + 0.5, door[0][1] + 1, door[0][2] + 0.5] });
        break;
      }
      case 'add_furniture': {
        // In survival, "make me a chair" with no building in mind is for the bag.
        const made = namedPieces(ctx.said ?? '');
        if (ctx.pip && bag && made.length === 1 && /\b(make|craft) me\b/i.test(ctx.said!) && !/\b(in|into|inside|to|here|house|cabin|tower)\b/i.test(ctx.said!)) {
          const { piece, cloth, count } = made[0];
          const { give, ...done } = ctx.pip.act('craft_item', { item: pieceItem(piece, cloth ?? 'white'), count: count ?? 1 });
          out.results.push({ action: 'craft_item', ...done });
          break;
        }
        const target = p.where === null ? buildingFor(state, ctx, player) : object(p.where);
        if (!target) { fail(p.where === null ? "I don't see a house of mine close by. Ask me to build one first" : "I can't find that any more"); break; }
        if (target.natural) { fail(`A ${target.name} has no room for furniture`); break; }
        if (p.where === null) mendObject(state, target);
        const plan = planFurniture(state, target, wantedPieces(ctx.said ?? '', String(p.piece), String(p.colour)), ctx.view.pos, bag);
        if (typeof plan === 'string') { fail(plan); break; }
        own = target;
        const obj = state.amend(target, plan.edits, step);
        current.set(String(p.where), obj);
        state.lastBy.set(player, obj.id);
        const missed = plan.missed.length ? `. There was no room for the ${plan.missed.map((m) => (m === 'floor_lamp' ? 'lamp' : m)).join(' or the ')}` : '';
        ok(`I put ${described(plan.placed)} in the ${obj.name}${missed}`, { objectId: obj.id, position: [plan.edits[0][0] + 0.5, plan.edits[0][1] + 0.5, plan.edits[0][2] + 0.5] });
        break;
      }
      case 'set_time': {
        const next = TIMES[String(p.time)];
        tx.time = [tx.time?.[0] ?? state.time, next];
        ctx.pip?.moved();
        state.setTime(next);
        out.timeChanged = true;
        ok(`I made it ${String(p.time)}`);
        break;
      }
      case 'set_weather': {
        if (!state.weatherOn) { fail('Weather is switched off in the menu'); break; }
        const next = String(p.weather) as Weather;
        tx.weather = [tx.weather?.[0] ?? state.weather.kind, next];
        ctx.pip?.moved();
        state.setWeather(next);
        const here = fallsAt(state.seed, state.gen, Math.floor(ctx.view.pos[0]), Math.floor(ctx.view.pos[2]));
        ok(next === 'clear' ? 'I made the sky clear' : !here ? `I made it ${next === 'storm' ? 'storm' : 'rain'}, but none falls here in the desert`
          : next === 'storm' ? 'I made a storm with soft thunder' : here === 'snow' ? 'I made it snow, because it is cold here' : 'I made it rain');
        break;
      }
      case 'teleport_player': {
        const to = place(p.to)!;
        out.teleport = [to[0] + 0.5, state.ground(Math.floor(to[0]), Math.floor(to[2])) + 1, to[2] + 0.5];
        ok('I zapped you there', { position: out.teleport });
        break;
      }
      case 'give_block':
        if (bag) { fail("in survival you collect blocks yourself, so I can't give you one"); break; }
        out.give = blockIds[String(p.block)];
        ok(`I put ${label(String(p.block))} in your hand`);
        break;
      case 'undo_last':
      case 'redo_last': {
        const redo = v.action === 'redo_last';
        const kept = ctx.pip?.refuseUndo();
        if (kept) { fail(kept); break; }
        const next = state.peek(player, redo);
        if (next) mendChange(state, next, !redo);
        // A carried chest stands where this change left air, as far as the price is concerned.
        const stands = new Set((next?.carried ?? []).map((pair) => String(pair[redo ? 0 : 1])));
        // What was placed by hand since stays, so it counts as changed.
        const without = (x: number, y: number, z: number) =>
          (stands.has(String([x, y, z])) || state.hands.since(x, y, z, state.get(x, y, z), next?.seq ?? 0) ? B.air : state.get(x, y, z));
        const refusal = next && (replayProblem(state, next, !redo) ?? (bag ? settleReplay(bag, next, !redo, without) : null));
        if (refusal) { fail(refusal); break; }
        const done = state.step(player, redo);
        if (!done) { fail(`There's nothing for me to ${redo ? 'redo' : 'undo'}`); break; }
        // Undone or redone for free, so the next time it is paid for like a creative change.
        if (!bag) delete done.spent;
        if (done.time) out.timeChanged = true;
        ok(redo ? 'I brought it back' : 'I put it back how it was');
        break;
      }
      case 'attack':
      case 'bring_animal':
      case 'find_animal':
      case 'find_place':
      case 'stop_fighting':
      case 'craft_item':
      case 'pip_gear': {
        if (!ctx.pip) { fail("I can't do that here"); break; }
        const { give, ...done } = ctx.pip.act(v.action, p);
        if (give !== undefined) out.give = give;
        out.results.push({ action: v.action, ...done });
        break;
      }
      default:
        fail("I don't know how to do that yet");
    }
    // Where a chest was put back, nothing has changed.
    if (step.kept) {
      const same = new Set(step.kept.map(String));
      step.changes = step.changes.filter(([x, y, z]) => !same.has(String([x, y, z])));
    }
    if (!step.changes.length && !step.added.length && !step.removed.length && !step.carried?.length) { putDown(state, lifted); continue; }
    const result = out.results.at(-1)!;
    // What was taken down has to go back if the change didn't come off.
    if (fixtures.length && !result.ok) problem ??= result.message;
    let returned = false;
    problem ??= overwritten(state, step.changes);
    // Clearing a space and taking something down are asked for by name.
    if (v.action !== 'clear_area' && v.action !== 'remove_object') problem ??= handLost(state, step.changes, own, carried);
    if (!problem && bag) ({ problem, returned } = settle(bag, { ...step, changes: step.changes.filter((c) => !free.has(c)) }, tx, v.action === 'clear_area'));
    if (problem) {
      state.revert(step);
      // Worked out now that the world is as it was.
      if (offer) problem += offer();
      putDown(state, lifted);
      current = before.current;
      if (before.last) state.lastBy.set(player, before.last); else state.lastBy.delete(player);
      out.results[out.results.length - 1] = { action: call.action, ok: false, message: problem };
      continue;
    }
    if (bag) freeLeaves(state, step);
    after?.();
    if (returned && result.ok) result.message += ' and put the spare blocks in your bag';
    if (put.back.length) {
      const items = put.back.map((b) => b.item);
      if (!bag) result.message += `. There was no place left for ${yours(items)}, so I took ${items.length > 1 ? 'them' : 'it'} down`;
      else {
        let full = false;
        for (const { item, at } of put.back) {
          if (addItem(bag, { item, count: 1 })) { out.spill.push({ item, at }); full = true; }
          // Given, as far as undo is concerned.
          (tx.spent ??= {})[item] = (tx.spent[item] ?? 0) - 1;
        }
        result.message += full ? `. Your bag was full, so ${yours(items)} ${items.length > 1 ? 'are' : 'is'} on the ground` : `. I put ${yours(items)} back in your bag`;
      }
    }
    out.stages.push(...stages);
    ctx.pip?.moved();
    tx.changes.push(...step.changes);
    tx.added.push(...step.added);
    tx.removed.push(...step.removed);
    if (step.handMoved) (tx.handMoved ??= []).push(...step.handMoved);
    if (step.kept) (tx.kept ??= []).push(...step.kept);
    for (const [from, to, quarters = 0] of step.carried ?? []) {
      // Moved twice in one go counts as one move.
      const earlier = tx.carried?.find((pair) => String(pair[1]) === String(from));
      if (earlier) { earlier[1] = to; earlier[2] = (earlier[2] ?? 0) + quarters; }
      else (tx.carried ??= []).push([from, to, quarters]);
    }
  }
  state.commit(tx);
  return out;
}
