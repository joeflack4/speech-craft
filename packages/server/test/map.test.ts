import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP, chunksIn, compassWay, craftRecipe, freshVitals, hasChunk, itemDef, roughly, type Land, type MapMarker, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { hasMap, mapOf, markFound, useMarkerCheck, type MapRecord } from '../src/features/map';
import { Game, type GamePlayer } from '../src/game';
import { bagOf } from '../src/inventory';
import { GameState } from '../src/state';

function world(state = new GameState(5)) {
  const players: GamePlayer[] = [];
  const sent: { to?: GamePlayer; msg: ServerMessage }[] = [];
  const game = new Game(state, [0.5, 41, 0.5], { players: () => players, send: (to, msg) => sent.push({ to, msg }), broadcast: (msg) => sent.push({ msg }), flushEdits: () => {} });
  const join = (name: string, pos: Vec3 = [0.5, 41, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  const got = <T>(name: string, to: GamePlayer) => sent.flatMap((s) => (s.to === to && s.msg.type === 'feature' && s.msg.name === name ? [s.msg.data as T] : []));
  return { state, game, join, run, got };
}

useMarkerCheck((text) => (text.includes('rudeword') ? 'no' : null));

const count = (record: MapRecord) => Object.entries(record.land).reduce((n, [key, rows]) => { chunksIn(key, rows, () => n++); return n; }, 0);
const has = (record: { land: Land }, chunk: string) => { const [x, z] = chunk.split(',').map(Number); return hasChunk(record.land, x, z); };
type State = { land: Land; markers: MapMarker[]; found: unknown[]; home: { at: Vec3; bed: boolean } };
const mark = (w: ReturnType<typeof world>, player: GamePlayer, data: object) => w.game.message(player, 'map:mark', { x: 5, z: -7, label: 'Home', colour: 1, icon: 'house', ...data });

describe('the map', () => {
  it('holds only what each player has walked by', () => {
    const w = world();
    const ana = w.join('Ana');
    const ben = w.join('Ben', [800, 41, 0]);
    const [first] = w.got<State>('map:state', ana);
    expect(has(first, '0,0')).toBe(true);
    expect(has(first, '10,0')).toBe(false);
    expect(first.home).toEqual({ at: [0, 41, 0], bed: false });
    ana.pos = [160.5, 41, 0.5];
    w.run(1);
    expect(w.got<string[]>('map:more', ana).flat()).toContain('10,0');
    expect(has(mapOf(w.game, ben), '10,0')).toBe(false);
    const known = count(mapOf(w.game, ana));
    w.run(2);
    expect(count(mapOf(w.game, ana))).toBe(known);
  });

  it('keeps a very large explored area, on both sides of zero', () => {
    const w = world();
    const ana = w.join('Ana');
    for (let i = -600; i <= 600; i++) { ana.pos = [i * 80, 41, i * -48]; w.run(0.6); }
    const record = mapOf(w.game, ana);
    expect(count(record)).toBeGreaterThan(12_000);
    for (const chunk of ['0,0', '-3000,1800', '3000,-1800']) expect(has(record, chunk)).toBe(true);
    // Small enough to keep in a saved world and to send to a player who joins.
    expect(JSON.stringify(record.land).length).toBeLessThan(60_000);
  });

  it('forgets the region walked longest ago when full, and keeps a limit on players and places', () => {
    const w = world();
    const ana = w.join('Ana');
    const step = MAP.region * 16;
    for (let i = 1; i <= MAP.regions + 5; i++) { ana.pos = [i * step + 100, 41, 100]; w.run(0.6); }
    const record = mapOf(w.game, ana);
    expect(Object.keys(record.land)).toHaveLength(MAP.regions);
    expect(has(record, '0,0')).toBe(false);
    expect(has(record, `${(MAP.regions + 5) * MAP.region + 6},6`)).toBe(true);
    for (let i = 0; i < MAP.places + 5; i++) expect(markFound(w.game, ana, { id: `a${i}`, kind: 'camp', name: 'a camp', x: i, z: 0 })).toBe(true);
    expect(mapOf(w.game, ana).found.length).toBe(MAP.places);
    expect(markFound(w.game, ana, { id: 'a50', kind: 'camp', name: 'a camp', x: 1, z: 0 })).toBe(false);
    for (let i = 0; i < MAP.players + 3; i++) mapOf(w.game, { ...ana, name: `n${i}` });
    expect(Object.keys(w.game.data<{ players: object }>('map', () => ({ players: {} })).players).length).toBe(MAP.players);
  });

  it('is saved with the world by name, with markers', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-'));
    const w = world();
    const ana = w.join('Ana');
    ana.pos = [320.5, 41, 0.5];
    w.run(1);
    markFound(w.game, ana, { id: 'x', kind: 'ruins', name: 'old ruins', x: 1, z: 2 });
    mark(w, ana, { label: 'My mine', icon: 'pick' });
    w.state.save(dir);
    const again = world(GameState.load(dir, 5));
    const back = again.join('ana');
    const [state] = again.got<State>('map:state', back);
    expect(has(state, '20,0')).toBe(true);
    expect(state.found).toHaveLength(1);
    expect(state.markers).toEqual([{ id: 'm1', x: 5, z: -7, label: 'My mine', colour: 1, icon: 'pick' }]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('loads a map saved by an earlier version', () => {
    const w = world();
    w.game.data<{ players: Record<string, object>; turn: number }>('map', () => ({ players: {}, turn: 0 })).players['@ana'] = { seen: ['40,-40', 'junk'], found: [], used: 1 };
    const ana = w.join('Ana');
    const [state] = w.got<State>('map:state', ana);
    expect(has(state, '40,-40')).toBe(true);
    expect(has(state, '0,0')).toBe(true);
    expect(state.markers).toEqual([]);
    expect(mapOf(w.game, ana).seen).toBeUndefined();
  });

  it('keeps markers private to each player, cleaned and limited', () => {
    const w = world();
    const ana = w.join('Ana');
    const ben = w.join('Ben');
    mark(w, ana, { label: `  The\u0007  big ${'x'.repeat(60)}` });
    expect(mapOf(w.game, ana).markers[0].label).toBe(`The big ${'x'.repeat(16)}`);
    expect(w.got<MapMarker[]>('map:markers', ana)).toHaveLength(1);
    expect(w.got('map:markers', ben)).toHaveLength(0);
    // Nobody else's can be changed or deleted, whatever id is sent.
    mark(w, ben, { id: 'm1', label: 'Mine now' });
    w.game.message(ben, 'map:unmark', { id: 'm1' });
    expect(mapOf(w.game, ana).markers).toHaveLength(1);
    mark(w, ana, { id: 'm1', x: 100.7, label: 'Moved' });
    expect(mapOf(w.game, ana).markers[0]).toMatchObject({ id: 'm1', x: 100, label: 'Moved' });
    for (const bad of [{ label: 'a rudeword' }, { x: Infinity }, { x: 1e9 }, { colour: 99 }, { colour: 1.5 }, { icon: 'bomb' }, { label: 7 }, { id: 'm9' }]) mark(w, ana, bad);
    expect(mapOf(w.game, ana).markers).toHaveLength(1);
    for (let i = 0; i < MAP.markers + 10; i++) mark(w, ana, { label: `n${i}` });
    expect(mapOf(w.game, ana).markers).toHaveLength(MAP.markers);
    w.game.message(ana, 'map:unmark', { id: 'm1' });
    expect(mapOf(w.game, ana).markers).toHaveLength(MAP.markers - 1);
  });

  it('needs the item in survival, and not in creative or with the Developer switch', () => {
    const w = world();
    const ana = w.join('Ana');
    expect(hasMap(w.game, ana)).toBe(true);
    w.game.changeSettings({ mode: 'survival' });
    expect(hasMap(w.game, ana)).toBe(false);
    mark(w, ana, {});
    expect(mapOf(w.game, ana).markers).toHaveLength(0);
    bagOf(w.game, ana)[3] = { item: MAP.item, count: 1 };
    mark(w, ana, {});
    expect(mapOf(w.game, ana).markers).toHaveLength(1);
    // Gone from the bag: no more changes, but what was there is remembered.
    bagOf(w.game, ana)[3] = null;
    w.game.message(ana, 'map:unmark', { id: 'm1' });
    expect(mapOf(w.game, ana).markers).toHaveLength(1);
    ana.pos = [480.5, 41, 0.5];
    w.run(1);
    expect(has(mapOf(w.game, ana), '30,0')).toBe(true);
    w.game.changeSettings({ features: { [MAP.item]: { always: true } } });
    expect(hasMap(w.game, ana)).toBe(true);
  });

  it('is made by hand from easy things', () => {
    expect(itemDef(MAP.item)?.name).toBe('Map');
    expect(craftRecipe('map:map')).toMatchObject({ inputs: { planks: 2, stick: 1 }, feature: 'survival' });
    expect(craftRecipe('map:map')!.place).toBeUndefined();
  });

  it('points to the bed once there is one', () => {
    const w = world();
    const ana = w.join('Ana');
    w.game.data<{ beds: Record<string, Vec3> }>('furniture', () => ({ beds: {} })).beds.ana = [7, 41, 9];
    w.run(1);
    expect(w.got('map:home', ana)).toEqual([{ at: [7, 41, 9], bed: true }]);
  });

  it('has words for the way and how far', () => {
    expect([[0, -5], [5, 0], [0, 5], [-5, 0], [5, -5]].map(([x, z]) => compassWay(x, z))).toEqual(['north', 'east', 'south', 'west', 'north-east']);
    expect([3, 34, 95, 260].map(roughly)).toEqual(['right here', 'about 30 blocks', 'about 100 blocks', 'about 250 blocks']);
  });
});
