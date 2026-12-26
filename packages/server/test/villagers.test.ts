import { describe, expect, it, beforeEach } from 'vitest';
import {
  ARROW, B, VILLAGER, VILLAGERS, VILLAGER_LOOKS, VILLAGER_VOICES, defaultSettings, findSpawn, freshVitals, isWet, placesNear, readLook, writeLook, shapeId,
  type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { chooseTarget, spawnCreature } from '../src/features/creatures';
import { folkOf, lines, villagerDice, who } from '../src/features/villagers';
import { Game, type Entity, type GamePlayer } from '../src/game';
import { launch } from '../src/projectiles';
import { GameState } from '../src/state';

const SEED = 1337;
const [sx, , sz] = findSpawn(SEED);
const village = placesNear(SEED, 4, sx, sz, 2000).find((p) => p.kind === 'village')!;
const middle: Vec3 = [village.x + 0.5, village.y + 1, village.z + 6.5];
const NOON = 0.5;
const MIDNIGHT = 0;

let seed = 1;
beforeEach(() => {
  seed = 1;
  villagerDice.roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
});

function world({ time = NOON, state = new GameState(SEED), at = middle }: { time?: number; state?: GameState; at?: Vec3 } = {}) {
  state.setTime(time);
  const sent: { to?: GamePlayer; m: ServerMessage }[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, at, { players: () => players, send: (to, m) => sent.push({ to, m }), broadcast: (m) => sent.push({ m }), flushEdits: () => {} });
  game.changeSettings({ mode: 'survival', peaceful: true, features: { animals: { on: false } } });
  const join = (name: string, pos: Vec3 = at) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 15); i++) { state.setTime(time); game.tick(); each?.(); }
  };
  const folk = () => game.entities.filter((e) => e.kind === VILLAGER);
  const said = (to: GamePlayer) => sent.flatMap((s) => (s.to === to && s.m.type === 'feature' && s.m.name === 'villagers:say' ? [s.m.data as { id: string; text: string; voice: number }] : []));
  /** Right click, from beside them. */
  const use = (e: Entity, by = player) => { by.pos = [e.pos[0] + 1.5, e.pos[1], e.pos[2]]; game.interact(by, { id: e.id }); };
  return { game, state, player, join, run, folk, said, use };
}

const inVillage = (e: Entity) => Math.abs(e.pos[0] - village.x) <= 18 && Math.abs(e.pos[2] - village.z) <= 18;

describe('villagers', () => {
  it('come to a village when somebody is near, a few of them, and never pile up', () => {
    const w = world();
    w.run(3);
    expect(w.folk().length).toBe(folkOf(SEED, village));
    expect(w.folk().length).toBeGreaterThanOrEqual(VILLAGERS.few);
    w.join('Bo');
    w.run(5);
    expect(w.folk().length).toBe(folkOf(SEED, village));
    for (const e of w.folk()) expect(inVillage(e)).toBe(true);
  });

  it('go when everybody is far, and the same folk come back', () => {
    const w = world();
    w.run(3);
    const names = w.folk().map((e) => e.state.name).sort();
    w.player.pos = [village.x + 300, middle[1], village.z];
    w.run(3);
    expect(w.folk()).toHaveLength(0);
    w.player.pos = [...middle];
    w.run(3);
    expect(w.folk().map((e) => e.state.name).sort()).toEqual(names);
  });

  it('stay while one of two players is near', () => {
    const w = world();
    const bo = w.join('Bo');
    w.run(3);
    w.player.pos = [village.x + 300, middle[1], village.z];
    w.run(3);
    expect(w.folk().length).toBeGreaterThan(0);
    bo.pos = [village.x - 300, middle[1], village.z];
    w.run(3);
    expect(w.folk()).toHaveLength(0);
  });

  it('are not in a world from before places', () => {
    const w = world({ state: new GameState(SEED, 3) });
    w.run(3);
    expect(w.folk()).toHaveLength(0);
  });

  it('are not saved', () => {
    const w = world();
    w.run(3);
    expect((w.state.collectExtra!() as { entities: unknown[] }).entities).toEqual([]);
  });

  it('have names, looks and voices of their own', () => {
    const all = Array.from({ length: folkOf(SEED, village) }, (_, i) => who(SEED, village, i));
    for (const key of ['name', 'look', 'voice'] as const) expect(new Set(all.map((a) => a[key])).size).toBe(all.length);
    for (const a of all) expect(a.voice).toBeLessThan(VILLAGER_VOICES);
    for (const l of VILLAGER_LOOKS) expect(writeLook(readLook(l))).toBe(l);
  });

  it('walk about by day, and stay out of the water and on the ground', () => {
    const w = world();
    w.run(3);
    const from = new Map(w.folk().map((e) => [e, [...e.pos] as Vec3]));
    let walked = 0;
    w.run(90, () => {
      for (const e of w.folk()) {
        expect(isWet(w.game.getBlock(Math.floor(e.pos[0]), Math.floor(e.pos[1]), Math.floor(e.pos[2])))).toBe(false);
        expect(e.pos[1]).toBeGreaterThan(village.y);
        expect(inVillage(e)).toBe(true);
        const f = from.get(e)!;
        walked = Math.max(walked, Math.hypot(e.pos[0] - f[0], e.pos[2] - f[2]));
      }
    });
    expect(walked).toBeGreaterThan(5);
  });

  it('do not walk off an edge', () => {
    const state = new GameState(SEED);
    const w = world({ state });
    w.run(3);
    // A deep trench right round one of them.
    const one = w.folk()[0];
    const [bx, bz] = [Math.floor(one.pos[0]), Math.floor(one.pos[2])];
    for (let x = bx - 6; x <= bx + 6; x++) for (let z = bz - 6; z <= bz + 6; z++) {
      if (Math.max(Math.abs(x - bx), Math.abs(z - bz)) < 2) continue;
      for (let y = village.y - 8; y <= village.y + 6; y++) state.set(x, y, z, B.air);
    }
    w.run(40, () => expect(one.pos[1]).toBeGreaterThan(village.y));
  });

  it('go home at night and stand still, with the doors left shut', () => {
    const w = world({ time: MIDNIGHT });
    w.run(60);
    const doors = () => [[-9, -5], [9, -5], [-9, 5], [9, 5]].map(([x, z]) => w.game.getBlock(village.x + x, village.y + 1, village.z + z));
    const shut = doors();
    const at = w.folk().map((e) => [...e.pos]);
    w.run(10);
    w.folk().forEach((e, i) => expect(Math.hypot(e.pos[0] - at[i][0], e.pos[2] - at[i][2])).toBeLessThan(0.5));
    // By their doors.
    for (const e of w.folk()) expect(Math.abs(Math.abs(e.pos[2] - village.z - 0.5) - 4)).toBeLessThan(1);
    expect(doors()).toEqual(shut);
    expect(shut.every((b) => b !== B.air)).toBe(true);
  });

  it('walk in at night through a door somebody left open', () => {
    const state = new GameState(SEED);
    // The first house, its door open.
    state.set(village.x - 9, village.y + 1, village.z - 5, shapeId('door', 0, 0, 1));
    state.set(village.x - 9, village.y + 2, village.z - 5, shapeId('door', 0, 1, 1));
    const w = world({ state, time: MIDNIGHT });
    w.run(60);
    expect(w.folk().some((e) => e.pos[0] < village.x - 6 && e.pos[2] < village.z - 6)).toBe(true);
  });

  it('turn to whoever uses them, and say something in their own voice that others near hear', () => {
    const w = world();
    const bo = w.join('Bo');
    w.run(3);
    const one = w.folk()[0];
    bo.pos = [one.pos[0], one.pos[1], one.pos[2] + 3];
    w.use(one);
    expect(one.yaw).toBeCloseTo(-Math.PI / 2);
    const [line] = w.said(w.player);
    expect(line.text.length).toBeGreaterThan(5);
    expect(line.voice).toBe(one.state.voice);
    expect(w.said(bo)).toEqual([line]);
    // Stands for a moment to talk.
    const at = [...one.pos];
    w.run(2);
    expect(Math.hypot(one.pos[0] - at[0], one.pos[2] - at[2])).toBeLessThan(0.3);
    // Not chattering at a held button, then something else.
    w.use(one);
    w.use(one);
    expect(w.said(w.player)).toHaveLength(2);
    expect(w.said(w.player)[1].text).not.toBe(line.text);
  });

  it('speak of their village and of places nearby', () => {
    const w = world();
    const said = lines(w.game, village, 0).join(' ');
    expect(said).toContain(village.name);
    expect(said).toMatch(/to the (north|south|east|west)/);
  });

  it('cannot be hurt by blows or shots, and are left alone', () => {
    const w = world();
    w.run(3);
    const one = w.folk()[0];
    const hp = one.hp;
    w.player.pos = [one.pos[0] + 1.5, one.pos[1], one.pos[2]];
    w.game.attack(w.player, one.id);
    w.game.damageEntity(one, 50);
    launch(w.game, ARROW, [one.pos[0] + 3, one.pos[1] + 1, one.pos[2]], [-20, 0, 0], { damage: 10, by: { cause: 'a test' }, gravity: 0 });
    w.run(1);
    expect(one.hp).toBe(hp);
    expect(w.said(w.player)[0].text).toContain('careful');
    w.player.pos = [village.x + 40, village.y + 1, village.z];
    w.game.changeSettings({ peaceful: false, features: defaultSettings().features });
    const beast = spawnCreature(w.game, 'mossling', [one.pos[0] + 1, one.pos[1], one.pos[2]], { stays: true })!;
    expect(beast).toBeDefined();
    expect(chooseTarget(w.game, beast)).toBeUndefined();
  });
});
