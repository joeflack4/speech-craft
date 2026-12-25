import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { B, buildPlace, findSpawn, freshVitals, itemDef, placesNear, type ServerMessage, type Vec3 } from '@speech-craft/shared';
import '../src/features';
import { mayAppear } from '../src/features/creatures';
import { treasure } from '../src/features/places';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, newSlots } from '../src/inventory';
import { GameState } from '../src/state';

const SEED = 1337;
const [sx, sy, sz] = findSpawn(SEED);
const near = placesNear(SEED, 4, sx, sz, 400);
const camp = near.find((p) => p.id === 'first')!;
const [x, y, z] = buildPlace(SEED, camp).chests[0];
const chest: Vec3 = [x, y, z];

function world(state = new GameState(SEED), mode: 'survival' | 'creative' = 'survival') {
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [sx, sy, sz], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on: false } } });
  const player: GamePlayer = { id: 'p1', name: 'Ana', pos: [x + 0.5, y, z + 2.5], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
  players.push(player);
  game.joined(player);
  const open = () => game.interact(player, { block: chest });
  const inside = () => game.state.containers[`chest:${chest}`]?.slots.filter(Boolean) ?? [];
  const total = () => [...inside(), ...bagOf(game, player).filter(Boolean)].reduce((n, s) => n + s!.count, 0);
  const got = <T>(name: string) => sent.flatMap((m) => (m.type === 'feature' && m.name === name ? [m.data as T] : []));
  const run = (seconds: number) => { for (let i = 0; i < seconds * 15; i++) game.tick(); };
  return { state, game, player, open, inside, total, got, run };
}
const due = treasure(SEED, 'camp', chest, newSlots(27).length).filter(Boolean);
const count = due.reduce((n, s) => n + s!.count, 0);

describe('treasure', () => {
  it('is modest, real, and the same for the same seed', () => {
    for (const kind of ['camp', 'ruins', 'mine', 'room', 'village'] as const) {
      for (let i = 0; i < 40; i++) {
        const stacks = treasure(i, kind, [i, 30, -i], 27).filter(Boolean);
        expect(stacks.length).toBeGreaterThanOrEqual(3);
        expect(stacks.length).toBeLessThanOrEqual(5);
        for (const s of stacks) {
          expect(itemDef(s!.item), s!.item).toBeDefined();
          expect(s!.count).toBeLessThanOrEqual(16);
          if (s!.item === 'diamond') expect(s!.count).toBeLessThanOrEqual(2);
        }
        expect(treasure(i, kind, [i, 30, -i], 27).filter(Boolean)).toEqual(stacks);
      }
    }
  });

  it('is put in when the chest is first opened, and never again', () => {
    const dir = mkdtempSync(join(tmpdir(), 'places-'));
    const w = world();
    expect(w.inside()).toEqual([]);
    w.open();
    expect(w.inside()).toEqual(due);
    w.open();
    expect(w.total()).toBe(count);
    // Emptied, shut, saved and opened again.
    const box = w.state.containers[`chest:${chest}`];
    box.slots.fill(null);
    w.open();
    expect(w.total()).toBe(0);
    w.state.save(dir);
    const again = world(GameState.load(dir, SEED));
    again.open();
    expect(again.inside()).toEqual([]);
    rmSync(dir, { recursive: true, force: true });
  });

  it('comes along when an unopened chest is broken, and a new chest there holds nothing', () => {
    const w = world(new GameState(SEED), 'creative');
    expect(w.game.edit(w.player, [...chest, B.air])).toBe(true);
    const bag = bagOf(w.game, w.player).reduce((n, s) => n + (s?.count ?? 0), 0);
    expect(bag).toBe(count);
    w.game.edit(w.player, [...chest, B.chest]);
    w.open();
    expect(w.total()).toBe(count);
  });

  it('is not made by moving, or by taking back what took the chest away', () => {
    const w = world();
    w.open();
    const held = w.total();
    w.state.set(...chest, B.air);
    w.state.set(...chest, B.chest);
    w.open();
    expect(w.total()).toBe(held);
  });

  it('is not given to chests players set down elsewhere', () => {
    const w = world();
    const at: Vec3 = [x, y + 6, z];
    w.state.set(...at, B.chest);
    w.player.pos = [x + 0.5, y + 6, z + 2];
    w.game.interact(w.player, { block: at });
    expect(w.state.containers[`chest:${at}`].slots.filter(Boolean)).toEqual([]);
  });

  it('is put in for creative players too', () => {
    const w = world(new GameState(SEED), 'creative');
    w.open();
    expect(w.inside()).toEqual(due);
  });
});

describe('coming by a place', () => {
  it('puts it on the map, once', () => {
    const w = world();
    w.run(3);
    expect(w.got<{ id: string }>('map:place').map((p) => p.id)).toEqual(['first']);
  });

  it('welcomes you to a village, where nothing frightening turns up', () => {
    const village = near.find((p) => p.kind === 'village')!;
    const w = world();
    w.game.changeSettings({ peaceful: false });
    w.state.setTime(0);
    w.player.pos = [village.x + 0.5, village.y + 1, village.z + 6];
    w.run(3);
    expect(w.got<string>('survival:hint').filter((t) => t.startsWith(`Welcome to ${village.name}`))).toHaveLength(1);
    for (let dx = -14; dx <= 14; dx += 2) expect(mayAppear(w.game, 'mossling', [village.x + dx + 0.5, village.y + 1, village.z - 14.5])).toBe(false);
  });
});
