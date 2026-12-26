/**
 * The map: the item and how it is made, the limits, the shape of what has been explored, markers, and the words for
 * directions that the compass and Pip share.
 */
import { registerRecipe } from '../crafting';
import { registerItem } from '../items';
import { registerFeatureSettings } from '../world-settings';

export const MAP = {
  item: 'map',
  /** Chunks whose middle is this close become part of the map. */
  see: 40,
  /**
   * What has been explored is kept in squares of this many chunks each way. A player holds at most `regions` of them,
   * enough for several hundred thousand blocks of walking; past that the ones walked longest ago are forgotten.
   */
  region: 32,
  regions: 1500,
  /** Most places remembered on one map, and most players' maps in a world. */
  places: 80,
  players: 32,
  /** Markers one player may have, and how long a label is. */
  markers: 60,
  label: 24,
  /** No marker further out than this, in blocks. */
  far: 1e7,
};

registerItem({ id: MAP.item, name: 'Map', stack: 1, colour: 0xd9c9a0 });
registerRecipe({ id: 'map:map', name: 'Map', inputs: { planks: 2, stick: 1 }, output: { item: MAP.item, count: 1 }, feature: 'survival' });

/** The Developer menu's switch. */
registerFeatureSettings(MAP.item, [{ key: 'always', label: 'Everyone has the map, without making one', type: 'toggle', default: false }], { host: true });

/** By "rx,rz": one number for each row of a region, with a bit for each chunk walked by. */
export type Land = Record<string, number[]>;

const regionOf = (n: number) => Math.floor(n / MAP.region);
const within = (n: number) => n - regionOf(n) * MAP.region;
export const regionKey = (cx: number, cz: number): string => `${regionOf(cx)},${regionOf(cz)}`;

export const hasChunk = (land: Land, cx: number, cz: number): boolean => (((land[regionKey(cx, cz)]?.[within(cz)] ?? 0) >>> within(cx)) & 1) === 1;

/** True if the chunk was new. */
export function addChunk(land: Land, cx: number, cz: number): boolean {
  if (hasChunk(land, cx, cz)) return false;
  const rows = (land[regionKey(cx, cz)] ??= new Array<number>(MAP.region).fill(0));
  rows[within(cz)] = (rows[within(cz)] | (1 << within(cx))) >>> 0;
  return true;
}

/** Calls `each` for every chunk of one region that has been walked by. */
export function chunksIn(key: string, rows: readonly number[], each: (cx: number, cz: number) => void): void {
  const [rx, rz] = key.split(',').map(Number);
  rows.forEach((bits, z) => {
    for (let x = 0; bits && x < MAP.region; x++) if ((bits >>> x) & 1) each(rx * MAP.region + x, rz * MAP.region + z);
  });
}

/** A place drawn on the map. */
export interface MapPlace { id: string; kind: string; name: string; x: number; z: number }

export const MARKER_ICONS = ['flag', 'star', 'house', 'heart', 'tree', 'gem', 'pick', 'danger'] as const;
export const MARKER_COLOURS = ['#ff5c7a', '#ff9d3c', '#ffd23f', '#52b55a', '#3fb6d9', '#5c7cfa', '#b36ae2', '#8a6a45'] as const;
export type MarkerIcon = (typeof MARKER_ICONS)[number];

/** A player's own note on their map. `colour` is a place in MARKER_COLOURS. */
export interface MapMarker { id: string; x: number; z: number; label: string; colour: number; icon: MarkerIcon }

const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** North is toward -z, as a player looking with no turn faces. */
export const compassWay = (dx: number, dz: number): string => WAYS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
/** How far, roughly, in words a child can use. */
export function roughly(blocks: number): string {
  if (blocks < 12) return 'right here';
  const near = blocks < 60 ? Math.round(blocks / 10) * 10 : blocks < 150 ? Math.round(blocks / 20) * 20 : Math.round(blocks / 50) * 50;
  return `about ${near} blocks`;
}
