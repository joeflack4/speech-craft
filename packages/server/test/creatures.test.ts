import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B, CREATURES, DAY_SECONDS, DUSTNIP, GLUMCAP, GRUMBLESTONE, LEADER, MOSSLING, NEW_WORLD, NIGHT_FORM, SPORE, WORLD_LIMIT, creature,
  distanceToEntity, freshVitals, rayToEntity, shapeId, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { isDark, isNight } from '../src/darkness';
import { addTargets, chooseTarget, dice, mayAppear, placeTarget, spawnCreature, type Target } from '../src/features/creatures';
import { Game, type Entity, type GamePlayer } from '../src/game';
import { drops } from '../src/dropped-items';
import { GameState } from '../src/state';

const F = 40;
const UP = F + 1;
const NOON = 0.5;
const MIDNIGHT = 0;
let extra: Target[] = [];
addTargets(() => extra);
beforeEach(() => {
  extra = [];
  // Nothing wanders, and new arrivals are behind a player who faces -z, 20 blocks off.
  dice.roll = () => 0.25;
});

/** A wide flat floor in the sky that counts as land, not as something built. `built` marks what a player put there. */
/** By day unless told, so creatures have their usual strength. Past its first ten minutes unless `fresh`. */
function arena({ mode = 'survival', time = NOON, spawn = [0.5, UP, -100] as Vec3, fresh = false } = {}) {
  const state = new GameState(1337);
  for (let x = -24; x <= 24; x++) for (let z = -24; z <= 40; z++) state.set(x, F, z, B.stone);
  state.drainEdits();
  state.setTime(time);
  const built = new Set<string>();
  vi.spyOn(state.world, 'placed').mockImplementation((x, y, z) => built.has(`${x},${y},${z}`));
  const sent: ServerMessage[] = [];
  const players: GamePlayer[] = [];
  const game = new Game(state, spawn, { players: () => players, send: () => {}, broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode });
  if (!fresh) game.data('creatures', () => ({ seconds: 0, played: 0 })).played = NEW_WORLD.seconds;
  const join = (name: string, pos: Vec3 = [0.5, UP, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join('Ana');
  const run = (seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds * 15); i++) { game.tick(); each?.(); } };
  const about = () => game.entities.filter((e) => creature(e.kind));
  const call = (kind: string, pos: Vec3) => spawnCreature(game, kind, pos)!;
  const night = (n: number) => { game.data('creatures', () => ({ seconds: 0 })).seconds = n * DAY_SECONDS; };
  const wall = (x0: number, x1: number, z: number, height = 3) => { for (let x = x0; x <= x1; x++) for (let y = UP; y < UP + height; y++) state.set(x, y, z, B.stone); };
  const roof = (x: number, z: number, y = F + 6, r = 2) => { for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) state.set(x + dx, y, z + dz, B.stone); };
  return { state, game, players, player, join, sent, run, about, call, night, built, wall, roof };
}
/** Runs until it happens, and says when, in seconds; -1 if it never does. */
function until(a: ReturnType<typeof arena>, seconds: number, happened: () => unknown): number {
  for (let i = 0; i < seconds * 15; i++) { a.game.tick(); if (happened()) return (i + 1) / 15; }
  return -1;
}
const gapTo = (e: Entity, p: { pos: Vec3 }) => Math.hypot(e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]);
const BEHIND: Vec3 = [0.5, UP, 20.5];

describe('where and when creatures appear', () => {
  it('arrive out of sight and never close', () => {
    const a = arena({ time: MIDNIGHT });
    expect(until(a, 15, () => a.about().length)).toBeGreaterThan(9);
    const [e] = a.about();
    expect(e.kind).toBe(MOSSLING);
    expect(gapTo(e, a.player)).toBeGreaterThanOrEqual(16);
    expect(e.pos[2]).toBeGreaterThan(a.player.pos[2]);
  });

  it('never close by, in plain sight, near the spawn point or in the light', () => {
    const a = arena();
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(true);
    expect(mayAppear(a.game, MOSSLING, [0.5, UP, 10.5])).toBe(false);
    // In front of the player, until a wall is in the way.
    expect(mayAppear(a.game, MOSSLING, [0.5, UP, -20.5])).toBe(false);
    a.wall(-6, 6, -8, 4);
    expect(mayAppear(a.game, MOSSLING, [0.5, UP, -20.5])).toBe(true);
    a.state.set(3, UP, 20, B.lamp);
    expect(isDark(a.game, BEHIND)).toBe(false);
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
    const b = arena({ spawn: [0.5, UP, 30.5] });
    expect(mayAppear(b.game, MOSSLING, BEHIND)).toBe(false);
  });

  it('never in buildings: under a placed roof, on a placed floor or beside what Pip built', () => {
    const a = arena();
    a.roof(0, 20, UP + 3);
    a.built.add(`0,${UP + 3},20`);
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
    a.built.clear();
    a.built.add(`0,${F},20`);
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
    a.built.clear();
    a.state.objects.set('obj-1', { id: 'obj-1', min: [2, UP, 20], max: [4, UP + 2, 22] } as any);
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
  });

  it('knows what a player has placed from the land', () => {
    const state = new GameState(1337);
    expect(state.world.placed(0, 2, 0)).toBe(false);
    state.set(0, 50, 0, B.planks);
    expect(state.world.placed(0, 50, 0)).toBe(true);
    state.set(0, 50, 0, B.air);
    expect(state.world.placed(0, 50, 0)).toBe(false);
  });

  it('appear by day too, under the sky and under ground', () => {
    const a = arena({ time: NOON });
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(true);
    // Wide enough that little of the sky gets to the middle.
    a.roof(0, 20, F + 4, 10);
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(true);
  });

  it('never appear in creative or a peaceful world', () => {
    for (const a of [arena({ mode: 'creative' }), arena()]) {
      a.game.changeSettings({ peaceful: a.game.settings.mode === 'survival' });
      expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
      a.run(60);
      expect(a.about()).toEqual([]);
    }
    const creative = arena({ mode: 'creative' });
    creative.game.changeSettings({ peaceful: false });
    creative.run(60);
    expect(creative.about()).toEqual([]);
  });

  it('new survival worlds have them', () => {
    expect(arena().game.settings.peaceful).toBe(false);
  });

  it('starts gently and grows over the first nights', () => {
    const first = arena({ time: MIDNIGHT });
    first.run(180);
    expect(first.about().map((e) => e.kind)).toEqual([MOSSLING, MOSSLING]);
    const later = arena({ time: MIDNIGHT });
    later.night(5);
    later.run(180);
    expect(later.about()).toHaveLength(6);
  });

  it('counts the time played as nights go by', () => {
    const a = arena({ time: NOON });
    a.run(31);
    expect(a.game.data('creatures', () => ({ seconds: 0 })).seconds).toBeGreaterThanOrEqual(20);
  });

  it('keeps a limit for the whole world', () => {
    const a = arena({ time: MIDNIGHT });
    a.night(5);
    // Far enough apart that each has their own, all behind their backs.
    for (let i = 1; i < 5; i++) a.join(`Ben${i}`, [i * 100 + 0.5, UP, 0.5]);
    for (let i = 1; i < 5; i++) for (let x = -12; x <= 12; x++) for (let z = -2; z <= 36; z++) a.state.set(i * 100 + x, F, z, B.stone);
    a.run(200);
    expect(a.about()).toHaveLength(WORLD_LIMIT);
  });

  it('must be hidden from every player', () => {
    const a = arena();
    const ben = a.join('Ben', [0.5, UP, 38.5]);
    // Ben faces -z, toward the spot.
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(false);
    ben.yaw = Math.PI;
    expect(mayAppear(a.game, MOSSLING, BEHIND)).toBe(true);
  });
});

describe('when they go', () => {
  it('stays through sunrise', () => {
    const a = arena({ time: MIDNIGHT });
    a.run(15);
    const [e] = a.about();
    a.state.setTime(0.3);
    a.run(1);
    expect(a.game.entity(e.id)).toBeDefined();
  });

  it('goes when far from everyone', () => {
    const a = arena();
    a.call(MOSSLING, [3.5, UP, 0.5]);
    const raider = spawnCreature(a.game, MOSSLING, [-3.5, UP, 0.5], { stays: true })!;
    a.player.pos = [200, UP, 200];
    a.run(1);
    expect(a.about()).toEqual([raider]);
  });

  it('goes at once when the world is made peaceful or creative, with a puff', () => {
    for (const patch of [{ peaceful: true }, { mode: 'creative' }]) {
      const a = arena();
      a.call(MOSSLING, [3.5, UP, 0.5]);
      a.game.changeSettings(patch);
      expect(a.about()).toEqual([]);
      expect(a.sent.at(-1)).toMatchObject({ type: 'entity_remove', died: true });
    }
  });

  it('can be called from the Developer menu in any world, and sent away', () => {
    const a = arena({ mode: 'creative' });
    for (const c of CREATURES) a.game.message(a.player, 'creatures:spawn', { kind: c.kind });
    a.game.message(a.player, 'creatures:spawn', { kind: 'nope' });
    a.game.message(a.player, 'creatures:spawn', null);
    expect(a.about()).toHaveLength(4);
    a.game.message(a.player, 'creatures:clear', null);
    a.game.message(a.player, 'creatures:spawn', { kind: DUSTNIP, led: true });
    expect(a.about().map((e) => !!e.state.leader)).toEqual([true, false, false, false, false, false, false]);
    a.game.message(a.player, 'creatures:clear', null);
    expect(a.about()).toEqual([]);
  });
});

describe('attacking', () => {
  for (const c of CREATURES.filter((c) => !c.throws)) {
    it(`${c.kind} warns, then hits after its wind up`, () => {
      const a = arena();
      const e = a.call(c.kind, [0.5, UP, -1.4]);
      expect(until(a, 1, () => e.state.act === 'wind')).toBeGreaterThan(0);
      expect(until(a, c.windup - 0.15, () => a.player.vitals.hp < 20)).toBe(-1);
      expect(until(a, 0.4, () => a.player.vitals.hp < 20)).toBeGreaterThan(0);
      expect(a.player.vitals.hp).toBe(20 - c.damage);
      expect(e.state.act).toBe('strike');
      expect(until(a, c.rest - 0.2, () => e.state.act === 'wind')).toBe(-1);
    });

    it(`${c.kind} misses someone who steps back`, () => {
      const a = arena();
      const e = a.call(c.kind, [0.5, UP, -1.4]);
      until(a, 1, () => e.state.act === 'wind');
      a.player.pos = [0.5, UP, 3];
      a.run(c.windup + 0.1);
      expect(a.player.vitals.hp).toBe(20);
    });
  }

  it('a glumcap warns, lobs a spore from a distance and backs away when crowded', () => {
    const a = arena();
    const e = a.call(GLUMCAP, [0.5, UP, -8]);
    expect(until(a, 1, () => e.state.act === 'wind')).toBeGreaterThan(0);
    const shot = until(a, 2, () => a.game.entities.some((x) => x.kind === SPORE));
    expect(shot).toBeGreaterThanOrEqual(0.9);
    expect(a.player.vitals.hp).toBe(20);
    expect(until(a, 2, () => a.player.vitals.hp < 20)).toBeGreaterThan(0.3);
    expect(a.player.vitals.hp).toBe(17);
    expect(gapTo(e, a.player)).toBeGreaterThan(7);
    a.player.pos = [0.5, UP, -6];
    a.run(1);
    expect(gapTo(e, a.player)).toBeGreaterThan(3);
  });

  it('spores pass other creatures, and a spore can be dodged', () => {
    const a = arena();
    a.call(GLUMCAP, [0.5, UP, -9]);
    const friend = a.call(GRUMBLESTONE, [0.5, UP, -5]);
    friend.memory.mind.readyAt = 1e9;
    until(a, 3, () => a.game.entities.some((x) => x.kind === SPORE));
    a.player.pos = [6, UP, 0.5];
    a.run(2);
    expect(friend.hp).toBe(30);
    expect(a.player.vitals.hp).toBe(20);
  });

  it('a hit stops the small ones winding up, but not a grumblestone', () => {
    for (const [kind, hit] of [[MOSSLING, false], [GRUMBLESTONE, true]] as const) {
      const a = arena();
      const e = a.call(kind, [0.5, UP, -1.4]);
      until(a, 1, () => e.state.act === 'wind');
      a.game.damageEntity(e, 1, { player: a.player });
      a.run(0.5);
      a.run(0.7);
      expect(a.player.vitals.hp < 20).toBe(hit);
    }
  });

  it('ends a player, who comes back away from the creatures', () => {
    const a = arena({ spawn: [0.5, UP, 0.5] });
    const e = a.call(GRUMBLESTONE, [0.5, UP, -1.4]);
    e.memory.mind.natural = true;
    a.player.vitals.hp = 5;
    expect(until(a, 4, () => a.player.vitals.dead)).toBeGreaterThan(0);
    expect(a.sent).toContainEqual(expect.objectContaining({ type: 'player_death', cause: 'a grumblestone' }));
    a.game.respawn(a.player);
    expect(a.player.vitals.hp).toBe(20);
    expect(a.about()).toEqual([]);
  });

  it('knocks back and drops its things once, on the ground where it was', () => {
    const a = arena();
    const ben = a.join('Ben', [20, UP, 0.5]);
    const e = a.call(GRUMBLESTONE, [0.5, UP, -2]);
    const z = e.pos[2];
    a.game.attack(a.player, e.id);
    a.run(0.2);
    expect(e.pos[2]).toBeLessThan(z);
    a.game.damageEntity(e, 100, { player: ben });
    a.game.damageEntity(e, 100, { player: ben });
    expect(drops(a.game).map((d) => [d.state.item, d.state.count])).toEqual([['apple', 1]]);
    expect(Math.hypot(drops(a.game)[0].pos[0] - e.pos[0], drops(a.game)[0].pos[2] - e.pos[2])).toBeLessThan(1);
  });

  it('drops nothing when told not to, or in creative', () => {
    for (const [mode, noDrops] of [['survival', true], ['creative', false]] as const) {
      const a = arena({ mode });
      const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -2], { noDrops })!;
      a.game.damageEntity(e, 100, { player: a.player });
      expect(drops(a.game)).toEqual([]);
    }
  });
});

describe('choosing what to go for', () => {
  it('takes the nearest player, and forgets one who is beaten', () => {
    const a = arena();
    const ben = a.join('Ben', [0.5, UP, -7]);
    const e = a.call(MOSSLING, [0.5, UP, -10]);
    expect(chooseTarget(a.game, e)?.player).toBe(ben);
    ben.vitals.dead = true;
    expect(chooseTarget(a.game, e)?.player).toBe(a.player);
  });

  it('does not notice someone far off behind a wall, until it is hit', () => {
    const a = arena();
    a.wall(-10, 10, -6);
    const e = a.call(MOSSLING, [0.5, UP, -12]);
    expect(chooseTarget(a.game, e)).toBeUndefined();
    a.game.damageEntity(e, 1, { player: a.player });
    a.run(1);
    expect(e.memory.mind.target.player).toBe(a.player);
  });

  it('can be given plants or a place to go for, and still turns on players who come close', () => {
    const a = arena();
    a.player.pos = [0.5, UP, 14];
    let hits = 0;
    spawnCreature(a.game, MOSSLING, [0.5, UP, 1.5], { target: placeTarget([0.5, UP, -8], () => { hits++; }) });
    expect(until(a, 8, () => hits)).toBeGreaterThan(2);
    a.player.pos = [3, UP, -7];
    expect(until(a, 4, () => a.player.vitals.hp < 20)).toBeGreaterThan(0);
    const plant: Target = { pos: [-6, UP, -8], height: 1, alive: () => true, hurt: () => { hits += 100; } };
    a.player.pos = [0.5, UP, 30];
    extra = [plant];
    expect(until(a, 10, () => hits > 100)).toBeGreaterThan(0);
  });
});

describe('getting about', () => {
  const reaches = (a: ReturnType<typeof arena>, e: Entity, seconds = 15) => until(a, seconds, () => gapTo(e, a.player) < 2 && Math.abs(e.pos[1] - a.player.pos[1]) < 1.2);

  for (const c of CREATURES.filter((c) => !c.throws)) {
    it(`${c.kind} goes round a wall`, () => {
      const a = arena();
      a.wall(-4, 4, -3);
      const e = a.call(c.kind, [0.5, UP, -6]);
      expect(reaches(a, e)).toBeGreaterThan(0);
    });
  }

  it('goes round fences and shut doors without opening them', () => {
    for (const block of [B.fence, shapeId('door', 0, 0)]) {
      const a = arena();
      for (let x = -3; x <= 3; x++) {
        a.state.set(x, UP, -3, block);
        if (block !== B.fence) a.state.set(x, UP + 1, -3, shapeId('door', 0, 1));
      }
      const e = a.call(MOSSLING, [0.5, UP, -6]);
      let wide = 0;
      expect(until(a, 15, () => { wide = Math.max(wide, Math.abs(e.pos[0] - 0.5)); return gapTo(e, a.player) < 2; })).toBeGreaterThan(0);
      expect(wide).toBeGreaterThan(2.5);
      expect(a.state.get(0, UP, -3)).toBe(block);
    }
  });

  it('cannot get into a shut room', () => {
    const a = arena();
    a.wall(-2, 2, -3);
    a.wall(-2, 2, 3);
    for (let z = -2; z <= 2; z++) for (let y = UP; y < UP + 3; y++) { a.state.set(-2, y, z, B.stone); a.state.set(2, y, z, B.stone); }
    const e = a.call(MOSSLING, [0.5, UP, -7]);
    a.run(12);
    expect(gapTo(e, a.player)).toBeGreaterThan(2.5);
    expect(a.player.vitals.hp).toBe(20);
  });

  it('steps up', () => {
    const a = arena();
    for (let x = -8; x <= 8; x++) for (let z = -2; z <= 4; z++) a.state.set(x, UP, z, B.stone);
    a.player.pos = [0.5, UP + 1, 0.5];
    const e = a.call(MOSSLING, [0.5, UP, -7]);
    expect(reaches(a, e)).toBeGreaterThan(0);
  });

  it('does not walk off a high ledge', () => {
    const a = arena();
    // The creature is up on a shelf, five blocks above the player.
    for (let x = -4; x <= 4; x++) for (let z = -10; z <= -5; z++) a.state.set(x, F + 5, z, B.stone);
    const e = spawnCreature(a.game, MOSSLING, [0.5, F + 6, -8], { target: [0.5, UP, 0.5] })!;
    a.run(8);
    expect(e.pos[1]).toBeCloseTo(F + 6, 1);
    expect(e.pos[2]).toBeGreaterThan(-6);
  });

  it('swims across water', () => {
    const a = arena();
    for (let x = -24; x <= 24; x++) for (let z = -6; z <= -3; z++) { a.state.set(x, F, z, B.water); a.state.set(x, F - 1, z, B.water); a.state.set(x, F - 2, z, B.stone); }
    const e = a.call(MOSSLING, [0.5, UP, -9]);
    expect(reaches(a, e)).toBeGreaterThan(0);
  });
});

/** A small seeded generator, so a long count comes out the same each time. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the night form', () => {
  const night = () => arena({ time: MIDNIGHT });

  it('is worn by the clock, even in a dark place by day, and changes over keeping its hearts', () => {
    const a = arena();
    a.roof(0, -5, F + 6, 6);
    const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -5], { leavesPlayers: true })!;
    a.run(1);
    expect(e.state.night).toBeUndefined();
    a.game.damageEntity(e, 3, { player: a.player });
    a.state.setTime(MIDNIGHT);
    a.run(1);
    expect([e.state.night, e.hp, e.maxHp]).toEqual([true, 9, 12]);
    expect(a.game.welcome(a.player).entities[0].state.night).toBe(true);
    a.state.setTime(NOON);
    a.run(1);
    expect([e.state.night, e.hp]).toEqual([undefined, 9]);
  });

  it('hits 1.33 times as hard and is hurt 1.33 times less', () => {
    for (const c of CREATURES) {
      const a = night();
      const e = a.call(c.kind, [0.5, UP, c.throws ? -8 : -1.4]);
      until(a, 5, () => a.player.vitals.hp < 20);
      expect(20 - a.player.vitals.hp).toBeCloseTo(c.damage * NIGHT_FORM.strength, 1);
      a.game.damageEntity(e, 2, { player: a.player });
      expect(e.maxHp - e.hp).toBeCloseTo(2 / NIGHT_FORM.strength);
    }
  });

  it('goes 1.2 times as fast', () => {
    const gone = (time: number) => {
      const a = arena({ time });
      const e = a.call(MOSSLING, [0.5, UP, -12]);
      a.run(2);
      return e.pos[2] + 12;
    };
    expect(gone(MIDNIGHT) / gone(NOON)).toBeCloseTo(NIGHT_FORM.speed, 1);
  });

  it('leaves raiders their own numbers, with the look', () => {
    const a = night();
    const e = spawnCreature(a.game, MOSSLING, [0.5, UP, -1.4], { stays: true, ownNumbers: true })!;
    expect(e.state.night).toBe(true);
    until(a, 3, () => a.player.vitals.hp < 20);
    a.game.damageEntity(e, 2, { player: a.player });
    expect([a.player.vitals.hp, e.hp]).toEqual([17, 10]);
  });
});

describe('a pack\'s leader', () => {
  const lead = (a: ReturnType<typeof arena>, kind: string, pos: Vec3) => spawnCreature(a.game, kind, pos, { leader: true })!;

  it('is half as big again, with 3.5 times the hearts and its bigger hit box', () => {
    const a = arena();
    for (const c of CREATURES) {
      const e = lead(a, c.kind, [0.5, UP, -8]);
      expect([e.maxHp, e.def.width, e.def.height]).toEqual([Math.round(c.hp * LEADER.health), c.width * LEADER.size, c.height * LEADER.size]);
      expect(e.state).toEqual({ leader: true, size: LEADER.size });
      // Above the head of an ordinary one.
      const high: Vec3 = [0.5, UP + c.height * 1.3, 0.5];
      expect(rayToEntity(e, high, [0, 0, -1])).not.toBeNull();
      expect(rayToEntity({ kind: e.kind, pos: e.pos }, high, [0, 0, -1])).toBeNull();
      expect(distanceToEntity(e, high)).toBeLessThan(distanceToEntity({ kind: e.kind, pos: e.pos }, high));
      expect(creature(c.kind)!.width).toBe(c.width);
      a.game.despawn(e);
    }
  });

  it('hits 1.33 times as hard, and by night both multiply', () => {
    for (const [time, times] of [[NOON, LEADER.damage], [MIDNIGHT, LEADER.damage * NIGHT_FORM.strength]]) {
      const a = arena({ time });
      lead(a, GRUMBLESTONE, [0.5, UP, -1.6]);
      until(a, 5, () => a.player.vitals.hp < 20);
      expect(20 - a.player.vitals.hp).toBeCloseTo(creature(GRUMBLESTONE)!.damage * times, 1);
    }
  });

  it('needs room for its size to appear', () => {
    const a = arena();
    // A ceiling that an ordinary grumblestone fits under, but not a leader.
    a.roof(0, 20, UP + 2, 3);
    expect(mayAppear(a.game, GRUMBLESTONE, BEHIND)).toBe(true);
    expect(mayAppear(a.game, GRUMBLESTONE, BEHIND, true)).toBe(false);
  });
});

describe('what arrives', () => {
  const rolls = (...first: number[]) => { let i = 0; dice.roll = () => first[i++] ?? 0.25; };

  it('is a led pack of seven, a small pack of one kind, or one alone', () => {
    for (const [roll, size, led] of [[0.01, 7, 1], [0.05, 2, 0], [0.5, 1, 0]]) {
      const a = arena({ time: MIDNIGHT });
      // The wait, the kind, then the pack.
      dice.roll = () => 0.25;
      let calls = 0;
      dice.roll = () => (calls++ === 1 ? roll : roll === 0.05 && calls === 3 ? 0.1 : 0.25);
      until(a, 15, () => a.about().length);
      expect([a.about().length, a.about().filter((e) => e.state.leader).length]).toEqual([size, led]);
      expect(new Set(a.about().map((e) => e.kind)).size).toBe(1);
    }
    rolls();
  });

  it('may go over one player\'s limit, never the world\'s', () => {
    const a = arena({ time: MIDNIGHT });
    for (let i = 0; i < WORLD_LIMIT - 3; i++) a.call(MOSSLING, [-20 + i, UP, 39]).memory.mind.natural = true;
    // Far from them, so that only the world's limit counts.
    a.player.pos = [0.5, UP, -20];
    a.night(5);
    for (let x = -24; x <= 24; x++) for (let z = -60; z <= -20; z++) a.state.set(x, F, z, B.stone);
    a.player.yaw = 0;
    dice.roll = () => 0.01;
    a.player.pos = [0.5, UP, 0.5];
    a.run(15);
    expect(a.about().length).toBeLessThanOrEqual(WORLD_LIMIT);
  });

  /** Arrivals over `hours`, each sent away as soon as it is made, so that only how often they come counts. */
  function count(time: number, hours: number, { fresh = false, seed = 7 } = {}) {
    const a = arena({ time, fresh });
    dice.roll = seeded(seed);
    // Without this the world would be settled after ten of the hours counted.
    const data = a.game.data('creatures', () => ({ seconds: 0, played: 0 }));
    a.night(3);
    data.played = fresh ? 0 : NEW_WORLD.seconds;
    const sizes: number[] = [];
    const kinds: Record<string, number> = {};
    let led = 0;
    for (let i = 0; i < hours * 7200; i++) {
      a.game.tick(0.5);
      if (fresh) data.played = 0;
      const made = a.about();
      if (!made.length) continue;
      sizes.push(made.length);
      kinds[made[0].kind] = (kinds[made[0].kind] ?? 0) + 1;
      if (made[0].state.leader) led++;
      for (const e of made) a.game.despawn(e);
    }
    return { arrivals: sizes.length, sizes, kinds, led };
  }

  it('comes three times as often by night, half as often in a new world, easier ones more', () => {
    const night = count(MIDNIGHT, 10);
    const day = count(NOON, 10);
    const fresh = count(MIDNIGHT, 3, { fresh: true });
    const share = (n: number) => Math.round((n / night.arrivals) * 10000) / 100;
    const alone = night.sizes.filter((n) => n === 1).length;
    const small = night.sizes.filter((n) => n === 2 || n === 3).length;
    console.log(JSON.stringify({
      nightPerHour: night.arrivals / 10, dayPerHour: day.arrivals / 10, nightOverDay: night.arrivals / day.arrivals,
      newWorldPerHour: fresh.arrivals / 3, newOverSettled: fresh.arrivals / 3 / (night.arrivals / 10),
      alone: share(alone), small: share(small), led: share(night.led), arrivals: night.arrivals,
      kinds: Object.fromEntries(Object.entries(night.kinds).map(([k, n]) => [k, share(n)])),
    }));
    expect(night.arrivals / day.arrivals).toBeGreaterThan(2.85);
    expect(night.arrivals / day.arrivals).toBeLessThan(3.15);
    expect(fresh.arrivals / 3 / (night.arrivals / 10)).toBeCloseTo(NEW_WORLD.often, 1);
    expect(share(small)).toBeGreaterThan(9);
    expect(share(small)).toBeLessThan(11);
    expect(share(night.led)).toBeGreaterThan(1.5);
    expect(share(night.led)).toBeLessThan(2.5);
    const byStrength = [...CREATURES].sort((a, b) => a.strength - b.strength).map((c) => night.kinds[c.kind]);
    expect(byStrength).toEqual([...byStrength].sort((a, b) => b - a));
    expect(new Set(byStrength).size).toBe(CREATURES.length);
  }, 180000);

  /**
   * The average number about over `hours` with nobody fighting: the player stands still and is kept well. `timeAt`
   * gives the time of day after so many seconds.
   */
  function about(hours: number, night: number, timeAt: (seconds: number) => number) {
    const a = arena({ time: timeAt(0) });
    dice.roll = seeded(11);
    a.night(night);
    const sum = { day: [0, 0], night: [0, 0] };
    for (let i = 0; i < hours * 3600 * 5; i++) {
      a.state.setTime(timeAt(i / 5));
      a.player.vitals = freshVitals();
      a.night(night);
      a.game.tick(0.2);
      const part = sum[isNight(a.state.time) ? 'night' : 'day'];
      part[0] += a.about().length;
      part[1]++;
    }
    return { day: sum.day[0] / (sum.day[1] || 1), night: sum.night[0] / (sum.night[1] || 1) };
  }

  it('has a third as many about by day, when nobody fights them', () => {
    const measured = [0, 3].map((n) => ({
      night: n + 1,
      longDay: about(1, n, () => NOON).day,
      longNight: about(1, n, () => MIDNIGHT).night,
      // Days and nights in turn, from a morning.
      turning: about(2, n, (s) => (0.25 + s / DAY_SECONDS) % 1),
    }));
    console.log(JSON.stringify(measured));
    const [first, fourth] = measured;
    expect(first.longDay).toBeLessThan(first.longNight);
    expect(fourth.longDay).toBeLessThan(fourth.longNight / 2);
    for (const m of measured) expect(m.turning.day).toBeLessThan(m.turning.night * 0.6);
  }, 180000);

  it('by day the night\'s extra ones lose interest and go, but never in sight, and no more come', () => {
    const a = arena({ time: MIDNIGHT });
    a.night(3);
    a.run(120);
    const left = a.about().map((e) => e.id);
    expect(left).toHaveLength(6);
    a.state.setTime(NOON);
    // Any that goes was out of sight a moment before.
    const eye = a.game.eyes(a.player);
    for (let i = 0; i < 300 && a.about().length > 2; i++) {
      const before = new Map(a.about().map((e) => [e.id, [...e.pos] as Vec3]));
      a.player.vitals = freshVitals();
      a.run(1);
      const now = new Set(a.about().map((e) => e.id));
      for (const [id, pos] of before) {
        if (now.has(id)) continue;
        expect(Math.hypot(pos[0] - eye[0], pos[2] - eye[2])).toBeGreaterThan(6);
      }
    }
    expect(a.about()).toHaveLength(2);
    expect(a.about().every((e) => left.includes(e.id))).toBe(true);
    for (const e of a.about()) a.game.despawn(e);
    a.run(600);
    expect(a.about()).toHaveLength(2);
  });

  it('counts a new world\'s time whatever is switched on, and saves it', () => {
    const a = arena({ mode: 'creative', fresh: true });
    a.run(31);
    expect(a.game.data('creatures', () => ({ seconds: 0, played: 0 }))).toMatchObject({ seconds: 0, played: expect.any(Number) });
    expect(a.game.data('creatures', () => ({ seconds: 0, played: 0 })).played).toBeGreaterThanOrEqual(30);
  });
});
