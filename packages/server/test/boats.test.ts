import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARROW, B, BOAT, freshVitals, seatOf, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { boats } from '../src/features/boats';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, countItems } from '../src/inventory';
import { launch } from '../src/projectiles';
import { GameState } from '../src/state';

const F = 40;
/** A pond from x -8 to 8 in stone, high in the sky, with a shore to stand on. */
function pond() {
  const state = new GameState(5, 3);
  for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) for (let y = F - 2; y <= F + 4; y++) {
    const water = Math.abs(x) <= 8 && Math.abs(z) <= 8;
    state.set(x, y, z, y > F ? B.air : y === F && water ? B.water : B.stone);
  }
  return state;
}
function arena(state = pond(), mode: 'survival' | 'creative' = 'survival') {
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [11.5, F + 1, 0.5], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on: false } } });
  const join = (name: string, pos: Vec3 = [10.5, F + 1, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 15); i++) game.tick(); };
  const leave = (player: GamePlayer) => { players.splice(players.indexOf(player), 1); game.left(player); };
  const have = (player: GamePlayer) => countItems(bagOf(game, player)).boat ?? 0;
  const hints = () => sent.flatMap((m) => (m.type === 'feature' && m.name === 'survival:hint' ? [m.data as string] : []));
  const backs = () => sent.filter((m) => m.type === 'feature' && m.name === 'boats:back').length;
  return { state, game, join, run, leave, have, hints, backs };
}
const place = (w: ReturnType<typeof arena>, p: GamePlayer, x: number, z: number) => w.game.message(p, 'boats:place', { block: [x, F, z] });
function setup() {
  const w = arena();
  const ana = w.join('Ana');
  bagOf(w.game, ana)[0] = { item: 'boat', count: 1 };
  place(w, ana, 6, 0);
  return { ...w, ana, boat: boats(w.game)[0] };
}
const move = (w: ReturnType<typeof setup>, x: number, z: number, player = w.ana) => w.game.message(player, 'boats:move', { x, z, yaw: 1 });

describe('boats', () => {
  it('go from the bag to the water and back, never copied', () => {
    const w = setup();
    expect(boats(w.game)).toHaveLength(1);
    expect(w.have(w.ana)).toBe(0);
    place(w, w.ana, 6, 3);
    expect(boats(w.game)).toHaveLength(1);
    expect(w.hints().at(-1)).toMatch(/need a boat/);
    w.game.message(w.ana, 'boats:pickup', { id: w.boat.id });
    w.game.message(w.ana, 'boats:pickup', { id: w.boat.id });
    expect(boats(w.game)).toHaveLength(0);
    expect(w.have(w.ana)).toBe(1);
  });

  it('stays in the water with a full bag', () => {
    const w = setup();
    bagOf(w.game, w.ana).fill({ item: 'stick', count: 64 });
    w.game.message(w.ana, 'boats:pickup', { id: w.boat.id });
    expect(boats(w.game)).toHaveLength(1);
  });

  it('only go on open water within reach, and there is a limit', () => {
    const w = arena(pond(), 'creative');
    const ana = w.join('Ana');
    place(w, ana, 11, 0);
    w.game.message(ana, 'boats:place', { block: [-8, F, 0] });
    w.game.message(ana, 'boats:place', { block: 'here' });
    expect(boats(w.game)).toHaveLength(0);
    for (let i = 0; i < BOAT.limit + 3; i++) {
      const [x, z] = [-7 + (i % 6) * 2, -7 + Math.floor(i / 6) * 2];
      ana.pos = [x + 0.5, F + 1, z + 0.5];
      place(w, ana, x, z);
    }
    expect(boats(w.game)).toHaveLength(BOAT.limit);
  });

  it('are rowed by one, with room for one more, no faster than a boat and never onto land', () => {
    const w = setup();
    const ben = w.join('Ben');
    const cat = w.join('Cat');
    for (const p of [w.ana, ben, cat]) w.game.interact(p, { id: w.boat.id });
    expect(w.boat.state).toEqual({ rider: w.ana.id, guest: ben.id });
    expect(w.hints().at(-1)).toMatch(/full/);
    let x = w.boat.pos[0];
    for (let i = 0; i < 12; i++) { w.run(0.2); move(w, (x -= 1), 0.5); }
    expect(w.backs()).toBe(0);
    expect(w.boat.pos[0]).toBeCloseTo(x);
    w.run(0.1);
    expect(w.ana.pos).toEqual(seatOf(w.boat.pos, 1, false));
    expect(ben.pos).toEqual(seatOf(w.boat.pos, 1, true));
    // Too far in one go, from a passenger, and up the bank.
    w.run(1);
    move(w, x + 9, 0.5);
    expect(w.backs()).toBe(1);
    move(w, x - 0.5, 0.5, ben);
    expect(w.boat.pos[0]).toBeCloseTo(x);
    for (let i = 0; i < 30; i++) { w.run(0.2); move(w, Math.max(-12, w.boat.pos[0] - 0.5), 0.5); }
    expect(w.boat.pos[0]).toBeGreaterThan(-8);
    expect(w.boat.pos[0]).toBeLessThan(-7);
    // And it comes away from the bank again.
    w.run(0.5);
    move(w, w.boat.pos[0] + 1, 0.5);
    expect(w.boat.pos[0]).toBeGreaterThan(-7);
  });

  it('cannot be taken while someone is in it, and are never lost when they go', () => {
    const w = setup();
    const ben = w.join('Ben');
    w.game.interact(w.ana, { id: w.boat.id });
    w.game.interact(ben, { id: w.boat.id });
    w.game.message(ben, 'boats:pickup', { id: w.boat.id });
    w.leave(w.ana);
    expect(w.boat.state).toEqual({ rider: ben.id });
    w.leave(ben);
    expect(w.boat.state).toEqual({});
    w.run(1);
    expect(boats(w.game)).toHaveLength(1);
  });

  it('let go of someone who was sent elsewhere', () => {
    const w = setup();
    w.game.interact(w.ana, { id: w.boat.id });
    w.ana.pos = [200, F + 1, 0];
    w.run(0.2);
    expect(w.boat.state).toEqual({});
    expect(w.ana.pos).toEqual([200, F + 1, 0]);
  });

  it('are saved with the world, with nobody aboard', () => {
    const dir = mkdtempSync(join(tmpdir(), 'boats-'));
    const w = setup();
    w.game.interact(w.ana, { id: w.boat.id });
    w.state.save(dir);
    const again = arena(GameState.load(dir, 5));
    expect(boats(again.game).map((b) => [b.pos, b.state])).toEqual([[w.boat.pos, {}]]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('are not swept away by arrows filling the air', () => {
    const w = setup();
    for (let i = 0; i < 60; i++) launch(w.game, ARROW, [0, F + 3, 0], [0, 5, 0], { damage: 1, by: { cause: 'test' } });
    expect(boats(w.game)).toHaveLength(1);
  });
});
