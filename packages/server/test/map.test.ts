import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP, compassWay, freshVitals, roughly, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { mapOf, markFound } from '../src/features/map';
import { Game, type GamePlayer } from '../src/game';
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

describe('the map', () => {
  it('holds only what each player has walked by', () => {
    const w = world();
    const ana = w.join('Ana');
    const ben = w.join('Ben', [800, 41, 0]);
    const [first] = w.got<{ seen: string[]; home: { at: Vec3; bed: boolean } }>('map:state', ana);
    expect(first.seen).toContain('0,0');
    expect(first.seen).not.toContain('10,0');
    expect(first.home).toEqual({ at: [0, 41, 0], bed: false });
    ana.pos = [160.5, 41, 0.5];
    w.run(1);
    expect(w.got<string[]>('map:more', ana).flat()).toContain('10,0');
    expect(mapOf(w.game, ben).seen).not.toContain('10,0');
    const count = mapOf(w.game, ana).seen.length;
    w.run(2);
    expect(mapOf(w.game, ana).seen.length).toBe(count);
  });

  it('forgets the oldest when full, and keeps a limit on players and places', () => {
    const w = world();
    const ana = w.join('Ana');
    for (let i = 1; i <= 400; i++) { ana.pos = [i * 64, 41, 0]; w.run(0.6); }
    expect(mapOf(w.game, ana).seen.length).toBe(MAP.chunks);
    expect(mapOf(w.game, ana).seen).not.toContain('0,0');
    for (let i = 0; i < MAP.places + 5; i++) expect(markFound(w.game, ana, { id: `a${i}`, kind: 'camp', name: 'a camp', x: i, z: 0 })).toBe(true);
    expect(mapOf(w.game, ana).found.length).toBe(MAP.places);
    expect(markFound(w.game, ana, { id: 'a50', kind: 'camp', name: 'a camp', x: 1, z: 0 })).toBe(false);
    for (let i = 0; i < MAP.players + 3; i++) mapOf(w.game, { ...ana, name: `n${i}` });
    expect(Object.keys(w.game.data<{ players: object }>('map', () => ({ players: {} })).players).length).toBe(MAP.players);
  });

  it('is saved with the world by name', () => {
    const dir = mkdtempSync(join(tmpdir(), 'map-'));
    const w = world();
    const ana = w.join('Ana');
    ana.pos = [320.5, 41, 0.5];
    w.run(1);
    markFound(w.game, ana, { id: 'x', kind: 'ruins', name: 'old ruins', x: 1, z: 2 });
    w.state.save(dir);
    const again = world(GameState.load(dir, 5));
    const back = again.join('ana');
    const [state] = again.got<{ seen: string[]; found: unknown[] }>('map:state', back);
    expect(state.seen).toContain('20,0');
    expect(state.found).toHaveLength(1);
    rmSync(dir, { recursive: true, force: true });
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
