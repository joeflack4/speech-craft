/**
 * Items lying on the ground. Drop them with `dropItem`; walking close picks them up, in survival. Ordinary ones go after
 * a while. Those that fell from a player's bag (`owner`) stay until someone picks them up.
 */
import { isWet, DROPPED_ITEM, HEIGHT, bumps, entityKind, itemDef, type Stack, type Vec3 } from '@speech-craft/shared';
import { CAPS, FULL } from './caps';
import type { Entity, Game, GamePlayer } from './game';
import { registerBehaviour, registerSystem } from './hooks';
import { addItem, bagOf, recordOf, sendBag } from './inventory';
import { moveBody } from './physics';

/** More ordinary ones than this, and the oldest goes. Bags don't count. */
export const MAX_DROPS = 100;
/** Counted only while a player is near enough for the world there to move. */
export const DROP_SECONDS = 300;
const MERGE_RANGE = 1.5;
/** So that something just dropped is seen before it is picked up. */
const WAIT = 0.5;
const BAG_WAIT = 1;

export interface DropOptions {
  /** The player whose bag this fell from: it never goes by itself, and they are shown where it is. */
  owner?: string;
  /** Blocks a second, to scatter them. */
  velocity?: Vec3;
  /** Seconds before anyone can pick it up, if longer than usual. */
  wait?: number;
}

const size = entityKind(DROPPED_ITEM)!;
const half = size.width / 2;
const free = (game: Game, [x, y, z]: Vec3) => !bumps(game.state.get, x - half, y, z - half, x + half, y + size.height, z + half);

/** The nearest place to `pos` where an item can be, inside the world and not inside a block. */
function reachable(game: Game, pos: Vec3): Vec3 {
  let [x, y, z] = pos.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) ? pos : game.spawnPoint;
  // Fallen out of the world: up to the ground above.
  if (y < 1) y = game.state.ground(Math.floor(x), Math.floor(z)) + 1;
  y = Math.min(y, HEIGHT - 1);
  if (free(game, [x, y, z])) return [x, y, z];
  const near: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) for (let dz = -3; dz <= 3; dz++) near.push([Math.floor(x) + dx + 0.5, Math.floor(y) + dy, Math.floor(z) + dz + 0.5]);
  const far = (p: Vec3) => Math.hypot(p[0] - x, p[1] - y, p[2] - z);
  const found = near.sort((a, b) => far(a) - far(b)).find((p) => p[1] >= 1 && free(game, p));
  if (found) return found;
  let hit = bumps(game.state.get, x - half, y, z - half, x + half, y + size.height, z + half);
  while (hit) {
    y = hit[4];
    hit = bumps(game.state.get, x - half, y, z - half, x + half, y + size.height, z + half);
  }
  return [x, y, z];
}

export const drops = (game: Game): Entity[] => game.entities.filter((e) => e.kind === DROPPED_ITEM);
const stackSize = (item: unknown) => itemDef(String(item))!.stack;

/** Whether two are the same thing, close enough to lie as one. */
function alike(game: Game, a: Entity, pos: Vec3, state: Entity['state']): boolean {
  return a.state.item === state.item && a.state.used === state.used && a.state.owner === state.owner
    && Math.abs(a.pos[1] - pos[1]) < 1 && Math.hypot(a.pos[0] - pos[0], a.pos[2] - pos[2]) <= MERGE_RANGE
    && game.canSee([a.pos[0], a.pos[1] + half, a.pos[2]], [pos[0], pos[1] + half, pos[2]]);
}

/** Moves as many as fit onto `onto`, and returns how many are left over. */
function pile(game: Game, onto: Entity, count: number): number {
  const n = Math.min(count, stackSize(onto.state.item) - (onto.state.count as number));
  if (n <= 0) return count;
  onto.state.count = (onto.state.count as number) + n;
  game.markDirty();
  return count - n;
}

/** Puts a stack on the ground at `pos`, or as near to it as there is room. */
export function dropItem(game: Game, pos: Vec3, stack: Stack, options: DropOptions = {}): void {
  if (!itemDef(stack.item) || !(stack.count >= 1)) return;
  const at = reachable(game, pos);
  const owner = options.owner?.toLowerCase();
  const state = { item: stack.item, ...(stack.used ? { used: stack.used } : {}), ...(owner ? { owner } : {}) } as Entity['state'];
  let left = Math.floor(stack.count);
  for (const other of drops(game)) {
    if (!alike(game, other, at, state)) continue;
    left = pile(game, other, left);
    other.age = 0;
    if (options.wait) other.memory.wait = options.wait;
    if (!left) return;
  }
  while (left > 0) {
    const count = Math.min(left, stackSize(stack.item));
    left -= count;
    if (!owner) {
      const loose = drops(game).filter((e) => !e.state.owner);
      if (loose.length >= MAX_DROPS) game.despawn(loose[0]);
    }
    const entity = game.spawn(DROPPED_ITEM, at, { state: { ...state, count } });
    if (entity && options.velocity) entity.vel = [...options.velocity];
    if (entity && options.wait) entity.memory.wait = options.wait;
  }
}

/** What is held on the cursor goes back into the bag, or to the ground as their own if there is no room. */
export function stow(game: Game, player: GamePlayer): void {
  const record = recordOf(game, player);
  const stack = record.cursor;
  if (!stack) return;
  delete record.cursor;
  const left = addItem(record.bag, stack);
  if (left) dropItem(game, player.pos, left, { owner: player.name });
  game.tell('cursor:held', null, player);
  sendBag(game, player);
}

/** Everything in a bag falls where its player is. */
export function dropBag(game: Game, player: GamePlayer): void {
  stow(game, player);
  const bag = bagOf(game, player);
  const stacks = bag.flatMap((s) => s ?? []);
  if (!stacks.length) return;
  if (drops(game).filter((e) => e.state.owner).length >= CAPS.fallen) { game.tell('survival:hint', FULL.fallen, player); return; }
  bag.fill(null);
  stacks.forEach((stack, i) => {
    // A small spread, so that the things can be told apart.
    const speed = 2 + (i % 3);
    dropItem(game, player.pos, stack, { owner: player.name, velocity: [Math.cos(i * 2.4) * speed, 3, Math.sin(i * 2.4) * speed] });
  });
  sendBag(game, player);
}

function move(item: Entity, game: Game, dt: number): void {
  const [x, y, z] = item.pos;
  if (y < 1) { item.pos = reachable(game, item.pos); item.vel = [0, 0, 0]; return; }
  const water = (h: number) => isWet(game.getBlock(Math.floor(x), Math.floor(y + h), Math.floor(z)));
  // Lying still on the top of the water, once it has come up.
  if (!water(half) && water(-0.1) && item.vel[1] >= 0 && free(game, item.pos)) { item.vel = [0, 0, 0]; return; }
  moveBody(game.state.wet, item, size.width, size.height, dt);
  const slow = Math.exp((item.onGround ? -10 : -2) * dt);
  for (const i of [0, 2]) item.vel[i] = Math.abs(item.vel[i]) < 0.1 ? 0 : item.vel[i] * slow;
}

const within = (player: GamePlayer, [x, y, z]: Vec3) => Math.hypot(player.pos[0] - x, player.pos[2] - z) < 1.3 && y - player.pos[1] > -0.8 && y - player.pos[1] < 2.2;

/** Gives it to the first who is close and has room. What doesn't fit stays. */
function pickUp(item: Entity, game: Game): void {
  const centre: Vec3 = [item.pos[0], item.pos[1] + half, item.pos[2]];
  for (const player of game.alive) {
    if (!within(player, item.pos)) continue;
    // Not through a wall.
    if (!game.canSee(game.eyes(player), centre) && !game.canSee([player.pos[0], player.pos[1] + 0.3, player.pos[2]], centre)) continue;
    const { item: id, count, used } = item.state as { item: string; count: number; used?: number };
    const left = addItem(bagOf(game, player), { item: id, count, ...(used ? { used } : {}) });
    if (left?.count === count) continue;
    sendBag(game, player);
    if (!left) { game.despawn(item); return; }
    item.state.count = left.count;
  }
}

registerBehaviour(DROPPED_ITEM, (item, game, dt) => {
  if (!itemDef(String(item.state.item))) return;
  if (!item.state.owner && item.age > DROP_SECONDS) { game.despawn(item); return; }
  move(item, game, dt);
  // Once a second, gather up others like it that have come near.
  if (item.age >= (item.memory.gather ?? 0)) {
    item.memory.gather = item.age + 1;
    for (const other of drops(game)) {
      if (other === item || !alike(game, other, item.pos, item.state)) continue;
      const left = pile(game, item, other.state.count as number);
      if (left === other.state.count) continue;
      item.age = Math.min(item.age, other.age);
      if (!left) game.despawn(other);
      else other.state.count = left;
    }
  }
  if (game.settings.mode === 'survival' && item.age > (item.memory.wait ?? (item.state.owner ? BAG_WAIT : WAIT))) pickUp(item, game);
});

// ---------- where your bag is ----------

const told = new WeakMap<GamePlayer, string>();

/** Tells each player where the nearest of what fell from their bag is, when that changes. */
function findBags(game: Game): void {
  const lying = drops(game).filter((e) => e.state.owner);
  for (const player of game.players) {
    const far = (e: Entity) => Math.hypot(...e.pos.map((v, i) => v - player.pos[i]));
    const mine = game.settings.mode === 'survival' ? lying.filter((e) => e.state.owner === player.name.toLowerCase()) : [];
    const nearest = mine.sort((a, b) => far(a) - far(b))[0];
    const at = nearest ? nearest.pos.map(Math.floor) : null;
    const text = JSON.stringify(at);
    if (text === (told.get(player) ?? 'null')) continue;
    told.set(player, text);
    game.tell('drops:bag', at, player);
  }
}

registerSystem({
  id: 'drops',
  playerJoined(game, player) { told.delete(player); findBags(game); },
  tick: findBags,
});
