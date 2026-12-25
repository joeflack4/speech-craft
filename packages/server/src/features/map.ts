/**
 * Each player's map: the chunks they have walked by and the places they have found, saved with the world by name. The
 * server decides what is on it; the player's own game only draws it.
 */
import { CHUNK_SIZE, MAP, type MapPlace, type Vec3 } from '@speech-craft/shared';
import type { Game, GamePlayer } from '../game';
import { registerSystem } from '../hooks';
import { homeOf } from './furniture';

/** `used` orders players by who walked last, for when there are too many. */
export interface MapRecord { seen: string[]; found: MapPlace[]; used: number }
interface Saved { players: Record<string, MapRecord>; turn: number }

const saved = (game: Game) => game.data<Saved>('map', () => ({ players: {}, turn: 0 }));
/** The "@" keeps a name such as "__proto__" an ordinary key. */
const key = (player: GamePlayer) => `@${player.name.toLowerCase()}`;

export function mapOf(game: Game, player: GamePlayer): MapRecord {
  const data = saved(game);
  let record = data.players[key(player)];
  if (record) return record;
  const names = Object.keys(data.players);
  if (names.length >= MAP.players) delete data.players[names.reduce((a, b) => (data.players[b].used < data.players[a].used ? b : a))];
  record = data.players[key(player)] = { seen: [], found: [], used: ++data.turn };
  game.markDirty();
  return record;
}

/** Adds what is near to the map, and returns what is new. */
function look(game: Game, player: GamePlayer): string[] {
  const [px, , pz] = player.pos;
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return [];
  const record = mapOf(game, player);
  const known = new Set(record.seen);
  const fresh: string[] = [];
  const reach = Math.ceil(MAP.see / CHUNK_SIZE);
  const [cx, cz] = [Math.floor(px / CHUNK_SIZE), Math.floor(pz / CHUNK_SIZE)];
  for (let x = cx - reach; x <= cx + reach; x++) {
    for (let z = cz - reach; z <= cz + reach; z++) {
      const chunk = `${x},${z}`;
      if (!known.has(chunk) && Math.hypot((x + 0.5) * CHUNK_SIZE - px, (z + 0.5) * CHUNK_SIZE - pz) <= MAP.see) fresh.push(chunk);
    }
  }
  if (!fresh.length) return fresh;
  record.seen.push(...fresh);
  if (record.seen.length > MAP.chunks) record.seen.splice(0, record.seen.length - MAP.chunks);
  record.used = ++saved(game).turn;
  game.markDirty();
  return fresh;
}

/** Puts a place on a player's map. True the first time. */
export function markFound(game: Game, player: GamePlayer, place: MapPlace): boolean {
  const record = mapOf(game, player);
  if (record.found.some((p) => p.id === place.id)) return false;
  record.found.push({ ...place });
  if (record.found.length > MAP.places) record.found.shift();
  game.markDirty();
  game.tell('map:place', place, player);
  return true;
}

/** Where the compass points: the player's bed, or where the world starts. */
function home(game: Game, player: GamePlayer): { at: Vec3; bed: boolean } {
  const bed = homeOf(game, player);
  return bed ? { at: bed, bed: true } : { at: game.spawnPoint.map(Math.floor) as Vec3, bed: false };
}

interface Told { wait: number; homes: Map<GamePlayer, string> }
const told = (game: Game) => game.scratch<Told>('map', () => ({ wait: 0, homes: new Map() }));

registerSystem({
  id: 'map',
  playerJoined(game, player) {
    look(game, player);
    const at = home(game, player);
    told(game).homes.set(player, JSON.stringify(at));
    const { seen, found } = mapOf(game, player);
    game.tell('map:state', { seen: [...seen], found: [...found], home: at }, player);
  },
  playerLeft(game, player) { told(game).homes.delete(player); },
  tick(game, dt) {
    const t = told(game);
    if ((t.wait += dt) < 0.5) return;
    t.wait = 0;
    for (const player of game.players) {
      const fresh = look(game, player);
      if (fresh.length) game.tell('map:more', fresh, player);
      const at = home(game, player);
      const text = JSON.stringify(at);
      if (t.homes.get(player) === text) continue;
      t.homes.set(player, text);
      game.tell('map:home', at, player);
    }
  },
});
