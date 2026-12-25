/** Boats on the server: putting them down, getting in and out, checking each move, and picking them up again. */
import { B, BOAT, boatFits, isWet, seatOf, type Vec3 } from '@speech-craft/shared';
import type { Entity, Game, GamePlayer } from '../game';
import { registerBehaviour, registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, copySlots, sendBag, takeItems } from '../inventory';
import { forgetFall } from './survival';

/** How far a boat may be ahead of what its speed allows, for messages that arrive in bunches. */
const SLACK = 2;
/** A rower this far from their seat has been moved somewhere else. */
const GONE = 8;

interface Way { allow: number; at: number }
const ways = new WeakMap<Entity, Way>();

export const boats = (game: Game) => game.entities.filter((e) => e.kind === BOAT.kind);
const object = (data: unknown) => (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const survival = (game: Game) => game.settings.mode === 'survival';
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const SEATS = ['rider', 'guest'] as const;
const seatIn = (e: Entity, player: GamePlayer) => SEATS.find((seat) => e.state[seat] === player.id);
export const boatOf = (game: Game, player: GamePlayer): Entity | undefined => boats(game).find((e) => seatIn(e, player));

/** Takes a player out. Whoever sat behind takes the oars. */
export function leaveBoat(game: Game, player: GamePlayer): void {
  const boat = boatOf(game, player);
  if (!boat) return;
  if (boat.state.rider === player.id && boat.state.guest) boat.state.rider = boat.state.guest;
  else if (boat.state.rider === player.id) delete boat.state.rider;
  delete boat.state.guest;
  boat.vel = [0, 0, 0];
  forgetFall(player);
}

registerClientMessage('boats:place', (game, player, data) => {
  const { block } = object(data);
  if (player.vitals.dead || !Array.isArray(block) || block.length !== 3 || !block.every(Number.isInteger)) return;
  const [x, y, z] = block as Vec3;
  const at: Vec3 = [x + 0.5, y + BOAT.float, z + 0.5];
  const eyes = game.eyes(player);
  if (Math.hypot(at[0] - eyes[0], at[1] - eyes[1], at[2] - eyes[2]) > BOAT.reach) return;
  if (!isWet(game.getBlock(x, y, z)) || !boatFits(game.state.wet, ...at)) return hint(game, player, 'A boat needs open water.');
  if (boats(game).some((e) => flat(e.pos, at) < 1.2 && Math.abs(e.pos[1] - at[1]) < 1)) return hint(game, player, 'There is a boat there already.');
  if (boats(game).length >= BOAT.limit) return hint(game, player, 'There are enough boats in this world. Pick one up to use it here.');
  const bag = survival(game) ? bagOf(game, player) : undefined;
  if (bag && !bag.some((s) => s?.item === 'boat')) return hint(game, player, 'You need a boat. Make one from planks at a workbench.');
  if (!game.spawn(BOAT.kind, at, { yaw: player.yaw })) return hint(game, player, 'The world is too full for another boat just now.');
  if (bag) {
    takeItems(bag, 'boat', 1);
    sendBag(game, player);
  }
});

function board(boat: Entity, game: Game, player: GamePlayer): void {
  if (player.vitals.dead || seatIn(boat, player) || boatOf(game, player)) return;
  const seat = SEATS.find((s) => !boat.state[s]);
  if (!seat) return hint(game, player, 'This boat is full.');
  boat.state[seat] = player.id;
  player.pos = seatOf(boat.pos, boat.yaw, seat === 'guest');
  ways.set(boat, { allow: 1, at: game.clock });
  forgetFall(player);
  hint(game, player, seat === 'rider' ? 'W to row, Shift to get out.' : 'Enjoy the ride! Shift to get out.');
}

/** Whether every point of the way is open water. A boat that has been built round may still get out. */
function clear(game: Game, from: Vec3, to: Vec3): boolean {
  if (!boatFits(game.state.wet, ...from)) return boatFits(game.state.wet, ...to);
  const steps = Math.ceil(flat(from, to) / 0.3) || 1;
  for (let i = 1; i <= steps; i++) {
    if (!boatFits(game.state.wet, from[0] + ((to[0] - from[0]) * i) / steps, from[1], from[2] + ((to[2] - from[2]) * i) / steps)) return false;
  }
  return true;
}

registerClientMessage('boats:move', (game, player, data) => {
  const { x, z, yaw } = object(data);
  const boat = boatOf(game, player);
  if (!boat || boat.state.rider !== player.id || ![x, z, yaw].every((n) => typeof n === 'number' && Number.isFinite(n))) return;
  const way = ways.get(boat) ?? { allow: 1, at: game.clock };
  ways.set(boat, way);
  way.allow = Math.min(SLACK, way.allow + (game.clock - way.at) * BOAT.speed * 1.15);
  way.at = game.clock;
  const to: Vec3 = [x as number, boat.pos[1], z as number];
  const far = flat(boat.pos, to);
  if (far > way.allow || !clear(game, boat.pos, to)) return game.tell('boats:back', { id: boat.id, pos: boat.pos }, player);
  way.allow -= far;
  boat.vel = far > 0.05 ? [(to[0] - boat.pos[0]) * 8, 0, (to[2] - boat.pos[2]) * 8] : [0, 0, 0];
  boat.pos = to;
  boat.yaw = yaw as number;
  game.markDirty();
});

registerClientMessage('boats:leave', (game, player) => leaveBoat(game, player));

registerClientMessage('boats:pickup', (game, player, data) => {
  const boat = game.entity(String(object(data).id));
  if (!boat || boat.kind !== BOAT.kind || player.vitals.dead || flat(boat.pos, player.pos) > BOAT.reach) return;
  if (boat.state.rider || boat.state.guest) return hint(game, player, "Someone is in that boat.");
  if (survival(game)) {
    const bag = bagOf(game, player);
    const next = copySlots(bag);
    if (addItem(next, { item: 'boat', count: 1 })) return hint(game, player, 'Your bag is full. Make room for the boat first.');
    bag.splice(0, bag.length, ...next);
    sendBag(game, player);
  }
  game.despawn(boat);
});

/** When its water runs away, a boat comes down with it and rests on the ground; when water covers it, it comes up. */
function settle(game: Game, boat: Entity): void {
  const [x, y, z] = boat.pos;
  const at = (h: number) => game.getBlock(Math.floor(x), h, Math.floor(z));
  const feet = Math.floor(y);
  const under = Math.floor(y - 0.5);
  const to = isWet(at(feet)) && isWet(at(feet + 1)) ? y + 1 : isWet(at(under)) ? y : at(under) === B.air ? y - 1 : under + 1;
  if (to === y || to < 1) return;
  boat.pos = [x, to, z];
  game.markDirty();
}

registerBehaviour(BOAT.kind, { interact: board });

registerSystem({
  id: 'boats',
  // Nobody is aboard when a world opens.
  start(game) { for (const boat of boats(game)) for (const seat of SEATS) delete boat.state[seat]; },
  tick(game) {
    const players = new Map(game.players.map((p) => [p.id, p]));
    for (const boat of boats(game)) {
      if (game.state.flowOn) settle(game, boat);
      for (const seat of SEATS) {
        const id = boat.state[seat];
        if (!id) continue;
        const player = players.get(String(id));
        if (!player) { delete boat.state[seat]; continue; }
        const at = seatOf(boat.pos, boat.yaw, seat === 'guest');
        // Sent somewhere else, such as by Pip.
        if (flat(player.pos, at) > GONE) { leaveBoat(game, player); continue; }
        player.pos = at;
        forgetFall(player);
      }
      const way = ways.get(boat);
      if (way && game.clock - way.at > 0.4) boat.vel = [0, 0, 0];
    }
  },
  playerLeft(game, player) { leaveBoat(game, player); },
  playerDied(game, player) { leaveBoat(game, player); },
});
