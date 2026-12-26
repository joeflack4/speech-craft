/**
 * Hostile creatures: when they appear and go, how they move and attack, and what they leave. All the numbers are in the
 * shared file. A raid or a mod uses `spawnCreature`, and `addTargets` to give them something else to go for.
 */
import { isWet,
  calmAt, BLOCKS, CREATIVE_NIGHT, CREATURES, DAY_EVERY, DAY_FEWER, LEADER, NEW_WORLD, NIGHTS, NIGHT_FORM, PACKS, SPORE, WORLD_LIMIT, DAY_SECONDS,
  creature, entityKind, forwardFromYaw, isSolid, type Creature, type CreatureOptions, type Stack, type Vec3, isLeaves, isLog,
  ALSO_DROPS, dropMaterial, rareDrop,
} from '@speech-craft/shared';
import { step, standAt, walkTo } from '../creature-path';
import { isCovered, isLit, isNight, sunIsUp } from '../darkness';
import { dropItem } from '../dropped-items';
import { sneaking } from './armor';
import type { Entity, Game, GamePlayer } from '../game';
import { registerBehaviour, registerClientMessage, registerSystem } from '../hooks';
import { launch, registerProjectile } from '../projectiles';

/** Creatures appear this far from players, and never nearer than the first. */
export const NEAR = 16;
export const FAR = 32;
/** And not this close to where players start and come back. */
export const SPAWN_SAFE = 24;
/** Beyond this from everyone they are gone. */
export const GONE = 56;
/** How far away a player is noticed when in sight, and when not. */
const SIGHT = 16;
const HEARD = 7;
/** Seconds a creature keeps after someone it can no longer see. */
const MEMORY = 8;
/** With somewhere else to be, only players this close distract it. */
const DISTRACTED = 8;

/** Every random choice goes through here, so tests can fix it. */
export const dice = { roll: (): number => Math.random() };

/** Something a creature can go for: a player, or for a raid or mod a plant, a place or a block. */
export interface Target {
  /** The middle of its feet. */
  readonly pos: Vec3;
  height: number;
  alive(): boolean;
  /** A blow landed. */
  hurt(game: Game, amount: number, cause: string, from: Vec3): void;
  /** Set for players and entities, to know the same one again. */
  player?: GamePlayer;
  entity?: Entity;
  /** Set for a player's Pip, which is theirs: the player. */
  pip?: GamePlayer;
}

export const playerTarget = (game: Game, player: GamePlayer): Target => ({
  player, height: 1.8,
  get pos() { return player.pos; },
  alive: () => !player.vitals.dead && game.players.includes(player),
  hurt: (g, amount, cause, from) => { g.damagePlayer(player, amount, cause, from); },
});
export const entityTarget = (game: Game, entity: Entity): Target => ({
  entity, height: entity.def.height,
  get pos() { return entity.pos; },
  alive: () => game.entity(entity.id) === entity && entity.hp > 0,
  hurt: (g, amount, _cause, from) => g.damageEntity(entity, amount, {}, from),
});
/** A spot to make for, such as a building. `hit` is called for each blow. */
export const placeTarget = (pos: Vec3, hit: (game: Game, amount: number) => void = () => {}, height = 1, alive = () => true): Target =>
  ({ pos, height, alive, hurt: (game, amount) => hit(game, amount) });

type Provider = (game: Game, creature: Entity) => Target[];
const providers: Provider[] = [(game) => game.alive.map((p) => playerTarget(game, p))];
/** More things for creatures to go for, such as a mod's plants. */
export function addTargets(provider: Provider): void { providers.push(provider); }

export interface SpawnOptions {
  yaw?: number;
  /** Where to go when no player is close. */
  target?: Target | Vec3;
  /** Stays when far from players. */
  stays?: boolean;
  noDrops?: boolean;
  /** Never goes for players or hurts them. */
  leavesPlayers?: boolean;
  /** Times the usual hearts. */
  health?: number;
  /** Times the usual harm to players and entities, instead of the creature setting. */
  attack?: number;
  /** How close a player must be to draw it off what it was sent to. */
  notice?: number;
  /** A pack's leader: bigger, with more hearts and a harder blow. */
  leader?: boolean;
  /** Has the night's look but none of its strength, as raiders do: they have numbers of their own. */
  ownNumbers?: boolean;
}
interface Mind {
  /** Appeared by itself, so it counts toward the limits and goes by itself. */
  natural: boolean;
  stays: boolean;
  noDrops: boolean;
  leavesPlayers?: boolean;
  /** One too many by day: it has lost interest in players, and goes once nobody would see it go. */
  leaving?: boolean;
  attack?: number;
  notice?: number;
  ownNumbers?: boolean;
  goal?: Target;
  target?: Target;
  seenAt: number;
  chooseAt: number;
  strikeAt?: number;
  readyAt: number;
  doneAt: number;
  wander?: Vec3;
  wanderAt: number;
}
const mindOf = (e: Entity): Mind => (e.memory.mind ??= { natural: false, stays: false, noDrops: false, seenAt: 0, chooseAt: 0, readyAt: 0, doneAt: 0, wanderAt: 0 } satisfies Mind);

/** Makes a creature of a kind. Undefined if the kind isn't one or the world is full. */
export function spawnCreature(game: Game, kind: string, pos: Vec3, options: SpawnOptions = {}): Entity | undefined {
  const c = creature(kind);
  if (!c) return undefined;
  const hearts = c.hp * (options.health ?? 1) * (options.leader ? LEADER.health : 1);
  const state = {
    ...(isNight(game.state.time) && { night: true }),
    ...(options.leader && { leader: true, size: LEADER.size }),
  };
  const e = game.spawn(kind, pos, { yaw: options.yaw, state, maxHp: Math.max(1, Math.round(hearts)) });
  if (!e) return undefined;
  // Its own size, so that walking, reach and hits all go by the bigger body.
  if (options.leader) (e as { def: Entity['def'] }).def = { ...e.def, ...bodyOf(c, true) };
  const mind = mindOf(e);
  mind.stays = options.stays === true;
  mind.noDrops = options.noDrops === true;
  mind.leavesPlayers = options.leavesPlayers === true;
  mind.attack = options.attack;
  mind.notice = options.notice;
  mind.ownNumbers = options.ownNumbers === true;
  setTarget(e, options.target);
  return e;
}
const bodyOf = (c: Creature, leader: boolean) => {
  const size = leader ? LEADER.size : 1;
  return { width: entityKind(c.kind)!.width * size, height: entityKind(c.kind)!.height * size };
};
/** Whether the night makes this one stronger. */
const nightly = (e: Entity) => e.state.night === true && !mindOf(e).ownNumbers;
/** Times its usual speed. */
const quick = (e: Entity) => (nightly(e) ? NIGHT_FORM.speed : 1);
export function setTarget(e: Entity, target?: Target | Vec3): void {
  const mind = mindOf(e);
  mind.goal = Array.isArray(target) ? placeTarget(target) : target;
  mind.target = undefined;
  mind.chooseAt = 0;
}

const settings = (game: Game) => game.options<CreatureOptions>('creatures');
/** One that came by itself in creative only wanders about: it goes for nothing and hurts nobody. */
const harmless = (game: Game, mind: Mind) => mind.natural && game.settings.mode === 'creative';

// ---------- thinking ----------

const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const chest = (t: Target): Vec3 => [t.pos[0], t.pos[1] + t.height * 0.8, t.pos[2]];
const sees = (game: Game, e: Entity, t: Target) => game.canSee(game.eyes(e), chest(t));
const same = (a: Target, b?: Target) => !!b && (a.player ? a.player === b.player : a.entity ? a.entity === b.entity : a === b);

/** The one place that decides what a creature goes for. */
export function chooseTarget(game: Game, e: Entity): Target | undefined {
  const mind = mindOf(e);
  if (harmless(game, mind)) return undefined;
  const range = mind.goal?.alive() ? DISTRACTED : SIGHT;
  const reach = (t: Target) => (t.player ? mind.notice ?? range : range);
  const near = providers.flatMap((provide) => provide(game, e))
    .map((t) => ({ t, d: Math.hypot(...t.pos.map((v, i) => v - e.pos[i])) }))
    .filter(({ d, t }) => d <= reach(t) && t.alive() && !((t.player || t.pip) && mind.leavesPlayers))
    .sort((a, b) => a.d - b.d);
  for (const { t, d } of near) {
    // Some armor makes a player harder to notice.
    const quiet = t.player ? sneaking(game, t.player) : 1;
    if (d > reach(t) * quiet) continue;
    const seen = sees(game, e, t);
    if (seen) mind.seenAt = e.age;
    if (seen || d <= HEARD * quiet || (same(t, mind.target) && e.age - mind.seenAt < MEMORY)) return t;
  }
  const old = mind.target;
  if (old?.alive() && e.age - mind.seenAt < MEMORY && flat(e.pos, old.pos) < SIGHT * 1.5) return old;
  return mind.goal?.alive() ? mind.goal : undefined;
}

/** Makes it go for this at once, unless it is one that hurts nobody. */
export function turnTo(game: Game, e: Entity, t: Target): void {
  const mind = mindOf(e);
  if (!creature(e.kind) || mind.leavesPlayers || harmless(game, mind)) return;
  mind.target = t;
  mind.seenAt = e.age;
  mind.chooseAt = e.age + 1;
}

/** The gap between a creature's side and its target's. */
const gap = (e: Entity, t: Target) => flat(e.pos, t.pos) - e.def.width / 2 - 0.3;
const level = (e: Entity, t: Target) => t.pos[1] - e.pos[1] < 1.6 && e.pos[1] - t.pos[1] < 1.6;

/** A blow's harm to players and entities, in half hearts. What is built takes the plain amount. */
function harm(game: Game, e: Entity, c: Creature): number {
  const usual = Math.max(1, Math.round(c.damage * (mindOf(e).attack ?? settings(game).attack / 100)));
  const more = (nightly(e) ? NIGHT_FORM.strength : 1) * (e.state.leader ? LEADER.damage : 1);
  return Math.round(usual * more * 64) / 64;
}

function throwSpore(game: Game, e: Entity, c: Creature, t: Target): void {
  const from: Vec3 = [e.pos[0], e.pos[1] + e.def.height + 0.2, e.pos[2]];
  const to: Vec3 = [t.pos[0], t.pos[1] + t.height / 2, t.pos[2]];
  const { speed, gravity } = c.throws!;
  const time = Math.max(0.3, flat(from, to) / speed);
  const vel: Vec3 = [(to[0] - from[0]) / time, (to[1] - from[1]) / time + (gravity * (time + 1 / 15)) / 2, (to[2] - from[2]) / time];
  launch(game, SPORE, from, vel, { damage: harm(game, e, c), by: { entity: e, cause: `a ${c.name.toLowerCase()}` }, gravity, hurtsPlayers: !mindOf(e).leavesPlayers, spares: 'hostile', flySeconds: 3, stuckSeconds: 0.6 });
}

function strike(game: Game, e: Entity, c: Creature, t: Target): void {
  if (c.throws) throwSpore(game, e, c, t);
  else if (gap(e, t) <= c.reach + 0.6 && level(e, t) && sees(game, e, t)) t.hurt(game, t.player || t.entity || t.pip ? harm(game, e, c) : c.damage, `a ${c.name.toLowerCase()}`, [...e.pos]);
}

function wander(game: Game, e: Entity, mind: Mind): void {
  if (e.age >= mind.wanderAt) {
    mind.wanderAt = e.age + 3 + dice.roll() * 4;
    const angle = dice.roll() * Math.PI * 2;
    mind.wander = dice.roll() < 0.4 ? undefined : [e.pos[0] + Math.cos(angle) * 6, e.pos[1], e.pos[2] + Math.sin(angle) * 6];
  }
  if (mind.wander) step(game, e, mind.wander, (e.def.speed / 2) * quick(e));
}

function think(e: Entity, game: Game): void {
  const c = creature(e.kind)!;
  const mind = mindOf(e);
  if (e.age >= mind.chooseAt || (mind.target && !mind.target.alive())) {
    mind.chooseAt = e.age + 0.3;
    mind.target = chooseTarget(game, e);
  }
  const t = mind.target;
  if (mind.strikeAt !== undefined) {
    // Winding up: it stands still, so there is time to step away.
    if (!t) mind.strikeAt = undefined;
    else {
      game.face(e, t.pos);
      if (e.age < mind.strikeAt) return;
      mind.strikeAt = undefined;
      mind.doneAt = e.age + 0.3;
      mind.readyAt = e.age + c.rest;
      e.state.act = 'strike';
      strike(game, e, c, t);
      return;
    }
  }
  if (e.age < mind.doneAt) return;
  e.state.act = '';
  if (!t) return wander(game, e, mind);
  const d = gap(e, t);
  const windUp = () => {
    game.face(e, t.pos);
    if (e.age < mind.readyAt) return;
    mind.strikeAt = e.age + c.windup;
    e.state.act = 'wind';
  };
  if (c.throws) {
    if (d < c.throws.near) step(game, e, [2 * e.pos[0] - t.pos[0], e.pos[1], 2 * e.pos[2] - t.pos[2]], c.speed * quick(e));
    // Backed into a corner, it throws anyway.
    if ((e.walk[0] || e.walk[1]) && !e.blocked) return;
    if (d <= c.throws.far && sees(game, e, t)) windUp();
    else walkTo(game, e, t.pos, e.def.speed * quick(e), mind.stays);
  } else if (d <= c.reach && level(e, t) && sees(game, e, t)) windUp();
  else walkTo(game, e, t.pos, e.def.speed * quick(e), mind.stays);
}

/** What a beaten creature leaves on the ground, if a player or something planted beat it. */
export function loot(game: Game, pos: Vec3, stack: Stack, won: boolean): void {
  if (won && game.settings.mode === 'survival') dropItem(game, pos, stack);
}

for (const c of CREATURES) {
  registerBehaviour(c.kind, {
    tick: think,
    takes: (e, _game, amount) => (nightly(e) ? amount / NIGHT_FORM.strength : amount),
    hurt(e, game, _amount, by) {
      // Pip's hits don't put it off. When Pip can get hurt, they draw it (features/pip-hearts.ts).
      if (by.pip) return;
      const mind = mindOf(e);
      if (by.player && !mind.leavesPlayers && !harmless(game, mind)) {
        mind.target = playerTarget(game, by.player);
        mind.seenAt = e.age;
        mind.chooseAt = e.age + 1;
      }
      if (!c.flinches || mind.strikeAt === undefined) return;
      mind.strikeAt = undefined;
      mind.readyAt = e.age + 0.6;
      e.state.act = '';
    },
    died(e, game, by) {
      if (mindOf(e).noDrops) return;
      const won = !!(by.player || by.entity?.def.planted);
      for (const { item, min, max } of [c.drop, ...(ALSO_DROPS[c.kind] ?? [])]) {
        loot(game, [...e.pos], { item, count: min + Math.floor(dice.roll() * (max - min + 1)) }, won);
      }
      const rare = rareDrop(dropMaterial(c.kind, c.strength), dice.roll);
      if (rare) loot(game, [...e.pos], { item: rare, count: 1 }, won);
    },
  });
}
registerProjectile(SPORE);

// ---------- appearing and going ----------

/** `seconds` is time played with creatures about in survival; `played` is all time played, kept while the world is new. */
interface Days { seconds: number; played?: number }
const daysOf = (game: Game) => game.data<Days>('creatures', () => ({ seconds: 0, played: 0 }));
/** A world saved before this was counted has at least had its time with creatures. */
const playedOf = (game: Game): number => daysOf(game).played ?? daysOf(game).seconds;
/** Which night of this world it is, from 0, counting only time played with creatures about. */
export const nightNumber = (game: Game): number => Math.floor(daysOf(game).seconds / DAY_SECONDS);
/** The numbers for this hour of this night of the world, as the settings have them. */
function rules(game: Game) {
  const night = NIGHTS[Math.min(NIGHTS.length - 1, nightNumber(game))];
  const { often, most } = settings(game);
  const mine = (night.perPlayer * most) / 100;
  return {
    // By day no more come while there are this many, and those too many from the night drift off (`thinOut`).
    perPlayer: Math.max(1, Math.round(isNight(game.state.time) ? mine : mine / DAY_FEWER)),
    world: Math.round((WORLD_LIMIT * most) / 100),
    every: (night.every * 100) / often,
  };
}

/** `left` is how long until the next arrival, in seconds of a settled night; `after` is when to try again. */
interface Wait { left: number; after: number }
interface Scratch { check: number; thinned: number; nights: number; played: number; next: Map<GamePlayer, Wait> }
const scratch = (game: Game) => game.scratch<Scratch>('creatures', () => ({ check: 0, thinned: 0, nights: 0, played: 0, next: new Map() }));

/** How fast that time goes by: slower by day, and in a new world. */
const pace = (game: Game) => (isNight(game.state.time) ? 1 : 1 / DAY_EVERY) * (playedOf(game) < NEW_WORLD.seconds ? NEW_WORLD.often : 1);

/** Whether they come by themselves. Peaceful wins over everything. */
const about = (game: Game) => !game.settings.peaceful && settings(game).on
  && (game.settings.mode === 'survival' || game.options<{ on: boolean }>(CREATIVE_NIGHT).on);
const isCreature = (e: Entity) => !!creature(e.kind);
const natural = (game: Game) => game.entities.filter((e) => isCreature(e) && mindOf(e).natural);

/** A roof somebody built, a floor somebody laid, or something Pip made close by. */
function inBuilding(game: Game, [x, y, z]: Vec3): boolean {
  const [bx, by, bz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const { world } = game.state;
  if (world.placed(bx, by - 1, bz)) return true;
  for (let up = by; up < by + 16; up++) {
    const block = BLOCKS[game.getBlock(bx, up, bz)];
    if (world.placed(bx, up, bz) && block && !['liquid', 'flower', 'crop'].includes(block.kind) && block.shape?.family !== 'torch') return true;
  }
  return !!game.nearestStructure([x, y, z], 3);
}

/** Behind the player, or with blocks in between. */
function hidden(game: Game, player: GamePlayer, pos: Vec3, height: number): boolean {
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [dx, dz] = [pos[0] - player.pos[0], pos[2] - player.pos[2]];
  if ((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1) < 0.3) return true;
  const eye = game.eyes(player);
  return [0.3, height * 0.9].every((up) => !game.canSee(eye, [pos[0], pos[1] + up, pos[2]]));
}

/** Whether a creature of this kind may appear by itself with its feet here. */
export function mayAppear(game: Game, kind: string, pos: Vec3, leader = false): boolean {
  const c = creature(kind);
  if (!c || !about(game)) return false;
  const [x, y, z] = pos;
  if (flat(pos, game.spawnPoint) < SPAWN_SAFE) return false;
  if (game.players.some((p) => Math.hypot(p.pos[0] - x, p.pos[1] - y, p.pos[2] - z) < NEAR)) return false;
  const floor = game.getBlock(Math.floor(x), Math.floor(y - 0.5), Math.floor(z));
  if (!isSolid(floor) || isLeaves(floor) || isLog(floor)) return false;
  const body = bodyOf(c, leader);
  if (standAt(game, x, z, y, body) !== y || isWet(game.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)))) return false;
  // Night creatures in creative keep to the night and the dark places.
  if (game.settings.mode === 'creative' && !isNight(game.state.time) && !isCovered(game, pos)) return false;
  return !calmAt(game.state.seed, game.state.gen, x, y, z) && !inBuilding(game, pos) && !isLit(game, pos) && game.players.every((p) => hidden(game, p, pos, body.height));
}

/** A spot to try near a player: on the land above ground, or at about their height below it. */
export function somewhere(game: Game, player: GamePlayer): Vec3 | undefined {
  const angle = dice.roll() * Math.PI * 2;
  const far = NEAR + dice.roll() * (FAR - NEAR);
  const x = Math.floor(player.pos[0] + Math.cos(angle) * far) + 0.5;
  const z = Math.floor(player.pos[2] + Math.sin(angle) * far) + 0.5;
  if (!isCovered(game, player.pos)) return [x, game.state.ground(Math.floor(x), Math.floor(z)) + 1, z];
  const top = Math.floor(player.pos[1]) + Math.floor(dice.roll() * 9) - 3;
  for (let y = top; y > top - 8 && y > 2; y--) {
    if (!isSolid(game.getBlock(Math.floor(x), y, Math.floor(z))) && isSolid(game.getBlock(Math.floor(x), y - 1, Math.floor(z)))) return [x, y, z];
  }
  return undefined;
}

function pick(game: Game): Creature {
  // In creative they can't hurt, so all of them may be met from the start.
  const list = CREATURES.filter((c) => game.settings.mode === 'creative' || c.fromNight <= nightNumber(game));
  let roll = dice.roll() * list.reduce((n, c) => n + c.chance, 0);
  return list.find((c) => (roll -= c.chance) < 0) ?? list[0];
}

/** What comes this time: how many of one kind, and whether the first leads them. */
function pack(): { size: number; led: boolean } {
  const { led, small } = PACKS;
  const roll = dice.roll();
  if (roll < led.chance) return { size: led.size, led: true };
  if (roll < led.chance + small.chance) return { size: small.sizes[Math.floor(dice.roll() * small.sizes.length)], led: false };
  return { size: 1, led: false };
}

/** Spots round the first of a pack, nearest first. */
const BESIDE: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]];

/** Brings out a pack with its first at `at`, the others where they may be beside it. Returns those made. */
function gather(game: Game, c: Creature, at: Vec3, size: number, led: boolean, options: SpawnOptions, may: (pos: Vec3) => boolean): Entity[] {
  const spots = BESIDE.map(([dx, dz]): Vec3 => [at[0] + dx * (led ? 1.3 : 1), at[1], at[2] + dz * (led ? 1.3 : 1)]).filter(may);
  const made: Entity[] = [];
  for (let i = 0; i < size; i++) {
    // With no room beside, they start in one another and are nudged apart.
    const pos = i === 0 ? at : spots[i - 1] ?? [at[0] + (i % 2) * 0.2, at[1], at[2] + (i >> 1) * 0.1];
    const e = spawnCreature(game, c.kind, pos, { ...options, leader: led && i === 0 });
    if (!e) break;
    made.push(e);
  }
  return made;
}

/** Tries to bring one, or a pack, near a player. Returns what appeared. */
function arrive(game: Game, player: GamePlayer): Entity[] {
  const here = natural(game);
  const { world, perPlayer } = rules(game);
  // A pack may go over what one player may have, never over the world's limit.
  if (here.length >= world || here.filter((e) => flat(e.pos, player.pos) <= GONE).length >= perPlayer) return [];
  const c = pick(game);
  const { size, led } = pack();
  for (let tries = 0; tries < 8; tries++) {
    const at = somewhere(game, player);
    if (!at || !mayAppear(game, c.kind, at, led)) continue;
    const made = gather(game, c, at, Math.min(size, world - here.length), led, {}, (pos) => mayAppear(game, c.kind, pos));
    for (const e of made) mindOf(e).natural = true;
    return made;
  }
  return [];
}

/** Those that have had their time: far from everyone, or in creative out under the sun. */
function leave(game: Game): void {
  const day = game.settings.mode === 'creative' && sunIsUp(game.state.time);
  for (const e of game.entities) {
    if (!isCreature(e) || mindOf(e).stays) continue;
    if (game.players.every((p) => flat(p.pos, e.pos) > GONE)) game.despawn(e);
    // The ones called from the Developer menu are left to be looked at.
    else if (day && mindOf(e).natural && !isCovered(game, e.pos)) game.despawn(e, true);
  }
}

/** Seconds between two losing interest by day, and how far off one must be to go. */
const DRIFT = 5;
const DRIFT_FAR = 8;
/** By day those over the day's limit lose interest, the furthest first, and go when out of everyone's sight. */
function thinOut(game: Game): void {
  const night = isNight(game.state.time);
  const here = natural(game);
  for (const e of here) {
    const mind = mindOf(e);
    if (!mind.leaving) continue;
    if (night) mind.leaving = mind.leavesPlayers = false;
    else if (game.players.every((p) => flat(p.pos, e.pos) > DRIFT_FAR && hidden(game, p, e.pos, e.def.height))) game.despawn(e);
  }
  const s = scratch(game);
  if (night || game.clock < s.thinned) return;
  s.thinned = game.clock + DRIFT;
  const { perPlayer } = rules(game);
  for (const player of game.alive) {
    const near = here.filter((e) => !mindOf(e).leaving && flat(e.pos, player.pos) <= GONE);
    if (near.length <= perPlayer) continue;
    const mind = mindOf(near.reduce((a, b) => (flat(b.pos, player.pos) > flat(a.pos, player.pos) ? b : a)));
    mind.leaving = mind.leavesPlayers = true;
    mind.target = undefined;
    mind.strikeAt = undefined;
  }
}

/** Dawn and dusk change them over. Each keeps its hearts, so its share of them too. */
function changeForms(game: Game): void {
  const night = isNight(game.state.time);
  for (const e of game.entities) {
    if (!isCreature(e) || (e.state.night === true) === night) continue;
    if (night) e.state.night = true;
    else delete e.state.night;
  }
}

/** Nudges apart those standing in each other, so a group looks like one. */
function spread(game: Game): void {
  const list = game.entities.filter(isCreature);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const d = flat(a.pos, b.pos);
      if (d >= (a.def.width + b.def.width) / 2 || Math.abs(a.pos[1] - b.pos[1]) > 1) continue;
      const [x, z] = d > 0.01 ? [(a.pos[0] - b.pos[0]) / d, (a.pos[2] - b.pos[2]) / d] : [1, 0];
      a.push = [a.push[0] + x * 0.25, a.push[1] + z * 0.25];
      b.push = [b.push[0] - x * 0.25, b.push[1] - z * 0.25];
    }
  }
}

function clear(game: Game): void {
  for (const e of game.entities) if (isCreature(e) || e.kind === SPORE) game.despawn(e, true);
}

registerSystem({
  id: 'creatures',
  tick(game, dt) {
    spread(game);
    const s = scratch(game);
    if ((s.check += dt) < 0.5) return;
    const passed = s.check;
    s.check = 0;
    changeForms(game);
    leave(game);
    thinOut(game);
    // Time played in this world counts whatever is switched on.
    if (playedOf(game) < NEW_WORLD.seconds && (s.played += passed) >= 10) {
      daysOf(game).played = playedOf(game) + s.played;
      s.played = 0;
      game.markDirty();
    }
    if (!about(game)) return;
    // Creative nights don't make the survival ones harder.
    if (game.settings.mode === 'survival' && (s.nights += passed) >= 10) {
      // Said first, so that the count of nights doesn't move the count of time played.
      daysOf(game).played = playedOf(game);
      daysOf(game).seconds += s.nights;
      s.nights = 0;
      game.markDirty();
    }
    const gone = passed * pace(game);
    for (const player of game.alive) {
      const wait = s.next.get(player) ?? { left: 10, after: 0 };
      s.next.set(player, wait);
      wait.left -= gone;
      if (wait.left > 0 || game.clock < wait.after) continue;
      if (arrive(game, player).length) wait.left = rules(game).every * (0.75 + dice.roll() / 2);
      // Sooner again if nowhere would do.
      else wait.after = game.clock + 2;
    }
  },
  playerLeft(game, player) { scratch(game).next.delete(player); },
  playerRespawned(game) {
    for (const e of natural(game)) if (flat(e.pos, game.spawnPoint) < SPAWN_SAFE) game.despawn(e, true);
  },
  settingsChanged(game, before) {
    const { mode, peaceful } = game.settings;
    if ((peaceful && !before.peaceful) || (mode === 'creative' && before.mode !== 'creative')) clear(game);
    // Switched off, or a change of mode: those that came by themselves go.
    else if (mode !== before.mode || !about(game)) for (const e of natural(game)) game.despawn(e, true);
  },
});

registerClientMessage('creatures:spawn', (game, player, data) => {
  const { kind, led } = (data ?? {}) as { kind?: unknown; led?: unknown };
  const c = creature(String(kind));
  if (!c) return;
  const far = c.throws ? 9 : 6;
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [x, z] = [player.pos[0] + fx * far, player.pos[2] + fz * far];
  const y = standAt(game, x, z, player.pos[1] + 1, c) ?? player.pos[1] + 1;
  const size = led === true ? PACKS.led.size : 1;
  gather(game, c, [x, y, z], size, led === true, { yaw: player.yaw + Math.PI }, (pos) => standAt(game, pos[0], pos[2], pos[1], c) === pos[1]);
}, { host: true });
registerClientMessage('creatures:clear', (game) => clear(game), { host: true });
