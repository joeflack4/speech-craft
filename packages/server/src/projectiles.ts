/**
 * Things that fly in an arc, such as arrows. Each step is checked along its whole path, so however fast one goes it
 * can't skip over a wall or a thin target. Register a flying entity kind (`flies: true`), then `launch` one.
 */
import { B, BLOCKS, playerBox, rayBoxes, rayToEntity, raycast, type Box, type Faction, type Vec3, type World } from '@speech-craft/shared';
import type { Entity, Game, GamePlayer } from './game';
import { registerBehaviour, type HurtBy } from './hooks';
import { addItem, bagOf, sendBag } from './inventory';

/** More than this, and the oldest goes. */
export const MAX_PROJECTILES = 40;

export interface Shot {
  damage: number;
  /** Who shot it. They are never hit by it. */
  by?: HurtBy;
  /** Blocks a second, each second. */
  gravity?: number;
  /** An item left lying to be picked up if it misses. */
  pickup?: string;
  /** Players are passed through unless this is set, or `playerBody` gives them. */
  hurtsPlayers?: boolean;
  /** For a player's own shot: where another player can be hit, or undefined to pass through them. Asked as it flies. */
  playerBody?: (game: Game, player: GamePlayer) => { pos: Vec3; box: Box[] } | undefined;
  /** Entities of this side are passed through, so creatures don't hit each other. */
  spares?: Faction;
  /** If set, everything of other sides is passed through, such as for a plant's puff. */
  only?: Faction;
  /** How long it may fly, and how long it lies where it stuck. */
  flySeconds?: number;
  stuckSeconds?: number;
}
interface Flight { shot: Shot; since: number; stuck?: { block: Vec3; id: number } }

/** Adds a projectile going at `velocity` blocks a second. Undefined if the world is too full. */
export function launch(game: Game, kind: string, from: Vec3, velocity: Vec3, shot: Shot): Entity | undefined {
  const flying = game.entities.filter((e) => e.def.flies && e.memory.flight);
  if (flying.length >= MAX_PROJECTILES) game.despawn(flying[0]);
  const entity = game.spawn(kind, from, { yaw: Math.atan2(-velocity[0], -velocity[2]) });
  if (!entity) return undefined;
  entity.vel = [...velocity];
  entity.memory.flight = { shot, since: 0 } satisfies Flight;
  return entity;
}

/** The first block in the way, by its real shape: an open door has a gap. Water, flowers and plants let it through. */
function wall(game: Game, from: Vec3, dir: Vec3, length: number): { distance: number; block: Vec3 } | null {
  const solid = {
    getBlock: (x: number, y: number, z: number) => { const id = game.getBlock(x, y, z); return ['flower', 'plant', 'crop'].includes(BLOCKS[id]?.kind ?? '') ? B.air : id; },
  } as World;
  const hit = raycast(solid, from, dir, length, false);
  if (!hit) return null;
  const distance = Math.hypot(hit.point[0] - from[0], hit.point[1] - from[1], hit.point[2] - from[2]);
  return distance <= length ? { distance, block: hit.block } : null;
}

function fly(arrow: Entity, game: Game, flight: Flight, dt: number): void {
  const { shot } = flight;
  const from: Vec3 = [...arrow.pos];
  arrow.vel[1] -= (shot.gravity ?? 0) * dt;
  const step = arrow.vel.map((v) => v * dt) as Vec3;
  const length = Math.hypot(...step);
  if (length < 1e-6) return;
  const dir = step.map((v) => v / length) as Vec3;
  const block = wall(game, from, dir, length);
  let near = block?.distance ?? length;
  let hit: (() => void) | undefined;
  for (const target of game.entities) {
    if (target.def.flies || target.def.item || target.def.safe || target.hp <= 0 || target === shot.by?.entity || target.faction === shot.spares || game.spared(target, shot.by ?? {})) continue;
    // Arrows go past the garden, and a puff goes past all but those it is for.
    if ((target.def.planted && shot.by?.player) || (shot.only && target.faction !== shot.only)) continue;
    const d = rayToEntity(target, from, dir);
    if (d !== null && d <= near) { near = d; hit = () => game.damageEntity(target, shot.damage, shot.by, from); }
  }
  if (shot.hurtsPlayers || shot.playerBody) {
    for (const player of game.alive) {
      if (player === shot.by?.player) continue;
      const body = shot.playerBody ? shot.playerBody(game, player) : { pos: player.pos, box: playerBox(false) };
      const d = body && rayBoxes(body.box, body.pos, from, dir)?.t;
      if (d !== undefined && d <= near) { near = d; hit = () => game.damagePlayer(player, shot.damage, shot.by?.cause ?? 'an arrow', from); }
    }
  }
  if (hit) { hit(); game.despawn(arrow); return; }
  arrow.yaw = Math.atan2(-dir[0], -dir[2]);
  if (!block) {
    arrow.pos = from.map((v, i) => v + step[i]) as Vec3;
    return;
  }
  arrow.pos = from.map((v, i) => v + dir[i] * Math.max(0, block.distance - 0.02)) as Vec3;
  arrow.vel = [0, 0, 0];
  arrow.state = { stuck: true, pitch: Math.round(Math.asin(dir[1]) * 100) / 100 };
  flight.stuck = { block: block.block, id: game.getBlock(...block.block) };
  flight.since = arrow.age;
}

function pickUp(arrow: Entity, game: Game, item: string): void {
  if (game.settings.mode !== 'survival') return;
  const near = (p: GamePlayer) => Math.hypot(p.pos[0] - arrow.pos[0], p.pos[2] - arrow.pos[2]) < 1.3 && arrow.pos[1] - p.pos[1] > -0.8 && arrow.pos[1] - p.pos[1] < 2.2;
  for (const player of game.alive) {
    if (!near(player) || addItem(bagOf(game, player), { item, count: 1 })) continue;
    sendBag(game, player);
    game.despawn(arrow);
    return;
  }
}

/** Makes entities of a flying kind behave as projectiles. */
export function registerProjectile(kind: string): void {
  registerBehaviour(kind, (arrow, game, dt) => {
    const flight = arrow.memory.flight as Flight | undefined;
    if (!flight || arrow.pos[1] < 0) { game.despawn(arrow); return; }
    const { shot, stuck } = flight;
    const lasted = arrow.age - flight.since;
    if (!stuck) {
      if (lasted > (shot.flySeconds ?? 10)) game.despawn(arrow);
      else fly(arrow, game, flight, dt);
    } else if (lasted > (shot.stuckSeconds ?? 60)) game.despawn(arrow);
    else if (game.getBlock(...stuck.block) !== stuck.id) {
      // What it was stuck in has gone or swung open, so it falls.
      flight.stuck = undefined;
      flight.since = arrow.age;
      arrow.state = {};
    } else if (shot.pickup && lasted > 0.5) pickUp(arrow, game, shot.pickup);
  });
}
