/**
 * Turning a tree or build where it stands. Every block turns with it, along with what was put in or on it by hand;
 * a build made of parts gets its ground made ready again (plan-build.ts). It is all or nothing: a string says why not.
 */
import {
  B, BLOCKS, FACINGS, HEIGHT, closedForm, inTheWay, isCrop, isFlower, isLeaves, isPlant, isSolid, turnBlock, turnColumn,
  type Edit, type Vec3,
} from '@speech-craft/shared';
import { boxKind } from './containers';
import { movePlan } from './plan-build';
import type { GameState, Recipe, Transaction, WorldObject } from './state';

/** Kinds that lie on the land as it is, so they are drawn again the new way instead. */
const FOLLOWS_LAND = new Set(['path', 'river_segment', 'flowers', 'forest_patch', 'fence_pen', 'hill']);

/** The way named right after "turn", which the offline rules can't tell: to them "left" and "right" are places. */
export const saidWay = (said: string): string | undefined =>
  /\b(?:turn|rotate|spin)\b(?:(?!\band\b)[^.,])*?\b(left|right|around)\b(?! (?:there|here|now))/i.exec(said)?.[1]?.toLowerCase();

/**
 * How many quarters clockwise a way of turning is. "Left" takes the side the player sees round to their left.
 * "Toward me" puts the front, where the builder first saw it, on the player's side.
 */
export function quartersFor(obj: WorldObject, way: string, [px, , pz]: Vec3): number | string {
  if (way !== 'toward_me') return way === 'left' ? 1 : way === 'around' ? 2 : 3;
  const facing = obj.recipe?.args.facing;
  if (!facing) return `A ${obj.name} looks the same from every side. Ask me to turn it left or right`;
  const dx = obj.center[0] + 0.5 - px;
  const dz = obj.center[1] + 0.5 - pz;
  const wanted = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : dz > 0 ? 's' : 'n';
  return (FACINGS.indexOf(wanted) - FACINGS.indexOf(facing) + 4) % 4 || `The ${obj.name} is facing you already`;
}

const key = ([x, y, z]: readonly number[]) => `${x},${y},${z}`;

export interface Turned {
  obj: WorldObject;
  stages: Vec3[][];
  /** What was placed by hand and has been carried round with it: where each is now, and where it was. */
  carried: { from: Vec3; to: Edit }[];
  /** Where a block that was at `at` is now. */
  shift: (at: Vec3) => Vec3;
}

/** Why turned blocks can't go where they would, or null. Cells the object has itself are its to use. */
function noRoom(state: GameState, obj: WorldObject, blocks: readonly Edit[], own: ReadonlySet<string>, body: Vec3): string | null {
  for (const [x, y, z, b] of blocks) {
    if (b === B.air) continue;
    if (y < 1 || y >= HEIGHT) return `There isn't room to turn the ${obj.name} here`;
    const there = state.get(x, y, z);
    if (there === B.air || own.has(key([x, y, z]))) continue;
    const owner = state.ownerOf(x, y, z);
    const theirs = owner && owner.id !== obj.id && !['flowers', 'path', 'fill'].includes(owner.kind);
    const byHand = y > obj.baseY && there !== b && there !== B.water && !isFlower(there) && !isLeaves(there) && state.world.placed(x, y, z);
    if (theirs || byHand || isPlant(there) || isCrop(there) || boxKind(there)) return `There isn't room to turn the ${obj.name}: ${theirs ? `the ${owner.name}` : 'something'} is in the way`;
  }
  const fresh = blocks.filter(([x, y, z, b]) => b !== B.air && state.get(x, y, z) !== b);
  return inTheWay(state.get, fresh, body, 0.6, 1.8) ? "You're where it would go. Step back a bit and ask me again" : null;
}

/** What someone has added to it by hand: blocks inside, doors in the walls, torches on them and flags on top. */
function addedByHand(state: GameState, obj: WorldObject): Edit[] {
  const wanted = new Map(obj.cells.map((c) => [key(c), c[3]]));
  const found = new Map<string, Edit>();
  const look = (x: number, y: number, z: number, only: (b: number) => boolean = () => true) => {
    const b = state.get(x, y, z);
    const owner = state.ownerOf(x, y, z);
    if (b === B.air || isPlant(b) || isCrop(b) || boxKind(b) || (owner && owner.id !== obj.id) || !state.world.placed(x, y, z) || !only(b)) return;
    found.set(key([x, y, z]), [x, y, z, b]);
  };
  const attached = (b: number) => !!BLOCKS[b]?.shape || !!BLOCKS[b]?.furniture;
  for (const [x, y, z, want] of obj.cells) {
    if (closedForm(state.get(x, y, z)) !== closedForm(want)) look(x, y, z);
    if (!isSolid(want) || y <= obj.baseY) continue;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
      if (!wanted.has(key([x + dx, y + dy, z + dz]))) look(x + dx, y + dy, z + dz, dy ? undefined : attached);
    }
  }
  return [...found.values()].sort((a, b) => a[1] - b[1]);
}

/** `generate` draws a recipe again, and `body` is the player, who is not built over. */
export function turnObject(
  state: GameState, obj: WorldObject, quarters: number, player: string, tx: Transaction, body: Vec3, generate: (r: Recipe) => Edit[],
): Turned | string {
  const [cx, cz] = obj.center;
  const shift = ([x, y, z]: Vec3): Vec3 => { const [nx, nz] = turnColumn(x, z, cx, cz, quarters); return [nx, y, nz]; };
  const turned = ([x, y, z, b]: Edit): Edit => [...shift([x, y, z]), turnBlock(b, quarters)];
  const recipe = obj.recipe && (() => {
    const { args } = obj.recipe;
    const [x, z] = turnColumn(args.x, args.z, cx, cz, quarters);
    return { ...obj.recipe, args: { ...args, x, z, facing: FACINGS[(FACINGS.indexOf(args.facing) + quarters) % 4] } };
  })();
  const extras = addedByHand(state, obj);
  const added = new Set(extras.map(key));

  // Every cell of it as it is now. What was dug out stays dug out, and the old earth underneath is left behind.
  const own = new Set<string>();
  const cells: Edit[] = [];
  const lowest = new Map<string, Edit>();
  for (const [x, y, z, want] of obj.cells) {
    const now = state.get(x, y, z);
    const same = closedForm(now) === closedForm(want);
    const owner = state.ownerOf(x, y, z);
    if (!same && now !== B.air && !added.has(key([x, y, z]))) continue;
    if (!owner || owner.id === obj.id) own.add(key([x, y, z]));
    const b = same ? now : B.air;
    if (b !== B.air && b !== B.water && !isFlower(b)) {
      const column = `${x},${z}`;
      if (y < (lowest.get(column)?.[1] ?? HEIGHT)) lowest.set(column, [x, y, z, b]);
    }
    if (!(y < obj.baseY && (b === B.dirt || b === B.cobble))) cells.push([x, y, z, b]);
  }
  for (const [x, y, z] of extras) own.add(key([x, y, z]));
  const moved = cells.map(turned);
  const hand = extras.map(turned);
  const carried = extras.flatMap(([x, y, z, b]) => (state.byHand(x, y, z) ? [{ from: [x, y, z] as Vec3, to: turned([x, y, z, b]) }] : []));
  const drawnAgain = !!recipe && recipe.type !== 'plan' && (recipe.type === 'area' || FOLLOWS_LAND.has(recipe.kind));
  if (!drawnAgain) {
    const problem = noRoom(state, obj, [...moved, ...hand], own, body);
    if (problem) return problem;
  }

  // Lifted out first, and counted as taken back.
  const from = tx.changes.length;
  for (const [x, y, z] of extras) state.set(x, y, z, B.air, tx);
  (tx.restored ??= []).push(...tx.changes.slice(from));

  let made: { obj: WorldObject; stages: Vec3[][] };
  if (recipe?.plan) made = movePlan(state, obj, cx, cz, player, tx, false, quarters);
  else {
    state.erase(obj, tx);
    let blocks = moved;
    if (drawnAgain) {
      blocks = generate(recipe);
      const problem = noRoom(state, obj, [...blocks, ...hand], own, body);
      if (problem) return problem;
    }
    // Air that was dug out never takes away what was placed by hand.
    const all = new Map(blocks.filter(([x, y, z, b]) => b !== B.air || (!state.ownerOf(x, y, z) && !state.byHand(x, y, z))).map((c) => [key(c), c]));
    // What stood on the ground still does, unless it is over water now.
    if (!drawnAgain && !obj.natural) {
      for (const at of lowest.values()) {
        if (at[1] > obj.baseY + 1) continue;
        const [x, y, z] = shift([at[0], at[1], at[2]]);
        const ground = state.ground(x, z);
        if (state.get(x, ground + 1, z) === B.water) continue;
        for (let v = ground + 1; v < y; v++) if (!isSolid(state.get(x, v, z)) && !state.byHand(x, v, z)) all.set(key([x, v, z]), [x, v, z, B.dirt]);
      }
    }
    const next = state.stamp([...all.values()].sort((a, b) => a[1] - b[1]), {
      kind: obj.kind, name: obj.name, by: player, natural: obj.natural, baseY: obj.baseY, center: obj.center, recipe,
    }, tx, obj.id.startsWith('tree@') ? state.newId() : obj.id);
    made = { obj: next, stages: [] };
  }
  for (const [x, y, z, b] of hand) state.set(x, y, z, b, tx);
  return { ...made, carried, shift };
}
