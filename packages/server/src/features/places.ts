/**
 * The places to find, in play: the treasure that goes into their chests the first time, and putting them on the map of
 * whoever comes by.
 */
import { B, buildPlace, placesNear, hash, unturned, type Place, type Stack, type Vec3 } from '@speech-craft/shared';
import { boxAt, chestCells } from '../containers';
import type { Game, GamePlayer } from '../game';
import { registerSystem } from '../hooks';
import { markFound } from './map';

/** What a chest may hold, as [item, fewest, most, how likely next to the others]. Useful, but not a fortune. */
type Loot = [string, number, number, number][];
const EVERY: Loot = [['bread', 2, 4, 10], ['apple', 2, 4, 8], ['torch', 4, 8, 9], ['coal', 3, 6, 8], ['planks', 6, 16, 7], ['stick', 3, 8, 5]];
const MORE: Record<Place['kind'], Loot> = {
  camp: [['boat', 1, 1, 3], ['goldtuft_seeds', 3, 5, 4], ['wool_white', 2, 4, 3]],
  ruins: [['iron', 1, 2, 4], ['brick', 4, 10, 3], ['glass', 3, 6, 3]],
  mine: [['raw_iron', 2, 4, 6], ['iron', 1, 3, 4], ['ladder', 3, 6, 3], ['stone_pickaxe', 1, 1, 3], ['diamond', 1, 1, 1]],
  room: [['iron', 2, 3, 5], ['lamp', 1, 2, 4], ['lanternstone', 1, 2, 3], ['diamond', 1, 2, 2]],
  village: [['moonroot_seeds', 3, 5, 4], ['goldtuft_seeds', 3, 5, 4], ['egg', 2, 3, 3], ['lamp', 1, 2, 3]],
};

/** The same things in the same slots for the same seed. */
export function treasure(seed: number, kind: Place['kind'], [x, y, z]: Vec3, slots: number): (Stack | null)[] {
  let n = 0;
  const roll = () => hash(seed + 600 + n++ * 17, x, y, z);
  const out: (Stack | null)[] = Array.from({ length: slots }, () => null);
  const left: Loot = [...EVERY, ...MORE[kind]];
  for (let picks = 3 + Math.floor(roll() * 3); picks > 0; picks--) {
    let at = roll() * left.reduce((sum, l) => sum + l[3], 0);
    const i = left.findIndex((l) => (at -= l[3]) < 0);
    const [[item, low, high]] = left.splice(Math.max(0, i), 1);
    let slot = Math.floor(roll() * slots);
    while (out[slot]) slot = (slot + 1) % slots;
    out[slot] = { item, count: low + Math.floor(roll() * (high - low + 1)) };
  }
  return out;
}

const opened = (game: Game) => game.data<{ opened: string[] }>('places', () => ({ opened: [] })).opened;

/** Fills a place's chest the first time anyone lays a hand on it. */
function fill(game: Game, at: Vec3): void {
  const { state } = game;
  if (unturned(state.get(...at)) !== B.chest) return;
  // A second chest set beside it makes a big one, which opens from either.
  for (const cell of chestCells(state, at)) {
    const key = String(cell);
    if (opened(game).includes(key)) continue;
    const place = placesNear(state.seed, state.gen, cell[0], cell[2], 48).find((p) => buildPlace(state.seed, p).chests.some((c) => String(c) === key));
    if (!place) continue;
    opened(game).push(key);
    const box = boxAt(state, 'chest', cell);
    if (!box.slots.some(Boolean)) box.slots.splice(0, box.slots.length, ...treasure(state.seed, place.kind, cell, box.slots.length));
    game.markDirty();
  }
}

/** How far a player is from a place: from its edge, or from the way down for one under the ground. */
function away(p: Place, x: number, z: number): number {
  if (p.kind === 'mine' || p.kind === 'room') return Math.hypot(p.x + 0.5 - x, p.z + 0.5 - z) - 6;
  const [x0, z0, x1, z1] = p.box;
  return Math.hypot(Math.max(x0 - x, 0, x - x1 - 1), Math.max(z0 - z, 0, z - z1 - 1));
}

interface Scratch { wait: number; in: Map<GamePlayer, string> }
const scratch = (game: Game) => game.scratch<Scratch>('places', () => ({ wait: 0, in: new Map() }));

registerSystem({
  id: 'places',
  useBlock(game, player, at) {
    const [ex, ey, ez] = game.eyes(player);
    if (Math.hypot(at[0] + 0.5 - ex, at[1] + 0.5 - ey, at[2] + 0.5 - ez) <= 7) fill(game, at);
  },
  // Before the chest is broken, so that what was in it comes along.
  allowEdit(game, _player, [x, y, z]) { fill(game, [x, y, z]); },
  tick(game, dt) {
    const s = scratch(game);
    if ((s.wait += dt) < 1) return;
    s.wait = 0;
    for (const player of game.players) {
      const [x, , z] = player.pos;
      let village = '';
      for (const p of placesNear(game.state.seed, game.state.gen, x, z, 64)) {
        const far = away(p, x, z);
        if (far <= 8) markFound(game, player, { id: p.id, kind: p.kind, name: p.name, x: p.x, z: p.z });
        if (far <= 0 && p.kind === 'village') village = p.name;
      }
      if (village && s.in.get(player) !== village) game.tell('survival:hint', `Welcome to ${village}! It is safe and friendly here.`, player);
      s.in.set(player, village);
    }
  },
  playerLeft(game, player) { scratch(game).in.delete(player); },
});
