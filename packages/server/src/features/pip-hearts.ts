/**
 * Pip's hearts, when "Pip can get hurt" is on in survival: creatures may go for it, and out of hearts it sleeps for a
 * while. Nothing is lost. The server has no body for Pip, so where it is is worked out here as the screen draws it.
 */
import {
  PIP_FIGHT, PIP_HEALTH, SPORE, armorShare, creature, forwardFromYaw, softened, type Vec3,
} from '@speech-craft/shared';
import type { Entity, Game, GamePlayer } from '../game';
import { registerSystem } from '../hooks';
import { addTargets, turnTo, type Target } from './creatures';
import { fighterOf, willing } from './pip-fighter';
import { asleep, gearIds, hurtRules, pipOf, wearPip } from './pip-gear';

interface State {
  safeUntil: number;
  hurtAt: number;
  heal: number;
  /** What the player and everyone were last told. */
  own: string;
  look: string;
  target?: Target;
}
const states = new WeakMap<GamePlayer, State>();
function stateOf(player: GamePlayer): State {
  let state = states.get(player);
  if (!state) states.set(player, (state = { safeUntil: 0, hurtAt: -Infinity, heal: 0, own: '', look: '' }));
  return state;
}

export const pipHp = (game: Game, player: GamePlayer): number => pipOf(game, player).hp ?? PIP_HEALTH.max;

/** Where Pip's feet are, near enough. It never goes further from the player than its leash. */
export function pipSpot(game: Game, player: GamePlayer): Vec3 {
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [px, py, pz] = player.pos;
  const at = (ahead: number, right: number, y = py): Vec3 => [px + fx * ahead - fz * right, y, pz + fz * ahead + fx * right];
  if (asleep(game, player)) return at(1.3, 1.1);
  const target = fighterOf(player).target;
  const foe = target ? game.entity(target) : undefined;
  if (!foe) return at(2.7, 1.6);
  const [dx, dz] = [foe.pos[0] - px, foe.pos[2] - pz];
  const d = Math.hypot(dx, dz) || 1;
  const out = Math.max(PIP_FIGHT.out, d);
  const [x, z] = [(dx / d) * out - (dz / d) * PIP_FIGHT.side, (dz / d) * out + (dx / d) * PIP_FIGHT.side];
  const k = Math.min(1, PIP_FIGHT.leash / Math.hypot(x, z));
  return [px + x * k, foe.pos[1], pz + z * k];
}

const middle = (pos: Vec3): Vec3 => [pos[0], pos[1] + 0.6, pos[2]];

/** Whether a creature can go for this player's Pip just now. */
export function catchable(game: Game, player: GamePlayer): boolean {
  const f = fighterOf(player);
  // Never through a wall from its player.
  return hurtRules(game) && !player.vitals.dead && willing(f) && !f.stopped && !asleep(game, player) && game.players.includes(player)
    && game.canSee(game.eyes(player), middle(pipSpot(game, player)));
}

function targetOf(game: Game, player: GamePlayer): Target {
  const state = stateOf(player);
  return (state.target ??= {
    pip: player, height: 1,
    get pos() { return pipSpot(game, player); },
    alive: () => catchable(game, player),
    hurt: (g, amount, cause) => hurtPip(g, player, amount, cause),
  });
}
addTargets((game) => game.players.filter((p) => catchable(game, p)).map((p) => targetOf(game, p)));

/** Pip hit it, so it may turn on Pip. */
export function drawToPip(game: Game, player: GamePlayer, foe: Entity): void {
  if (game.entity(foe.id) === foe && catchable(game, player)) turnTo(game, foe, targetOf(game, player));
}

export function hurtPip(game: Game, player: GamePlayer, amount: number, cause: string): void {
  const state = stateOf(player);
  if (!hurtRules(game) || asleep(game, player) || !(amount > 0) || game.clock < state.safeUntil) return;
  state.safeUntil = game.clock + PIP_HEALTH.safe;
  state.hurtAt = game.clock;
  const pip = pipOf(game, player);
  const left = softened(amount, armorShare(gearIds(game, player)));
  for (let i = 2; i < pip.slots.length; i++) wearPip(game, player, i);
  pip.hp = Math.max(0, pipHp(game, player) - left);
  game.markDirty();
  // Whoever did it, Pip stands up to them.
  const f = fighterOf(player);
  const kind = creature(cause.replace(/^a /, ''))?.kind;
  if (!f.target && willing(f) && !f.stopped) f.target = game.nearestEntity(pipSpot(game, player), 'hostile', PIP_FIGHT.reach, (e) => e.kind === kind)?.id;
  if (pip.hp > 0) return;
  pip.sleep = PIP_HEALTH.sleep;
  f.target = undefined;
  game.tell('survival:hint', 'Pip is sleepy now. Zzz... It will wake up soon.', player);
}

/** Spores pass by what has no body, so they are caught here. */
function catchSpores(game: Game, dt: number): void {
  for (const spore of game.entities) {
    if (spore.kind !== SPORE || !spore.memory.flight?.shot.hurtsPlayers || spore.state.stuck) continue;
    for (const player of game.players) {
      if (!catchable(game, player)) continue;
      const at = middle(pipSpot(game, player));
      const back = spore.vel.map((v) => -v * dt);
      const length = back.reduce((n, v) => n + v * v, 0) || 1;
      const k = Math.max(0, Math.min(1, back.reduce((n, v, i) => n + v * (at[i] - spore.pos[i]), 0) / length));
      if (Math.hypot(...back.map((v, i) => spore.pos[i] + v * k - at[i])) > 0.6) continue;
      hurtPip(game, player, spore.memory.flight.shot.damage, spore.memory.flight.shot.by?.cause ?? '');
      game.despawn(spore);
      break;
    }
  }
}

/** Sleeping ends, and hearts come back by themselves, slowly. */
function rest(game: Game, player: GamePlayer, dt: number): void {
  const pip = pipOf(game, player);
  if ((pip.sleep ?? 0) > 0) {
    const before = Math.ceil(pip.sleep!);
    pip.sleep = pip.sleep! - dt;
    if (pip.sleep <= 0) {
      delete pip.sleep;
      delete pip.hp;
      game.tell('survival:hint', 'Pip is awake again, with all its hearts!', player);
    }
    if (Math.ceil(pip.sleep ?? 0) !== before) game.markDirty();
    return;
  }
  const state = stateOf(player);
  if (pipHp(game, player) >= PIP_HEALTH.max || game.clock - state.hurtAt < PIP_HEALTH.calm) { state.heal = 0; return; }
  if ((state.heal += dt) < PIP_HEALTH.heal) return;
  state.heal = 0;
  pip.hp = Math.min(PIP_HEALTH.max, pipHp(game, player) + 1);
  game.markDirty();
}

// ---------- telling ----------

const look = (game: Game, player: GamePlayer) => ({ id: player.id, gear: gearIds(game, player), asleep: asleep(game, player) });

/** The player hears all about their Pip, and everyone how it looks, when either changes. */
function sync(game: Game, player: GamePlayer): void {
  const state = stateOf(player);
  // In creative there is nothing to tell until Pip has dressed up.
  if (game.settings.mode !== 'survival' && !state.own && !pipOf(game, player).dress) return;
  const own = JSON.stringify({
    slots: pipOf(game, player).slots, dress: pipOf(game, player).dress ?? null, hp: pipHp(game, player), max: PIP_HEALTH.max,
    asleep: asleep(game, player), hurt: hurtRules(game),
  });
  if (own !== state.own) { state.own = own; game.tell('pip:own', JSON.parse(own), player); }
  const now = look(game, player);
  const text = JSON.stringify(now);
  if (text === state.look) return;
  state.look = text;
  game.tell('pip:wears', now);
}

registerSystem({
  id: 'pip-hearts',
  tick(game, dt) {
    if (hurtRules(game)) {
      for (const player of game.players) rest(game, player, dt);
      catchSpores(game, dt);
    }
    for (const player of game.players) sync(game, player);
  },
  playerJoined(game, player) {
    Object.assign(stateOf(player), { own: '', look: '' });
    for (const other of game.players) {
      const theirs = other === player ? undefined : look(game, other);
      if (theirs && (theirs.asleep || theirs.gear.some(Boolean))) game.tell('pip:wears', theirs, player);
    }
    sync(game, player);
  },
});
