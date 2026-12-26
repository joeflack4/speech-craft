/**
 * Players hurting each other. The client only says whom it swung at: who can be hit, how far, what is in the way and how
 * hard are all decided here. Arrows ask `hittable` too.
 */
import { REACH, friendlyFire, playerBox, type Box, type Vec3 } from '@speech-craft/shared';
import { SAFE_AFTER_RESPAWN, type Game, type GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { poseOf } from './furniture';

export interface Target { pos: Vec3; box: Box[] }

/** When each came into the world, or came back to it. */
const joined = new WeakMap<GamePlayer, number>();

/** Where `target` can be hit by `attacker`, or undefined if they can't be: blows and arrows then go past. */
export function hittable(game: Game, attacker: GamePlayer, target: GamePlayer): Target | undefined {
  if (target === attacker || !friendlyFire(game.settings) || target.gone || target.vitals.dead) return undefined;
  if (game.clock - (joined.get(target) ?? -Infinity) < SAFE_AFTER_RESPAWN) return undefined;
  const pose = poseOf(game, target);
  // Nobody is hurt in their sleep.
  if (pose?.kind === 'lie') return undefined;
  // Somebody sitting is seen on the seat, though their own game has them standing beside it.
  const pos: Vec3 = pose ? [pose.cell[0] + 0.5, pose.cell[1], pose.cell[2] + 0.5] : target.pos;
  return { pos, box: playerBox(!!pose) };
}

/** Close enough, and some of them can be seen. */
function within(game: Game, attacker: GamePlayer, { pos, box: [box] }: Target): boolean {
  const eye = game.eyes(attacker);
  const off = eye.map((v, i) => Math.max(pos[i] + box[i] - v, 0, v - pos[i] - box[i + 3]));
  // A little extra, because what the player saw is a moment old.
  return Math.hypot(...off) <= REACH + 1 && [0.9, 0.5, 0.15].some((up) => game.canSee(eye, [pos[0], pos[1] + box[4] * up, pos[2]]));
}

registerClientMessage('friendly-fire:hit', (game, player, data) => {
  const id = (data as { id?: unknown } | null)?.id;
  const target = game.players.find((p) => p.id === id);
  if (!target || !game.ready(player)) return;
  const at = hittable(game, player, target);
  if (!at || !within(game, player, at)) return;
  game.damagePlayer(target, game.swing(player), `${player.name}'s blow`, player.pos);
});

registerSystem({
  id: 'friendly-fire',
  playerJoined(game, player) { joined.set(player, game.clock); },
});
