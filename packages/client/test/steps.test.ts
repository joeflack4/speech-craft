/** Moving and rowing go the same however often the screen is drawn, and no tap is lost (issue 115). */
import { describe, expect, it } from 'vitest';
import { B, BOAT, World, boatWayClear } from '@speech-craft/shared';
import { Player } from '../src/player';
import { row, rowThrough, type Rowed } from '../src/rowing';
import { CATCH_UP, Keys, STEP, walk, type Step } from '../src/steps';

const RATES = [5, 10, 20, 60, 144];
/** A key and when it is down, in ms. */
type Press = [code: string, from: number, to: number];

/**
 * Plays `presses` for `ms` on a screen drawn `fps` times a second, as main.ts does: events reach the keys before the
 * first frame after them.
 */
function play(fps: number, ms: number, presses: Press[], frame: (steps: Step[]) => void): void {
  const keys = new Keys();
  const events = presses.flatMap(([code, from, to]) => [{ code, at: from, down: true }, { code, at: to, down: false }]).sort((a, b) => a.at - b.at);
  const each = 1000 / fps;
  for (let i = 1, last = 0; last < ms; i++) {
    const now = i * each;
    while (events.length && events[0].at <= now) {
      const { code, at, down } = events.shift()!;
      if (down) keys.down(code, at);
      else keys.up(code, at);
    }
    frame(keys.steps(last, now));
    last = now;
  }
}

/** A flat stone floor whose top is y=51. */
function arena() {
  const world = new World(1);
  for (let x = -8; x <= 8; x++) for (let z = -40; z <= 8; z++) world.setBlock(x, 50, z, B.stone);
  const player = new Player(world);
  player.pos = [0.5, 51, 0.5];
  player.update(STEP, new Set());
  return { world, player };
}
/** A pool three deep from z=-3 down to -9, its bank level with the grass at y=51 and one block above the water. */
function pool() {
  const { world, player } = arena();
  for (let x = -3; x <= 3; x++) {
    for (let z = -9; z <= -3; z++) {
      for (let y = 47; y <= 50; y++) world.setBlock(x, y, z, y === 47 ? B.stone : y < 50 ? B.water : B.air);
    }
  }
  for (let x = -4; x <= 4; x++) for (let z = -10; z <= -2; z++) if (Math.abs(x) === 4 || z === -10 || z === -2) for (let y = 47; y <= 50; y++) world.setBlock(x, y, z, B.stone);
  return { world, player };
}

/** How far out each frame rate is from drawing 60 times a second. */
function same(measure: (fps: number) => number, within = 0.03): void {
  const usual = measure(60);
  expect(Math.abs(usual)).toBeGreaterThan(0.1);
  for (const fps of RATES) expect(Math.abs(measure(fps) / usual - 1), `${fps} frames a second: ${measure(fps)}, at 60: ${usual}`).toBeLessThan(within);
}

describe('steering at any frame rate', () => {
  it('walks and runs as far', () => {
    for (const also of [[], [['ShiftLeft', 100, 1500]]] as Press[][]) {
      same((fps) => {
        const { player } = arena();
        play(fps, 2000, [['KeyW', 130, 1470], ...also], (steps) => walk(player, steps));
        return 0.5 - player.pos[2];
      });
    }
  });

  it('jumps as high', () => {
    // A shorter step jumps a little lower: a screen drawn 144 times a second has always been 3% under one drawn 60 times.
    same((fps) => {
      const { player } = arena();
      let top = 0;
      play(fps, 1200, [['Space', 30, 130]], (steps) => {
        for (const step of steps) { walk(player, [step]); top = Math.max(top, player.pos[1] - 51); }
      });
      return top;
    }, 0.04);
  });

  it('swims as far', () => {
    same((fps) => {
      const { player } = pool();
      player.pos = [0.5, 48, -4.5];
      play(fps, 1200, [['KeyW', 50, 950]], (steps) => walk(player, steps));
      return -4.5 - player.pos[2];
    });
  });

  it('climbs out of water', () => {
    for (const fps of RATES) {
      const { player } = pool();
      player.pos = [0.5, 49.4, -8.5];
      play(fps, 1500, [['KeyW', 0, 800], ['Space', 0, 800]], (steps) => walk(player, steps));
      expect(player.pos[1], `${fps} frames a second`).toBeCloseTo(51, 1);
      expect(player.pos[2], `${fps} frames a second`).toBeLessThan(-9);
    }
  });

  it('rows as far', () => {
    const water = (_x: number, y: number) => (y <= 10 ? B.water : B.air);
    same((fps) => {
      const boat: Rowed = { x: 0, z: 0, yaw: 0 };
      play(fps, 2000, [['KeyW', 130, 1630]], (steps) => { for (const { dt, keys } of steps) row(water, boat, 10 + BOAT.float, 0, keys, dt); });
      expect(-boat.z).toBeCloseTo(BOAT.speed * 1.5, 1);
      return -boat.z;
    });
  });

  it('counts a tap between two frames once, and moves for about as long as it was held', () => {
    for (const fps of RATES) {
      const jumper = arena().player;
      play(fps, 1500, [['Space', 401, 401]], (steps) => walk(jumper, steps));
      expect(jumper.jumps, `${fps} frames a second`).toBe(1);
      const walker = arena().player;
      play(fps, 1000, [['KeyW', 401, 431]], (steps) => walk(walker, steps));
      expect(0.5 - walker.pos[2], `${fps} frames a second`).toBeGreaterThan(4.5 * STEP * 0.4);
      expect(Math.abs(0.5 - walker.pos[2] - 4.5 * 0.03), `${fps} frames a second`).toBeLessThan(4.5 * STEP);
    }
  });

  it('tells the server of the way round a corner that one long frame rows', () => {
    // Open water north of the start up to z=-3, and from there east.
    const water = (x: number, y: number, z: number) => (y > 10 ? B.air : (x === 0 && z <= 0 && z >= -3) || (z === -3 && x >= 0 && x <= 4) ? B.water : B.stone);
    const y = 10 + BOAT.float;
    const boat: Rowed = { x: 0.5, z: -1.6, yaw: 0 };
    const told: Rowed[] = [{ ...boat }];
    // North for 0.15 s and then east for the rest of the same quarter second.
    const steps: Step[] = Array.from({ length: 15 }, (_, i) => ({ dt: STEP, keys: new Set([i < 9 ? 'KeyW' : 'KeyD']) }));
    rowThrough(water, boat, y, { yaw: 0 }, steps, told[0], (at) => told.push(at));
    told.push({ ...boat });
    expect(boatWayClear(water, [0.5, y, -1.6], [boat.x, y, boat.z]), 'the corner is one the straight line cuts').toBe(false);
    for (let i = 1; i < told.length; i++) expect(boatWayClear(water, [told[i - 1].x, y, told[i - 1].z], [told[i].x, y, told[i].z])).toBe(true);
  });

  it('plays a 60 a second screen as one step a frame, and a faster one too', () => {
    for (const fps of [60, 144]) {
      play(fps, 500, [], (steps) => {
        expect(steps).toHaveLength(1);
        expect(steps[0].dt).toBeCloseTo(1 / fps, 6);
      });
    }
  });

  it('does not leap after a long pause, and keeps a tap made during it', () => {
    const keys = new Keys();
    keys.down('KeyW', 100);
    const steps = keys.steps(0, 5000);
    expect(steps.reduce((sum, s) => sum + s.dt, 0)).toBeCloseTo(CATCH_UP / 1000, 6);
    expect(Math.max(...steps.map((s) => s.dt))).toBeLessThanOrEqual(STEP * 1.1);
    keys.up('KeyW', 5001);
    keys.down('Space', 5002);
    keys.up('Space', 5003);
    expect(keys.steps(5000, 9000).some((s) => s.keys.has('Space'))).toBe(true);
    expect(keys.steps(9000, 9016).some((s) => s.keys.size)).toBe(false);
  });

  it('lets everything go at once, after what was held until then', () => {
    const keys = new Keys();
    keys.down('KeyW', 0);
    keys.releaseAll(100);
    const held = keys.steps(0, 200).filter((s) => s.keys.has('KeyW')).reduce((sum, s) => sum + s.dt, 0);
    expect(Math.abs(held - 0.1)).toBeLessThan(STEP);
    expect(keys.steps(200, 216)[0].keys.size).toBe(0);
    keys.down('KeyW', 220);
    keys.clear();
    expect(keys.steps(216, 232)[0].keys.size).toBe(0);
  });

  it('leaves a player on the ground for a frame after a hard landing', () => {
    for (const fps of RATES) {
      const { player } = arena();
      player.pos = [0.5, 60, 0.5];
      player.onGround = false;
      let seen = false;
      play(fps, 2000, [['Space', 0, 2000]], (steps) => {
        walk(player, steps);
        seen ||= player.onGround && player.pos[1] === 51;
      });
      expect(seen, `${fps} frames a second`).toBe(true);
    }
  });
});
