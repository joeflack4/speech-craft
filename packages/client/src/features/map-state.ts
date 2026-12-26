/** What the server has told this player about their map, and whether the map works for them just now. */
import { MAP, addChunk, type Land, type MapMarker, type MapPlace, type Vec3 } from '@speech-craft/shared';
import type { ClientGame } from '../hooks';
import { bagCount } from './survival';

export const data = {
  land: {} as Land,
  places: [] as MapPlace[],
  markers: [] as MapMarker[],
  home: { at: [0, 0, 0] as Vec3, bed: false },
  /** Goes up whenever something drawn on the map changes. */
  version: 0,
};

export const changed = (): void => { data.version++; };
export const know = (cx: number, cz: number): boolean => addChunk(data.land, cx, cz);

/** Always in creative and with the Developer switch; in survival only with a map in the bag. */
export const usable = (game: ClientGame): boolean =>
  game.settings.mode !== 'survival' || game.options<{ always: boolean }>(MAP.item).always || bagCount(MAP.item) > 0;

/** Kept in this browser. Storage can be full or switched off, and the map still works. */
export const stored = {
  get<T>(key: string): T | undefined {
    try { const text = localStorage.getItem(`speech-craft-map:${key}`); return text === null ? undefined : (JSON.parse(text) as T); } catch { return undefined; }
  },
  set(key: string, value: unknown): void {
    try { localStorage.setItem(`speech-craft-map:${key}`, JSON.stringify(value)); } catch { /* not kept */ }
  },
};
