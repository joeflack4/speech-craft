import { describe, expect, it } from 'vitest';
import { tabSession, type Place } from '../src/session';

describe('the id a tab is known by', () => {
  it('is another one for each kind of place, and the same each time there', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
    const places: Place[] = ['here', 'friend', 'online'];
    const ids = places.map((place) => tabSession(place, store));
    // A friend's server hears one, and could take the player up with it anywhere else that knows it.
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(places.map((place) => tabSession(place, store))).toEqual(ids);
  });
});
