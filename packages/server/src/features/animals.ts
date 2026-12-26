/**
 * The friendly animals: how they wander, follow food, have babies, give things and keep a friend company, when a few
 * appear, how they are hunted, and what Pip can do with them. The server decides all of it. The numbers are in the shared file.
 */
import { isWet,
  ANIMALS, ANIMAL_LIMITS, ANIMAL_SETTINGS, ANIMAL_TIMES, B, CROPS, PET_MODES, PET_NAME, animal, animalTitle, biomeAt, blockItem,
  bodyBumps, cleanText, forwardFromYaw, isBlockId, itemDef, seedsOf, type Animal, type Candidate, type EntityState, type PetMode, type Vec3, isEarth,
} from '@speech-craft/shared';
import { standAt, walkTo } from '../creature-path';
import { isNight } from '../darkness';
import { dropItem } from '../dropped-items';
import type { Entity, Game, GamePlayer } from '../game';
import { registerBehaviour, registerClientMessage, registerSystem, type HurtBy } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';
import { heldSlot } from './survival';

/** Every random choice goes through here, so tests can fix it. */
export const animalDice = { roll: (): number => Math.random() };

/** Food in the hand is noticed from this far, and followed until this close. */
const LURE = 10;
const CLOSE = 2.2;
/** A friend further than this is put beside its player. */
const LOST = 20;
/** A pen holds no more squares than this. */
const PEN = 400;
/** Seconds after arriving before the first ones may appear. */
const FIRST = 6;
/** Untouched animals this far from everyone may make room for new ones. */
const FAR = 64;
/** Seconds it runs from whoever hit it, how much faster, and how long it winces. */
const FLEE = 5;
const FAST = 1.7;
const WINCE = 0.4;

let checkName: (text: string) => string | null = () => 'unchecked';
/** The check that player and world names go through, given by the server. Until then no name is taken. */
export function useNameCheck(check: (text: string) => string | null): void { checkName = check; }

const all = (game: Game) => game.entities.filter((e) => animal(e.kind));
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const count = (e: Entity, key: string) => Number(e.state[key] ?? 0);
const adult = (e: Entity) => !e.state.baby;
const ownedBy = (e: Entity, player: GamePlayer) => String(e.state.owner ?? '').toLowerCase() === player.name.toLowerCase();
const ownerOf = (game: Game, e: Entity) => (e.state.owner ? game.alive.find((p) => ownedBy(e, p)) : undefined);
/** Fed or befriended, so it stays for good. */
const kept = (e: Entity) => !!(e.state.fed || e.state.owner);
const on = (game: Game) => game.options<{ on: boolean }>(ANIMAL_SETTINGS).on;
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const noise = (game: Game, e: Entity, what: 'happy' | 'give') => game.tell('animals:sound', { kind: e.kind, what, at: e.pos });
const some = (e: Entity) => `${e.state.name ? String(e.state.name) : `The ${animalTitle(e.kind).toLowerCase()}`}`;

/** Adds one, or undefined if the world has all the animals it may. A grown one has something to give straight away. */
export function spawnAnimal(game: Game, kind: string, pos: Vec3, options: { baby?: boolean; yaw?: number } = {}): Entity | undefined {
  const a = animal(kind);
  if (!a || all(game).length >= ANIMAL_LIMITS.world) return undefined;
  const state: EntityState = options.baby ? { baby: true, grow: ANIMAL_TIMES.grow, fed: true } : a.tame ? {} : { ready: true };
  return game.spawn(kind, pos, { yaw: options.yaw, state });
}

const roomNear = (game: Game, pos: Vec3) => all(game).length < ANIMAL_LIMITS.world && all(game).filter((e) => flat(e.pos, pos) <= ANIMAL_LIMITS.area).length < ANIMAL_LIMITS.most;

// ---------- what a player holds ----------

/** The block picked in creative, as each player's game says. */
const picked = new WeakMap<GamePlayer, string>();

function holding(game: Game, player: GamePlayer): string | undefined {
  if (game.settings.mode !== 'survival') return picked.get(player);
  const slot = heldSlot(player);
  return bagOf(game, player)[slot]?.item;
}

/** Uses up one of what is held. Creative has as many as anyone likes. */
function eat(game: Game, player: GamePlayer): void {
  if (game.settings.mode !== 'survival') return;
  const bag = bagOf(game, player);
  const slot = heldSlot(player);
  const stack = bag[slot];
  if (!stack) return;
  if (!--stack.count) bag[slot] = null;
  sendBag(game, player);
}

// ---------- moving ----------

const wet = (game: Game, x: number, y: number, z: number) => [y, y - 0.5].some((up) => isWet(game.getBlock(Math.floor(x), Math.floor(up), Math.floor(z))));

/** Stops short of water and of any drop of more than a block. */
function careful(game: Game, e: Entity): boolean {
  const [vx, vz] = e.walk;
  const speed = Math.hypot(vx, vz);
  if (!speed || !e.onGround) return true;
  const ahead = e.def.width / 2 + 0.3;
  const [x, z] = [e.pos[0] + (vx / speed) * ahead, e.pos[2] + (vz / speed) * ahead];
  const y = standAt(game, x, z, e.pos[1], e.def);
  // A wall is left to the physics; only water and missing floor matter here.
  if (y === null ? bodyBumps(game.state.get, [x, e.pos[1], z], e.def.width, e.def.height) : y > e.pos[1] - 1.05 && !wet(game, x, y, z)) return true;
  e.walk = [0, 0];
  return false;
}

/** Goes to a player or another animal, round what is in the way, such as a fence with its gate open. */
function approach(game: Game, e: Entity, to: Vec3, near = CLOSE, speed = e.def.speed): void {
  if (flat(e.pos, to) <= near) { game.face(e, to); return; }
  walkTo(game, e, to, speed);
  careful(game, e);
}

/** A dry spot beside a player, for a friend that was left far behind. */
function beside(game: Game, e: Entity, player: GamePlayer): Vec3 | undefined {
  const [px, py, pz] = player.pos;
  for (const [dx, dz] of [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1.5, -1.5], [1.5, 1.5], [0, 0]]) {
    const [x, z] = [px + dx, pz + dz];
    const y = standAt(game, x, z, py + 0.05, e.def);
    if (y !== null && Math.abs(y - py) < 2 && !wet(game, x, y, z) && !bodyBumps(game.state.get, [x, y, z], e.def.width, e.def.height)) return [x, y, z];
  }
  return undefined;
}

function hopTo(game: Game, e: Entity, player: GamePlayer): boolean {
  const at = beside(game, e, player);
  if (!at) return false;
  e.pos = at;
  e.vel = [0, 0, 0];
  return true;
}

function wander(game: Game, e: Entity, home?: Vec3): void {
  const m = e.memory;
  if (e.age >= (m.turnAt ?? 0)) {
    m.turnAt = e.age + 3 + animalDice.roll() * 4;
    const angle = animalDice.roll() * Math.PI * 2;
    const from = home ?? e.pos;
    m.goal = animalDice.roll() < 0.5 ? undefined : [from[0] + Math.cos(angle) * (home ? 3 : 6), from[1], from[2] + Math.sin(angle) * (home ? 3 : 6)];
  }
  if (!m.goal || flat(e.pos, m.goal) < 0.3) return;
  game.moveToward(e, m.goal, e.def.speed * 0.4);
  if (!careful(game, e)) m.goal = undefined;
}

function birth(game: Game, a: Entity, b: Entity): void {
  a.state.love = b.state.love = 0;
  a.state.wait = b.state.wait = ANIMAL_TIMES.breed;
  if (!roomNear(game, a.pos)) return;
  if (spawnAnimal(game, a.kind, [...a.pos], { baby: true })) noise(game, a, 'happy');
}

/** Away from a spot, or off to one side if water or a drop is in the way. */
function flee(game: Game, e: Entity, from: Vec3): void {
  const away = Math.atan2(e.pos[2] - from[2], e.pos[0] - from[0]);
  for (const turn of [0, 1.2, -1.2, 2.4, -2.4]) {
    game.moveToward(e, [e.pos[0] + Math.cos(away + turn) * 4, e.pos[1], e.pos[2] + Math.sin(away + turn) * 4], e.def.speed * FAST);
    if (careful(game, e)) return;
  }
}

function think(e: Entity, game: Game): void {
  const m = e.memory;
  const [x, y, z] = e.pos;
  const swimming = wet(game, x, y + 0.2, z);
  if (!swimming && e.onGround) m.dry = [x, y, z];
  const owner = ownerOf(game, e);
  const mode = e.state.mode as PetMode | undefined;
  let sleeping = false;
  // One saved before animals had hearts of their own size keeps its share of them.
  const { hp } = animal(e.kind)!;
  if (e.maxHp !== hp) [e.hp, e.maxHp] = [Math.ceil((e.hp / e.maxHp) * hp), hp];
  if (e.state.hurt && e.age >= (m.winceUntil ?? 0)) e.state.hurt = false;
  const scared = m.flee && e.age < m.flee.until ? (m.flee.from as Vec3) : undefined;
  const lead = m.lead && e.age < m.lead.until ? game.alive.find((p) => p.name === m.lead.name) : undefined;
  const lure = lead ?? (mode === 'sit' || mode === 'stay' ? undefined : game.alive
    .filter((p) => apart(p.pos, e.pos) <= LURE && animal(e.kind)!.foods.includes(holding(game, p) ?? ''))
    .sort((a, b) => apart(a.pos, e.pos) - apart(b.pos, e.pos))[0]);
  const partner = count(e, 'love') > 0 && adult(e) ? all(game).find((o) => o !== e && o.kind === e.kind && adult(o) && count(o, 'love') > 0 && apart(o.pos, e.pos) < 8) : undefined;

  if (scared) {
    flee(game, e, scared);
  } else if (lure) {
    approach(game, e, lure.pos);
    if (lead && flat(e.pos, lead.pos) <= CLOSE) m.lead = undefined;
  } else if (partner) {
    if (flat(e.pos, partner.pos) < (e.def.width + 0.8) && Math.abs(e.pos[1] - partner.pos[1]) < 1.2) birth(game, e, partner);
    else approach(game, e, partner.pos, 0.5);
  } else if (mode === 'sit') {
    // Stays put.
  } else if (mode === 'follow' && owner) {
    const far = apart(owner.pos, e.pos);
    // Stuck behind something counts as left behind too.
    m.stuck = far > 6 && !e.walk[0] && !e.walk[1] && flat(e.pos, m.was ?? e.pos) < 0.02 ? (m.stuck ?? 0) + 1 : 0;
    m.was = [...e.pos];
    if (far > LOST || m.stuck > 60) { if (hopTo(game, e, owner)) m.stuck = 0; }
    else approach(game, e, owner.pos, CLOSE);
  } else if (swimming && m.dry) {
    game.moveToward(e, m.dry);
  } else if (!e.state.owner && isNight(game.state.time)) {
    sleeping = true;
  } else if (mode === 'stay') {
    wander(game, e, (m.home ??= [...e.pos]));
  } else wander(game, e);
  if (sleeping) e.state.sleep = true;
  else if (e.state.sleep) e.state.sleep = false;
}

// ---------- feeding, giving and friends ----------

const petsOf = (game: Game, player: GamePlayer) => all(game).filter((e) => ownedBy(e, player));

function feed(game: Game, e: Entity, a: Animal, player: GamePlayer): void {
  const m = e.memory;
  // A moment between bites, so that a held button doesn't empty the bag.
  if (e.age < (m.ateAt ?? -1) + 0.7) return;
  const full = () => hint(game, player, `${some(e)} isn't hungry just now.`);
  const bite = () => {
    eat(game, player);
    m.ateAt = e.age;
    e.state.fed = true;
    game.markDirty();
    noise(game, e, 'happy');
  };
  if (!adult(e)) {
    bite();
    e.state.grow = Math.max(1, count(e, 'grow') - ANIMAL_TIMES.feed);
    return hint(game, player, `${some(e)} is growing!`);
  }
  if (a.tame && !e.state.owner) {
    if (petsOf(game, player).length >= ANIMAL_LIMITS.pets) return hint(game, player, `You already have ${ANIMAL_LIMITS.pets} animal friends.`);
    bite();
    const trust = count(e, 'trust') + 1;
    e.state.trust = trust;
    if (trust < a.tame) return hint(game, player, `${some(e)} likes you. ${a.tame - trust} more to make a friend.`);
    Object.assign(e.state, { owner: player.name, mode: 'follow', love: ANIMAL_TIMES.love, rest: ANIMAL_TIMES.give });
    return hint(game, player, `You made a friend! Right click your ${a.name.toLowerCase()} to name it.`);
  }
  if (count(e, 'love') > 0 || count(e, 'wait') > 0) return full();
  if (!roomNear(game, e.pos)) return hint(game, player, 'There are lots of animals here already.');
  bite();
  e.state.love = ANIMAL_TIMES.love;
}

function give(game: Game, e: Entity, a: Animal, player: GamePlayer): void {
  const item = a.tame ? seedsOf(CROPS[Math.min(CROPS.length - 1, Math.floor(animalDice.roll() * CROPS.length))].id) : a.gives.item;
  e.state.ready = false;
  e.state.rest = ANIMAL_TIMES.give;
  game.markDirty();
  noise(game, e, 'give');
  const what = a.tame ? `${itemDef(item)!.name.toLowerCase()} as a present` : a.gives.what;
  if (game.settings.mode !== 'survival') return hint(game, player, `${some(e)} gave you ${what}. In survival it goes in your bag.`);
  const left = addItem(bagOf(game, player), { item, count: a.gives.count });
  if (left) dropItem(game, [e.pos[0], e.pos[1] + 0.5, e.pos[2]], left);
  sendBag(game, player);
  hint(game, player, `${some(e)} gave you ${what}.`);
}

function use(e: Entity, game: Game, player: GamePlayer): void {
  const a = animal(e.kind)!;
  if (a.foods.includes(holding(game, player) ?? '')) return feed(game, e, a, player);
  if (e.state.owner) {
    if (!ownedBy(e, player)) return hint(game, player, `That is ${String(e.state.owner)}'s friend.`);
    if (e.state.ready) give(game, e, a, player);
    return game.tell('animals:menu', { id: e.id, kind: e.kind, name: e.state.name ?? '', mode: e.state.mode }, player);
  }
  if (!adult(e)) return hint(game, player, `${some(e)} is still little. Food helps it grow.`);
  if (e.state.ready) return give(game, e, a, player);
  hint(game, player, a.tame ? `${a.name}s love ${a.likes}. Feed one ${a.tame} times to make a friend.` : `${some(e)} needs a little while. It likes ${a.likes}.`);
}

// ---------- hunting ----------

/** Only a player's own blow or shot does harm, never Pip's, and never to a friend. */
const spared = (e: Entity, by: HurtBy) => !by.player || !!by.pip || !!e.state.owner;

function hurt(e: Entity, game: Game, amount: number, { player, pip }: HurtBy): void {
  if (!player || pip) return;
  const m = e.memory;
  if (!amount) {
    // A blow on a friend, which gives a little hop.
    if (e.age < (m.hopAt ?? 0)) return;
    m.hopAt = e.age + 3;
    game.jump(e, 5);
    return hint(game, player, ownedBy(e, player) ? "That is your friend. Friends can't be hurt." : `That is ${String(e.state.owner)}'s friend. Friends can't be hurt.`);
  }
  m.flee = { from: [...player.pos], until: e.age + FLEE };
  m.winceUntil = e.age + WINCE;
  m.lead = m.goal = undefined;
  Object.assign(e.state, { hurt: true, sleep: false, love: 0 });
  if (e.state.trust) e.state.trust = 0;
}

function died(e: Entity, game: Game): void {
  if (game.settings.mode !== 'survival' || !adult(e)) return;
  const amount = 1 + Math.min(2, Math.floor(animalDice.roll() * 3));
  dropItem(game, [e.pos[0], e.pos[1] + 0.5, e.pos[2]], { item: animal(e.kind)!.meat.id, count: amount });
}

for (const a of ANIMALS) registerBehaviour(a.kind, { tick: think, interact: use, spared, hurt, died });

// ---------- appearing, growing and staying ----------

/** Whether walking could ever get out: no, if the squares it can reach are few. Fences and closed gates make a pen. */
export function penned(game: Game, e: Entity): boolean {
  const { width, height } = e.def;
  const start = { x: Math.floor(e.pos[0]), z: Math.floor(e.pos[2]), y: e.pos[1] };
  const seen = new Set([`${start.x},${start.z}`]);
  const open = [start];
  for (let i = 0; i < open.length; i++) {
    const at = open[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, z] = [at.x + dx, at.z + dz];
      if (seen.has(`${x},${z}`)) continue;
      const y = standAt(game, x + 0.5, z + 0.5, at.y, e.def);
      if (y === null || bodyBumps(game.state.get, [x + 0.5 - dx / 2, Math.max(y, at.y), z + 0.5 - dz / 2], width, height)) continue;
      seen.add(`${x},${z}`);
      if (seen.size > PEN) return false;
      open.push({ x, z, y });
    }
  }
  return true;
}

/** Makes room by letting one go that nobody has met: far away, never fed and not in a pen. */
function retire(game: Game): boolean {
  const gone = all(game).find((e) => !kept(e) && game.players.every((p) => flat(p.pos, e.pos) > FAR) && !penned(game, e));
  if (gone) game.despawn(gone);
  return !!gone;
}

/** Where on the land near this spot an animal of some kind could stand, and which kinds suit it. */
export function meadow(game: Game, x: number, z: number): { pos: Vec3; kinds: Animal[] } | undefined {
  const [bx, bz] = [Math.floor(x), Math.floor(z)];
  const y = game.state.ground(bx, bz) + 1;
  const floor = game.getBlock(bx, y - 1, bz);
  const biome = biomeAt(game.state.seed, bx, bz, game.state.gen);
  if (floor !== B.snow && !(isEarth(floor) && floor !== B.dirt) && !(floor === B.sand && (biome === 'desert' || biome === 'coast'))) return undefined;
  const pos: Vec3 = [bx + 0.5, y, bz + 0.5];
  // Not on anything somebody made.
  if (game.state.world.placed(bx, y - 1, bz) || game.nearestStructure(pos, 3)) return undefined;
  if (wet(game, x, y, z) || bodyBumps(game.state.get, pos, 0.9, 1)) return undefined;
  const kinds = ANIMALS.filter((a) => a.biomes.includes(biome));
  return kinds.length ? { pos, kinds } : undefined;
}

/** Tries to bring one or two to the land near a player. */
function arrive(game: Game, player: GamePlayer): boolean {
  if (all(game).filter((e) => flat(e.pos, player.pos) <= ANIMAL_LIMITS.area).length >= ANIMAL_LIMITS.few) return false;
  for (let tries = 0; tries < 8; tries++) {
    const angle = animalDice.roll() * Math.PI * 2;
    const far = 14 + animalDice.roll() * 16;
    const spot = meadow(game, player.pos[0] + Math.cos(angle) * far, player.pos[2] + Math.sin(angle) * far);
    if (!spot || game.players.some((p) => flat(p.pos, spot.pos) < 12)) continue;
    const a = spot.kinds[Math.min(spot.kinds.length - 1, Math.floor(animalDice.roll() * spot.kinds.length))];
    let made = 0;
    for (let i = 0; i < a.group; i++) {
      if ((all(game).filter((e) => !kept(e)).length >= ANIMAL_LIMITS.wild || all(game).length >= ANIMAL_LIMITS.world) && !retire(game)) break;
      if (spawnAnimal(game, a.kind, [spot.pos[0] + i * 0.3, spot.pos[1], spot.pos[2]], { yaw: angle })) made++;
    }
    return made > 0;
  }
  return false;
}

/** A second goes by for each animal's timers. */
function age(game: Game, e: Entity): void {
  for (const key of ['love', 'wait', 'rest', 'grow']) if (count(e, key) > 0) e.state[key] = count(e, key) - 1;
  const a = animal(e.kind)!;
  if (e.state.baby && !count(e, 'grow')) {
    e.state.baby = false;
    if (!a.tame) e.state.ready = true;
    game.markDirty();
  }
  if (e.state.ready === false && !count(e, 'rest')) e.state.ready = true;
  // A friend earns its first present.
  else if (e.state.owner && e.state.ready === undefined && !count(e, 'rest')) e.state.ready = true;
  // So that where it has got to is saved.
  const was = e.memory.saved as Vec3 | undefined;
  if (!was || flat(was, e.pos) > 1.5) { e.memory.saved = [...e.pos]; if (was) game.markDirty(); }
}

/** Nudges apart those standing in each other. */
function spread(game: Game): void {
  const list = all(game);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const dx = a.pos[0] - b.pos[0];
      const dz = a.pos[2] - b.pos[2];
      const near = (a.def.width + b.def.width) / 2;
      if (Math.abs(dx) >= near || Math.abs(dz) >= near || Math.abs(a.pos[1] - b.pos[1]) > 1) continue;
      const d = Math.hypot(dx, dz);
      if (d >= near) continue;
      const [x, z] = d > 0.01 ? [dx / d, dz / d] : [1, 0];
      a.push = [a.push[0] + x * 0.2, a.push[1] + z * 0.2];
      b.push = [b.push[0] - x * 0.2, b.push[1] - z * 0.2];
    }
  }
}

interface Scratch { wait: number; next: Map<GamePlayer, number> }
const scratch = (game: Game) => game.scratch<Scratch>('animals', () => ({ wait: 0, next: new Map() }));

registerSystem({
  id: 'animals',
  tick(game, dt) {
    spread(game);
    const s = scratch(game);
    if ((s.wait += dt) < 1) return;
    s.wait -= 1;
    for (const e of all(game)) age(game, e);
    if (!on(game)) return;
    for (const player of game.alive) {
      const next = s.next.get(player) ?? game.clock + FIRST;
      s.next.set(player, next);
      if (game.clock < next) continue;
      // Sooner again while there is hardly anything about.
      const near = () => all(game).filter((e) => flat(e.pos, player.pos) <= ANIMAL_LIMITS.area).length;
      s.next.set(player, game.clock + (arrive(game, player) && near() >= 2 ? 40 : 4));
    }
  },
  playerLeft(game, player) { scratch(game).next.delete(player); },
  settingsChanged(game, before) {
    if (on(game) || before.features[ANIMAL_SETTINGS]?.on === false) return;
    // Switched off: the ones nobody has met leave. Those somebody cared for are kept.
    for (const e of all(game)) if (!kept(e)) game.despawn(e, true);
  },
});

// ---------- what players' games ask ----------

const object = (data: unknown) => (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;

registerClientMessage('animals:hold', (_game, player, data) => {
  const { block } = object(data);
  const item = isBlockId(block) && block !== B.air ? blockItem(block) : undefined;
  if (item) picked.set(player, item);
  else picked.delete(player);
});

/** The player's own friend, if they are beside it. */
function friend(game: Game, player: GamePlayer, id: unknown): Entity | undefined {
  const e = typeof id === 'string' ? game.entity(id) : undefined;
  return e && animal(e.kind) && ownedBy(e, player) && !player.vitals.dead && apart(player.pos, e.pos) <= 10 ? e : undefined;
}

registerClientMessage('animals:name', (game, player, data) => {
  const { id, name } = object(data);
  const e = friend(game, player, id);
  if (!e || typeof name !== 'string') return;
  const clean = cleanText(name, PET_NAME).trim();
  if (clean && (!/^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u.test(clean) || checkName(clean))) return hint(game, player, 'Please pick a different name.');
  e.state.name = clean;
  game.markDirty();
  hint(game, player, clean ? `Hello, ${clean}!` : 'The name is gone.');
});

registerClientMessage('animals:mode', (game, player, data) => {
  const { id, mode } = object(data);
  const e = friend(game, player, id);
  if (!e || !PET_MODES.includes(mode as PetMode)) return;
  e.state.mode = mode as string;
  e.memory.home = [...e.pos];
  e.memory.lead = undefined;
  game.markDirty();
  noise(game, e, 'happy');
});

registerClientMessage('animals:call', (game, player, data) => {
  const a = animal(String(object(data).kind));
  if (!a || !on(game) || !roomNear(game, player.pos)) return;
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [x, z] = [player.pos[0] + fx * 4, player.pos[2] + fz * 4];
  spawnAnimal(game, a.kind, [x, standAt(game, x, z, player.pos[1] + 1, a) ?? player.pos[1] + 1, z], { yaw: player.yaw + Math.PI });
}, { host: true });

// ---------- Pip ----------

const WORDS = new RegExp(`\\b(animals?|pets?|friends?|${ANIMALS.map((a) => `${a.kind}s?`).join('|')})\\b`, 'i');

/** What Pip may be asked about: the player's own friends and the nearest of each kind. Only when animals are spoken of. */
export function animalCandidates(game: Game, player: GamePlayer, text: string): Candidate[] {
  const list = all(game).sort((a, b) => apart(player.pos, a.pos) - apart(player.pos, b.pos));
  const said = text.toLowerCase();
  if (!WORDS.test(text) && !list.some((e) => e.state.name && said.includes(String(e.state.name).toLowerCase()))) return [];
  const kinds = new Set<string>();
  return list.filter((e) => ownedBy(e, player) || (!e.state.owner && !kinds.has(e.kind) && !!kinds.add(e.kind))).map((e) => {
    const kind = animalTitle(e.kind).toLowerCase();
    const d = Math.round(apart(player.pos, e.pos));
    // This can go to a model, so a name is only in it if the message has it already.
    const who = e.state.name && said.includes(String(e.state.name).toLowerCase()) ? `${String(e.state.name)} the ${kind}` : ownedBy(e, player) ? `your pet ${kind}` : `a ${kind}`;
    return { id: e.id, refType: 'animal', label: `${who}, ${d} blocks away`, distance: d };
  });
}

/** Which way something is, as the player sees it. */
function way(player: GamePlayer, to: Vec3): string {
  const [fx, fz] = forwardFromYaw(player.yaw);
  const [dx, dz] = [to[0] - player.pos[0], to[2] - player.pos[2]];
  const ahead = dx * fx + dz * fz;
  const right = -dx * fz + dz * fx;
  if (Math.abs(ahead) >= Math.abs(right)) return ahead >= 0 ? 'ahead of you' : 'behind you';
  return right > 0 ? 'to your right' : 'to your left';
}

export interface AnimalDone { ok: boolean; message: string; position?: Vec3 }
const no = (message: string): AnimalDone => ({ ok: false, message });

export function animalAct(game: Game, player: GamePlayer, action: string, id: string | null): AnimalDone {
  const named = id ? game.entity(id) : undefined;
  if (id && (!named || !animal(named.kind))) return no("That one isn't here any more");
  // With no name given, their own friend comes first.
  const e = named ?? petsOf(game, player)[0] ?? all(game).sort((a, b) => apart(player.pos, a.pos) - apart(player.pos, b.pos))[0];
  if (!e) return no(on(game) ? "I can't find any animals yet. Look around on the grass" : 'Friendly animals are switched off in the menu');
  const who = e.state.name ? String(e.state.name) : ownedBy(e, player) ? `your ${animalTitle(e.kind).toLowerCase()}` : `the ${animalTitle(e.kind).toLowerCase()}`;
  const d = Math.round(apart(player.pos, e.pos));
  if (action === 'find_animal') {
    const where = d < 3 ? 'right beside you' : `${d} blocks away, ${way(player, e.pos)}`;
    return { ok: true, message: `${who.replace(/^./, (c) => c.toUpperCase())} is ${where}`, position: [...e.pos] };
  }
  if (e.state.owner && !ownedBy(e, player)) return no(`That is ${String(e.state.owner)}'s friend, so I'll leave it with them`);
  if (ownedBy(e, player)) {
    e.state.mode = 'follow';
    game.markDirty();
    if (d > LOST && !hopTo(game, e, player)) return no(`Stand on dry land and I'll bring ${who}`);
  } else if (d > LOST) return { ok: false, message: `${who.replace(/^the /, 'The ')} is ${d} blocks away, ${way(player, e.pos)}. That is too far to lead`, position: [...e.pos] };
  e.memory.lead = { name: player.name, until: e.age + 30 };
  return { ok: true, message: `I'm bringing ${who} over`, position: [...e.pos] };
}
