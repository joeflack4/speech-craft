/** Flowing water on the server: the switch, working out the waiting cells a few at a time, and the buckets. */
import { B, BUCKET, CHUNK_SIZE, WATER, WATER_BUCKET, WATER_SETTINGS, isFlow, type Vec3 } from '@speech-craft/shared';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, copySlots, sendBag } from '../inventory';
import { FULL, blockFull } from '../caps';
import { flowAt, held } from '../water';
import { heldSlot } from './survival';

/** How far from the eyes to the middle of the water that can be scooped up. */
const REACH = 7;

const flows = (game: Game) => game.options<{ on: boolean }>(WATER_SETTINGS).on;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const chunk = (v: number) => Math.floor(v / CHUNK_SIZE);

/** Whether the world, and the land round every player who is near, has room for one more cell of flowing water. */
function room(game: Game, x: number, z: number): boolean {
  const { world } = game.state;
  if (world.flowTotal >= WATER.world) return false;
  return game.players.every((p) => {
    const [px, pz] = [chunk(p.pos[0]), chunk(p.pos[2])];
    if (Math.abs(chunk(x) - px) > 2 || Math.abs(chunk(z) - pz) > 2) return true;
    let near = 0;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) near += world.flowsIn(px + dx, pz + dz);
    return near < WATER.near;
  });
}

/** One tick of water: the cells that are due, in the order they were woken, and no more than the budget. */
export function runWater(game: Game): void {
  const { state } = game;
  state.waterTick++;
  if (!state.flowOn || !state.stirred.size) return;
  const players = game.players;
  const keeps = (x: number, y: number, z: number) => held(state, x, y, z);
  let done = 0;
  for (const [key, due] of state.stirred) {
    if (done >= WATER.budget) break;
    if (due > state.waterTick) continue;
    const [x, y, z] = key.split(',').map(Number);
    // Far from everyone it waits.
    if (!players.some((p) => Math.hypot(p.pos[0] - x, p.pos[2] - z) <= WATER.range)) continue;
    state.stirred.delete(key);
    const now = state.wet(x, y, z);
    if (now !== B.air && !isFlow(now)) continue;
    done++;
    const next = flowAt(state.wet, x, y, z, keeps);
    if (next !== now && (now !== B.air || room(game, x, z))) state.flow(x, y, z, next);
  }
}

/** Switched off, the flowing water goes, and only the sources are left, as before there was any. */
function dryUp(game: Game): void {
  const { state } = game;
  for (const [x, y, z] of [...state.world.flowCells()]) state.flow(x, y, z, B.air);
  state.stirred.clear();
}

/** Takes a source into a bucket. In creative it is simply taken away. */
registerClientMessage('water:scoop', (game, player, data) => {
  const { block } = (data && typeof data === 'object' ? data : {}) as { block?: unknown };
  if (player.vitals.dead || !Array.isArray(block) || block.length !== 3 || !block.every((n) => Number.isInteger(n) && Math.abs(n) <= 1e6)) return;
  const [x, y, z] = block as Vec3;
  const eyes = game.eyes(player);
  if (game.getBlock(x, y, z) !== B.water || Math.hypot(x + 0.5 - eyes[0], y + 0.5 - eyes[1], z + 0.5 - eyes[2]) > REACH) return;
  // Taking water from the land is a change to it like any other.
  if (blockFull(game.state, x, y, z)) return hint(game, player, `${FULL.world}.`);
  if (game.settings.mode !== 'survival') { game.setBlock(x, y, z, B.air); return; }
  const bag = bagOf(game, player);
  const slot = heldSlot(player);
  if (bag[slot]?.item !== BUCKET) return;
  const next = copySlots(bag);
  if (!--next[slot]!.count) next[slot] = { item: WATER_BUCKET, count: 1 };
  else if (addItem(next, { item: WATER_BUCKET, count: 1 })) return hint(game, player, 'Your bag is full.');
  if (!game.setBlock(x, y, z, B.air)) return;
  bag.splice(0, bag.length, ...next);
  sendBag(game, player);
});

/** How much water each player may still pour just now. */
const pours = new WeakMap<GamePlayer, { left: number; at: number }>();

registerSystem({
  id: 'water',
  start(game) { game.state.flowOn = flows(game); },
  settingsChanged(game) {
    const on = flows(game);
    if (game.state.flowOn && !on) dryUp(game);
    game.state.flowOn = on;
  },
  tick: runWater,
  allowEdit(game, player, [x, y, z, block]) {
    // Flowing water can't be put down or dug: it comes from its source and goes with it.
    if (isFlow(block) || (block === B.air && isFlow(game.getBlock(x, y, z)))) return false;
    if (block !== B.water || game.players.length < 2) return;
    const pour = pours.get(player) ?? { left: WATER.pour, at: game.clock };
    pours.set(player, pour);
    pour.left = Math.min(WATER.pour, pour.left + (game.clock - pour.at) * WATER.pourRate);
    pour.at = game.clock;
    if (pour.left < 1) { hint(game, player, 'Not so much water at once!'); return false; }
    pour.left--;
  },
  edited(game, player, edit) {
    if (game.settings.mode !== 'survival' || edit[3] !== B.water) return;
    const bag = bagOf(game, player);
    const slot = heldSlot(player);
    if (!bag[slot]) bag[slot] = { item: BUCKET, count: 1 };
    else addItem(bag, { item: BUCKET, count: 1 });
    sendBag(game, player);
  },
});
