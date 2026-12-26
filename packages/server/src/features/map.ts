/**
 * Each player's map: the land they have walked by, the places they have found and their own markers, saved with the
 * world by name. The server decides what is on it; the player's own game only draws it.
 */
import {
  CHUNK_SIZE, MAP, MARKER_COLOURS, MARKER_ICONS, addChunk, cleanText, type Land, type MapMarker, type MapPlace, type MarkerIcon, type Vec3,
} from '@speech-craft/shared';
import type { Game, GamePlayer } from '../game';
import { registerClientMessage, registerSystem } from '../hooks';
import { bagOf, countItems } from '../inventory';
import { homeOf } from './furniture';

/** `used` orders players by who walked last, for when there are too many. `seen` is how maps were saved before. */
export interface MapRecord { land: Land; order: string[]; found: MapPlace[]; markers: MapMarker[]; next: number; used: number; seen?: string[] }
interface Saved { players: Record<string, MapRecord>; turn: number }

const saved = (game: Game) => game.data<Saved>('map', () => ({ players: {}, turn: 0 }));
/** The "@" keeps a name such as "__proto__" an ordinary key. */
const key = (player: GamePlayer) => `@${player.name.toLowerCase()}`;

let checkText: (text: string) => string | null = () => 'unchecked';
/** The check that names go through, given by the server. Until then only empty labels are taken. */
export function useMarkerCheck(check: (text: string) => string | null): void { checkText = check; }

/** Puts a chunk on a map, forgetting the region walked longest ago if there are too many. True if it was new. */
function learn(record: MapRecord, cx: number, cz: number): boolean {
  const before = Object.keys(record.land).length;
  if (!addChunk(record.land, cx, cz)) return false;
  const region = `${Math.floor(cx / MAP.region)},${Math.floor(cz / MAP.region)}`;
  // `order` has the region walked in last at its end.
  if (record.order[record.order.length - 1] !== region) {
    const at = record.order.indexOf(region);
    if (at >= 0) record.order.splice(at, 1);
    record.order.push(region);
  }
  if (Object.keys(record.land).length > Math.max(before, MAP.regions)) delete record.land[record.order.shift()!];
  return true;
}

export function mapOf(game: Game, player: GamePlayer): MapRecord {
  const data = saved(game);
  let record = data.players[key(player)];
  if (!record) {
    const names = Object.keys(data.players);
    if (names.length >= MAP.players) delete data.players[names.reduce((a, b) => (data.players[b].used < data.players[a].used ? b : a))];
    record = data.players[key(player)] = { land: {}, order: [], found: [], markers: [], next: 1, used: ++data.turn };
    game.markDirty();
  }
  // Saved by an earlier version: a list of chunks, and no markers.
  if (!record.land || record.seen) {
    record.land ??= {};
    record.order ??= [];
    record.markers ??= [];
    record.next ??= 1;
    for (const chunk of record.seen ?? []) {
      const [cx, cz] = chunk.split(',').map(Number);
      if (Number.isInteger(cx) && Number.isInteger(cz)) learn(record, cx, cz);
    }
    delete record.seen;
    game.markDirty();
  }
  return record;
}

/** Adds what is near to the map, and returns what is new. */
function look(game: Game, player: GamePlayer): string[] {
  const [px, , pz] = player.pos;
  if (!Number.isFinite(px) || !Number.isFinite(pz) || Math.max(Math.abs(px), Math.abs(pz)) > MAP.far) return [];
  const record = mapOf(game, player);
  const fresh: string[] = [];
  const reach = Math.ceil(MAP.see / CHUNK_SIZE);
  const [cx, cz] = [Math.floor(px / CHUNK_SIZE), Math.floor(pz / CHUNK_SIZE)];
  for (let x = cx - reach; x <= cx + reach; x++) {
    for (let z = cz - reach; z <= cz + reach; z++) {
      if (Math.hypot((x + 0.5) * CHUNK_SIZE - px, (z + 0.5) * CHUNK_SIZE - pz) <= MAP.see && learn(record, x, z)) fresh.push(`${x},${z}`);
    }
  }
  if (!fresh.length) return fresh;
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

/** Whether the map works for this player now: always in creative, in survival only with one in the bag. */
export function hasMap(game: Game, player: GamePlayer): boolean {
  if (game.settings.mode !== 'survival' || game.options<{ always: boolean }>(MAP.item).always) return true;
  return (countItems(bagOf(game, player))[MAP.item] ?? 0) > 0;
}

const hint = (game: Game, player: GamePlayer, text: string) => game.tell('survival:hint', text, player);
const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const sendMarkers = (game: Game, player: GamePlayer, record: MapRecord) => game.tell('map:markers', [...record.markers], player);
const spot = (n: unknown): number | undefined => (typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAP.far ? Math.floor(n) : undefined);

/** Adds a marker, or with an `id` changes or moves one. Only the player's own are reachable. */
registerClientMessage('map:mark', (game, player, data) => {
  if (!hasMap(game, player)) return;
  const { id, x, z, label, colour, icon } = object(data);
  const [at, to] = [spot(x), spot(z)];
  if (at === undefined || to === undefined || typeof label !== 'string') return;
  if (!Number.isInteger(colour) || (colour as number) < 0 || (colour as number) >= MARKER_COLOURS.length || !MARKER_ICONS.includes(icon as MarkerIcon)) return;
  const words = cleanText(label.slice(0, 200), MAP.label).trim();
  if (words && checkText(words)) return hint(game, player, 'Please pick different words.');
  const record = mapOf(game, player);
  const marker: Omit<MapMarker, 'id'> = { x: at, z: to, label: words, colour: colour as number, icon: icon as MarkerIcon };
  if (id !== undefined) {
    const old = record.markers.find((m) => m.id === id);
    if (!old) return;
    Object.assign(old, marker);
  } else {
    if (record.markers.length >= MAP.markers) return hint(game, player, `Your map has ${MAP.markers} markers, which is all it holds. Delete one first.`);
    record.markers.push({ id: `m${record.next++}`, ...marker });
  }
  game.markDirty();
  sendMarkers(game, player, record);
});

registerClientMessage('map:unmark', (game, player, data) => {
  if (!hasMap(game, player)) return;
  const record = mapOf(game, player);
  const at = record.markers.findIndex((m) => m.id === object(data).id);
  if (at < 0) return;
  record.markers.splice(at, 1);
  game.markDirty();
  sendMarkers(game, player, record);
});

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
    const { land, found, markers } = mapOf(game, player);
    const copy: Land = Object.fromEntries(Object.entries(land).map(([region, rows]) => [region, [...rows]]));
    game.tell('map:state', { land: copy, found: [...found], markers: markers.map((m) => ({ ...m })), home: at }, player);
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
