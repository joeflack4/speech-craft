/**
 * Defense plants on the server. Each plant is a plant block with an entity in the same cell: the block is what players
 * place and dig, the entity keeps its health and state. All the numbers are in the shared file.
 */
import {
  B, DEW, GARDEN, featureSettings, MEND, PLANTS, PLANT_LIMIT, PUFF, PUFF_CROWD, PUFF_SPEED, bodyBumps, isPlant, isSoil, isSolid, plant,
  plantOfBlock, DUSTNIP, MOSSLING, PURSE_LIMIT, type GardenOptions, type Plant, type Stack, type Vec3,
} from '@speech-craft/shared';
import { dropItem } from '../dropped-items';
import type { Entity, Game, GamePlayer } from '../game';
import { registerBehaviour, registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';
import { launch, registerProjectile } from '../projectiles';
import { addTargets, entityTarget, spawnCreature } from './creatures';
import { heldSlot, markDrops } from './survival';

/** With a player this close, a creature only goes for a plant it has run into. */
const PLAYER_NEAR = 8;
const PLANT_NOTICED = 10;
/** How long a pinch or a puff is shown. */
const ACT_SECONDS = 0.4;
const CHECK_SECONDS = 0.25;

interface Mind { grown: number; wait: number; acted: number }
const mindOf = (e: Entity): Mind => (e.memory.garden ??= { grown: 0, wait: 0, acted: 0 } satisfies Mind);

export const plants = (game: Game): Entity[] => game.entities.filter((e) => plant(e.kind));
const cellOf = ({ pos }: Entity): Vec3 => [Math.floor(pos[0]), Math.floor(pos[1]), Math.floor(pos[2])];
export const plantAt = (game: Game, [x, y, z]: Vec3): Entity | undefined =>
  plants(game).find((e) => cellOf(e).every((v, i) => v === [x, y, z][i]));
export const isGrown = (e: Entity): boolean => (e.state.secs as number ?? 0) >= plant(e.kind)!.grow;
const dewIn = (e: Entity) => (e.state.dew as number) ?? 0;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const survival = (game: Game) => game.settings.mode === 'survival';
const options = (game: Game) => game.options<GardenOptions>(GARDEN);
const harm = (game: Game, p: Plant) => (p.damage! * options(game).damage) / 100;
const mostHp = (game: Game, p: Plant) => Math.max(1, Math.round((p.hp * options(game).health) / 100));
/** The share of its health a plant has lost, in the points its item counts. */
const worn = (e: Entity) => Math.ceil(((e.maxHp - e.hp) * plant(e.kind)!.hp) / e.maxHp);

// ---------- the dew a creative player spends ----------

/** By lower-case name: dew is saved with the world, waits are not. */
const purses = (game: Game) => game.data(GARDEN, () => ({ purse: {} as Record<string, number> })).purse;
const times = (game: Game) => game.scratch('garden:times', () => ({ clock: 0, trickle: 0, again: new Map<string, number>(), seen: '' }));
export const dewOf = (game: Game, player: GamePlayer): number => purses(game)[player.name.toLowerCase()] ?? options(game).start;
function tellPurse(game: Game, player: GamePlayer): void {
  const { clock, again } = times(game);
  const name = `${player.name.toLowerCase()} `;
  const wait = Object.fromEntries([...again].filter(([key, at]) => key.startsWith(name) && at > clock).map(([key, at]) => [key.slice(name.length), at - clock]));
  game.tell('garden:purse', { dew: dewOf(game, player), wait }, player);
}
function setDew(game: Game, player: GamePlayer, dew: number): void {
  purses(game)[player.name.toLowerCase()] = Math.min(PURSE_LIMIT, Math.max(0, dew));
  game.markDirty();
  tellPurse(game, player);
}
/** Why a creative player can't plant this now, if they can't. */
function refusal(game: Game, player: GamePlayer, p: Plant): string | undefined {
  if (survival(game)) return;
  const { clock, again } = times(game);
  const left = (again.get(`${player.name.toLowerCase()} ${p.item}`) ?? 0) - clock;
  if (options(game).cooldown && left > 0) return `${p.name} is ready again in ${Math.ceil(left)} seconds.`;
  if (options(game).costs && dewOf(game, player) < p.cost[DEW]) return `${p.name} needs ${p.cost[DEW]} glimmerdew.`;
}
function pay(game: Game, player: GamePlayer, p: Plant): void {
  if (survival(game)) return;
  const { clock, again } = times(game);
  if (options(game).cooldown) again.set(`${player.name.toLowerCase()} ${p.item}`, clock + p.again);
  if (options(game).costs) setDew(game, player, dewOf(game, player) - p.cost[DEW]);
  else tellPurse(game, player);
}
const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);

function set(game: Game, e: Entity, key: string, value: number | boolean | string): void {
  if (e.state[key] === value) return;
  e.state[key] = value;
  game.markDirty();
}

/** Puts a plant's dew in the bag, leaving what doesn't fit in the plant. */
function collect(game: Game, player: GamePlayer, e: Entity): void {
  const have = dewIn(e);
  if (!have) return;
  if (!survival(game)) {
    const took = Math.min(have, PURSE_LIMIT - dewOf(game, player));
    if (!took) return;
    set(game, e, 'dew', have - took);
    setDew(game, player, dewOf(game, player) + took);
    return;
  }
  const left = addItem(bagOf(game, player), { item: DEW, count: have })?.count ?? 0;
  if (left === have) return;
  set(game, e, 'dew', left);
  sendBag(game, player);
}

/** A plant's item, with the harm it has taken. */
function itemOf(e: Entity): Stack {
  const hurt = worn(e);
  return { item: plant(e.kind)!.item, count: 1, ...(hurt > 0 ? { used: hurt } : {}) };
}
markDrops((game, at, drop) => {
  const e = plantAt(game, at);
  return e && plant(e.kind)!.item === drop.item ? { ...drop, ...itemOf(e) } : drop;
});
/** How hurt the plant in each player's hand is, noted before the bag gives it up. */
const carried = new WeakMap<GamePlayer, number>();

/** A plant that is gone leaves its dew, and itself too unless it was beaten. Creative worlds keep the ground clear. */
function remove(game: Game, e: Entity, whole: boolean): void {
  const [x, y, z] = cellOf(e);
  if (survival(game)) {
    if (whole) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], itemOf(e));
    if (dewIn(e)) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], { item: DEW, count: dewIn(e) });
  }
  game.despawn(e);
}

// ---------- what each one does ----------

/** The nearest hostile creature within reach that it can see. */
function quarry(game: Game, e: Entity, p: Plant, reach: (c: Entity) => number): Entity | undefined {
  const eye = game.eyes(e);
  return game.nearestEntity(e.pos, 'hostile', p.range! + 2, (c) => reach(c) <= p.range! && game.canSee(eye, game.eyes(c)));
}

function shoot(game: Game, e: Entity, p: Plant): boolean {
  if (game.entities.filter((x) => x.def.flies).length >= PUFF_CROWD) return false;
  const from = game.eyes(e);
  const target = quarry(game, e, p, (c) => flat(c.pos, e.pos));
  if (!target) return false;
  // Aim where it will be.
  const time = flat(target.pos, e.pos) / PUFF_SPEED;
  const to: Vec3 = [target.pos[0] + target.vel[0] * time, target.pos[1] + target.def.height / 2, target.pos[2] + target.vel[2] * time];
  const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1;
  const velocity = to.map((v, i) => ((v - from[i]) / d) * PUFF_SPEED) as Vec3;
  game.face(e, target.pos);
  return !!launch(game, PUFF, from, velocity, { damage: harm(game, p), by: { entity: e }, only: 'hostile', flySeconds: (p.range! + 2) / PUFF_SPEED, stuckSeconds: 0.1 });
}

function pinch(game: Game, e: Entity, p: Plant): boolean {
  const target = quarry(game, e, p, (c) => (Math.abs(c.pos[1] - e.pos[1]) < 1.2 ? flat(c.pos, e.pos) - c.def.width / 2 : Infinity));
  if (!target) return false;
  game.face(e, target.pos);
  game.damageEntity(target, harm(game, p), { entity: e });
  return true;
}

/** Hurts everything hostile round it. It is used up by this. */
function burst(game: Game, e: Entity, p: Plant): boolean {
  if (!quarry(game, e, p, (c) => (Math.abs(c.pos[1] - e.pos[1]) < 1.5 ? flat(c.pos, e.pos) - c.def.width / 2 : Infinity))) return false;
  for (const c of [...game.entities]) {
    if (c.faction === 'hostile' && !c.def.flies && !c.def.item && Math.abs(c.pos[1] - e.pos[1]) < 1.5 && flat(c.pos, e.pos) <= p.blast!) game.damageEntity(c, harm(game, p), { entity: e });
  }
  return true;
}

function tick(e: Entity, game: Game, dt: number): void {
  // Asleep while the mod is off: nothing grows, fills or fights.
  if (!game.mod(GARDEN)) { if (e.state.act) set(game, e, 'act', ''); return; }
  const p = plant(e.kind)!;
  const mind = mindOf(e);
  if (!isGrown(e)) {
    mind.grown += dt;
    if (mind.grown < 1) return;
    mind.grown -= 1;
    set(game, e, 'secs', ((e.state.secs as number) ?? 0) + 1);
    return;
  }
  if (p.role === 'makes') {
    if (dewIn(e) >= p.holds!) mind.wait = 0;
    else if ((mind.wait += dt) >= p.rest!) {
      mind.wait = 0;
      set(game, e, 'dew', dewIn(e) + 1);
    }
    return;
  }
  if (p.role === 'bursts') {
    // It swells for a moment after it has gone off, so that the burst is seen.
    if (e.state.act === 'go') {
      if ((mind.acted -= dt) > 0) return;
      game.setBlock(...cellOf(e), B.air);
      game.despawn(e);
      return;
    }
    set(game, e, 'ready', true);
    if (!burst(game, e, p)) return;
    mind.acted = ACT_SECONDS;
    set(game, e, 'act', 'go');
    return;
  }
  if (p.role !== 'shoots' && p.role !== 'bites') return;
  mind.wait = Math.max(0, mind.wait - dt);
  mind.acted = Math.max(0, mind.acted - dt);
  if (!mind.acted) set(game, e, 'act', '');
  set(game, e, 'ready', mind.wait === 0);
  if (mind.wait > 0) return;
  if (p.role === 'shoots' ? !shoot(game, e, p) : !pinch(game, e, p)) return;
  mind.wait = p.rest!;
  mind.acted = ACT_SECONDS;
  set(game, e, 'act', 'go');
  set(game, e, 'ready', false);
}

for (const p of PLANTS) {
  registerBehaviour(p.kind, {
    tick,
    died(e, game) {
      game.setBlock(...cellOf(e), B.air);
      remove(game, e, false);
    },
  });
}
registerProjectile(PUFF);

/** Sticky moss slows, and roots hold back. Done before anything moves. */
function hinder(game: Game): void {
  const holding = plants(game).filter((e) => ['slows', 'blocks'].includes(plant(e.kind)!.role) && isGrown(e));
  if (!holding.length) return;
  const creatures = game.entities.filter((c) => c.faction === 'hostile' && !c.def.flies && !c.def.item);
  for (const e of holding) {
    const p = plant(e.kind)!;
    let caught = false;
    for (const c of creatures) {
      if (Math.abs(c.pos[1] - e.pos[1]) >= 1) continue;
      const d = flat(c.pos, e.pos);
      if (p.role === 'slows') {
        if (d > p.range!) continue;
        c.slow = p.slow;
        caught = true;
        continue;
      }
      const least = 0.45 + c.def.width / 2;
      if (d >= least) continue;
      const [ax, az] = d > 0.01 ? [(c.pos[0] - e.pos[0]) / d, (c.pos[2] - e.pos[2]) / d] : [1, 0];
      const to: Vec3 = [e.pos[0] + ax * least, c.pos[1], e.pos[2] + az * least];
      if (!bodyBumps(game.state.get, to, c.def.width, c.def.height)) c.pos = to;
    }
    if (p.role === 'slows') set(game, e, 'act', caught ? 'go' : '');
  }
}

/** A plant whose ground or block has gone drops as an item. */
function uproot(game: Game): void {
  for (const e of plants(game)) {
    const [x, y, z] = cellOf(e);
    const block = game.getBlock(x, y, z);
    const own = block === plant(e.kind)!.block;
    if (own && isSolid(game.getBlock(x, y - 1, z))) continue;
    if (own) game.setBlock(x, y, z, B.air);
    remove(game, e, true);
  }
}

/** Walking up to a Dewcup collects what it holds. */
function gather(game: Game): void {
  for (const e of plants(game)) {
    if (!dewIn(e)) continue;
    for (const player of game.alive) {
      const up = e.pos[1] - player.pos[1];
      if (flat(player.pos, e.pos) < 1.3 && up > -0.8 && up < 2.2 && game.canSee(game.eyes(player), game.eyes(e))) collect(game, player, e);
    }
  }
}

addTargets((game, creature) => {
  if (!game.mod(GARDEN)) return [];
  const busy = game.alive.some((p) => flat(p.pos, creature.pos) <= PLAYER_NEAR);
  const reach = busy ? creature.def.width / 2 + 0.75 : PLANT_NOTICED;
  // Moss is walked over, not into, so it is no reason to leave a player.
  return plants(game).filter((e) => flat(e.pos, creature.pos) <= reach && !(busy && plant(e.kind)!.role === 'slows')).map((e) => entityTarget(game, e));
});

/** A free drop now and then for each creative player. */
function trickle(game: Game, dt: number): void {
  const t = times(game);
  t.clock += dt;
  const every = options(game).trickle;
  if (survival(game) || !every || (t.trickle += dt) < every) return;
  t.trickle = 0;
  for (const player of game.players) if (dewOf(game, player) < PURSE_LIMIT) setDew(game, player, dewOf(game, player) + 1);
}

/** Creatures that go only for plants, to try a garden out. */
export function sendPests(game: Game, player: GamePlayer): number {
  let sent = 0;
  const kinds = [MOSSLING, DUSTNIP, MOSSLING];
  for (let turn = 0; turn < 16 && sent < kinds.length; turn++) {
    const angle = player.yaw + turn * 0.7;
    const at: Vec3 = [player.pos[0] - Math.sin(angle) * 10, player.pos[1], player.pos[2] - Math.cos(angle) * 10];
    while (at[1] < player.pos[1] + 8 && bodyBumps(game.state.get, at, 1, 1.5)) at[1]++;
    while (at[1] > player.pos[1] - 8 && !isSolid(game.getBlock(Math.floor(at[0]), Math.floor(at[1]) - 1, Math.floor(at[2])))) at[1]--;
    if (bodyBumps(game.state.get, at, 1, 1.5)) continue;
    const [nearest] = plants(game).sort((a, b) => flat(a.pos, at) - flat(b.pos, at));
    if (spawnCreature(game, kinds[sent], at, { stays: true, noDrops: true, leavesPlayers: true, target: nearest ? entityTarget(game, nearest) : player.pos })) sent++;
  }
  return sent;
}
registerClientMessage('garden:pests', (game, player) => {
  if (game.mod(GARDEN) && !sendPests(game, player)) hint(game, player, 'No room for pests here.');
}, { host: true });
registerClientMessage('garden:ask', (game, player) => { if (game.mod(GARDEN)) tellPurse(game, player); });

registerSystem({
  id: GARDEN,
  settingsChanged(game, before) {
    const was = featureSettings<GardenOptions>(before, GARDEN);
    const now = options(game);
    if (was.start !== now.start) for (const name of Object.keys(purses(game))) purses(game)[name] = now.start;
    if (was.health !== now.health) {
      for (const e of plants(game)) {
        const share = e.hp / e.maxHp;
        e.maxHp = mostHp(game, plant(e.kind)!);
        e.hp = e.maxHp * share;
      }
    }
    game.markDirty();
    if (game.mod(GARDEN)) for (const player of game.players) tellPurse(game, player);
  },
  tick(game, dt) {
    if (game.mod(GARDEN)) { hinder(game); trickle(game, dt); }
    const s = game.scratch(GARDEN, () => ({ check: 0 }));
    if ((s.check += dt) < CHECK_SECONDS) return;
    s.check = 0;
    uproot(game);
    if (game.mod(GARDEN)) gather(game);
  },
  allowEdit(game, player, [x, y, z, block]) {
    if (!isPlant(block) || block === game.getBlock(x, y, z)) return;
    if (!game.mod(GARDEN) || !plantOfBlock(block) || game.getBlock(x, y, z) !== B.air) return false;
    if (!isSoil(game.getBlock(x, y - 1, z))) { hint(game, player, 'Plants grow on grass, dirt, sand or snow.'); return false; }
    if (plants(game).length >= PLANT_LIMIT) { hint(game, player, 'The garden is full.'); return false; }
    const no = refusal(game, player, plantOfBlock(block)!);
    if (no) { hint(game, player, no); return false; }
    carried.set(player, survival(game) ? (bagOf(game, player)[heldSlot(player)]?.used ?? 0) : 0);
  },
  edited(game, player, [x, y, z, block], previous) {
    if (block === previous) return;
    if (isPlant(previous)) {
      const old = plantAt(game, [x, y, z]);
      if (old) {
        // Survival's own rule has given the plant back. Its dew comes too.
        collect(game, player, old);
        if (survival(game) && dewIn(old)) dropItem(game, [x + 0.5, y + 0.25, z + 0.5], { item: DEW, count: dewIn(old) });
        game.despawn(old);
      }
    }
    const p = plantOfBlock(block);
    if (!p) return;
    const planted = game.spawn(p.kind, [x + 0.5, y, z + 0.5], { yaw: player.yaw, state: { secs: 0 }, maxHp: mostHp(game, p) });
    if (!planted) return;
    planted.hp = Math.max(1, planted.maxHp - ((carried.get(player) ?? 0) * planted.maxHp) / p.hp);
    pay(game, player, p);
  },
  /** Right click: mend a hurt plant, or take a Dewcup's dew. */
  useBlock(game, player, at) {
    if (!game.mod(GARDEN) || !isPlant(game.getBlock(...at))) return;
    const e = plantAt(game, at);
    if (!e) return;
    if (e.hp < e.maxHp) {
      const bag = bagOf(game, player);
      if (survival(game)) {
        if (bag[heldSlot(player)]?.item !== DEW) {
          if (!dewIn(e)) hint(game, player, 'Hold glimmerdew to mend it.');
          collect(game, player, e);
          return;
        }
        const i = heldSlot(player);
        if (!--bag[i]!.count) bag[i] = null;
        sendBag(game, player);
      }
      e.hp = survival(game) ? Math.min(e.maxHp, e.hp + e.maxHp * MEND) : e.maxHp;
      game.markDirty();
      return;
    }
    if (!isGrown(e)) hint(game, player, 'It is still growing.');
    else collect(game, player, e);
  },
});
