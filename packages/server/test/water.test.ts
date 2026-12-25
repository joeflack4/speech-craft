import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  B, BOAT, BUCKET, FALLING, WATER, WATER_BUCKET, blockItem, generateFeature, generateStructure, seaLevel, shapeId, MAX_CHUNKS, freshVitals, isFlow, flowPush,
  type Edit, type ServerMessage, type Vec3,
} from '@speech-craft/shared';
import '../src/features';
import { startServer } from '../src/server';
import { boats } from '../src/features/boats';
import { CAPS } from '../src/caps';
import { Game, type GamePlayer } from '../src/game';
import { bagOf, countItems } from '../src/inventory';
import { moveBody } from '../src/physics';
import { costs } from '../src/materials';
import { GameState, newTransaction, type WorldObject } from '../src/state';
import { poolTop, wetAt } from '../src/water';
import { FLOOR, built } from './plans-kit';
import { Worlds } from '../src/worlds';

const F = 40;
/** A stone floor high in the sky with its top at F, and air above. */
function ground(half = 16) {
  const state = new GameState(5, 3);
  for (let x = -half; x <= half; x++) for (let z = -half; z <= half; z++) for (let y = F - 2; y <= F + 8; y++) state.set(x, y, z, y <= F ? B.stone : B.air);
  return state;
}
function world(state = ground(), { mode = 'creative' as 'creative' | 'survival', on = true } = {}) {
  const players: GamePlayer[] = [];
  const sent: ServerMessage[] = [];
  const game = new Game(state, [8.5, F + 1, 0.5], { players: () => players, send: (_p, m) => sent.push(m), broadcast: (m) => sent.push(m), flushEdits: () => {} });
  game.changeSettings({ mode, peaceful: true, features: { animals: { on: false }, water: { on } } });
  const join = (name = 'Ana', pos: Vec3 = [8.5, F + 1, 0.5]) => {
    const player: GamePlayer = { id: `p${players.length + 1}`, name, pos: [...pos], yaw: 0, pitch: 0, guest: false, vitals: freshVitals() };
    players.push(player);
    game.joined(player);
    return player;
  };
  const player = join();
  const run = (ticks = 150) => { for (let i = 0; i < ticks; i++) game.tick(); };
  const put = (x: number, y: number, z: number, b: number, by = player) => game.edit(by, [x, y, z, b]);
  const at = (x: number, z: number, y = F + 1) => state.wet(x, y, z);
  const flows = () => [...state.world.flowCells()];
  return { state, game, player, join, run, put, at, flows, sent };
}
const sorted = (cells: Edit[]) => cells.map(String).sort();

describe('flowing water', () => {
  it('spreads slowly, five blocks from its source, and dries when the source goes', () => {
    const w = world();
    w.put(0, F + 1, 0, B.water);
    w.run(WATER.ticks + 1);
    expect(w.at(1, 0)).toBe(231);
    expect(w.at(2, 0)).toBe(B.air);
    w.run();
    expect([1, 2, 3, 4, 5, 6].map((x) => w.at(x, 0))).toEqual([231, 232, 233, 234, 235, B.air]);
    expect(w.at(3, 2)).toBe(235);
    expect(w.flows()).toHaveLength(60);
    expect(w.state.world.serializeEdits().some((e) => isFlow(e[3]))).toBe(false);
    w.state.set(0, F + 1, 0, B.air);
    w.run(400);
    expect(w.flows()).toEqual([]);
    expect(w.state.stirred.size).toBe(0);
  });

  it('never washes anything away: every block holds it back, a shut door too', () => {
    const w = world();
    const stays: Edit[] = [[1, F + 1, 0, shapeId('torch', 0)], [-1, F + 1, 0, B.flower], [0, F + 1, 1, shapeId('door', 0, 0, 0)], [0, F + 1, -1, B.sapling]];
    w.state.set(0, F, -1, B.grass);
    for (const e of stays) w.state.set(...e);
    w.put(0, F + 1, 0, B.water);
    w.run();
    for (const [x, y, z, b] of stays) expect(w.state.wet(x, y, z)).toBe(b);
    expect(w.flows().filter(([x, , z]) => Math.abs(x) + Math.abs(z) <= 1)).toEqual([]);
  });

  it('falls any height and spreads again where it lands, not at the sides of the fall', () => {
    const w = world();
    w.put(0, F + 8, 0, B.water);
    w.run(300);
    for (let y = F + 1; y < F + 8; y++) expect(w.state.wet(0, y, 0)).toBe(FALLING);
    expect(w.state.wet(1, F + 8, 0)).toBe(B.air);
    expect([1, 5, 6].map((x) => w.at(x, 0))).toEqual([231, 235, B.air]);
  });

  it('never makes a new source, so a scooped lake refills only as flow', () => {
    const w = world();
    for (const x of [-1, 1]) w.put(x, F + 1, 0, B.water);
    w.run();
    expect(w.at(0, 0)).toBe(231);
    w.state.set(-1, F + 1, 0, B.air);
    w.state.set(1, F + 1, 0, B.air);
    w.run(400);
    expect(w.flows()).toEqual([]);
  });

  it('leaves still water alone until a block beside it changes, and everything where water is off', () => {
    const lake = () => {
      const state = ground();
      for (let x = -12; x <= -6; x++) state.set(x, F, 0, B.water);
      state.set(-9, F + 1, 0, B.water);
      return state;
    };
    const w = world(lake());
    w.run();
    w.put(4, F + 1, 4, B.brick);
    // Two blocks off isn't beside it.
    w.put(-9, F + 1, 2, B.brick);
    w.run();
    expect(w.flows()).toEqual([]);
    w.put(-9, F + 1, 1, B.brick);
    w.run();
    expect(w.flows().length).toBeGreaterThan(10);

    const old = world(lake(), { on: false });
    old.put(-9, F + 1, 1, B.brick);
    old.put(-9, F, 1, B.air);
    old.run();
    expect(old.flows()).toEqual([]);
  });

  it('starts the same and ends the same', () => {
    const once = () => {
      const w = world();
      for (const [x, z] of [[2, 1], [-3, 0], [0, 4]]) w.put(x, F + 1, z, B.brick);
      w.put(0, F + 3, 0, B.water);
      w.run(40);
      return { w, cells: w.flows() };
    };
    expect(once().cells).toEqual(once().cells);
  });

  it('works out no more than its budget in a tick, keeps to the caps and waits far from players', () => {
    const w = world(ground(20));
    for (let z = -20; z <= 20; z += 2) w.put(-10, F + 1, z, B.water);
    let last = 0;
    for (let i = 0; i < 100; i++) {
      w.run(1);
      expect(w.state.world.flowTotal - last).toBeLessThanOrEqual(WATER.budget);
      last = w.state.world.flowTotal;
    }
    const { world: most, near } = WATER;
    try {
      for (const cap of ['world', 'near'] as const) {
        Object.assign(WATER, { world: most, near, [cap]: 30 });
        const small = world();
        small.put(0, F + 1, 0, B.water);
        small.run();
        expect(small.state.world.flowTotal).toBe(30);
      }
    } finally {
      Object.assign(WATER, { world: most, near });
    }
    const far = world();
    far.put(0, F + 1, 0, B.water);
    far.player.pos = [900, F, 900];
    far.run();
    expect(far.flows()).toEqual([]);
    far.player.pos = [8.5, F + 1, 0.5];
    far.run();
    expect(far.flows()).toHaveLength(60);
  });

  it('is dried by undo of the change that let it out, which lists no water', () => {
    const state = ground();
    state.set(0, F + 1, 0, B.water);
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) state.set(x, F + 1, z, B.dirt);
    const w = world(state);
    const tx = newTransaction(w.player.name);
    w.state.set(1, F + 1, 0, B.air, tx);
    w.state.commit(tx);
    w.run();
    expect(w.flows().length).toBeGreaterThan(5);
    w.state.step(w.player.name, false);
    w.run(400);
    expect(w.state.wet(1, F + 1, 0)).toBe(B.dirt);
    expect(w.flows()).toEqual([]);
    expect(tx.changes).toEqual([[1, F + 1, 0, B.dirt, B.air]]);
    w.state.step(w.player.name, true);
    w.run();
    expect(w.flows().length).toBeGreaterThan(5);
  });

  it('lies still in what Pip builds, and dries when Pip takes a pond away', () => {
    for (const kind of ['pond', 'waterfall', 'river_segment'] as const) {
      const w = world(ground(30));
      const env = { get: w.state.get, ground: w.state.ground, seaLevel: 20 };
      const tx = newTransaction(w.player.name);
      const made = w.state.stamp(generateFeature(kind, env, { x: -6, z: -6, facing: 'n', size: 3, material: 'auto', seed: 1 }), { kind, name: kind, by: w.player.name, baseY: F, center: [-6, -6], natural: false }, tx);
      w.state.commit(tx);
      w.run();
      expect(w.flows(), kind).toEqual([]);
      // Someone digs beside it: now it runs.
      if (kind === 'pond') {
        const [x, y, z] = made.cells.find(([cx, cy, cz, b]) => b === B.water && cy === F && w.state.wet(cx + 1, cy, cz) === B.sand)!;
        w.put(x + 1, y, z, B.air);
        w.run();
        expect(w.flows().length).toBeGreaterThan(0);
        const undo = newTransaction(w.player.name);
        w.state.erase(w.state.objects.get(made.id)!, undo);
        w.state.commit(undo);
        w.run(600);
        expect(w.flows()).toEqual([]);
      }
    }
  });

  it('is saved apart from the edits, small, and goes on where it was', () => {
    const dir = mkdtempSync(join(tmpdir(), 'water-'));
    try {
      const w = world();
      w.put(0, F + 1, 0, B.water);
      w.run(WATER.ticks * 3);
      w.state.save(dir);
      const raw = JSON.parse(readFileSync(join(dir, 'world.json'), 'utf8'));
      expect(raw.edits.some((e: Edit) => isFlow(e[3]))).toBe(false);
      expect(JSON.stringify(raw.flow).length / raw.flow.length).toBeLessThan(18);
      const again = world(GameState.load(dir, 1));
      expect(sorted(again.flows())).toEqual(sorted(w.flows()));
      again.run();
      expect(again.flows()).toHaveLength(60);

      const worlds = new Worlds(join(dir, 'data'), 3);
      expect((worlds.open(worlds.create('New').id).extra as { settings: { features: unknown } }).settings.features).toEqual({ water: { on: true } });
      expect(GameState.load(join(dir, 'none'), 3).extra).toMatchObject({ settings: { features: { water: { on: true } } } });
      // A save from before water flowed has no such setting, and reads as off.
      new GameState(3).save(join(dir, 'old'));
      const old = new Game(GameState.load(join(dir, 'old'), 3), [0, F, 0], { players: () => [], send: () => {}, broadcast: () => {}, flushEdits: () => {} });
      expect(old.options('water')).toEqual({ on: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('goes when switched off, and only the sources stay', () => {
    const w = world();
    w.put(0, F + 1, 0, B.water);
    w.run();
    w.game.changeSettings({ features: { water: { on: false } } });
    expect(w.flows()).toEqual([]);
    expect(w.at(0, 0)).toBe(B.water);
  });

  it('cannot be dug or put down as flow, and crops count it as near water', () => {
    const w = world();
    w.put(0, F + 1, 0, B.water);
    w.run();
    expect(w.put(1, F + 1, 0, B.air)).toBe(false);
    expect(w.put(9, F + 1, 9, 231)).toBe(false);
    expect(wetAt(w.state.wet, 7, F + 1, 0)).toBe(true);
    expect(wetAt(w.state.get, 7, F + 1, 0)).toBe(false);
    // A block put into it takes its place, and what was beyond dries round it.
    expect(w.put(1, F + 1, 0, B.brick)).toBe(true);
    w.run(300);
    expect(w.at(1, 0)).toBe(B.brick);
    // The way round is longer.
    expect(w.at(2, 0)).toBe(234);
  });

  it('carries players and creatures gently and never into a wall, and floats boats until it dries', () => {
    const w = world();
    w.put(0, F + 1, 0, B.water);
    w.run();
    w.state.set(4, F + 1, 0, B.stone);
    const body = { pos: [2.5, F + 1, 0.5] as Vec3, vel: [0, 0, 0] as Vec3, onGround: true, blocked: false };
    const drift = () => { for (let i = 0; i < 90; i++) moveBody(w.state.wet, body, 0.8, 0.9, 1 / 15, flowPush(w.state.wet, body.pos)); };
    drift();
    // Against the wall, not through it or up it.
    expect(body.pos[0]).toBeGreaterThan(3.4);
    expect(body.pos[0]).toBeLessThan(3.61);
    expect(body.pos[1]).toBeCloseTo(F + 1, 1);

    w.player.pos = [1.5, F + 1, 3.5];
    w.game.message(w.player, 'boats:place', { block: [0, F + 1, 3] });
    w.run(2);
    const [boat] = boats(w.game);
    expect(boat.pos[1]).toBeCloseTo(F + 1 + BOAT.float);
    w.state.set(0, F + 1, 0, B.air);
    w.run(400);
    expect(boats(w.game)).toHaveLength(1);
    expect(boat.pos[1]).toBe(F + 1);
    w.game.message(w.player, 'boats:pickup', { id: boat.id });
    expect(boats(w.game)).toHaveLength(0);
  });
});

describe('flowing water with friends', () => {
  it('is in what a late comer is told, and only as far as it has run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'water-'));
    const w = world();
    w.put(0, F + 1, 0, B.water);
    w.run();
    w.state.save(dir);
    const server = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, env: { AGENT: 'stub' } });
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
      const welcome = await new Promise<{ edits: Edit[] }>((resolve, reject) => {
        ws.on('error', reject);
        ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', name: 'Bo' })));
        ws.on('message', (data) => { const msg = JSON.parse(String(data)); if (msg.type === 'welcome') resolve(msg); });
      });
      expect(welcome.edits.filter((e) => isFlow(e[3]))).toHaveLength(60);
      ws.close();
    } finally {
      await server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('buckets', () => {
  it('carry one source, and iron and water are never made from nothing', () => {
    const w = world(ground(), { mode: 'survival' });
    const bag = bagOf(w.game, w.player);
    bag[0] = { item: BUCKET, count: 2 };
    const have = () => countItems(bag);
    w.player.pos = [2.5, F + 1, 0.5];
    w.state.set(0, F + 1, 0, B.water);
    const scoop = () => w.game.message(w.player, 'water:scoop', { block: [0, F + 1, 0] });
    scoop();
    scoop();
    expect(w.at(0, 0)).toBe(B.air);
    expect(have()).toEqual({ [BUCKET]: 1, [WATER_BUCKET]: 1 });
    // Pouring needs the bucket in hand.
    expect(w.put(0, F + 1, 0, B.water)).toBe(false);
    w.game.message(w.player, 'survival:select', { slot: 1 });
    expect(w.put(0, F + 1, 0, B.water)).toBe(true);
    expect(have()).toEqual({ [BUCKET]: 2 });
    w.run();
    // Flowing water can't be scooped.
    w.game.message(w.player, 'water:scoop', { block: [1, F + 1, 0] });
    expect(have()).toEqual({ [BUCKET]: 2 });
    expect(blockItem(B.water)).toBe(WATER_BUCKET);
    expect(costs(B.water)).toBe(false);
  });

  it('in creative take water away, and pouring has a limit of its own among friends', () => {
    const w = world();
    w.player.pos = [2.5, F + 1, 0.5];
    w.state.set(0, F + 1, 0, B.water);
    w.game.message(w.player, 'water:scoop', { block: [0, F + 1, 0] });
    expect(w.at(0, 0)).toBe(B.air);
    for (let z = 0; z < 8; z++) expect(w.put(-8, F + 1, z, B.water)).toBe(true);
    w.join('Ben');
    let poured = 0;
    for (let z = 0; z < 12; z++) if (w.put(-12, F + 1, z, B.water)) poured++;
    expect(poured).toBe(WATER.pour);
    expect(w.put(-12, F + 1, 14, B.brick)).toBe(true);
  });
});

/** A feature or a harbour as Pip builds it, in ground of its own. */
function pips(kind: 'waterfall' | 'fountain' | 'pond' | 'river_segment' | 'harbour', size: number) {
  let state: GameState;
  let made: WorldObject;
  if (kind === 'harbour') {
    const built_ = built(kind, size, 'water');
    made = built_.obj;
    state = new GameState(5, 3);
    for (let x = made.min[0] - 8; x <= made.max[0] + 8; x++) for (let z = made.min[2] - 8; z <= made.max[2] + 8; z++) for (let y = FLOOR - 5; y <= made.max[1] + 2; y++) state.set(x, y, z, built_.state.get(x, y, z));
    state.addObject(made, newTransaction('Ana'));
  } else {
    state = ground(34);
    const env = { get: state.get, ground: state.ground, seaLevel: 20 };
    const args = { x: 0, z: 0, facing: 'n' as const, size, material: 'auto' as const, seed: 1 };
    const cells = kind === 'fountain' ? generateStructure(kind, env, args) : generateFeature(kind, env, args);
    made = state.stamp(cells, { kind, name: kind, by: 'Ana', baseY: F, center: [0, 0], natural: false }, newTransaction('Ana'));
  }
  const w = world(state);
  w.player.pos = [made.center[0], made.max[1], made.center[1]];
  return { ...w, made };
}

describe("Pip's water when somebody builds or digs beside it", () => {
  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const each = (['waterfall', 'fountain', 'pond', 'river_segment', 'harbour'] as const).flatMap((kind) => [1, 3, 5].map((size) => [kind, size] as const));
  it.each(each)('a %s of size %i looks the same', (kind, size) => {
    const w = pips(kind, size);
    const water = w.made.cells.filter((c) => c[3] === B.water);
    expect(water.length).toBeGreaterThan(0);
    // The level of its pool, or of the sea it lies in.
    const top = kind === 'waterfall' || kind === 'fountain' ? poolTop(w.made) : Math.max(...water.map((c) => c[1]));
    const beside = (filled: boolean) => [...new Map(water.flatMap(([x, y, z]) => SIDES.map(([dx, dz]): Vec3 => [x + dx, y, z + dz]))
      .filter((p) => { const b = w.state.wet(...p); return filled ? b !== B.air && b !== B.water && !isFlow(b) : b === B.air; })
      .map((p) => [String(p), p])).values()];
    const above = () => w.flows().filter(([, y]) => y > top);
    const change = (cells: Vec3[], b: number) => { for (const [x, y, z] of cells) w.state.set(x, y, z, b); w.run(200); };
    // Built right up against it, then taken away again.
    const open = beside(false);
    change(open, B.brick);
    expect(above()).toEqual([]);
    change(open, B.air);
    expect(above()).toEqual([]);
    // Dug right beside it.
    change(beside(true), B.air);
    expect(above()).toEqual([]);
    expect(water.every(([x, y, z]) => w.state.wet(x, y, z) === B.water)).toBe(true);
  });
});

describe('flowing water and the limits on a world', () => {
  it('is still there when its chunk has been forgotten, and is no changed block', () => {
    const w = world();
    w.put(0, F + 1, 0, B.water);
    const before = w.state.world.editCount;
    w.run();
    expect(w.state.world.editCount).toBe(before);
    for (let i = 0; i <= MAX_CHUNKS; i++) w.state.world.chunk(1000 + i, 0);
    expect(w.at(1, 0)).toBe(231);
    expect(w.flows()).toHaveLength(60);
    // And it dries in a chunk that has been made again.
    w.state.set(0, F + 1, 0, B.air);
    for (const [cx, cz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) w.state.world.unload(cx, cz);
    w.run(400);
    expect(w.flows()).toEqual([]);
    expect(w.at(1, 0)).toBe(B.air);
  }, 20_000);

  it('runs on in a full world, where no new block is made by scooping', () => {
    const w = world();
    w.player.pos = [2.5, F + 1, 0.5];
    w.put(0, F + 1, 0, B.water);
    w.state.set(2, F + 1, 3, B.water);
    const { edits } = CAPS;
    try {
      CAPS.edits = w.state.world.editCount;
      w.run();
      expect(w.flows().length).toBeGreaterThan(30);
      // A source that was changed before can be taken; one of the land can't.
      w.game.message(w.player, 'water:scoop', { block: [0, F + 1, 0] });
      expect(w.at(0, 0)).not.toBe(B.water);
      const land = new GameState(1337);
      const sea = world(land);
      const [x, y, z] = seaAt(land);
      sea.player.pos = [x + 0.5, y, z + 0.5];
      CAPS.edits = 0;
      sea.game.message(sea.player, 'water:scoop', { block: [x, y, z] });
      expect(land.wet(x, y, z)).toBe(B.water);
      expect(land.world.editCount).toBe(0);
    } finally {
      CAPS.edits = edits;
    }
  });

  it('is in the older copy of the save too, waiting cells and all', () => {
    const dir = mkdtempSync(join(tmpdir(), 'water-'));
    try {
      const w = world();
      w.put(0, F + 1, 0, B.water);
      w.run(WATER.ticks * 3);
      w.state.save(dir);
      const [flows, waiting] = [sorted(w.flows()), [...w.state.stirred.keys()]];
      expect(waiting.length).toBeGreaterThan(0);
      w.run();
      w.state.save(dir);
      rmSync(join(dir, 'world.json'));
      const again = GameState.load(dir, 1);
      expect(sorted([...again.world.flowCells()])).toEqual(flows);
      expect([...again.stirred.keys()]).toEqual(waiting);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

/** The top of the sea somewhere in the generated land. */
function seaAt(state: GameState): Vec3 {
  const level = seaLevel(state.gen);
  for (let x = 0; x < 4000; x += 8) for (let z = -96; z < 96; z += 8) if (state.wet(x, level, z) === B.water) return [x, level, z];
  throw new Error('no sea');
}
