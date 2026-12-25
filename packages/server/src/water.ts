/**
 * Where water flows. A cell that may have to change waits in the state's `stirred`; features/water.ts works through them.
 * Sources lie still until something beside them is changed, and only air is ever filled, so nothing is washed away.
 */
import { B, FALLING, FLOW_REACH, SIDES, WATER, WATER_REACH, isFlow, isWet, type GetBlock, type Vec3 } from '@speech-craft/shared';
import type { Change, GameState, WorldObject } from './state';

/** Whether there is water near enough to keep the soil here wet, flowing or not. */
export function wetAt(get: GetBlock, x: number, y: number, z: number): boolean {
  for (let dx = -WATER_REACH; dx <= WATER_REACH; dx++) {
    for (let dz = -WATER_REACH; dz <= WATER_REACH; dz++) {
      for (let dy = -1; dy <= 1; dy++) if (isWet(get(x + dx, y + dy, z + dz))) return true;
    }
  }
  return false;
}

const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const AROUND: readonly Vec3[] = [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]];

/** Has a cell worked out a little later, if anything could happen in it. */
function wake(state: GameState, x: number, y: number, z: number, keep?: ReadonlySet<string>): void {
  const b = state.wet(x, y, z);
  if (!isFlow(b)) {
    if (b !== B.air || keep?.has(key(x, y, z))) return;
    if (!isWet(state.wet(x, y + 1, z)) && !SIDES.some(([dx, dz]) => isWet(state.wet(x + dx, y, z + dz)))) return;
  }
  const at = key(x, y, z);
  if (!state.stirred.has(at) && state.stirred.size < WATER.waiting) state.stirred.set(at, state.waterTick + WATER.ticks);
}

/** A cell has changed: what is beside it, and what rests on those, may now be different. */
export function spread(state: GameState, x: number, y: number, z: number, keep?: ReadonlySet<string>): void {
  for (const [dx, dy, dz] of AROUND) wake(state, x + dx, y + dy, z + dz, keep);
  for (const [dx, dz] of SIDES) wake(state, x + dx, y + 1, z + dz, keep);
}

/**
 * Blocks changed by a player, Pip or a raid. Water flows from a source only when a block beside the source changes.
 * `made` is what Pip has just put there: it stays as it was made, and its water lies still until something else changes.
 */
export function stir(state: GameState, changes: readonly Change[], made?: readonly WorldObject[]): void {
  if (!state.flowOn) return;
  const keep = new Set<string>();
  const still = new Set<string>();
  if (made) {
    for (const obj of made) for (const [x, y, z] of obj.cells) keep.add(key(x, y, z));
    for (const [x, y, z, , next] of changes) {
      if (next !== B.water) continue;
      still.add(key(x, y, z));
      for (const [dx, dy, dz] of AROUND) keep.add(key(x + dx, y + dy, z + dz));
    }
  }
  /** A source beside a change: the places it could run into. */
  const open = (x: number, y: number, z: number) => {
    for (const [dx, dy, dz] of AROUND) if (dy <= 0) wake(state, x + dx, y + dy, z + dz, keep);
  };
  for (const [x, y, z, previous, next] of changes) {
    // Only what opens or closes a way, or moves water itself, matters.
    if (next !== B.water && previous !== B.water && (previous === B.air) === (next === B.air)) continue;
    if (still.has(key(x, y, z))) continue;
    // The cell itself, and water already running beside it. Air further off is left to the water to find.
    wake(state, x, y, z, keep);
    if (next === B.water) open(x, y, z);
    // Water that now rests on a block, or no longer does, turns sideways or stops.
    if (isFlow(state.wet(x, y + 1, z))) for (const [dx, dz] of SIDES) wake(state, x + dx, y + 1, z + dz, keep);
    for (const [dx, dy, dz] of AROUND) {
      const at = key(x + dx, y + dy, z + dz);
      const b = state.wet(x + dx, y + dy, z + dz);
      if (isFlow(b)) wake(state, x + dx, y + dy, z + dz, keep);
      else if (b === B.water && !still.has(at)) open(x + dx, y + dy, z + dz);
    }
  }
}

const pools = new WeakMap<WorldObject, number>();

/** The level of the pools and moats of something Pip made: the highest that has half as much water as the fullest. */
export function poolTop(obj: WorldObject): number {
  let top = pools.get(obj);
  if (top === undefined) {
    const levels = new Map<number, number>();
    for (const [, y, , b] of obj.cells) if (b === B.water) levels.set(y, (levels.get(y) ?? 0) + 1);
    const most = Math.max(0, ...levels.values());
    pools.set(obj, (top = Math.max(-1, ...[...levels].filter(([, n]) => n * 2 >= most).map(([y]) => y))));
  }
  return top;
}

/**
 * Water that Pip stood up above its pools, such as a falling sheet or the jet of a fountain. It never runs sideways or
 * down, whatever is dug or built beside it, so that it keeps its shape. Water that somebody poured there does.
 */
export function held(state: GameState, x: number, y: number, z: number): boolean {
  const obj = state.ownerOf(x, y, z);
  return !!obj && y > poolTop(obj) && !state.byHand(x, y, z);
}

/** What should be in a cell of air or flowing water, going by what is round it: air, or a flow. */
export function flowAt(get: GetBlock, x: number, y: number, z: number, keeps: (x: number, y: number, z: number) => boolean = () => false): number {
  const above = get(x, y + 1, z);
  if (isFlow(above) || (above === B.water && !keeps(x, y + 1, z))) return FALLING;
  let level = FLOW_REACH + 1;
  for (const [dx, dz] of SIDES) {
    const b = get(x + dx, y, z + dz);
    if (!isWet(b) || (b === B.water && keeps(x + dx, y, z + dz))) continue;
    // Water runs sideways only from where it can't fall. Sources also rest on sources; a splash into a pool doesn't spread.
    const under = get(x + dx, y - 1, z + dz);
    if (under === B.air || isFlow(under) || (under === B.water && b !== B.water)) continue;
    level = Math.min(level, b === B.water || b === FALLING ? 1 : b - 230 + 1);
  }
  return level <= FLOW_REACH ? 230 + level : B.air;
}
