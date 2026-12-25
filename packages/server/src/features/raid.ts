/**
 * The enemy raid, started and stopped from the menu: waves of creatures come from outside and break what has been
 * built near the players, who chase them off. What is broken goes on a list (raid-damage.ts) and can all be put back.
 */
import {
  B, BLOCKS, MOSSLING, RAID_BADGE, RAID_MAX_BROKEN, RAID_WARNING, bumps, creature, partnerOf, entityKind, heightAt, looseTorches, unstick,
  waveKinds, waveSizes, type RaidOptions, type Vec3, isTilled,
} from '@speech-craft/shared';
import { standAt } from '../creature-path';
import { boxKind } from '../containers';
import { dropItem } from '../dropped-items';
import type { Entity, Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { addItem, bagOf, sendBag } from '../inventory';
import { breakBlock, cellKey, mend } from '../raid-damage';
import type { GameState, WorldObject } from '../state';
import { dice, placeTarget, playerTarget, setTarget, somewhere, spawnCreature, type Target } from './creatures';

/** How far round the players things are gone for. */
const REACH = 28;
/** Raiders come in from this far, and never appear nearer to anyone than the second. */
const FROM = 24;
const NOT_WITHIN = 14;
/** Seconds without a blow before a raider tries something else, and before cracks close again. */
const GIVE_UP = 12;
const HEAL = 8;
const BY_HAND = 'things built by hand';

export type Outcome = 'won' | 'time' | 'stopped';
export interface RaidResult {
  outcome: Outcome;
  chased: number;
  total: number;
  damaged: { name: string; blocks: number }[];
  saved: string[];
  reward: boolean;
}

interface Raider { entity: Entity; block?: string; since: number; skip: Set<string> }
interface Cell { at: Vec3; block: number; feet: number; high: number }
interface Raid {
  at: number;
  seconds: number;
  wave: number;
  waveAt: number;
  queue: string[];
  raiders: Map<string, Raider>;
  spawned: number;
  chased: number;
  damaged: Map<string, number>;
  builds: Map<string, string>;
  cracks: Map<string, { points: number; at: number }>;
  cells: Cell[];
  cellsAt: number;
  check: number;
  angle: number;
}

/** `told` is how many broken blocks the players last heard of. */
interface Live { raid?: Raid; told?: number }
const live = (game: Game) => game.scratch<Live>('raid', () => ({}));
/** Saved, so that a restart in the middle of a raid ends it properly. */
interface Saved { running?: { unpeaced: boolean } }
const saved = (game: Game) => game.data<Saved>('raid', () => ({}));

export const raiding = (game: Game): boolean => !!live(game).raid;
const options = (game: Game) => game.options<RaidOptions>('raid');
const flat = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const playerCount = (game: Game) => Math.max(1, game.players.length);
/** Creative players are left alone, and so is everyone if the setting says so. */
const hunting = (game: Game) => game.settings.mode === 'survival' && options(game).hunt;

/** Land, water, scenery and the trees that grew are not buildings. */
const scenery = (o?: WorldObject) => !!o && (o.natural || (o.recipe?.type === 'feature' && o.recipe.kind !== 'lamp_post'));

/** The height of the land as it was made, kept by column: it is slow to work out and never changes. */
const lies = new WeakMap<GameState, Map<string, number>>();
function lie(state: GameState, x: number, z: number): number {
  let columns = lies.get(state);
  if (!columns) lies.set(state, (columns = new Map()));
  let h = columns.get(`${x},${z}`);
  if (h === undefined) columns.set(`${x},${z}`, (h = heightAt(state.seed, x, z, state.gen)));
  return h;
}

/** Somebody is standing on this, or above it. */
const holdsSomeone = (game: Game, [x, y, z]: Vec3) =>
  game.players.some((p) => Math.abs(x + 0.5 - p.pos[0]) < 0.8 && Math.abs(z + 0.5 - p.pos[2]) < 0.8 && y < p.pos[1] - 0.05);

/**
 * Whether raiders may break the block here: something built, above the lie of the land, that holds nothing and nobody.
 * Chests and furnaces are left alone, full or not.
 */
export function breakable(game: Game, at: Vec3): boolean {
  const [x, y, z] = at;
  const block = game.getBlock(x, y, z);
  const kind = BLOCKS[block]?.kind;
  // Torches are too small to hit: they come down with what holds them.
  if ((kind !== 'cube' && kind !== 'shape') || block === B.leaves || isTilled(block) || BLOCKS[block].shape?.family === 'torch' || boxKind(block) || BLOCKS[block].dig?.seconds === Infinity) return false;
  const { state } = game;
  if (y <= 1 || !state.world.placed(x, y, z) || state.broken.has(cellKey(x, y, z)) || y <= lie(state, x, z)) return false;
  if (scenery(state.ownerOf(x, y, z))) return false;
  const half = partnerOf(state.get, block, at);
  return !holdsSomeone(game, at) && !(half && holdsSomeone(game, half));
}

/**
 * Where a raider would stand to hit a block: beside it, level with it or one below. `high` is how far that is above the
 * lie of the land, such as up on a roof: the lowest is what can be walked to.
 */
function beside(game: Game, [x, y, z]: Vec3): { feet: number; high: number } | null {
  let best: { feet: number; high: number } | null = null;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const [nx, nz] = [x + dx + 0.5, z + dz + 0.5];
    for (const feet of [y, y - 1]) {
      const body = bumps(game.state.get, nx - 0.3, feet, nz - 0.3, nx + 0.3, feet + 1.1, nz + 0.3);
      if (body || !bumps(game.state.get, nx - 0.3, feet - 0.2, nz - 0.3, nx + 0.3, feet, nz + 0.3)) continue;
      const high = Math.max(0, feet - 1 - lie(game.state, x + dx, z + dz));
      if (!best || high < best.high) best = { feet, high };
    }
  }
  return best;
}

/** The blocks near the players that a raider could get at. */
function lookAround(game: Game): Cell[] {
  const found: Cell[] = [];
  const seen = new Set<string>();
  const done: Vec3[] = [];
  for (const player of game.players) {
    // Players close together are looked round once.
    if (done.some((p) => flat(p, player.pos) < 8)) continue;
    done.push(player.pos);
    for (const at of game.state.world.placedNear(player.pos[0], player.pos[2], REACH)) {
      // A player may be flying, or up a tower, so this is generous.
      if (Math.abs(at[1] - player.pos[1]) > 16) continue;
      const key = cellKey(...at);
      if (seen.has(key)) continue;
      seen.add(key);
      const spot = beside(game, at);
      if (spot && breakable(game, at)) found.push({ at, block: game.getBlock(...at), ...spot });
    }
  }
  return found;
}

function crack(game: Game, at: Vec3, stage: number, block: number, to?: GamePlayer): void {
  game.tell('raid:crack', { at, stage, block }, to);
}

/** A blow on a block. Enough of them and it breaks. */
function blow(game: Game, raid: Raid, at: Vec3, amount: number): void {
  if (!breakable(game, at) || game.state.broken.size >= RAID_MAX_BROKEN - 1) return;
  const key = cellKey(...at);
  const block = game.getBlock(...at);
  const c = raid.cracks.get(key) ?? { points: 0, at: 0 };
  c.points += amount;
  c.at = game.clock;
  raid.cracks.set(key, c);
  const need = options(game).toughness;
  if (c.points < need) return crack(game, at, c.points / need, block);
  const owner = game.state.ownerOf(...at);
  const half = partnerOf(game.state.get, block, at);
  let broke = 0;
  for (const cell of half ? [at, half] : [at]) {
    if (!breakBlock(game.state, cell)) continue;
    broke++;
    raid.cracks.delete(cellKey(...cell));
    crack(game, cell, 1, block);
    // Its torches come down too, and are repaired with it.
    for (const torch of looseTorches(game.state.get, cell)) if (breakBlock(game.state, torch)) broke++;
  }
  const name = owner ? `the ${owner.name}` : BY_HAND;
  if (broke) raid.damaged.set(name, (raid.damaged.get(name) ?? 0) + broke);
}

const nearestPlayer = (game: Game, pos: Vec3) => [...game.alive].sort((a, b) => flat(a.pos, pos) - flat(b.pos, pos))[0];

/** Gives a raider somewhere to be: the nearest thing to break, or else a player. */
function aim(game: Game, raid: Raid, r: Raider): void {
  r.since = game.clock;
  r.block = undefined;
  const e = r.entity;
  // Throwers break nothing, so they go for people where they can.
  if (options(game).damage && !(creature(e.kind)?.throws && hunting(game)) && game.state.broken.size < RAID_MAX_BROKEN - 1) {
    if (game.clock - raid.cellsAt > 4) { raid.cells = lookAround(game); raid.cellsAt = game.clock; }
    const busy = new Map<string, number>();
    for (const other of raid.raiders.values()) if (other.block) busy.set(other.block, (busy.get(other.block) ?? 0) + 1);
    let best: Cell | undefined;
    let least = Infinity;
    for (const cell of raid.cells) {
      const key = cellKey(...cell.at);
      if (r.skip.has(key) || game.getBlock(...cell.at) !== cell.block) continue;
      const family = BLOCKS[cell.block].shape?.family;
      // Doors and fences first, to get in. Raiders spread out a little.
      const score = flat([cell.at[0] + 0.5, 0, cell.at[2] + 0.5], e.pos) * (family === 'door' || family === 'gate' || family === 'fence' ? 0.6 : 1)
        + (busy.get(key) ?? 0) * 2 + (cell.high > 1 ? 30 + cell.high * 3 : 0);
      if (score < least) { least = score; best = cell; }
    }
    if (best) {
      const { at, block, feet } = best;
      const key = (r.block = cellKey(...at));
      // Its height is chosen so that looking at the target means looking at the block.
      const target: Target = placeTarget(
        [at[0] + 0.5, feet, at[2] + 0.5],
        (_g, amount) => { r.since = game.clock; if (options(game).damage) blow(game, raid, at, amount); },
        (at[1] - feet + 0.5) / 0.8,
        () => live(game).raid === raid && options(game).damage && !game.state.broken.has(key) && game.getBlock(...at) === block && !holdsSomeone(game, at),
      );
      return setTarget(e, target);
    }
  }
  const player = nearestPlayer(game, e.pos);
  if (!player) return;
  setTarget(e, hunting(game) ? playerTarget(game, player) : placeTarget([...player.pos]));
}

/** A spot outside to come from, on the ground and not too near anyone. */
function entry(game: Game, raid: Raid, kind: string): Vec3 | undefined {
  const players = game.alive;
  const c = creature(kind)!;
  if (!players.length) return undefined;
  const away = (pos: Vec3) => game.players.every((p) => flat(p.pos, pos) >= NOT_WITHIN);
  for (let i = 0; i < 12; i++) {
    const player = players[i % players.length];
    // Fanning out from the side this wave comes from, then closer in.
    const angle = raid.angle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5 + (dice.roll() - 0.5) * 0.4;
    const far = FROM - (i > 7 ? 6 : 0) + dice.roll() * 5;
    const x = Math.floor(player.pos[0] + Math.cos(angle) * far) + 0.5;
    const z = Math.floor(player.pos[2] + Math.sin(angle) * far) + 0.5;
    const y = game.state.ground(Math.floor(x), Math.floor(z)) + 1;
    const pos: Vec3 = [x, y, z];
    if (Math.abs(y - player.pos[1]) > 10 || !away(pos) || game.state.world.placed(Math.floor(x), y - 1, Math.floor(z))) continue;
    if (standAt(game, x, z, y, c) === y && game.getBlock(Math.floor(x), y, Math.floor(z)) !== B.water) return pos;
  }
  // Underground, or somewhere odd: any open spot nearby.
  for (let i = 0; i < 8; i++) {
    const pos = somewhere(game, players[i % players.length]);
    if (pos && away(pos) && standAt(game, pos[0], pos[2], pos[1], c) === pos[1]) return pos;
  }
  return undefined;
}

function arrivals(game: Game, raid: Raid): void {
  const { atOnce } = options(game);
  while (raid.queue.length && raid.raiders.size < atOnce) {
    const pos = entry(game, raid, raid.queue[0]);
    if (!pos) return;
    const { health, hits, notice } = options(game);
    const entity = spawnCreature(game, raid.queue[0], pos, {
      stays: true, noDrops: true, leavesPlayers: !hunting(game), health: health / 100, damage: hits / 100, notice,
    });
    if (!entity) return;
    raid.queue.shift();
    raid.spawned++;
    const r: Raider = { entity, since: game.clock, skip: new Set() };
    raid.raiders.set(entity.id, r);
    aim(game, raid, r);
  }
}

function nextWave(game: Game, raid: Raid): void {
  const sizes = waveSizes(options(game), playerCount(game));
  const wave = raid.wave++;
  const kinds = waveKinds(sizes[wave] ?? 0, wave, sizes.length, options(game).strength);
  // Throwers only throw at people: where people are left alone, others come instead.
  raid.queue.push(...(hunting(game) ? kinds : kinds.map((k) => (creature(k)!.throws ? MOSSLING : k))));
  raid.waveAt = game.clock;
  raid.angle = dice.roll() * Math.PI * 2;
}

/** How many are still to be chased off, counting the waves to come. */
function left(game: Game, raid: Raid): number {
  return raid.raiders.size + raid.queue.length + waveSizes(options(game), playerCount(game)).slice(raid.wave).reduce((a, b) => a + b, 0);
}

function status(game: Game, to?: GamePlayer): void {
  const { raid } = live(game);
  const waves = waveSizes(options(game), playerCount(game)).length;
  if (!to) live(game).told = game.state.broken.size;
  else live(game).told ??= game.state.broken.size;
  game.tell('raid:status', {
    broken: game.state.broken.size,
    ...(raid ? { left: left(game, raid), wave: raid.wave, waves } : {}),
  }, to);
}

export function startRaid(game: Game, unpeace = false): boolean {
  if (raiding(game) || (game.settings.peaceful && !unpeace)) return false;
  const unpeaced = game.settings.peaceful;
  if (unpeaced) game.changeSettings({ peaceful: false });
  const builds = new Map<string, string>();
  for (const o of game.state.objects.values()) {
    if (!scenery(o) && game.players.some((p) => flat(p.pos, [o.center[0], 0, o.center[1]]) <= REACH)) builds.set(o.id, `the ${o.name}`);
  }
  const seconds = options(game).seconds;
  live(game).raid = {
    at: game.clock, seconds, wave: 0, waveAt: game.clock, queue: [], raiders: new Map(), spawned: 0, chased: 0,
    damaged: new Map(), builds, cracks: new Map(), cells: [], cellsAt: -Infinity, check: 0, angle: 0,
  };
  saved(game).running = { unpeaced };
  game.markDirty();
  game.startEvent('raid', { seconds });
  status(game);
  return true;
}

export function stopRaid(game: Game, outcome: Outcome = 'stopped', restorePeace = true): void {
  const { raid } = live(game);
  if (!raid) return;
  const was = saved(game).running;
  live(game).raid = undefined;
  delete saved(game).running;
  game.markDirty();
  for (const { entity } of raid.raiders.values()) game.despawn(entity, true);
  for (const key of raid.cracks.keys()) crack(game, key.split(',').map(Number) as Vec3, 0, 0);
  const reward = outcome === 'won' && game.settings.mode === 'survival';
  if (reward) {
    for (const player of game.players) {
      const rest = addItem(bagOf(game, player), { item: RAID_BADGE, count: 1 });
      if (rest) dropItem(game, player.pos, rest);
      sendBag(game, player);
    }
  }
  const damaged = [...raid.damaged].map(([name, blocks]) => ({ name, blocks }));
  const result: RaidResult = {
    outcome, chased: raid.chased, total: Math.max(raid.spawned, raid.chased), damaged,
    saved: [...new Set(raid.builds.values())].filter((name) => !raid.damaged.has(name)), reward,
  };
  game.stopEvent('raid');
  game.tell('raid:result', result);
  status(game);
  if (restorePeace && was?.unpeaced) game.changeSettings({ peaceful: true });
}

/** Puts back everything raiders broke where nothing new has been built. */
export function repair(game: Game): { fixed: number; left: number } {
  const bodies = [
    ...game.alive.map((p) => ({ pos: p.pos, width: 0.6, height: 1.8 })),
    ...game.entities.filter((e) => !e.def.item).map((e) => ({ pos: e.pos, width: e.def.width, height: e.def.height })),
  ];
  const result = mend(game.state, () => true, bodies);
  // Nothing lying there ends up inside a wall.
  for (const e of game.entities) if (e.def.item) unstick(game.state.get, e.pos, entityKind(e.kind)!.width, entityKind(e.kind)!.height);
  status(game);
  return result;
}

registerSystem({
  id: 'raid',
  start(game) {
    // The world was closed in the middle of a raid. What it broke is still on the list.
    const was = saved(game).running;
    if (!was) return;
    delete saved(game).running;
    game.markDirty();
    if (was.unpeaced) game.changeSettings({ peaceful: true });
  },
  tick(game, dt) {
    const { raid, told } = live(game);
    if (!raid) {
      // Pip mends what it works on, so the count can change without a raid.
      if (told !== undefined && told !== game.state.broken.size) status(game);
      return;
    }
    if (game.clock - raid.at >= raid.seconds) return stopRaid(game, 'time');
    if ((raid.check += dt) < 0.5) return;
    raid.check = 0;
    for (const [id, r] of raid.raiders) if (game.entity(id) !== r.entity) raid.raiders.delete(id);
    for (const [key, c] of raid.cracks) {
      if (game.clock - c.at < HEAL) continue;
      raid.cracks.delete(key);
      crack(game, key.split(',').map(Number) as Vec3, 0, 0);
    }
    const waves = waveSizes(options(game), playerCount(game)).length;
    const age = game.clock - raid.at;
    const gap = (raid.seconds - RAID_WARNING) / waves;
    const clear = !raid.raiders.size && !raid.queue.length;
    if (raid.wave < waves && age >= RAID_WARNING && (!raid.wave || game.clock - raid.waveAt >= gap || (clear && game.clock - raid.waveAt >= 3))) nextWave(game, raid);
    else if (raid.wave >= waves && clear) return stopRaid(game, raid.chased >= raid.spawned ? 'won' : 'stopped');
    for (const r of raid.raiders.values()) {
      // Throwers hit no blocks, so they are not expected to.
      const patience = creature(r.entity.kind)?.throws ? GIVE_UP * 2 : GIVE_UP;
      const gone = r.block !== undefined && game.state.broken.has(r.block);
      if (!gone && game.clock - r.since < (r.block ? patience : 3)) continue;
      if (r.block && !gone) r.skip.add(r.block);
      if (r.skip.size > 20) r.skip.clear();
      aim(game, raid, r);
    }
    arrivals(game, raid);
    if (Math.floor(age) !== Math.floor(age - 0.5)) status(game);
  },
  entityDied(game, entity) {
    const { raid } = live(game);
    if (raid?.raiders.delete(entity.id)) { raid.chased++; status(game); }
  },
  playerJoined(game, player) {
    if (raiding(game) || game.state.broken.size) status(game, player);
    for (const [key, c] of live(game).raid?.cracks ?? []) {
      const at = key.split(',').map(Number) as Vec3;
      crack(game, at, c.points / options(game).toughness, game.getBlock(...at), player);
    }
  },
  playerLeft(game) { if (!game.players.length) stopRaid(game); },
  settingsChanged(game, before) {
    const { mode, peaceful } = game.settings;
    // A change of mode sets Peaceful its own way, so it is left as it is then.
    if (mode !== before.mode) stopRaid(game, 'stopped', false);
    else if (peaceful && !before.peaceful) stopRaid(game, 'stopped', false);
  },
});

registerClientMessage('raid:start', (game, player, data) => {
  const unpeace = (data as { unpeace?: unknown } | null)?.unpeace === true;
  if (!startRaid(game, unpeace) && game.settings.peaceful) game.tell('raid:hint', 'Turn Peaceful off to start a raid.', player);
});
registerClientMessage('raid:stop', (game) => stopRaid(game));
registerClientMessage('raid:repair', (game) => {
  if (raiding(game) || !game.state.broken.size) return;
  const { fixed, left: stuck } = repair(game);
  const blocks = (n: number) => `${n} block${n === 1 ? '' : 's'}`;
  game.tell('raid:hint', `${fixed ? `Put back ${blocks(fixed)}.` : ''}${stuck ? ` ${blocks(stuck)} can't go back while something is in the way.` : ''}`.trim());
});
